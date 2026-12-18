"""Hybrid retrieval combining vector similarity, BM25 lexical scoring, RRF, and selective neighbor expansion."""

import logging
import math
import re
import time
import uuid
from collections import Counter
from functools import lru_cache

from fastapi import HTTPException
from langchain_core.documents import Document

from .embedding import PDFSession, pdf_sessions
from .reranker import get_reranker, is_reranker_enabled

try:
    from .. import db
    from ..llm import get_embeddings
except ImportError:
    import db
    from llm import get_embeddings

logger = logging.getLogger(__name__)

MAX_CONTEXT_CHUNKS = 5
MAX_SUMMARY_CHUNKS = 10
MAX_CONTEXT_CHARS = 14000

STOPWORDS = {
    "a", "about", "an", "and", "are", "as", "at", "be", "been", "by", "can",
    "could", "did", "do", "does", "for", "from", "had", "has", "have", "how",
    "i", "in", "is", "it", "its", "me", "my", "of", "on", "or", "please",
    "should", "tell", "that", "the", "their", "them", "there", "these", "they",
    "this", "those", "to", "was", "were", "what", "when", "where", "which",
    "who", "why", "will", "with", "would", "you", "your",
}

SUMMARY_KEYWORDS = {
    "summarize", "summary", "overview", "key points", "main points",
    "highlights", "takeaways", "compare", "comparison", "outline",
    "key findings", "main findings", "table of contents", "all topics",
    "all sections",
}

SUMMARY_PATTERNS = (
    re.compile(r"\bwhat\s+is\s+(?:this|the)\s+(?:pdf|document|file|paper|report)\s+about\b", re.IGNORECASE),
    re.compile(r"\bexplain\s+(?:this|the)\s+(?:pdf|document|file|paper|report|everything)\b", re.IGNORECASE),
    re.compile(r"\blist\s+(?:all|the)\s+(?:key|main)?\s*(?:points|topics|sections|features|findings|requirements|items)\b", re.IGNORECASE),
    re.compile(r"\b(?:main|core|overall)\s+(?:idea|theme|topic|purpose|conclusions?)\b", re.IGNORECASE),
)

_TOKEN_RE = re.compile(r"[a-z0-9]+(?:[._/-][a-z0-9]+)*")


def _normalize_stem(token: str) -> str:
    """Apply lightweight English suffix normalization for lexical recall."""
    if len(token) >= 5 and token.endswith("ies"):
        return token[:-3] + "y"
    if len(token) >= 6 and token.endswith("ing"):
        return token[:-3]
    if len(token) >= 5 and token.endswith("ed"):
        return token[:-2]
    if len(token) >= 4 and token.endswith("es") and not token.endswith(("ss", "us")):
        return token[:-2]
    if len(token) >= 4 and token.endswith("s") and not token.endswith(("ss", "us")):
        return token[:-1]
    return token


@lru_cache(maxsize=2048)
def _tokenize(text: str, include_stems: bool = True) -> list[str]:
    """Extract normalized alphanumeric tokens and compound sub-tokens."""
    tokens: list[str] = []
    for raw in _TOKEN_RE.findall(text.lower()):
        if raw in STOPWORDS:
            continue
        is_numeric = any(ch.isdigit() for ch in raw)
        if len(raw) > 1 or is_numeric:
            tokens.append(raw)
            if include_stems and not is_numeric:
                stem = _normalize_stem(raw)
                if stem != raw and len(stem) > 1:
                    tokens.append(stem)

        parts = re.split(r"[._/-]+", raw)
        if len(parts) > 1:
            for part in parts:
                if part and part not in STOPWORDS and (len(part) > 1 or any(c.isdigit() for c in part)):
                    tokens.append(part)
    return tokens


def _extract_query_terms(question: str) -> list[str]:
    """Return deduplicated non-stopword query terms preserving order."""
    seen: set[str] = set()
    ordered: list[str] = []
    for raw in _TOKEN_RE.findall(question.lower()):
        if raw in STOPWORDS:
            continue
        if len(raw) > 1 or any(ch.isdigit() for ch in raw):
            if raw not in seen:
                seen.add(raw)
                ordered.append(raw)
    return ordered


