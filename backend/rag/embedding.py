"""PDF chunking and Supabase pgvector indexing."""

import logging
import time
import uuid
from dataclasses import dataclass, field

from fastapi import HTTPException
from langchain_core.documents import Document
from langchain_core.embeddings import Embeddings

from .chunking import split_documents
from .extractor import load_pdf
from .monitoring import StageTimer, log_pipeline_event

try:
    from ..llm import (
        EMBEDDING_MODEL,
        LOCAL_EMBEDDING_MODEL,
        get_embedding_provider,
        get_embeddings,
        get_local_embeddings,
        is_quota_or_network_error,
    )
except ImportError:
    from llm import (
        EMBEDDING_MODEL,
        LOCAL_EMBEDDING_MODEL,
        get_embedding_provider,
        get_embeddings,
        get_local_embeddings,
        is_quota_or_network_error,
    )

logger = logging.getLogger(__name__)
EMBEDDING_BATCH_SIZE = 100


class _EmbeddingProviderError(Exception):
    def __init__(self, error: Exception) -> None:
        self.error = error
        super().__init__(str(error))


@dataclass
class PDFSession:
    """Holds lightweight in-memory PDF text metadata; vectors remain in Supabase."""

    pdf_name: str
    page_count: int
    chunk_count: int
    chunks: list[Document] = field(default_factory=list)
    is_cosine: bool = False
    embedding_model_name: str = EMBEDDING_MODEL
    embedding_fn: Embeddings | None = None


pdf_sessions: dict[uuid.UUID, PDFSession] = {}


def _describe_embedding(embedding: Embeddings) -> str:
    return getattr(embedding, "repo_id", None) or getattr(
        embedding, "model", embedding.__class__.__name__
    )


def index_pdf(
    session_id: uuid.UUID,
    pdf_bytes: bytes,
    filename: str,
    user_id: str | None = None,
) -> dict[str, object]:
    """Extract, chunk, embed, and store a PDF under the given session ID."""
    timer = StageTimer()
    t0 = time.perf_counter()
    documents, thumbnail = load_pdf(pdf_bytes, filename)
    timer.record("extract_ms", time.perf_counter() - t0)
    if not documents:
        raise HTTPException(
            status_code=422,
            detail="No readable text found. This PDF may contain scanned images.",
        )
    page_count = len(documents)
    ocr_pages = sum(
        1 for document in documents
        if str(document.metadata.get("extraction_method", "")).startswith("ocr")
    )

    t_chunk = time.perf_counter()
    chunks: list[Document] = []
    for page_document in documents:
        page_chunks = split_documents([page_document])
        for chunk in page_chunks:
            chunk.metadata["chunk_index"] = len(chunks)
            chunks.append(chunk)
        page_document.page_content = ""
    del page_chunks
    del page_document
    del documents
    timer.record("chunk_ms", time.perf_counter() - t_chunk)

    provider = get_embedding_provider()
    active_embedding = get_embeddings()
    active_name = _describe_embedding(active_embedding)

    stage_timings = {"embed_seconds": 0.0, "persist_seconds": 0.0}
    database = None
    if user_id:
        try:
            try:
                from .. import db as database
            except ImportError:
                import db as database
        except ImportError as error:
            raise HTTPException(
                status_code=500,
                detail="Database module could not be loaded for PDF indexing.",
            ) from error

    def embed_and_store(embedding: Embeddings) -> None:
        for start in range(0, len(chunks), EMBEDDING_BATCH_SIZE):
            batch = chunks[start : start + EMBEDDING_BATCH_SIZE]
            t_batch = time.perf_counter()
            try:
                vectors = embedding.embed_documents(
                    [chunk.page_content for chunk in batch]
                )
            except HTTPException:
                raise
            except Exception as error:
                raise _EmbeddingProviderError(error) from error
            finally:
                stage_timings["embed_seconds"] += time.perf_counter() - t_batch

            if len(vectors) != len(batch):
                raise HTTPException(
                    status_code=502,
                    detail="Embedding provider returned a mismatched chunk count.",
                )
            dimension = len(vectors[0]) if vectors else 0
            if dimension not in {384, 3072} or any(
                len(vector) != dimension for vector in vectors
            ):
                raise HTTPException(
                    status_code=502,
                    detail="Embedding provider returned an unsupported vector dimension.",
                )

            if database is not None and user_id:
                batch_chunks = [
                    {
                        "chunk_index": start + idx,
                        "page_number": int(chunk.metadata.get("page", 0)),
                        "chunk_text": chunk.page_content,
                        "embedding": vector,
                    }
                    for idx, (chunk, vector) in enumerate(zip(batch, vectors))
                ]
                t_persist = time.perf_counter()
                try:
                    database.save_document_chunks(
                        doc_id=str(session_id),
                        user_id=user_id,
                        chunks=batch_chunks,
                        embedding_dimension=dimension,
                        replace_existing=start == 0,
                        finalize=start + len(batch) == len(chunks),
                        total_chunks=len(chunks),
                    )
                except HTTPException:
                    raise
                except Exception as error:
                    raise HTTPException(
                        status_code=502,
                        detail=f"Failed to store PDF embeddings in Supabase: {error}",
                    ) from error
                finally:
                    stage_timings["persist_seconds"] += (
                        time.perf_counter() - t_persist
                    )

    try:
        embed_and_store(active_embedding)
    except _EmbeddingProviderError as error:
        if provider != "auto" or not is_quota_or_network_error(error.error):
            raise HTTPException(
                status_code=502,
                detail=f"PDF embedding failed: {error.error}",
            ) from error.error

        logger.warning(
            "Primary embedding (%s) failed for '%s' (%s); falling back to local %s.",
            active_name,
            filename,
            error.error,
            LOCAL_EMBEDDING_MODEL,
        )
        active_embedding = get_local_embeddings()
        active_name = LOCAL_EMBEDDING_MODEL
        try:
            embed_and_store(active_embedding)
        except _EmbeddingProviderError as fallback_error:
            raise HTTPException(
                status_code=502,
                detail=f"Local PDF embedding failed: {fallback_error.error}",
            ) from fallback_error.error

    timer.record("embed_ms", stage_timings["embed_seconds"])
    timer.record("persist_ms", stage_timings["persist_seconds"])

    pdf_sessions[session_id] = PDFSession(
        pdf_name=filename,
        page_count=page_count,
        chunk_count=len(chunks),
        chunks=chunks,
        is_cosine=True,
        embedding_model_name=active_name,
        embedding_fn=active_embedding,
    )
    metrics = timer.to_dict()
    log_pipeline_event(
        "rag_index",
        filename=filename,
        pages=page_count,
        chunks=len(chunks),
        ocr_pages=ocr_pages,
        embedding_model=active_name,
        **metrics,
    )
    return {
        "filename": filename,
        "pages": page_count,
        "chunks": len(chunks),
        "ocr_pages": ocr_pages,
        "thumbnail": thumbnail,
        "embedding_model": active_name,
        "metrics": metrics,
    }


