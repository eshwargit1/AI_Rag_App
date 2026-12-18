"""Supabase PostgreSQL connection factory, URL normalization, and schema initialization."""

from __future__ import annotations

import os
import threading
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator
from urllib.parse import quote, unquote

import psycopg
from dotenv import load_dotenv
from fastapi import HTTPException
from psycopg.rows import dict_row

BACKEND_DIR = Path(__file__).resolve().parent.parent
PROJECT_ROOT = BACKEND_DIR.parent

load_dotenv(BACKEND_DIR / ".env")
load_dotenv(PROJECT_ROOT / ".env")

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
    """Return the normalized DATABASE_URL or raise 503 if not configured."""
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


def init_db() -> None:
    """Create application tables in Supabase PostgreSQL if they do not exist."""
    global _INITIALIZED
    if _INITIALIZED:
        return
    with _INIT_LOCK:
        if _INITIALIZED:
            return
        with _create_connection() as conn:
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
            conn.execute("CREATE EXTENSION IF NOT EXISTS vector")
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS document_chunks (
                    id TEXT PRIMARY KEY,
                    pdf_document_id TEXT NOT NULL REFERENCES pdf_documents(id) ON DELETE CASCADE,
                    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    chunk_index INTEGER NOT NULL,
                    page_number INTEGER NOT NULL DEFAULT 0,
                    chunk_text TEXT NOT NULL,
                    embedding_3072 vector(3072),
                    embedding_384 vector(384),
                    created_at DOUBLE PRECISION NOT NULL,
                    UNIQUE (pdf_document_id, chunk_index)
                )
                """
            )
            conn.execute(
                """
                CREATE INDEX IF NOT EXISTS idx_document_chunks_user_doc
                ON document_chunks(user_id, pdf_document_id, chunk_index)
                """
            )
            conn.execute(
                "ALTER TABLE document_chunks ADD COLUMN IF NOT EXISTS embedding_3072 vector(3072)"
            )
            conn.execute(
                "ALTER TABLE document_chunks ADD COLUMN IF NOT EXISTS embedding_384 vector(384)"
            )
            conn.execute(
                """
                DO $$
                BEGIN
                    IF NOT EXISTS (
                        SELECT 1
                        FROM information_schema.columns
                        WHERE table_name = 'document_chunks'
                          AND column_name = 'embedding'
                    ) THEN
                        EXECUTE 'CREATE INDEX IF NOT EXISTS idx_document_chunks_embedding_3072_hnsw
                            ON document_chunks
                            USING hnsw ((embedding_3072::halfvec(3072)) halfvec_cosine_ops)
                            WHERE embedding_3072 IS NOT NULL';
                    END IF;
                END $$;
                """
            )
            conn.execute(
                """
                CREATE INDEX IF NOT EXISTS idx_document_chunks_embedding_384_hnsw
                ON document_chunks
                USING hnsw (embedding_384 vector_cosine_ops)
                WHERE embedding_384 IS NOT NULL
                """
            )
            conn.execute(
                """
                DO $$
                BEGIN
                    IF EXISTS (
                        SELECT 1
                        FROM information_schema.columns
                        WHERE table_name = 'document_chunks'
                          AND column_name = 'embedding'
                    ) THEN
                        ALTER TABLE document_chunks ALTER COLUMN embedding DROP NOT NULL;
                        EXECUTE 'CREATE INDEX IF NOT EXISTS idx_document_chunks_embedding_hnsw
                            ON document_chunks
                            USING hnsw ((embedding::halfvec(3072)) halfvec_cosine_ops)
                            WHERE embedding IS NOT NULL';
                    END IF;
                END $$;
                """
            )
            conn.commit()
        _INITIALIZED = True


@contextmanager
def get_connection() -> Iterator[psycopg.Connection]:
    """Yield an initialized Supabase PostgreSQL connection."""
    init_db()
    with _create_connection() as conn:
        yield conn