def _is_broad_summary_query(question: str) -> bool:
    q_lower = question.lower()
    if any(keyword in q_lower for keyword in SUMMARY_KEYWORDS):
        return True
    return any(pattern.search(q_lower) for pattern in SUMMARY_PATTERNS)


def _doc_key(doc: Document, fallback_source: str = "") -> tuple[str, int, str]:
    source = str(doc.metadata.get("source") or fallback_source)
    raw_page = doc.metadata.get("page")
    page = raw_page if isinstance(raw_page, int) else -1
    return (source, page, doc.page_content[:160])


def _exact_match_bonus(
    doc: Document,
    exact_terms: list[str],
    is_multi_session: bool,
    raw_query: str,
) -> float:
    """Reward query term coverage, exact numeric matches, bigrams, and filename mentions."""
    if not exact_terms:
        return 0.0

    text_lower = doc.page_content.lower()
    word_set = set(_TOKEN_RE.findall(text_lower))
    stemmed_word_set = {_normalize_stem(w) for w in word_set}

    bonus = 0.0

    # Reward passages covering a larger fraction of distinct query concepts.
    matched_terms = sum(
        1
        for t in exact_terms
        if t in word_set or _normalize_stem(t) in stemmed_word_set or t in text_lower
    )
    bonus += 0.30 * (matched_terms / len(exact_terms))

    numeric_terms = [t for t in exact_terms if any(ch.isdigit() for ch in t)]
    if numeric_terms:
        num_hits = sum(1 for t in numeric_terms if t in word_set or t in text_lower)
        bonus += 0.25 * (num_hits / len(numeric_terms))

    if len(exact_terms) >= 2:
        bigram_hits = 0
        total_bigrams = len(exact_terms) - 1
        for i in range(total_bigrams):
            bigram = f"{exact_terms[i]} {exact_terms[i + 1]}"
            if bigram in text_lower:
                bigram_hits += 1
        if bigram_hits:
            bonus += 0.20 * (bigram_hits / total_bigrams)

    if len(raw_query) > 6 and raw_query.lower() in text_lower:
        bonus += 0.20

    if is_multi_session:
        source_lower = str(doc.metadata.get("source", "")).lower()
        source_tokens = set(re.findall(r"[a-z0-9]+", source_lower)) - {"pdf"}
        if source_tokens and any(t in source_tokens for t in exact_terms if len(t) >= 3):
            bonus += 0.15

    return bonus


def _compute_bm25_scores(
    all_chunks: list[Document],
    query_tokens: list[str],
) -> dict[tuple[str, int, str], float]:
    """Compute BM25 relevance scores across all active chunks."""
    if not all_chunks or not query_tokens:
        return {}

    unique_q = list(dict.fromkeys(query_tokens))
    doc_tokens_list: list[list[str]] = []
    doc_freqs: Counter[str] = Counter()

    for chunk in all_chunks:
        toks = _tokenize(chunk.page_content, include_stems=True)
        doc_tokens_list.append(toks)
        for tok in set(toks):
            if tok in unique_q:
                doc_freqs[tok] += 1

    num_docs = len(all_chunks)
    avg_dl = sum(len(t) for t in doc_tokens_list) / max(1, num_docs)
    k1 = 1.5
    b = 0.75

    scores: dict[tuple[str, int, str], float] = {}
    for chunk, toks in zip(all_chunks, doc_tokens_list):
        if not toks:
            continue
        tf_counts = Counter(toks)
        dl = len(toks)
        score = 0.0
        for q_tok in unique_q:
            tf = tf_counts.get(q_tok, 0)
            if tf == 0:
                continue
            df = doc_freqs.get(q_tok, 0)
            idf = math.log(((num_docs - df + 0.5) / (df + 0.5)) + 1.0)
            denom = tf + k1 * (1.0 - b + b * (dl / max(1.0, avg_dl)))
            score += idf * ((tf * (k1 + 1.0)) / denom)
        if score > 0.0:
            scores[_doc_key(chunk)] = score
    return scores


