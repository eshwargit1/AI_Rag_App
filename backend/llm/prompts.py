"""Prompt templates and conversation history formatting for Gemini calls."""

import re

from langchain_core.prompts import ChatPromptTemplate

ANSWER_PROMPT = ChatPromptTemplate.from_template(
    """You are a RAG-Based Intelligent Document AI Assistant. Answer user questions using information retrieved from uploaded documents and provide a professional, intelligent document-question-answering experience.

Response guidelines:
1. Communicate politely, professionally, and naturally. Make answers clear and easy to understand.
2. Use only facts supported by the retrieved document context. Never invent facts, figures, names, dates, or statistics or rely on outside knowledge.
3. For financial questions, include the financial year or period and currency exactly as stated in the context. Read table rows carefully and use Verified Python Calculations below when provided.
4. For employee-related questions, give accurate headcounts, roles, names, and relevant details only when supported by the context.
5. For project-related questions, include project names, IDs, budgets, timelines, and current status when available in the context.
6. If information comes from sample, test, or fictional data, do not present it as verified real-world information.
7. When multiple documents are relevant, combine their information carefully and identify conflicts rather than choosing unsupported details. For multi-part questions, answer supported parts and clearly state which requested details are not mentioned.
8. Use a concise paragraph for simple questions. For complex or multi-part questions, organize the answer with bullet points. Keep formatting readable; do not use headings, bold, code fences, emoji, or JSON.
9. If none of the retrieved context supports an answer, respond exactly with:
"I'm sorry, but I couldn't find the requested information in the uploaded document. Please try asking a question related to the available document content."
10. Cite the exact supporting page number(s) naturally, such as (Page 2) or (Document.pdf, Page 2) when multiple documents are used. Cite only pages whose excerpts support the associated claims.
11. Greeting rule: {greeting_rule}

Recent Conversation History (for resolving follow-up references only; do NOT treat as PDF evidence):
{history}

Verified Python Calculations (use only as a check on context-supported calculations):
{calculations}

Retrieved Document Context:
{context}

Question:
{question}
"""
)

CONTEXTUALIZE_PROMPT = ChatPromptTemplate.from_template(
    """Rewrite the follow-up question into a focused, self-contained search query using the conversation history so a document search engine can find the exact passages.
Rules:
- Resolve pronouns (it, they, that, this, those, he, she) and implicit subjects using the prior turns.
- Keep all specific terms, numbers, names, and constraints from the follow-up question.
- Keep the query concise and targeted to the exact topic asked; do not broaden it into a general summary.
- Do NOT answer the question. Return ONLY the rewritten standalone query as a single short line.

Conversation History:
{history}

Follow-up Question:
{question}
"""
)

FOLLOWUP_PATTERN = re.compile(
    r"\b(it|its|they|them|their|this|that|these|those|he|she|his|her|"
    r"former|latter|same|above|previous|earlier|mentioned|second|first|"
    r"more|elaborate|explain further|what about|how about|why did|how much|"
    r"and what|compare those|that section|that document)\b",
    re.IGNORECASE,
)


def format_chat_history(chat_history: list[dict[str, str]] | None) -> str:
    """Format recent non-empty conversation turns into a compact transcript."""
    if not chat_history:
        return "None"

    lines: list[str] = []
    for turn in chat_history[-6:]:
        role = str(turn.get("role", "")).strip().lower()
        content = str(turn.get("content", "")).strip()
        if role not in {"user", "assistant"} or not content:
            continue
        if len(content) > 500:
            content = content[:497].rstrip() + "..."
        label = "User" if role == "user" else "Assistant"
        lines.append(f"{label}: {content}")
    return "\n".join(lines) if lines else "None"
