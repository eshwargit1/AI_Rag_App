"""PDF extraction, chunking, Supabase pgvector retrieval, and LangGraph RAG pipeline."""

import base64
import re
import unicodedata
from typing import Literal, TypedDict

import pymupdf
from fastapi import HTTPException
from langchain_core.documents import Document
from langchain_text_splitters import RecursiveCharacterTextSplitter
from langgraph.graph import END, START, StateGraph

try:
    from backend import db
    from backend.llm import generate_answer, get_embeddings
except ImportError:
    import db
    from llm import generate_answer, get_embeddings

CHUNK_SIZE = 800
CHUNK_OVERLAP = 200
MAX_CONTEXT_CHUNKS = 7
NO_ANSWER_TEXT = "I couldn't find this information in the PDF."

STOPWORDS = {
    "a", "an", "and", "are", "as", "at", "be", "by", "can", "did", "do",
    "does", "for", "from", "how", "i", "in", "is", "it", "me", "of", "on",
    "or", "please", "tell", "that", "the", "their", "these", "this", "to",
    "was", "were", "what", "when", "where", "which", "who", "why", "with",
    "இந்த", "அந்த", "எந்த", "என்ன", "எப்படி", "எப்போது", "எங்கே", "யார்",
    "ஏன்", "ஒரு", "மற்றும்", "அல்லது", "பற்றி", "செய்து", "தயவு",
    "சொல்லுங்கள்", "கூறுங்கள்",
}

SUMMARY_KEYWORDS = {
    "summarize", "summary", "overview", "key points", "main points",
    "highlights", "takeaways", "compare", "comparison", "outline",
}


class RagState(TypedDict, total=False):
    """Shared state passed through the LangGraph RAG workflow."""

    user_id: str
    doc_ids: list[str]
    question: str
    documents: list[Document]
    fallback_filename: str
    answer: str
    sources: list[int]
    source_citations: list[dict[str, object]]


def _clean_page_text(text: str) -> str:
    """Fix line-wrap hyphenation and excessive whitespace in extracted PDF text."""
    text = re.sub(r"(\w)-\s*\n\s*(\w)", r"\1\2", text)
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def load_pdf(pdf_bytes: bytes, filename: str) -> tuple[list[Document], str | None]:
    """Extract sorted, cleaned text from each page and render a page-1 thumbnail."""
    try:
        pdf_document = pymupdf.open(stream=pdf_bytes, filetype="pdf")
    except (pymupdf.FileDataError, RuntimeError, ValueError) as error:
        raise HTTPException(
            status_code=422, detail="The uploaded file is not a readable PDF."
        ) from error

    documents: list[Document] = []
    thumbnail: str | None = None
    try:
        if len(pdf_document) > 0:
            first_page = pdf_document[0]
            scale = min(0.75, 360.0 / max(1.0, first_page.rect.width))
            pix = first_page.get_pixmap(
                matrix=pymupdf.Matrix(scale, scale),
                alpha=False,
            )
            encoded = base64.b64encode(pix.tobytes("jpeg")).decode("ascii")
            thumbnail = f"data:image/jpeg;base64,{encoded}"

        for page_number, page in enumerate(pdf_document):
            raw_text = page.get_text("text", sort=True)
            cleaned = _clean_page_text(raw_text)
            if cleaned:
                documents.append(
                    Document(
                        page_content=cleaned,
                        metadata={"page": page_number, "source": filename},
                    )
                )
    finally:
        pdf_document.close()

    return documents, thumbnail


def split_documents(documents: list[Document]) -> list[Document]:
    """Split extracted PDF pages into sentence-aware overlapping chunks."""
    splitter = RecursiveCharacterTextSplitter(
        chunk_size=CHUNK_SIZE,
        chunk_overlap=CHUNK_OVERLAP,
        separators=["\n\n", "\n", ". ", "? ", "! ", "; ", " ", ""],
    )
    chunks = splitter.split_documents(documents)
    for idx, chunk in enumerate(chunks):
        chunk.metadata["chunk_index"] = idx
    return chunks


