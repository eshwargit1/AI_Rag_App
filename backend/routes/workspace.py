"""Workspace hydration API route."""

from fastapi import APIRouter, Depends

from .deps import require_user

try:
    from .. import db
except ImportError:
    import db

router = APIRouter(prefix="/api", tags=["workspace"])


@router.get("/workspace")
def get_workspace(
    user: dict[str, str] = Depends(require_user),
) -> dict[str, object]:
    """Load authenticated user profile, PDFs, and chat history from Supabase."""
    workspace = db.get_user_workspace(user["id"])
    return {
        "user": user,
        "documents": workspace["documents"],
        "conversations": workspace["conversations"],
    }

