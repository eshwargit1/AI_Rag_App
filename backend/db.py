"""Supabase PostgreSQL + pgvector schema, queries, and cascading cleanup helpers."""

from __future__ import annotations

import json
import os
import threading
import time
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator
from urllib.parse import quote, unquote

import psycopg
from dotenv import load_dotenv
from fastapi import HTTPException
from psycopg.rows import dict_row

BACKEND_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = BACKEND_DIR.parent

load_dotenv(BACKEND_DIR / ".env")
load_dotenv(PROJECT_ROOT / ".env")

EMBEDDING_DIMENSION = 3072

_INIT_LOCK = threading.Lock()
_INITIALIZED = False


def normalize_database_url(raw_url: str) -> str:
    """Safely encode passwords with '@' and ensure SSL for Supabase Postgres."""
    url = raw_url.strip()
    if "://" in url:
        scheme, rest = url.split("://", 1)
        if "@" in rest:
            credentials, host_and_path = rest.rsplit("@", 1)
            if ":" in credentials:
                user, password = credentials.split(":", 1)
                encoded_pw = quote(unquote(password), safe="")
                url = f"{scheme}://{user}:{encoded_pw}@{host_and_path}"
    if "sslmode=" not in url:
        separator = "&" if "?" in url else "?"
        url = f"{url}{separator}sslmode=require"
    return url


def get_database_url() -> str:
    raw = os.getenv("DATABASE_URL", "").strip()
    if not raw:
        raise HTTPException(
            status_code=503,
            detail="Database connection not configured. Set DATABASE_URL in backend/.env.",
        )
    return normalize_database_url(raw)


def _create_connection() -> psycopg.Connection:
    try:
        return psycopg.connect(
            get_database_url(),
            row_factory=dict_row,
            connect_timeout=10,
        )
    except HTTPException:
        raise
    except Exception as error:
        raise HTTPException(
            status_code=503,
            detail=f"Unable to connect to Supabase PostgreSQL: {error}",
        ) from error


def format_pgvector(values: list[float]) -> str:
    """Validate and format a float vector for PostgreSQL vector/halfvec casts."""
    if len(values) != EMBEDDING_DIMENSION:
        raise ValueError(
            f"Expected {EMBEDDING_DIMENSION}-dimensional embedding, got {len(values)}."
        )
    return "[" + ",".join(f"{float(v):.8g}" for v in values) + "]"


