"""Pydantic request and payload schemas for the PDFture.chat AI API."""

import uuid

from pydantic import BaseModel, Field


class ChatTurn(BaseModel):
    """Single historical conversation turn passed for follow-up resolution."""

    role: str = Field(pattern="^(user|assistant)$")
    content: str = Field(min_length=1, max_length=4000)


class QuestionRequest(BaseModel):
    """Payload for asking a question against one or more indexed PDFs."""

    session_id: uuid.UUID | None = None
    session_ids: list[uuid.UUID] | None = None
    question: str = Field(min_length=1, max_length=2000)
    chat_history: list[ChatTurn] | None = None


class RegisterRequest(BaseModel):
    """Payload for creating a new user account."""

    name: str = Field(min_length=1, max_length=120)
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=200)


class LoginRequest(BaseModel):
    """Payload for signing in with email and password."""

    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=200)


class DocumentScopeUpdate(BaseModel):
    """Payload for updating a PDF's access scope."""

    access_scope: str = Field(pattern="^(conversation|all)$")
    conversation_id: str | None = None


class ChatMessagePayload(BaseModel):
    """Persisted message item synchronized within a conversation."""

    id: str = Field(min_length=1, max_length=120)
    role: str = Field(pattern="^(user|assistant)$")
    content: str
    sources: list[int] = Field(default_factory=list)
    citations: list[dict[str, object]] = Field(default_factory=list)
    isError: bool = False
    createdAt: float | None = None


class ConversationSyncRequest(BaseModel):
    """Payload for creating or updating a conversation and its messages."""

    title: str = Field(min_length=1, max_length=240)
    createdAt: float
    updatedAt: float
    messages: list[ChatMessagePayload] = Field(default_factory=list)