def reindex_session_local(
    session_id: uuid.UUID,
    user_id: str | None = None,
) -> PDFSession | None:
    """Re-index text chunks locally only when explicitly requested and persist vectors in Supabase."""
    session = pdf_sessions.get(session_id)
    if session is None or not user_id:
        return None
    local_emb = get_local_embeddings()
    vectors = local_emb.embed_documents(
        [chunk.page_content for chunk in session.chunks]
    )
    try:
        try:
            from .. import db
        except ImportError:
            import db
        db.save_document_chunks(
            doc_id=str(session_id),
            user_id=user_id,
            chunks=[
                {
                    "chunk_index": idx,
                    "page_number": int(chunk.metadata.get("page", 0)),
                    "chunk_text": chunk.page_content,
                    "embedding": vector,
                }
                for idx, (chunk, vector) in enumerate(zip(session.chunks, vectors))
            ],
            embedding_dimension=384,
        )
    except Exception as error:
        raise HTTPException(
            status_code=502,
            detail=f"Failed to store local embeddings in Supabase: {error}",
        ) from error
    updated = PDFSession(
        pdf_name=session.pdf_name,
        page_count=session.page_count,
        chunk_count=session.chunk_count,
        chunks=session.chunks,
        is_cosine=True,
        embedding_model_name=LOCAL_EMBEDDING_MODEL,
        embedding_fn=local_emb,
    )
    pdf_sessions[session_id] = updated
    logger.info(
        "Re-indexed session '%s' (%s) with local semantic embeddings (%s).",
        session_id,
        session.pdf_name,
        LOCAL_EMBEDDING_MODEL,
    )
    return updated


def has_pdf_session(session_id: uuid.UUID) -> bool:
    """Return True when an indexed vector session is active in memory."""
    return session_id in pdf_sessions


def delete_pdf_session(session_id: uuid.UUID) -> bool:
    """Remove an indexed PDF session if present."""
    return pdf_sessions.pop(session_id, None) is not None
