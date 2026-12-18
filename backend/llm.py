"""LLM, embedding model configuration, and answer formatting."""

import os
import re
import unicodedata
from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv
from fastapi import HTTPException
from langchain_core.documents import Document
from langchain_core.prompts import ChatPromptTemplate
from langchain_google_genai import (
    ChatGoogleGenerativeAI,
    GoogleGenerativeAIEmbeddings,
)

BACKEND_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = BACKEND_DIR.parent

EMBEDDING_MODEL = "models/gemini-embedding-001"
CHAT_MODEL = "gemini-3.5-flash-lite"

ANSWER_PROMPT = ChatPromptTemplate.from_template(
    """You are a precise AI document analyst.

Follow these rules strictly:
1. Answer using ONLY facts explicitly stated in the provided PDF context excerpts. Do not guess, assume, or use outside knowledge.
2. Answer in the same language as the user's question. For Tamil questions, write clear, natural Tamil; preserve Tamil names and terminology as written, and do not transliterate them unnecessarily.
3. Match the meaning of the question to the excerpts even when they use different wording. Match entities and terms carefully; do not treat similar names, labels, or concepts as interchangeable, or infer unstated causes or relationships.
4. For requests to introduce or describe a document, summarize its purpose and key information from the provided excerpts; do not require the word "introduction" to appear in the PDF.
5. If the document contains partial information, provide only the information supported by the excerpts. Do not say the information is unavailable when related information exists in the context.
6. Clearly distinguish information explicitly stated from requested details that are not explained in the provided context. Do not reject an otherwise answerable question because one detail is missing.
7. Never generate missing technical details or infer unstated facts, causes, or relationships.
8. Preserve exact numbers, dates, names, percentages, and technical terms as written in the context.
9. Support factual claims with the source filename and page number. If excerpts conflict, report the conflicting details and their sources instead of choosing one.
10. Only when NONE of the excerpts contain relevant evidence for the question, respond exactly with:
"I couldn't find this information in the PDF."
11. Return clean plain text only. Do not use Markdown symbols (**, __, `, #), bullet symbols, emoji, or JSON. Use plain numbered lines (1., 2.) or short paragraphs when listing points.

Context:
{context}

Question:
{question}
"""
)


def _read_api_key() -> str:
    """Load .env files if needed and return the configured GOOGLE_API_KEY."""
    load_dotenv(BACKEND_DIR / ".env", override=True)
    load_dotenv(PROJECT_ROOT / ".env", override=False)
    return os.getenv("GOOGLE_API_KEY", "").strip()


def is_api_key_configured() -> bool:
    """Return True when a non-placeholder GOOGLE_API_KEY is present."""
    api_key = _read_api_key()
    return bool(api_key) and api_key != "your_gemini_api_key_here"


def get_api_key() -> str:
    """Return the Gemini API key or raise 503 if not configured."""
    api_key = _read_api_key()
    if not api_key or api_key == "your_gemini_api_key_here":
        raise HTTPException(
            status_code=503,
            detail="Gemini API key not found. Configure GOOGLE_API_KEY in backend/.env.",
        )
    return api_key


@lru_cache(maxsize=2)
def _build_embeddings(api_key: str) -> GoogleGenerativeAIEmbeddings:
    return GoogleGenerativeAIEmbeddings(
        model=EMBEDDING_MODEL,
        google_api_key=api_key,
    )


def get_embeddings() -> GoogleGenerativeAIEmbeddings:
    """Return a cached Gemini embedding model for the active API key."""
    return _build_embeddings(get_api_key())


@lru_cache(maxsize=2)
def _build_llm(api_key: str) -> ChatGoogleGenerativeAI:
    return ChatGoogleGenerativeAI(
        model=CHAT_MODEL,
        google_api_key=api_key,
        temperature=0.1,
    )


def get_llm() -> ChatGoogleGenerativeAI:
    """Return a cached Gemini chat model for the active API key."""
    return _build_llm(get_api_key())


def clean_answer(answer: str) -> str:
    """Normalize LLM output into clean plain text."""
    answer = unicodedata.normalize("NFKC", answer)
    answer = re.sub(r"(?m)^[ \t]*#{1,6}[ \t]+", "", answer)
    answer = re.sub(r"(?m)^[ \t]*[-*+•][ \t]+", "", answer)
    answer = re.sub(r"(\*\*|__)(.*?)\1", r"\2", answer)
    answer = answer.replace("`", "").replace("~~", "")
    answer = "".join(
        character
        for character in answer
        if unicodedata.category(character) not in {"So", "Cf"}
    )
    answer = re.sub(r"[ \t]+\n", "\n", answer)
    answer = re.sub(r"\n{3,}", "\n\n", answer)
    return answer.strip()


def generate_answer(question: str, documents: list[Document]) -> str:
    """Generate a plain-text answer grounded in the retrieved PDF chunks."""
    context = "\n\n---\n\n".join(
        f"[{document.metadata.get('source', 'Document')} | Page {document.metadata['page'] + 1}]\n{document.page_content}"
        for document in documents
    )
    try:
        response = (ANSWER_PROMPT | get_llm()).invoke(
            {"context": context, "question": question}
        )
    except HTTPException:
        raise
    except Exception as error:
        raise HTTPException(
            status_code=502,
            detail=f"Gemini answer generation failed: {error}",
        ) from error

    answer = response.content
    if isinstance(answer, list):
        answer = "\n".join(
            item["text"]
            for item in answer
            if isinstance(item, dict)
            and item.get("type") == "text"
            and isinstance(item.get("text"), str)
        )
    return clean_answer(str(answer))