def init_db() -> None:
    """Enable pgvector and create tables and indexes in Supabase PostgreSQL."""
    global _INITIALIZED
    if _INITIALIZED:
        return
    with _INIT_LOCK:
        if _INITIALIZED:
            return
        try:
            with _create_connection() as conn:
                conn.execute("CREATE EXTENSION IF NOT EXISTS vector")
                conn.execute(
                    """
                    CREATE TABLE IF NOT EXISTS users (
                        id TEXT PRIMARY KEY,
                        name TEXT NOT NULL,
                        email TEXT NOT NULL UNIQUE,
                        password_hash TEXT NOT NULL,
                        salt TEXT NOT NULL,
                        created_at DOUBLE PRECISION NOT NULL
                    )
                    """
                )
                conn.execute(
                    """
                    CREATE TABLE IF NOT EXISTS conversations (
                        id TEXT PRIMARY KEY,
                        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                        title TEXT NOT NULL,
                        created_at DOUBLE PRECISION NOT NULL,
                        updated_at DOUBLE PRECISION NOT NULL
                    )
                    """
                )
                conn.execute(
                    """
                    CREATE INDEX IF NOT EXISTS idx_conversations_user_updated
                    ON conversations(user_id, updated_at DESC)
                    """
                )
                conn.execute(
                    """
                    CREATE TABLE IF NOT EXISTS chat_messages (
                        id TEXT PRIMARY KEY,
                        conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
                        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                        role TEXT NOT NULL,
                        content TEXT NOT NULL,
                        sources JSONB NOT NULL DEFAULT '[]'::jsonb,
                        source_citations JSONB NOT NULL DEFAULT '[]'::jsonb,
                        is_error BOOLEAN NOT NULL DEFAULT FALSE,
                        created_at DOUBLE PRECISION NOT NULL,
                        seq INTEGER NOT NULL
                    )
                    """
                )
                conn.execute(
                    """
                    CREATE INDEX IF NOT EXISTS idx_messages_conv_seq
                    ON chat_messages(conversation_id, seq ASC)
                    """
                )
                conn.execute(
                    """
                    CREATE TABLE IF NOT EXISTS pdf_documents (
                        id TEXT PRIMARY KEY,
                        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                        conversation_id TEXT,
                        name TEXT NOT NULL,
                        size_bytes INTEGER NOT NULL,
                        page_count INTEGER,
                        chunk_count INTEGER,
                        access_scope TEXT NOT NULL,
                        status TEXT NOT NULL,
                        error TEXT,
                        thumbnail TEXT,
                        file_bytes BYTEA,
                        created_at DOUBLE PRECISION NOT NULL
                    )
                    """
                )
                conn.execute(
                    """
                    CREATE INDEX IF NOT EXISTS idx_pdf_documents_user
                    ON pdf_documents(user_id, created_at ASC)
                    """
                )
                conn.execute(
                    f"""
                    CREATE TABLE IF NOT EXISTS document_chunks (
                        id TEXT PRIMARY KEY,
                        pdf_document_id TEXT NOT NULL REFERENCES pdf_documents(id) ON DELETE CASCADE,
                        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                        chunk_index INTEGER NOT NULL,
                        page_number INTEGER NOT NULL DEFAULT 0,
                        chunk_text TEXT NOT NULL,
                        embedding vector({EMBEDDING_DIMENSION}) NOT NULL,
                        created_at DOUBLE PRECISION NOT NULL,
                        UNIQUE (pdf_document_id, chunk_index)
                    )
                    """
                )
                conn.execute(
                    """
                    CREATE INDEX IF NOT EXISTS idx_document_chunks_user_doc_idx
                    ON document_chunks (user_id, pdf_document_id, chunk_index ASC)
                    """
                )
                conn.execute(
                    """
                    CREATE INDEX IF NOT EXISTS idx_document_chunks_pdf_doc_id
                    ON document_chunks (pdf_document_id)
                    """
                )
                conn.execute(
                    f"""
                    CREATE INDEX IF NOT EXISTS idx_document_chunks_embedding_hnsw
                    ON document_chunks
                    USING hnsw ((embedding::halfvec({EMBEDDING_DIMENSION})) halfvec_cosine_ops)
                    """
                )
                conn.commit()
        except HTTPException:
            raise
        except Exception as error:
            raise HTTPException(
                status_code=503,
                detail=f"Database schema initialization failed: {error}",
            ) from error
        _INITIALIZED = True


@contextmanager
def get_connection() -> Iterator[psycopg.Connection]:
    """Yield an initialized Supabase PostgreSQL connection."""
    init_db()
    with _create_connection() as conn:
        yield conn


def _upsert_document_row(
    conn: psycopg.Connection,
    *,
    doc_id: str,
    user_id: str,
    conversation_id: str | None,
    name: str,
    size_bytes: int,
    page_count: int | None,
    chunk_count: int | None,
    access_scope: str,
    status: str,
    error: str | None,
    thumbnail: str | None,
    file_bytes: bytes | None,
    now: float,
) -> None:
    conn.execute(
        """
        INSERT INTO pdf_documents (
            id, user_id, conversation_id, name, size_bytes,
            page_count, chunk_count, access_scope, status,
            error, thumbnail, file_bytes, created_at
        )
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        ON CONFLICT (id) DO UPDATE SET
            conversation_id = EXCLUDED.conversation_id,
            name = EXCLUDED.name,
            size_bytes = EXCLUDED.size_bytes,
            page_count = EXCLUDED.page_count,
            chunk_count = EXCLUDED.chunk_count,
            access_scope = EXCLUDED.access_scope,
            status = EXCLUDED.status,
            error = EXCLUDED.error,
            thumbnail = COALESCE(EXCLUDED.thumbnail, pdf_documents.thumbnail),
            file_bytes = COALESCE(EXCLUDED.file_bytes, pdf_documents.file_bytes)
        """,
        (
            doc_id,
            user_id,
            conversation_id,
            name,
            size_bytes,
            page_count,
            chunk_count,
            access_scope,
            status,
            error,
            thumbnail,
            psycopg.Binary(file_bytes) if file_bytes is not None else None,
            now,
        ),
    )


