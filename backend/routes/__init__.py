"""API router aggregation and registration."""

from fastapi import FastAPI

from .auth_routes import router as auth_router
from .chat import router as chat_router
from .conversations import router as conversations_router
from .documents import router as documents_router
from .health import router as health_router
from .workspace import router as workspace_router

API_ROUTERS = (
    health_router,
    auth_router,
    workspace_router,
    documents_router,
    conversations_router,
    chat_router,
)


def register_routes(app: FastAPI) -> None:
    """Attach all modular API routers to the FastAPI application."""
    for router in API_ROUTERS:
        app.include_router(router)