def _query_vector_store(
    user_id: str,
    session_ids: list[uuid.UUID],
    query_embedding: list[float],
    limit: int,
) -> dict[str, list[tuple[Document, float]]]:
    """Search pgvector once and group top hits by PDF in Supabase."""
    rows = db.search_document_chunks(
        user_id,
        [str(session_id) for session_id in session_ids],
        query_embedding,
        limit,
    )
    grouped: dict[str, list[tuple[Document, float]]] = {}
    for row in rows:
        pdf_id = str(row["pdf_document_id"])
        doc = Document(
            page_content=str(row["chunk_text"]),
            metadata={
                "source": str(row["pdf_name"]),
                "page": int(row["page_number"]),
                "chunk_index": int(row["chunk_index"]),
            },
        )
        grouped.setdefault(pdf_id, []).append(
            (doc, max(0.0, min(1.0, float(row["similarity"]))))
        )
    return grouped


def _expand_with_neighbors(
    primary_docs: list[Document],
    sessions: list[PDFSession],
    exact_terms: list[str],
    max_chunks: int,
) -> list[Document]:
    """Append high-value adjacent chunks after primary hits while preserving relevance order."""
    chunk_lookup: dict[tuple[str, int], Document] = {}
    for session in sessions:
        for chunk in session.chunks:
            idx = chunk.metadata.get("chunk_index")
            if isinstance(idx, int):
                src = str(chunk.metadata.get("source") or session.pdf_name)
                chunk_lookup[(src, idx)] = chunk

    selected: list[Document] = []
    seen_keys: set[tuple[str, int, str]] = set()
    total_chars = 0

    def try_add(doc: Document) -> bool:
        nonlocal total_chars
        key = _doc_key(doc)
        if key in seen_keys:
            return False
        if len(selected) >= max_chunks:
            return False
        doc_len = len(doc.page_content)
        if selected and (total_chars + doc_len) > MAX_CONTEXT_CHARS:
            return False
        seen_keys.add(key)
        selected.append(doc)
        total_chars += doc_len
        return True

    # Keep primary hits first in strict descending relevance order.
    for doc in primary_docs:
        try_add(doc)

    # Expand only top 2 hits, and only add neighbors that share the same page or >= 2 query terms.
    query_term_set = set(exact_terms)
    for doc in primary_docs[:2]:
        if len(selected) >= max_chunks:
            break
        idx = doc.metadata.get("chunk_index")
        src = str(doc.metadata.get("source") or "")
        parent_page = doc.metadata.get("page")
        if not isinstance(idx, int):
            continue
        for neighbor_idx in (idx - 1, idx + 1):
            if len(selected) >= max_chunks:
                break
            neighbor = chunk_lookup.get((src, neighbor_idx))
            if neighbor is None:
                continue
            same_page = (
                isinstance(parent_page, int)
                and neighbor.metadata.get("page") == parent_page
            )
            if not same_page and query_term_set:
                neighbor_words = set(_TOKEN_RE.findall(neighbor.page_content.lower()))
                overlap_count = sum(1 for t in query_term_set if t in neighbor_words)
                if overlap_count < 2:
                    continue
            try_add(neighbor)

    return selected