def _insert_document_chunks(
    conn: psycopg.Connection,
    *,
    doc_id: str,
    user_id: str,
    chunks: list[dict[str, object]],
    now: float,
) -> None:
    conn.execute(
        "DELETE FROM document_chunks WHERE pdf_document_id = %s AND user_id = %s",
        (doc_id, user_id),
    )
    rows = [
        (
            f"{doc_id}:{int(chunk['chunk_index'])}",
            doc_id,
            user_id,
            int(chunk["chunk_index"]),
            int(chunk["page_number"]),
            str(chunk["chunk_text"]),
            format_pgvector(chunk["embedding"]),
            now,
        )
        for chunk in chunks
    ]
    if rows:
        with conn.cursor() as cur:
            cur.executemany(
                """
                INSERT INTO document_chunks (
                    id, pdf_document_id, user_id, chunk_index,
                    page_number, chunk_text, embedding, created_at
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s::vector, %s)
                """,
                rows,
            )


def save_user_document(
    *,
    doc_id: str,
    user_id: str,
    conversation_id: str | None,
    name: str,
    size_bytes: int,
    page_count: int | None,
    chunk_count: int | None,
    access_scope: str,
    status: str,
    error: str | None,
    thumbnail: str | None,
    file_bytes: bytes | None,
) -> None:
    """Persist an uploaded PDF file and its metadata to Supabase."""
    now = time.time() * 1000.0
    with get_connection() as conn:
        _upsert_document_row(
            conn,
            doc_id=doc_id,
            user_id=user_id,
            conversation_id=conversation_id,
            name=name,
            size_bytes=size_bytes,
            page_count=page_count,
            chunk_count=chunk_count,
            access_scope=access_scope,
            status=status,
            error=error,
            thumbnail=thumbnail,
            file_bytes=file_bytes,
            now=now,
        )
        conn.commit()


def save_user_document_with_chunks(
    *,
    doc_id: str,
    user_id: str,
    conversation_id: str | None,
    name: str,
    size_bytes: int,
    page_count: int | None,
    chunk_count: int | None,
    access_scope: str,
    status: str,
    error: str | None,
    thumbnail: str | None,
    file_bytes: bytes | None,
    chunks: list[dict[str, object]],
) -> None:
    """Atomically store a PDF and all embedded chunks in Supabase PostgreSQL."""
    now = time.time() * 1000.0
    with get_connection() as conn:
        try:
            _upsert_document_row(
                conn,
                doc_id=doc_id,
                user_id=user_id,
                conversation_id=conversation_id,
                name=name,
                size_bytes=size_bytes,
                page_count=page_count,
                chunk_count=chunk_count,
                access_scope=access_scope,
                status=status,
                error=error,
                thumbnail=thumbnail,
                file_bytes=file_bytes,
                now=now,
            )
            _insert_document_chunks(
                conn,
                doc_id=doc_id,
                user_id=user_id,
                chunks=chunks,
                now=now,
            )
            conn.commit()
        except Exception:
            conn.rollback()
            raise


def save_chunks_for_existing_document(
    *,
    doc_id: str,
    user_id: str,
    page_count: int,
    chunk_count: int,
    thumbnail: str | None,
    chunks: list[dict[str, object]],
) -> None:
    """Backfill chunks for an existing pdf_documents row in a single transaction."""
    now = time.time() * 1000.0
    with get_connection() as conn:
        try:
            conn.execute(
                """
                UPDATE pdf_documents
                SET page_count = %s,
                    chunk_count = %s,
                    status = 'ready',
                    error = NULL,
                    thumbnail = COALESCE(thumbnail, %s)
                WHERE id = %s AND user_id = %s
                """,
                (page_count, chunk_count, thumbnail, doc_id, user_id),
            )
            _insert_document_chunks(
                conn,
                doc_id=doc_id,
                user_id=user_id,
                chunks=chunks,
                now=now,
            )
            conn.commit()
        except Exception:
            conn.rollback()
            raise


