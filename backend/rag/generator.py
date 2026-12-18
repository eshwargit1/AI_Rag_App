"""LangGraph RAG workflow, claim-level citation verification, and pipeline monitoring."""

import re
import time
import uuid
from typing import Literal, TypedDict

from langchain_core.documents import Document
from langgraph.graph import END, START, StateGraph

from .calculator import compute_numeric_verification
from .monitoring import TokenUsage, log_pipeline_event
from .retrieval import retrieve_relevant_documents

try:
    from ..llm import contextualize_question, generate_answer_with_metadata
except ImportError:
    from llm import contextualize_question, generate_answer_with_metadata

NO_ANSWER_TEXT = (
    "I'm sorry, but I couldn't find the requested information in the uploaded document. "
    "Please try asking a question related to the available document content."
)

_PAGE_MENTION_RE = re.compile(
    r"\b(?:pages?|pp?\.?)\s*(\d+(?:\s*(?:,|and|&|-|to)\s*\d+)*)",
    re.IGNORECASE,
)
_SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?])\s+|\n+")
_WORD_NUM_RE = re.compile(r"[a-z0-9]+(?:\.[a-z0-9]+)?")
_STOPWORDS = {
    "the", "and", "for", "with", "from", "that", "this", "were", "was", "are",
    "page", "pages", "pdf", "document", "report", "into", "about", "there",
}


class RagState(TypedDict, total=False):
    """Shared state passed through the LangGraph RAG workflow."""

    user_id: str
    session_ids: list[uuid.UUID]
    question: str
    search_query: str
    chat_history: list[dict[str, str]]
    documents: list[Document]
    primary_documents: list[Document]
    fallback_filename: str
    answer: str
    sources: list[int]
    source_citations: list[dict[str, object]]
    metrics: dict[str, object]


def _extract_snippet(doc_text: str, claim_text: str, max_chars: int = 240) -> str:
    """Select the best-matching sentence or excerpt from doc_text for source highlighting."""
    claim_terms = {
        t for t in _WORD_NUM_RE.findall(claim_text.lower())
        if len(t) >= 3 and t not in _STOPWORDS
    }
    sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+|\n+", doc_text) if s.strip()]
    if not sentences:
        return doc_text[:max_chars].strip()

    best_sent = sentences[0]
    best_score = -1
    for sent in sentences:
        words = set(_WORD_NUM_RE.findall(sent.lower()))
        score = len(claim_terms & words)
        if score > best_score:
            best_score = score
            best_sent = sent

    if len(best_sent) <= max_chars:
        return best_sent
    return best_sent[: max_chars - 3].rstrip() + "..."


def build_citations(
    documents: list[Document],
    fallback_filename: str,
    snippets_by_source_page: dict[tuple[str, int], str] | None = None,
) -> tuple[list[int], list[dict[str, object]]]:
    """Collect sorted 1-based page numbers, per-file citations, and supporting snippets."""
    sources = sorted(
        {
            document.metadata["page"] + 1
            for document in documents
            if isinstance(document.metadata.get("page"), int)
        }
    )

    pages_by_file: dict[str, set[int]] = {}
    snippets_by_file: dict[str, dict[int, str]] = {}
    for document in documents:
        src_name = str(document.metadata.get("source") or fallback_filename)
        page_idx = document.metadata.get("page")
        if isinstance(page_idx, int):
            page_num = page_idx + 1
            pages_by_file.setdefault(src_name, set()).add(page_num)
            if page_num not in snippets_by_file.setdefault(src_name, {}):
                snippet = (
                    (snippets_by_source_page or {}).get((src_name, page_num))
                    or document.page_content[:220].strip()
                )
                snippets_by_file[src_name][page_num] = snippet

    source_citations = [
        {
            "filename": name,
            "pages": sorted(pages),
            "snippets": [
                {"page": p, "text": snippets_by_file[name][p]}
                for p in sorted(pages)
                if p in snippets_by_file.get(name, {})
            ],
        }
        for name, pages in pages_by_file.items()
    ]
    return sources, source_citations


def _extract_cited_pages(answer: str) -> set[int]:
    """Extract 1-based page numbers explicitly referenced in the generated answer."""
    cited: set[int] = set()
    for match in _PAGE_MENTION_RE.finditer(answer):
        nums = [int(n) for n in re.findall(r"\d+", match.group(1))]
        if "-" in match.group(1) or "to" in match.group(1).lower():
            if len(nums) == 2 and 1 <= nums[0] <= nums[1] and (nums[1] - nums[0]) <= 20:
                cited.update(range(nums[0], nums[1] + 1))
                continue
        cited.update(n for n in nums if n >= 1)
    return cited


