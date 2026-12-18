"""PostgreSQL persistence helpers for uploaded PDF metadata and binary files."""

from __future__ import annotations

import time

import psycopg

from .connection import get_connection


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
        conn.commit()


def query_user_documents(
    conn: psycopg.Connection, user_id: str
) -> list[dict[str, object]]:
    """Query document metadata and thumbnails for user_id on an open connection."""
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
        return query_user_documents(conn, user_id)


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
    """Fetch owned PDF records (with file_bytes) for RAG session authorization."""
    if not doc_ids:
        return []
    with get_connection() as conn:
        rows = conn.execute(
            """
            SELECT id, name, file_bytes
            FROM pdf_documents
            WHERE user_id = %s AND id = ANY(%s)
            """,
            (user_id, doc_ids),
        ).fetchall()
    return [
        {
            "id": row["id"],
            "name": row["name"],
            "file_bytes": bytes(row["file_bytes"]) if row["file_bytes"] is not None else None,
        }
        for row in rows
    ]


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
    """Delete a PDF owned by user_id from Supabase."""
    with get_connection() as conn:
        cur = conn.execute(
            "DELETE FROM pdf_documents WHERE id = %s AND user_id = %s",
            (doc_id, user_id),
        )
        conn.commit()
        return cur.rowcount > 0


def clear_user_documents(user_id: str) -> list[str]:
    """Delete all PDFs for user_id and return removed IDs."""
    with get_connection() as conn:
        rows = conn.execute(
            "DELETE FROM pdf_documents WHERE user_id = %s RETURNING id",
            (user_id,),
        ).fetchall()
        conn.commit()
        return [row["id"] for row in rows]


def _format_vector(values: list[float]) -> str:
    return "[" + ",".join(f"{float(value):.8g}" for value in values) + "]"


def _document_chunk_columns(conn: psycopg.Connection) -> set[str]:
    rows = conn.execute(
        """
        SELECT column_name
        FROM information_schema.columns
        WHERE table_name = 'document_chunks'
        """
    ).fetchall()
    return {str(row["column_name"]) for row in rows}


def save_document_chunks(
    *,
    doc_id: str,
    user_id: str,
    chunks: list[dict[str, object]],
    embedding_dimension: int,
    replace_existing: bool = True,
    finalize: bool = True,
    total_chunks: int | None = None,
) -> None:
    """Persist a batch of PDF chunks, optionally replacing or finalizing the index."""
    if embedding_dimension not in {384, 3072}:
        raise ValueError(f"Unsupported embedding dimension: {embedding_dimension}")

    with get_connection() as conn:
        columns = _document_chunk_columns(conn)
        if replace_existing:
            conn.execute(
                "DELETE FROM document_chunks WHERE pdf_document_id = %s AND user_id = %s",
                (doc_id, user_id),
            )
        if embedding_dimension == 3072 and "embedding" in columns:
            embedding_columns = ["embedding"]
        else:
            embedding_columns = [
                "embedding_3072" if embedding_dimension == 3072 else "embedding_384"
            ]
        insert_columns = [
            "id",
            "pdf_document_id",
            "user_id",
            "chunk_index",
            "page_number",
            "chunk_text",
            *embedding_columns,
            "created_at",
        ]
        placeholders = [
            "%s",
            "%s",
            "%s",
            "%s",
            "%s",
            "%s",
            *["%s::vector" for _ in embedding_columns],
            "%s",
        ]
        insert_sql = (
            f"INSERT INTO document_chunks ({', '.join(insert_columns)}) "
            f"VALUES ({', '.join(placeholders)})"
        )
        rows_to_insert: list[tuple[object, ...]] = []
        created_at = time.time() * 1000.0
        for chunk in chunks:
            vector = chunk["embedding"]
            if not isinstance(vector, list) or len(vector) != embedding_dimension:
                raise ValueError(
                    f"Expected {embedding_dimension}-dimensional embedding."
                )
            formatted = _format_vector(vector)
            rows_to_insert.append(
                (
                    f"{doc_id}:{int(chunk['chunk_index'])}",
                    doc_id,
                    user_id,
                    int(chunk["chunk_index"]),
                    int(chunk["page_number"]),
                    str(chunk["chunk_text"]),
                    *[formatted for _ in embedding_columns],
                    created_at,
                )
            )
        if rows_to_insert:
            with conn.cursor() as cursor:
                cursor.executemany(insert_sql, rows_to_insert)
        if finalize:
            conn.execute(
                "UPDATE pdf_documents SET chunk_count = %s WHERE id = %s AND user_id = %s",
                (total_chunks if total_chunks is not None else len(chunks), doc_id, user_id),
            )
        conn.commit()


def list_document_chunks(
    user_id: str, doc_ids: list[str]
) -> list[dict[str, object]]:
    """Load all stored text chunks for authorized PDFs."""
    if not doc_ids:
        return []
    with get_connection() as conn:
        rows = conn.execute(
            """
            SELECT c.pdf_document_id, d.name AS pdf_name, c.chunk_index,
                   c.page_number, c.chunk_text
            FROM document_chunks c
            JOIN pdf_documents d ON d.id = c.pdf_document_id
            WHERE c.user_id = %s
              AND c.pdf_document_id = ANY(%s)
            ORDER BY c.pdf_document_id, c.chunk_index
            """,
            (user_id, doc_ids),
        ).fetchall()
    return [dict(row) for row in rows]


def search_document_chunks(
    user_id: str,
    doc_ids: list[str],
    query_embedding: list[float],
    limit: int,
) -> list[dict[str, object]]:
    """Search pgvector chunks with cosine distance for the embedding dimension."""
    if not doc_ids:
        return []
    dimension = len(query_embedding)
    if dimension not in {384, 3072}:
        raise ValueError(f"Unsupported embedding dimension: {dimension}")
    embedding_column = "embedding_3072" if dimension == 3072 else "embedding_384"
    formatted = _format_vector(query_embedding)
    with get_connection() as conn:
        columns = _document_chunk_columns(conn)
        if dimension == 3072 and "embedding" in columns:
            embedding_column = "embedding"
        else:
            embedding_column = "embedding_3072" if dimension == 3072 else "embedding_384"
        distance_expr = (
            f"c.{embedding_column}::halfvec(3072)"
            if dimension == 3072
            else f"c.{embedding_column}"
        )
        query_vector_cast = (
            "%s::halfvec(3072)" if dimension == 3072 else "%s::vector"
        )
        query_limit = limit * len(doc_ids)
        rows = conn.execute(
            f"""
            SELECT c.pdf_document_id, d.name AS pdf_name, c.chunk_index,
                   c.page_number, c.chunk_text,
                   GREATEST(0.0, 1.0 - ({distance_expr} <=> {query_vector_cast})) AS similarity
            FROM document_chunks c
            JOIN pdf_documents d ON d.id = c.pdf_document_id
            WHERE c.user_id = %s
              AND c.pdf_document_id = ANY(%s)
              AND c.{embedding_column} IS NOT NULL
            ORDER BY {distance_expr} <=> {query_vector_cast}
            LIMIT %s
            """,
            (formatted, user_id, doc_ids, formatted, query_limit),
        ).fetchall()
    return [dict(row) for row in rows]