def list_documents_missing_chunks() -> list[dict[str, object]]:
    """Return existing PDF rows that have file_bytes but zero rows in document_chunks."""
    with get_connection() as conn:
        rows = conn.execute(
            """
            SELECT p.id, p.user_id, p.name, p.file_bytes
            FROM pdf_documents p
            WHERE p.file_bytes IS NOT NULL
              AND NOT EXISTS (
                  SELECT 1 FROM document_chunks dc
                  WHERE dc.pdf_document_id = p.id
              )
            ORDER BY p.created_at ASC
            """
        ).fetchall()
    return [
        {
            "id": row["id"],
            "user_id": row["user_id"],
            "name": row["name"],
            "file_bytes": bytes(row["file_bytes"]),
        }
        for row in rows
    ]


def search_document_chunks(
    user_id: str,
    doc_ids: list[str],
    query_embedding: list[float],
    limit: int,
) -> list[dict[str, object]]:
    """Perform pgvector cosine similarity search strictly scoped to user_id and doc_ids."""
    if not doc_ids or limit <= 0:
        return []
    vec_literal = format_pgvector(query_embedding)
    with get_connection() as conn:
        rows = conn.execute(
            f"""
            SELECT dc.pdf_document_id,
                   p.name AS pdf_name,
                   dc.chunk_index,
                   dc.page_number,
                   dc.chunk_text,
                   GREATEST(
                       0.0,
                       1.0 - (dc.embedding::halfvec({EMBEDDING_DIMENSION}) <=> %s::halfvec({EMBEDDING_DIMENSION}))
                   ) AS similarity
            FROM document_chunks dc
            INNER JOIN pdf_documents p
                ON p.id = dc.pdf_document_id AND p.user_id = dc.user_id
            WHERE dc.user_id = %s
              AND dc.pdf_document_id = ANY(%s)
            ORDER BY dc.embedding::halfvec({EMBEDDING_DIMENSION}) <=> %s::halfvec({EMBEDDING_DIMENSION}) ASC
            LIMIT %s
            """,
            (vec_literal, user_id, doc_ids, vec_literal, int(limit)),
        ).fetchall()
    return [dict(row) for row in rows]


def list_document_chunks(
    user_id: str, doc_ids: list[str]
) -> list[dict[str, object]]:
    """Fetch stored chunk text and page metadata for lexical/summary reranking."""
    if not doc_ids:
        return []
    with get_connection() as conn:
        rows = conn.execute(
            """
            SELECT dc.pdf_document_id,
                   p.name AS pdf_name,
                   dc.chunk_index,
                   dc.page_number,
                   dc.chunk_text
            FROM document_chunks dc
            INNER JOIN pdf_documents p
                ON p.id = dc.pdf_document_id AND p.user_id = dc.user_id
            WHERE dc.user_id = %s
              AND dc.pdf_document_id = ANY(%s)
            ORDER BY dc.pdf_document_id ASC, dc.chunk_index ASC
            """,
            (user_id, doc_ids),
        ).fetchall()
    return [dict(row) for row in rows]


def _query_user_documents(
    conn: psycopg.Connection, user_id: str
) -> list[dict[str, object]]:
    rows = conn.execute(
        """
        SELECT id, conversation_id, name, size_bytes, page_count,
               chunk_count, access_scope, status, error, thumbnail,
               (file_bytes IS NOT NULL) AS has_file, created_at
        FROM pdf_documents
        WHERE user_id = %s
        ORDER BY created_at ASC
        """,
        (user_id,),
    ).fetchall()

    return [
        {
            "id": row["id"],
            "name": row["name"],
            "size": row["size_bytes"],
            "pages": row["page_count"],
            "chunks": row["chunk_count"],
            "accessScope": row["access_scope"],
            "conversationId": row["conversation_id"],
            "status": row["status"],
            "error": row["error"],
            "thumbnail": row["thumbnail"],
            "hasFile": bool(row["has_file"]),
            "createdAt": int(row["created_at"]),
        }
        for row in rows
    ]


