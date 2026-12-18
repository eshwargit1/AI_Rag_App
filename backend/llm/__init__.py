"""Modular LLM package exposing Gemini clients, local BGE embeddings, prompts, formatting, and generation."""

from .client import (
    CHAT_MODEL,
    EMBEDDING_MODEL,
    get_api_key,
    get_embedding_provider,
    get_embeddings,
    get_llm,
    get_local_embeddings,
    is_api_key_configured,
    is_quota_or_network_error,
)
from .formatter import clean_answer, extract_response_text
from .local_embeddings import LOCAL_EMBEDDING_DIM, LOCAL_EMBEDDING_MODEL, LocalBGEEmbeddings
from .prompts import ANSWER_PROMPT, CONTEXTUALIZE_PROMPT, format_chat_history
from .service import contextualize_question, generate_answer, generate_answer_with_metadata

__all__ = [
    "ANSWER_PROMPT",
    "CHAT_MODEL",
    "CONTEXTUALIZE_PROMPT",
    "EMBEDDING_MODEL",
    "LOCAL_EMBEDDING_DIM",
    "LOCAL_EMBEDDING_MODEL",
    "LocalBGEEmbeddings",
    "clean_answer",
    "contextualize_question",
    "extract_response_text",
    "format_chat_history",
    "generate_answer",
    "generate_answer_with_metadata",
    "get_api_key",
    "get_embedding_provider",
    "get_embeddings",
    "get_llm",
    "get_local_embeddings",
    "is_api_key_configured",
    "is_quota_or_network_error",
]