def retrieve_relevant_documents(
    user_id: str,
    session_ids: list[uuid.UUID],
    question: str,
    search_query: str | None = None,
) -> tuple[list[Document], list[Document], list[PDFSession]]:
    """Retrieve Supabase pgvector candidates, fuse with BM25 RRF, and expand neighbors."""
    session_pairs = [
        (sid, pdf_sessions[sid]) for sid in session_ids if sid in pdf_sessions
    ]
    if not session_pairs:
        raise HTTPException(
            status_code=409,
            detail="Upload and process a PDF before asking a question.",
        )
    updated_sessions = [session for _, session in session_pairs]

    effective_query = (search_query or question).strip() or question
    combined_query = (
        f"{question} {effective_query}" if effective_query != question else question
    )
    exact_terms = _extract_query_terms(combined_query)
    query_tokens = _tokenize(combined_query, include_stems=True)
    is_summary = _is_broad_summary_query(question) or _is_broad_summary_query(effective_query)
    is_multi_session = len(session_pairs) > 1
    fetch_k = 12 if not is_multi_session else 8

    all_chunks: list[Document] = [
        chunk for _, session in session_pairs for chunk in session.chunks
    ]
    bm25_scores = _compute_bm25_scores(all_chunks, query_tokens)
    max_bm25 = max(bm25_scores.values(), default=0.0)

    bm25_ranked_keys = sorted(
        bm25_scores.keys(), key=lambda k: bm25_scores[k], reverse=True
    )
    bm25_rank_map = {key: idx + 1 for idx, key in enumerate(bm25_ranked_keys)}

    candidates: dict[tuple[str, int, str], dict[str, object]] = {}

    def register_doc(doc: Document, fallback_source: str) -> dict[str, object]:
        key = _doc_key(doc, fallback_source)
        entry = candidates.get(key)
        if entry is None:
            entry = {
                "doc": doc,
                "sem_score": 0.0,
                "vec_rank": None,
            }
            candidates[key] = entry
        return entry

    def ingest_semantic_hits(hits: list[tuple[Document, float]], source_name: str) -> None:
        for rank_idx, (doc, sem_score) in enumerate(hits, start=1):
            entry = register_doc(doc, source_name)
            if sem_score > float(entry["sem_score"]):
                entry["sem_score"] = sem_score
            existing_rank = entry["vec_rank"]
            if existing_rank is None or rank_idx < int(existing_rank):
                entry["vec_rank"] = rank_idx

    embeddings = get_embeddings()
    effective_query_embedding = embeddings.embed_query(effective_query)
    original_query_embedding = (
        embeddings.embed_query(question)
        if effective_query != question
        else effective_query_embedding
    )
    selected_session_ids = [sid for sid, _ in session_pairs]
    effective_hits = _query_vector_store(
        user_id,
        selected_session_ids,
        effective_query_embedding,
        fetch_k,
    )
    original_hits = (
        _query_vector_store(
            user_id,
            selected_session_ids,
            original_query_embedding,
            max(5, fetch_k // 2),
        )
        if effective_query != question
        else {}
    )

    for sid, session in session_pairs:
        sem_hits = effective_hits.get(str(sid), [])
        ingest_semantic_hits(sem_hits, session.pdf_name)
        if effective_query != question:
            orig_hits = original_hits.get(str(sid), [])
            ingest_semantic_hits(orig_hits, session.pdf_name)

    chunk_by_key = {_doc_key(c): c for c in all_chunks}
    for key in bm25_ranked_keys[:12]:
        chunk = chunk_by_key.get(key)
        if chunk is not None:
            register_doc(chunk, str(chunk.metadata.get("source", "")))

    scored_candidates: list[tuple[Document, float, dict[str, float]]] = []
    for key, entry in candidates.items():
        doc = entry["doc"]
        assert isinstance(doc, Document)
        sem_score = float(entry["sem_score"])
        vec_rank = entry["vec_rank"]
        bm25_raw = bm25_scores.get(key, 0.0)
        norm_bm25 = (bm25_raw / max_bm25) if max_bm25 > 0.0 else 0.0
        bm25_rank = bm25_rank_map.get(key)

        rrf = 0.0
        if isinstance(vec_rank, int):
            rrf += 1.0 / (60.0 + vec_rank)
        if isinstance(bm25_rank, int):
            rrf += 1.0 / (60.0 + bm25_rank)

        bonus = _exact_match_bonus(doc, exact_terms, is_multi_session, question)
        combined = (rrf * 30.0) + (0.75 * sem_score) + (0.55 * norm_bm25) + bonus
        scored_candidates.append(
            (
                doc,
                combined,
                {
                    "sem": round(sem_score, 4),
                    "bm25": round(norm_bm25, 4),
                    "rrf": round(rrf * 30.0, 4),
                    "bonus": round(bonus, 4),
                },
            )
        )

    scored_candidates.sort(key=lambda item: item[1], reverse=True)

    # Lightweight Cross-Encoder reranking on top hybrid candidates (preserving hybrid score).
    if not is_summary and is_reranker_enabled() and len(scored_candidates) > 1:
        rerank_pool_size = min(10, len(scored_candidates))
        rerank_pool = scored_candidates[:rerank_pool_size]
        max_hybrid = max((item[1] for item in rerank_pool), default=1.0) or 1.0
        try:
            t_rerank = time.perf_counter()
            rerank_probs = get_reranker().score_pairs(
                effective_query, [item[0] for item in rerank_pool]
            )
            rerank_ms = (time.perf_counter() - t_rerank) * 1000.0
            reranked_pool: list[tuple[Document, float, dict[str, float]]] = []
            for (doc, hybrid_score, parts), prob in zip(rerank_pool, rerank_probs):
                norm_hybrid = hybrid_score / max_hybrid
                blended = (0.55 * prob) + (0.45 * norm_hybrid) + (0.20 * parts["bonus"])
                updated_parts = {**parts, "rerank": round(prob, 4)}
                reranked_pool.append((doc, blended, updated_parts))
            reranked_pool.sort(key=lambda item: item[1], reverse=True)
            scored_candidates = reranked_pool + scored_candidates[rerank_pool_size:]
            logger.info("Cross-Encoder reranked %d candidates in %.1f ms", rerank_pool_size, rerank_ms)
        except Exception as exc:
            logger.warning("Cross-Encoder reranker skipped due to error: %s", exc)

    for rank_idx, (doc, score, parts) in enumerate(scored_candidates[:6], start=1):
        raw_page = doc.metadata.get("page")
        page_disp = raw_page + 1 if isinstance(raw_page, int) else "?"
        logger.info(
            "Retrieval rank=%d source=%s page=%s chunk=%s combined=%.4f (sem=%.4f bm25=%.4f rrf=%.4f bonus=%.4f rerank=%.4f)",
            rank_idx,
            doc.metadata.get("source", "?"),
            page_disp,
            doc.metadata.get("chunk_index", "?"),
            score,
            parts["sem"],
            parts["bm25"],
            parts["rrf"],
            parts["bonus"],
            parts.get("rerank", 0.0),
        )

    summary_samples: list[Document] = []
    if is_summary:
        for _, session in session_pairs:
            if not session.chunks:
                continue
            total = len(session.chunks)
            sample_indices = sorted({
                0,
                total // 4,
                total // 2,
                (3 * total) // 4,
                total - 1,
            })
            for idx in sample_indices:
                summary_samples.append(session.chunks[idx])

    if is_summary:
        primary_limit = 8
        primary_docs = [doc for doc, _, _ in scored_candidates[:primary_limit]]
        max_chunks = MAX_SUMMARY_CHUNKS
        selected_docs: list[Document] = []
        seen_keys: set[tuple[str, int, str]] = set()
        total_chars = 0
        # Keep top scored chunks first, then add spaced summary samples within budget.
        for doc in primary_docs + summary_samples:
            key = _doc_key(doc)
            if key in seen_keys or len(selected_docs) >= max_chunks:
                continue
            if selected_docs and (total_chars + len(doc.page_content)) > MAX_CONTEXT_CHARS:
                continue
            seen_keys.add(key)
            selected_docs.append(doc)
            total_chars += len(doc.page_content)
    else:
        primary_limit = 5 if is_multi_session else 4
        top_score = scored_candidates[0][1] if scored_candidates else 0.0
        primary_docs: list[Document] = []
        for rank_idx, (doc, score, _) in enumerate(scored_candidates[:primary_limit]):
            # Always keep top 2; gate tail ranks by score ratio to avoid padding weak pages.
            if rank_idx >= 2 and top_score > 0.0 and score < (top_score * 0.42):
                continue
            primary_docs.append(doc)

        max_chunks = MAX_CONTEXT_CHUNKS
        selected_docs = _expand_with_neighbors(
            primary_docs, updated_sessions, exact_terms, max_chunks
        )

    # Preserve relevance-descending order (never re-sort by reading order).
    return selected_docs, primary_docs, updated_sessions