def process_and_embed_pdf(
    pdf_bytes: bytes,
    filename: str,
) -> dict[str, object]:
    """Extract PDF text once, split chunks, and generate Gemini embeddings."""
    documents, thumbnail = load_pdf(pdf_bytes, filename)
    if not documents:
        raise HTTPException(
            status_code=422,
            detail="No readable text found. This PDF may contain scanned images.",
        )

    chunks = split_documents(documents)
    texts = [chunk.page_content for chunk in chunks]
    try:
        vectors = get_embeddings().embed_documents(texts)
    except HTTPException:
        raise
    except Exception as error:
        raise HTTPException(
            status_code=502,
            detail=f"PDF embedding failed: {error}",
        ) from error

    if len(vectors) != len(chunks):
        raise HTTPException(
            status_code=502,
            detail="Embedding provider returned a mismatched chunk count.",
        )

    embedded_chunks = []
    for idx, (chunk, vector) in enumerate(zip(chunks, vectors)):
        if len(vector) != db.EMBEDDING_DIMENSION:
            raise HTTPException(
                status_code=502,
                detail=(
                    f"Unexpected embedding dimension {len(vector)}; "
                    f"expected {db.EMBEDDING_DIMENSION}."
                ),
            )
        embedded_chunks.append(
            {
                "chunk_index": idx,
                "page_number": int(chunk.metadata.get("page", 0)),
                "chunk_text": chunk.page_content,
                "embedding": vector,
            }
        )

    return {
        "filename": filename,
        "pages": len(documents),
        "chunks": len(embedded_chunks),
        "thumbnail": thumbnail,
        "embedded_chunks": embedded_chunks,
    }


def _tokenize_text(text: str) -> list[str]:
    tokens: list[str] = []
    current: list[str] = []
    for character in unicodedata.normalize("NFKC", text).casefold():
        category = unicodedata.category(character)
        if category[0] in {"L", "N"} or (category[0] == "M" and current):
            current.append(character)
        elif current:
            tokens.append("".join(current))
            current.clear()
    if current:
        tokens.append("".join(current))
    return tokens


def _extract_query_terms(question: str) -> list[str]:
    tokens = _tokenize_text(question)
    return list(
        dict.fromkeys(t for t in tokens if len(t) > 1 and t not in STOPWORDS)
    )


def _lexical_score(doc: Document, terms: list[str], raw_query: str) -> float:
    if not terms:
        return 0.0
    text_tokens = set(_tokenize_text(doc.page_content))
    hits = sum(1 for term in terms if term in text_tokens)
    ratio = hits / len(terms)
    query_tokens = _tokenize_text(raw_query)
    normalized_text = " ".join(_tokenize_text(doc.page_content))
    normalized_query = " ".join(query_tokens)
    phrase_bonus = (
        0.15
        if len(normalized_query) > 5 and normalized_query in normalized_text
        else 0.0
    )
    return (ratio * 0.45) + phrase_bonus


def _is_broad_summary_query(question: str) -> bool:
    q_lower = question.lower()
    return any(keyword in q_lower for keyword in SUMMARY_KEYWORDS)


def _is_document_intro_query(question: str) -> bool:
    q_lower = question.lower()
    return bool(
        re.search(r"\b(?:intro(?:duction)?|introduce|introducing)\b", q_lower)
        or re.search(
            r"\b(?:describe|explain|tell me about)\s+(?:this|the)\s+"
            r"(?:document|pdf|file)\b",
            q_lower,
        )
    )


def _row_to_document(row: dict[str, object]) -> Document:
    return Document(
        page_content=str(row["chunk_text"]),
        metadata={
            "source": str(row["pdf_name"]),
            "page": int(row["page_number"]),
            "chunk_index": int(row["chunk_index"]),
            "pdf_document_id": str(row["pdf_document_id"]),
        },
    )