def _score_claim_support(claim: str, doc: Document) -> float:
    """Measure how strongly a retrieved chunk supports an answer claim."""
    claim_tokens = [
        t for t in _WORD_NUM_RE.findall(claim.lower())
        if len(t) >= 2 and t not in _STOPWORDS
    ]
    if not claim_tokens:
        return 0.0

    doc_lower = doc.page_content.lower()
    doc_words = set(_WORD_NUM_RE.findall(doc_lower))
    num_tokens = [t for t in claim_tokens if any(ch.isdigit() for ch in t)]
    word_hits = sum(1 for t in claim_tokens if t in doc_words or t in doc_lower)
    score = word_hits / len(claim_tokens)
    if num_tokens:
        num_hits = sum(1 for t in num_tokens if t in doc_words or t in doc_lower)
        score += 0.5 * (num_hits / len(num_tokens))
    return score


def verify_claim_citations(
    answer: str,
    documents: list[Document],
    fallback_filename: str,
) -> tuple[list[int], list[dict[str, object]]]:
    """Verify answer claims against retrieved chunks and build grounded page/snippet citations."""
    cited_pages = _extract_cited_pages(answer)
    distinct_sources = {
        str(doc.metadata.get("source") or "")
        for doc in documents
        if doc.metadata.get("source")
    }
    answer_lower = answer.lower()
    mentioned_sources = {
        src
        for src in distinct_sources
        if src.lower() in answer_lower
        or src.rsplit(".", 1)[0].lower() in answer_lower
    }

    candidate_docs = [
        doc
        for doc in documents
        if isinstance(doc.metadata.get("page"), int)
        and (not cited_pages or (doc.metadata["page"] + 1) in cited_pages)
        and (
            not mentioned_sources
            or str(doc.metadata.get("source") or "") in mentioned_sources
        )
    ]

    if not candidate_docs:
        return [], []

    claims = [
        c.strip()
        for c in _SENTENCE_SPLIT_RE.split(answer)
        if len(c.strip()) >= 12
    ]
    if not claims:
        claims = [answer.strip()]

    verified_docs: list[Document] = []
    seen_doc_ids: set[tuple[str, int]] = set()
    snippets_by_source_page: dict[tuple[str, int], str] = {}

    for claim in claims:
        claim_pages = _extract_cited_pages(claim)
        pool = [
            doc
            for doc in candidate_docs
            if not claim_pages or (doc.metadata["page"] + 1) in claim_pages
        ] or candidate_docs

        scored_pool = sorted(
            ((doc, _score_claim_support(claim, doc)) for doc in pool),
            key=lambda item: item[1],
            reverse=True,
        )
        best_doc, best_score = scored_pool[0]
        if best_score <= 0.15 and not claim_pages:
            continue

        # Keep the strongest supporting chunk(s); avoid adding lower-scoring duplicates
        # unless a claim explicitly cites distinct pages with unique details.
        for doc, sc in scored_pool:
            if sc < max(0.25, best_score * 0.72) and not (
                claim_pages and (doc.metadata["page"] + 1) in claim_pages and sc >= 0.35
            ):
                continue
            src = str(doc.metadata.get("source") or fallback_filename)
            page_num = doc.metadata["page"] + 1
            key = (src, page_num)
            if key not in seen_doc_ids:
                seen_doc_ids.add(key)
                verified_docs.append(doc)
                snippets_by_source_page[key] = _extract_snippet(doc.page_content, claim)
            if not claim_pages or len(claim_pages) == 1:
                break

    if not verified_docs:
        verified_docs = candidate_docs[:2]

    return build_citations(
        verified_docs,
        fallback_filename,
        snippets_by_source_page=snippets_by_source_page,
    )


