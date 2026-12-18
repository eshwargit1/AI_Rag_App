"""Safe Python numerical verification for totals, differences, and percentage changes."""

from __future__ import annotations

import ast
import operator
import re
from typing import Callable

from langchain_core.documents import Document

_BIN_OPS: dict[type[ast.operator], Callable[[float, float], float]] = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
}

_UNARY_OPS: dict[type[ast.unaryop], Callable[[float], float]] = {
    ast.UAdd: operator.pos,
    ast.USub: operator.neg,
}

_NUMERIC_QUERY_RE = re.compile(
    r"\b(total|sum|combined|difference|change|increase|decrease|drop|fell|rose|"
    r"growth|percent|percentage|ratio|average|mean|margin|remaining|balance|how much)\b",
    re.IGNORECASE,
)
_NUMBER_TOKEN_RE = re.compile(r"(?<![a-zA-Z0-9.])(\d{1,3}(?:,\d{3})*(?:\.\d+)?|\d+(?:\.\d+)?)")
_TRANSITION_RE = re.compile(
    r"\bfrom\s+(?:[$€£₹I])?(\d{1,3}(?:,\d{3})*(?:\.\d+)?|\d+(?:\.\d+)?)\s*"
    r"(million|lakh|crore|thousand|k|m|b|metres?|meters?|km|%|percent|minutes?|days?|acres?)?"
    r"(?:\s+(?!to\b)[a-zA-Z0-9.-]+){0,4}\s+"
    r"to\s+(?:[$€£₹I])?(\d{1,3}(?:,\d{3})*(?:\.\d+)?|\d+(?:\.\d+)?)\s*"
    r"(million|lakh|crore|thousand|k|m|b|metres?|meters?|km|%|percent|minutes?|days?|acres?)?",
    re.IGNORECASE,
)
_STOPWORDS = {
    "the", "and", "for", "with", "from", "that", "this", "what", "how", "much",
    "was", "were", "did", "total", "difference", "change", "between", "after",
    "before", "increase", "decrease", "percentage", "percent",
}


def safe_eval_math(expression: str) -> float:
    """Safely evaluate basic arithmetic expressions using AST node validation."""
    tree = ast.parse(expression.strip(), mode="eval")

    def _eval(node: ast.AST) -> float:
        if isinstance(node, ast.Expression):
            return _eval(node.body)
        if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)):
            return float(node.value)
        if isinstance(node, ast.BinOp) and type(node.op) in _BIN_OPS:
            right = _eval(node.right)
            if isinstance(node.op, ast.Div) and right == 0.0:
                raise ZeroDivisionError("Division by zero")
            return _BIN_OPS[type(node.op)](_eval(node.left), right)
        if isinstance(node, ast.UnaryOp) and type(node.op) in _UNARY_OPS:
            return _UNARY_OPS[type(node.op)](_eval(node.operand))
        raise ValueError(f"Unsupported arithmetic expression node: {type(node).__name__}")

    return _eval(tree)


def _to_float(raw: str) -> float:
    return float(raw.replace(",", ""))


def _format_num(val: float) -> str:
    if abs(val - round(val)) < 1e-6:
        return f"{int(round(val)):,}"
    return f"{val:,.4f}".rstrip("0").rstrip(".")


def compute_numeric_verification(
    question: str,
    documents: list[Document],
) -> str | None:
    """Compute verified Python deltas/percentages/totals for query-matched numeric facts."""
    if not documents or not _NUMERIC_QUERY_RE.search(question):
        return None

    q_terms = {
        tok
        for tok in re.findall(r"[a-z]+", question.lower())
        if len(tok) >= 3 and tok not in _STOPWORDS
    }

    findings: list[str] = []
    seen_lines: set[str] = set()

    for doc in documents[:4]:
        raw_page = doc.metadata.get("page")
        page_label = f"Page {raw_page + 1}" if isinstance(raw_page, int) else "Document"

        for line in doc.page_content.splitlines():
            clean_line = line.strip()
            if not clean_line or clean_line in seen_lines:
                continue
            line_words = set(re.findall(r"[a-z]+", clean_line.lower()))
            if q_terms and len(q_terms & line_words) == 0:
                continue

            # Detect "from X [unit] to Y [unit]" transitions and compute delta & % change.
            for match in _TRANSITION_RE.finditer(clean_line):
                v1 = _to_float(match.group(1))
                u1 = (match.group(2) or match.group(4) or "").strip()
                v2 = _to_float(match.group(3))
                if v1 == 0:
                    continue
                delta = v2 - v1
                pct = (delta / v1) * 100.0
                unit_suffix = f" {u1}" if u1 else ""
                seen_lines.add(clean_line)
                findings.append(
                    f"- {page_label}: from {_format_num(v1)}{unit_suffix} to {_format_num(v2)}{unit_suffix} "
                    f"-> difference = {_format_num(delta)}{unit_suffix} ({pct:+.2f}%)"
                )

            # Detect table rows with >= 2 numeric values and provide sum/difference helper.
            if "|" in clean_line and not clean_line.startswith("---"):
                nums = [_to_float(m) for m in _NUMBER_TOKEN_RE.findall(clean_line)]
                if len(nums) >= 2 and len(nums) <= 6:
                    row_sum = sum(nums)
                    seen_lines.add(clean_line)
                    if len(nums) == 2:
                        diff = nums[0] - nums[1]
                        findings.append(
                            f"- {page_label} table row [{clean_line[:90]}]: "
                            f"sum = {_format_num(row_sum)}, difference = {_format_num(diff)}"
                        )
                    else:
                        findings.append(
                            f"- {page_label} table row [{clean_line[:90]}]: sum = {_format_num(row_sum)}"
                        )

            if len(findings) >= 6:
                break
        if len(findings) >= 6:
            break

    if not findings:
        return None
    return "Verified Python Calculations (derived strictly from retrieved PDF numbers):\n" + "\n".join(findings) + "\n\n"