def list_user_documents(user_id: str) -> list[dict[str, object]]:
    """Return document metadata and thumbnails (excluding raw PDF binary)."""
    with get_connection() as conn:
        return _query_user_documents(conn, user_id)


def get_user_document_file(
    user_id: str, doc_id: str
) -> dict[str, object] | None:
    """Fetch stored PDF binary bytes owned by user_id."""
    with get_connection() as conn:
        row = conn.execute(
            """
            SELECT id, name, file_bytes
            FROM pdf_documents
            WHERE id = %s AND user_id = %s
            """,
            (doc_id, user_id),
        ).fetchone()
    if row is None or row["file_bytes"] is None:
        return None
    return {"id": row["id"], "name": row["name"], "file_bytes": bytes(row["file_bytes"])}


def get_authorized_documents(
    user_id: str, doc_ids: list[str]
) -> list[dict[str, object]]:
    """Fetch owned PDF records verified against user_id."""
    if not doc_ids:
        return []
    with get_connection() as conn:
        rows = conn.execute(
            """
            SELECT id, name, page_count, chunk_count
            FROM pdf_documents
            WHERE user_id = %s AND id = ANY(%s)
            """,
            (user_id, doc_ids),
        ).fetchall()
    return [dict(row) for row in rows]


def update_document_scope(
    user_id: str,
    doc_id: str,
    access_scope: str,
    conversation_id: str | None,
) -> bool:
    """Update a PDF's access scope and owning conversation in Supabase."""
    with get_connection() as conn:
        cur = conn.execute(
            """
            UPDATE pdf_documents
            SET access_scope = %s, conversation_id = %s
            WHERE id = %s AND user_id = %s
            """,
            (access_scope, conversation_id, doc_id, user_id),
        )
        conn.commit()
        return cur.rowcount > 0


def delete_user_document(user_id: str, doc_id: str) -> bool:
    """Atomically delete an owned PDF record and cascade-delete all document_chunks."""
    with get_connection() as conn:
        try:
            row = conn.execute(
                """
                DELETE FROM pdf_documents
                WHERE id = %s AND user_id = %s
                RETURNING id
                """,
                (doc_id, user_id),
            ).fetchone()
            conn.commit()
            return row is not None
        except Exception as error:
            conn.rollback()
            raise HTTPException(
                status_code=503,
                detail=f"Failed to delete PDF and chunks from database: {error}",
            ) from error


def clear_user_documents(user_id: str) -> list[str]:
    """Atomically delete all PDFs for user_id and cascade-delete their chunks."""
    with get_connection() as conn:
        try:
            rows = conn.execute(
                "DELETE FROM pdf_documents WHERE user_id = %s RETURNING id",
                (user_id,),
            ).fetchall()
            conn.commit()
            return [row["id"] for row in rows]
        except Exception as error:
            conn.rollback()
            raise HTTPException(
                status_code=503,
                detail=f"Failed to clear PDFs from database: {error}",
            ) from error


def _query_user_conversations(
    conn: psycopg.Connection, user_id: str
) -> list[dict[str, object]]:
    conv_rows = conn.execute(
        """
        SELECT id, title, created_at, updated_at
        FROM conversations
        WHERE user_id = %s
        ORDER BY updated_at DESC
        """,
        (user_id,),
    ).fetchall()

    msg_rows = conn.execute(
        """
        SELECT id, conversation_id, role, content, sources,
               source_citations, is_error, created_at
        FROM chat_messages
        WHERE user_id = %s
        ORDER BY seq ASC, created_at ASC
        """,
        (user_id,),
    ).fetchall()

    messages_by_conv: dict[str, list[dict[str, object]]] = {}
    for msg in msg_rows:
        messages_by_conv.setdefault(msg["conversation_id"], []).append(
            {
                "id": msg["id"],
                "role": msg["role"],
                "content": msg["content"],
                "sources": msg["sources"] or [],
                "citations": msg["source_citations"] or [],
                "isError": bool(msg["is_error"]),
                "createdAt": int(msg["created_at"]),
            }
        )

    return [
        {
            "id": conv["id"],
            "title": conv["title"],
            "createdAt": int(conv["created_at"]),
            "updatedAt": int(conv["updated_at"]),
            "messages": messages_by_conv[conv["id"]],
        }
        for conv in conv_rows
        if messages_by_conv.get(conv["id"])
    ]


