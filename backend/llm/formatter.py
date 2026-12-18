"""Plain-text response extraction and readable paragraph formatting utilities for LLM output."""

import re
import unicodedata

_SENTENCE_BREAK_RE = re.compile(r"(?<=[.!?])\s+(?=[A-Z0-9(\"'])")
_BULLET_LINE_RE = re.compile(r"^[ \t]*[-*+•][ \t]+")
_NUMBERED_LINE_RE = re.compile(r"^[ \t]*\d+[.)][ \t]+")

MAX_PARAGRAPH_CHARS = 460
MAX_PARAGRAPH_SENTENCES = 4


def _is_emoji_or_format(character: str) -> bool:
    """Return True for format control chars or emoji pictographs, keeping °, ©, ®, ™."""
    if unicodedata.category(character) == "Cf":
        return True
    code = ord(character)
    return (
        0x1F300 <= code <= 0x1FAFF
        or 0x2600 <= code <= 0x27BF
        or 0x2300 <= code <= 0x23FF
        or 0xFE00 <= code <= 0xFE0F
    )


def _split_long_paragraph(
    paragraph: str,
    max_chars: int = MAX_PARAGRAPH_CHARS,
    max_sentences: int = MAX_PARAGRAPH_SENTENCES,
) -> str:
    """Break dense prose paragraphs into readable ~5-7 line blocks separated by blank lines."""
    if len(paragraph) <= max_chars:
        return paragraph

    sentences = [s.strip() for s in _SENTENCE_BREAK_RE.split(paragraph) if s.strip()]
    if len(sentences) <= 1:
        return paragraph

    groups: list[str] = []
    current: list[str] = []
    current_len = 0

    for idx, sent in enumerate(sentences):
        projected_len = current_len + (1 if current else 0) + len(sent)
        remaining_sentences = len(sentences) - idx
        # Avoid leaving a tiny single short orphan sentence if it fits comfortably.
        if current and (
            (projected_len > max_chars and not (remaining_sentences == 1 and projected_len <= max_chars + 90))
            or len(current) >= max_sentences
        ):
            groups.append(" ".join(current))
            current = [sent]
            current_len = len(sent)
        else:
            current.append(sent)
            current_len = projected_len

    if current:
        groups.append(" ".join(current))

    return "\n\n".join(groups)


def _format_readable_blocks(text: str) -> str:
    """Preserve bullet/numbered lists and insert neat spacing in long prose paragraphs."""
    blocks = re.split(r"\n{2,}", text.strip())
    formatted_blocks: list[str] = []

    for block in blocks:
        lines = [ln.strip() for ln in block.splitlines() if ln.strip()]
        if not lines:
            continue

        is_list_block = any(
            _BULLET_LINE_RE.match(ln) or _NUMBERED_LINE_RE.match(ln)
            for ln in lines
        )
        if is_list_block:
            # Separate an intro prose line from the list items with a blank line.
            first_list_idx = next(
                i
                for i, ln in enumerate(lines)
                if _BULLET_LINE_RE.match(ln) or _NUMBERED_LINE_RE.match(ln)
            )
            if first_list_idx > 0:
                intro = _split_long_paragraph(" ".join(lines[:first_list_idx]))
                formatted_blocks.append(intro)
                formatted_blocks.append("\n".join(lines[first_list_idx:]))
            else:
                formatted_blocks.append("\n".join(lines))
        else:
            joined = " ".join(lines)
            formatted_blocks.append(_split_long_paragraph(joined))

    return "\n\n".join(formatted_blocks)


def clean_answer(answer: str) -> str:
    """Normalize LLM output into clean, neatly spaced plain text."""
    answer = unicodedata.normalize("NFKC", answer)
    answer = re.sub(r"(?m)^[ \t]*#{1,6}[ \t]+", "", answer)
    answer = re.sub(r"(?m)^[ \t]*[-*+•][ \t]+", "- ", answer)
    answer = re.sub(r"(\*\*|__)(.*?)\1", r"\2", answer)
    answer = answer.replace("`", "").replace("~~", "")
    answer = "".join(
        character for character in answer if not _is_emoji_or_format(character)
    )
    answer = re.sub(r"[ \t]+\n", "\n", answer)
    answer = re.sub(r"\n{3,}", "\n\n", answer)
    cleaned = answer.strip()
    if not cleaned:
        return ""
    return _format_readable_blocks(cleaned)


def extract_response_text(content: object) -> str:
    """Extract plain text from string or structured Gemini message content."""
    if isinstance(content, list):
        return "\n".join(
            item["text"]
            for item in content
            if isinstance(item, dict)
            and item.get("type") == "text"
            and isinstance(item.get("text"), str)
        )
    return str(content)
