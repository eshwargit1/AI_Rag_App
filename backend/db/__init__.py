"""Modular Supabase PostgreSQL database package."""

from .connection import get_connection, get_database_url, init_db, normalize_database_url
from .conversations import (
    delete_user_conversation,
    get_user_workspace,
    list_user_conversations,
    sync_user_conversation,
)
from .documents import (
    clear_user_documents,
    delete_user_document,
    get_authorized_documents,
    get_user_document_file,
    list_user_documents,
    list_document_chunks,
    save_document_chunks,
    search_document_chunks,
    save_user_document,
    update_document_scope,
)

__all__ = [
    "clear_user_documents",
    "delete_user_conversation",
    "delete_user_document",
    "get_authorized_documents",
    "get_connection",
    "get_database_url",
    "get_user_document_file",
    "get_user_workspace",
    "init_db",
    "list_user_conversations",
    "list_user_documents",
    "list_document_chunks",
    "normalize_database_url",
    "save_document_chunks",
    "search_document_chunks",
    "save_user_document",
    "sync_user_conversation",
    "update_document_scope",
]