def list_user_conversations(user_id: str) -> list[dict[str, object]]:
    """Fetch all saved conversations and ordered messages for user_id."""
    with get_connection() as conn:
        return _query_user_conversations(conn, user_id)


def get_user_workspace(user_id: str) -> dict[str, list[dict[str, object]]]:
    """Fetch documents and conversations in one single Supabase DB connection."""
    with get_connection() as conn:
        return {
            "documents": _query_user_documents(conn, user_id),
            "conversations": _query_user_conversations(conn, user_id),
        }


def sync_user_conversation(
    *,
    user_id: str,
    conv_id: str,
    title: str,
    created_at: float,
    updated_at: float,
    messages: list[dict[str, object]],
) -> None:
    """Upsert a conversation and its full ordered message list in Supabase."""
    with get_connection() as conn:
        existing = conn.execute(
            "SELECT user_id FROM conversations WHERE id = %s",
            (conv_id,),
        ).fetchone()
        if existing is not None and existing["user_id"] != user_id:
            raise HTTPException(
                status_code=403,
                detail="You do not have access to modify this conversation.",
            )

        if not messages:
            conn.execute(
                "DELETE FROM conversations WHERE id = %s AND user_id = %s",
                (conv_id, user_id),
            )
            conn.commit()
            return

        conn.execute(
            """
            INSERT INTO conversations (id, user_id, title, created_at, updated_at)
            VALUES (%s, %s, %s, %s, %s)
            ON CONFLICT (id) DO UPDATE SET
                title = EXCLUDED.title,
                updated_at = EXCLUDED.updated_at
            """,
            (conv_id, user_id, title, created_at, updated_at),
        )

        conn.execute(
            "DELETE FROM chat_messages WHERE conversation_id = %s AND user_id = %s",
            (conv_id, user_id),
        )

        for idx, msg in enumerate(messages):
            conn.execute(
                """
                INSERT INTO chat_messages (
                    id, conversation_id, user_id, role, content,
                    sources, source_citations, is_error, created_at, seq
                )
                VALUES (%s, %s, %s, %s, %s, %s::jsonb, %s::jsonb, %s, %s, %s)
                """,
                (
                    str(msg["id"]),
                    conv_id,
                    user_id,
                    str(msg["role"]),
                    str(msg["content"]),
                    json.dumps(msg.get("sources") or []),
                    json.dumps(msg.get("citations") or []),
                    bool(msg.get("isError", False)),
                    float(msg.get("createdAt") or updated_at),
                    idx,
                ),
            )
        conn.commit()


def delete_user_conversation(user_id: str, conv_id: str) -> list[str]:
    """Delete a conversation, its messages, and private PDFs (cascading chunks)."""
    with get_connection() as conn:
        try:
            pdf_rows = conn.execute(
                """
                DELETE FROM pdf_documents
                WHERE user_id = %s AND access_scope = 'conversation' AND conversation_id = %s
                RETURNING id
                """,
                (user_id, conv_id),
            ).fetchall()
            conn.execute(
                "DELETE FROM conversations WHERE id = %s AND user_id = %s",
                (conv_id, user_id),
            )
            conn.commit()
            return [row["id"] for row in pdf_rows]
        except Exception as error:
            conn.rollback()
            raise HTTPException(
                status_code=503,
                detail=f"Failed to delete conversation from database: {error}",
            ) from error