def retrieve_relevant_documents(
    user_id: str,
    doc_ids: list[str],
    question: str,
) -> tuple[list[Document], list[dict[str, object]]]:
    """Retrieve and rerank chunks from Supabase pgvector using hybrid scoring."""
    authorized_docs = db.get_authorized_documents(user_id, doc_ids)
    if not authorized_docs:
        raise HTTPException(
            status_code=409,
            detail="Upload and process a PDF before asking a question.",
        )

    valid_ids = [str(doc["id"]) for doc in authorized_docs]
    raw_chunks = db.list_document_chunks(user_id, valid_ids)
    if not raw_chunks:
        raise HTTPException(
            status_code=409,
            detail="Selected PDF has no indexed embeddings yet. Re-upload or run migration backfill.",
        )

    try:
        query_embedding = get_embeddings().embed_query(question)
    except HTTPException:
        raise
    except Exception as error:
        raise HTTPException(
            status_code=502,
            detail=f"Question embedding failed: {error}",
        ) from error

    terms = _extract_query_terms(question)
    is_intro = _is_document_intro_query(question)
    is_summary = _is_broad_summary_query(question) or is_intro
    fetch_k = (8 if len(valid_ids) == 1 else 5) * len(valid_ids)

    vector_hits = db.search_document_chunks(
        user_id, valid_ids, query_embedding, fetch_k
    )

    candidates: dict[tuple[str, int, int], tuple[Document, float]] = {}

    def add_candidate(doc: Document, base_score: float) -> None:
        doc_id = str(doc.metadata.get("pdf_document_id", ""))
        page = int(doc.metadata.get("page", 0))
        chunk_idx = int(doc.metadata.get("chunk_index", 0))
        key = (doc_id, page, chunk_idx)
        lex = _lexical_score(doc, terms, question)
        combined = base_score + lex
        existing = candidates.get(key)
        if existing is None or combined > existing[1]:
            candidates[key] = (doc, combined)

    for row in vector_hits:
        add_candidate(_row_to_document(row), float(row["similarity"]))

    chunks_by_doc: dict[str, list[Document]] = {}
    for row in raw_chunks:
        doc = _row_to_document(row)
        chunks_by_doc.setdefault(str(row["pdf_document_id"]), []).append(doc)

    for doc_chunks in chunks_by_doc.values():
        if terms:
            lexical_hits = []
            for chunk in doc_chunks:
                lex = _lexical_score(chunk, terms, question)
                if lex > 0.0:
                    lexical_hits.append((chunk, lex))
            lexical_hits.sort(key=lambda item: item[1], reverse=True)
            for chunk, _ in lexical_hits[:3]:
                add_candidate(chunk, 0.45)

        if is_intro and doc_chunks:
            for chunk in doc_chunks[:3]:
                add_candidate(chunk, 0.75)
        elif is_summary and doc_chunks:
            total = len(doc_chunks)
            sample_indices = sorted({0, total // 3, (2 * total) // 3, total - 1})
            for idx in sample_indices:
                add_candidate(doc_chunks[idx], 0.55)

    ranked = sorted(candidates.values(), key=lambda item: item[1], reverse=True)
    if ranked and not is_summary:
        best_score = ranked[0][1]
        filtered = [
            doc
            for idx, (doc, score) in enumerate(ranked)
            if idx == 0 or score >= best_score * 0.6
        ]
    else:
        filtered = [doc for doc, _ in ranked]

    top_docs = filtered[:MAX_CONTEXT_CHUNKS]

    top_docs.sort(
        key=lambda d: (
            str(d.metadata.get("source", "")),
            int(d.metadata.get("page", 0)),
            int(d.metadata.get("chunk_index", 0)),
        )
    )
    return top_docs, authorized_docs


def build_citations(
    documents: list[Document],
    fallback_filename: str,
) -> tuple[list[int], list[dict[str, object]]]:
    """Collect sorted page numbers and per-file page citations."""
    sources = sorted(
        {
            document.metadata["page"] + 1
            for document in documents
            if isinstance(document.metadata.get("page"), int)
        }
    )

    pages_by_file: dict[str, set[int]] = {}
    for document in documents:
        src_name = str(document.metadata.get("source") or fallback_filename)
        page_idx = document.metadata.get("page")
        if isinstance(page_idx, int):
            pages_by_file.setdefault(src_name, set()).add(page_idx + 1)

    source_citations = [
        {"filename": name, "pages": sorted(pages)}
        for name, pages in pages_by_file.items()
    ]
    return sources, source_citations


def retrieve_node(state: RagState) -> RagState:
    """LangGraph node: retrieve relevant PDF chunks from Supabase pgvector."""
    documents, authorized_docs = retrieve_relevant_documents(
        state["user_id"], state["doc_ids"], state["question"]
    )
    default_name = str(authorized_docs[0]["name"])
    fallback_filename = (
        str(documents[0].metadata.get("source") or default_name)
        if documents
        else default_name
    )
    sources, source_citations = build_citations(documents, fallback_filename)
    return {
        "documents": documents,
        "fallback_filename": fallback_filename,
        "sources": sources,
        "source_citations": source_citations,
    }


def route_after_retrieval(
    state: RagState,
) -> Literal["generate", "fallback"]:
    """Route to answer generation when chunks exist, otherwise fallback."""
    if state.get("documents"):
        return "generate"
    return "fallback"


def generate_node(state: RagState) -> RagState:
    """LangGraph node: generate a grounded answer from retrieved chunks."""
    answer = generate_answer(state["question"], state["documents"])
    return {"answer": answer}


def fallback_node(_: RagState) -> RagState:
    """LangGraph node: return a standard fallback when no chunks matched."""
    return {"answer": NO_ANSWER_TEXT}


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
    doc_ids: list[str],
    question: str,
) -> RagState:
    """Execute the compiled LangGraph RAG workflow for a user question."""
    return rag_graph.invoke(
        {
            "user_id": user_id,
            "doc_ids": doc_ids,
            "question": question,
        }
    )