def retrieve_node(state: RagState) -> RagState:
    """LangGraph node: contextualize follow-ups, retrieve chunks, and record timings."""
    t_start = time.perf_counter()
    question = state["question"]
    chat_history = state.get("chat_history")
    search_query = (
        contextualize_question(question, chat_history)
        if chat_history
        else question
    )
    documents, primary_documents, sessions = retrieve_relevant_documents(
        state["user_id"],
        state["session_ids"],
        question,
        search_query=search_query,
    )
    retrieve_ms = round((time.perf_counter() - t_start) * 1000.0, 2)
    fallback_filename = (
        str(documents[0].metadata.get("source") or sessions[0].pdf_name)
        if documents
        else sessions[0].pdf_name
    )
    sources, source_citations = build_citations(
        primary_documents or documents, fallback_filename
    )
    existing_metrics = dict(state.get("metrics") or {})
    existing_metrics["retrieve_ms"] = retrieve_ms
    existing_metrics["embedding_models"] = sorted(
        {s.embedding_model_name for s in sessions}
    )
    existing_metrics["retrieved_chunks"] = len(documents)
    return {
        "search_query": search_query,
        "documents": documents,
        "primary_documents": primary_documents,
        "fallback_filename": fallback_filename,
        "sources": sources,
        "source_citations": source_citations,
        "metrics": existing_metrics,
    }


def route_after_retrieval(
    state: RagState,
) -> Literal["generate", "fallback"]:
    """Route to answer generation when chunks exist, otherwise fallback."""
    if state.get("documents"):
        return "generate"
    return "fallback"


def generate_node(state: RagState) -> RagState:
    """LangGraph node: compute numeric helpers, generate answer, and verify citations."""
    t_start = time.perf_counter()
    documents = state["documents"]
    calculations = compute_numeric_verification(state["question"], documents)
    answer, usage = generate_answer_with_metadata(
        state["question"],
        documents,
        chat_history=state.get("chat_history"),
        calculations=calculations,
    )
    generate_ms = round((time.perf_counter() - t_start) * 1000.0, 2)

    metrics = dict(state.get("metrics") or {})
    metrics["generate_ms"] = generate_ms
    metrics["tokens"] = TokenUsage(**usage).to_dict()
    metrics["used_calculations"] = bool(calculations)

    clean_ans = answer.strip()
    if clean_ans == NO_ANSWER_TEXT or clean_ans.lower().startswith(
        "i'm sorry, but i couldn't find the requested information"
    ):
        log_pipeline_event(
            "rag_ask",
            answered=False,
            retrieve_ms=metrics.get("retrieve_ms"),
            generate_ms=generate_ms,
            total_tokens=usage.get("total_tokens", 0),
        )
        return {
            "answer": answer,
            "sources": [],
            "source_citations": [],
            "metrics": metrics,
        }

    fallback_filename = state.get("fallback_filename") or str(
        documents[0].metadata.get("source") or "Document"
    )
    sources, source_citations = verify_claim_citations(
        answer, documents, fallback_filename
    )
    log_pipeline_event(
        "rag_ask",
        answered=True,
        sources=sources,
        retrieve_ms=metrics.get("retrieve_ms"),
        generate_ms=generate_ms,
        total_tokens=usage.get("total_tokens", 0),
    )
    return {
        "answer": answer,
        "sources": sources,
        "source_citations": source_citations,
        "metrics": metrics,
    }


def fallback_node(state: RagState) -> RagState:
    """LangGraph node: return a standard fallback when no chunks matched."""
    metrics = dict(state.get("metrics") or {})
    metrics["generate_ms"] = 0.0
    metrics["tokens"] = TokenUsage().to_dict()
    return {
        "answer": NO_ANSWER_TEXT,
        "sources": [],
        "source_citations": [],
        "metrics": metrics,
    }


def build_rag_graph():
    """Compile the LangGraph retrieval-augmented generation workflow."""
    workflow = StateGraph(RagState)
    workflow.add_node("retrieve", retrieve_node)
    workflow.add_node("generate", generate_node)
    workflow.add_node("fallback", fallback_node)

    workflow.add_edge(START, "retrieve")
    workflow.add_conditional_edges(
        "retrieve",
        route_after_retrieval,
        {"generate": "generate", "fallback": "fallback"},
    )
    workflow.add_edge("generate", END)
    workflow.add_edge("fallback", END)
    return workflow.compile()


rag_graph = build_rag_graph()


def run_rag_pipeline(
    user_id: str,
    session_ids: list[uuid.UUID],
    question: str,
    chat_history: list[dict[str, str]] | None = None,
) -> RagState:
    """Execute the compiled LangGraph RAG workflow for a question."""
    t_total = time.perf_counter()
    payload: RagState = {
        "user_id": user_id,
        "session_ids": session_ids,
        "question": question,
    }
    if chat_history:
        payload["chat_history"] = chat_history
    result = rag_graph.invoke(payload)
    metrics = dict(result.get("metrics") or {})
    metrics["total_ms"] = round((time.perf_counter() - t_total) * 1000.0, 2)
    result["metrics"] = metrics
    return result
