"""PostgreSQL persistence helpers for conversations, chat messages, and workspace hydration."""

from __future__ import annotations

import json

import psycopg
from fastapi import HTTPException

from .connection import get_connection
from .documents import query_user_documents


def query_user_conversations(
    conn: psycopg.Connection, user_id: str
) -> list[dict[str, object]]:
    """Query saved conversations and ordered messages for user_id on an open connection."""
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
        return query_user_conversations(conn, user_id)


def get_user_workspace(user_id: str) -> dict[str, list[dict[str, object]]]:
    """Fetch documents and conversations in one single Supabase DB connection."""
    with get_connection() as conn:
        return {
            "documents": query_user_documents(conn, user_id),
            "conversations": query_user_conversations(conn, user_id),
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
    """Delete a conversation, its messages, and its conversation-scoped PDFs."""
    with get_connection() as conn:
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

