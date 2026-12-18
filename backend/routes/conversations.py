"""Conversation synchronization and deletion API routes."""

from fastapi import APIRouter, Depends

from .deps import clear_rag_sessions, require_user

try:
    from .. import db
    from ..schemas import ConversationSyncRequest
except ImportError:
    import db
    from schemas import ConversationSyncRequest

router = APIRouter(prefix="/api/conversations", tags=["conversations"])


@router.put("/{conv_id}")
def sync_conversation(
    conv_id: str,
    request: ConversationSyncRequest,
    user: dict[str, str] = Depends(require_user),
) -> dict[str, bool]:
    """Persist a conversation and its ordered chat messages to Supabase."""
    db.sync_user_conversation(
        user_id=user["id"],
        conv_id=conv_id,
        title=request.title,
        created_at=request.createdAt,
        updated_at=request.updatedAt,
        messages=[m.model_dump() for m in request.messages],
    )
    return {"saved": True}


@router.delete("/{conv_id}")
def delete_conversation(
    conv_id: str,
    user: dict[str, str] = Depends(require_user),
) -> dict[str, object]:
    """Delete a conversation, its messages, and private PDFs from Supabase."""
    removed_pdf_ids = db.delete_user_conversation(user["id"], conv_id)
    clear_rag_sessions(removed_pdf_ids)
    return {"removed": True, "removed_pdf_ids": removed_pdf_ids}

