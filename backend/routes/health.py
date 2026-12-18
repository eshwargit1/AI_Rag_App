"""Health and readiness check API route."""

from fastapi import APIRouter, HTTPException

try:
    from .. import db, llm
except ImportError:
    import db
    import llm

router = APIRouter(prefix="/api", tags=["health"])


@router.get("/health")
def health() -> dict[str, object]:
    """Health check endpoint reporting server, API key, and DB readiness."""
    db_ok = True
    try:
        db.init_db()
    except HTTPException:
        db_ok = False
    return {
        "status": "ok",
        "gemini_configured": llm.is_api_key_configured(),
        "database_connected": db_ok,
    }

