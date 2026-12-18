"""Shared FastAPI route dependencies and session cleanup helpers."""

import uuid

from fastapi import Header, HTTPException, Query

try:
    from .. import auth, rag
except ImportError:
    import auth
    import rag


def require_user(
    authorization: str | None = Header(default=None),
    token: str | None = Query(default=None),
) -> dict[str, str]:
    """Strictly authenticate caller via Bearer header or token query parameter."""
    raw_token = ""
    if authorization and authorization.lower().startswith("bearer "):
        raw_token = authorization[7:].strip()
    elif token:
        raw_token = token.strip()

    if not raw_token:
        raise HTTPException(
            status_code=401,
            detail="Authentication required. Please sign in.",
        )

    try:
        return auth.verify_token(raw_token)
    except PermissionError as err:
        raise HTTPException(status_code=401, detail=str(err)) from err


def clear_rag_sessions(doc_ids: list[str]) -> None:
    """Safely remove multiple in-memory RAG PDF sessions by string ID."""
    for doc_id in doc_ids:
        try:
            rag.delete_pdf_session(uuid.UUID(doc_id))
        except ValueError:
            pass

