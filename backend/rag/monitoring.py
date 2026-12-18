"""Structured latency, token usage, and pipeline performance monitoring helpers."""

from __future__ import annotations

import logging
import time
from dataclasses import dataclass, field

logger = logging.getLogger("rag.monitoring")


@dataclass
class TokenUsage:
    """Tracks LLM input, output, and total token counts."""

    input_tokens: int = 0
    output_tokens: int = 0
    total_tokens: int = 0

    def add(self, other: TokenUsage | None) -> None:
        if other is None:
            return
        self.input_tokens += other.input_tokens
        self.output_tokens += other.output_tokens
        self.total_tokens += other.total_tokens

    def to_dict(self) -> dict[str, int]:
        return {
            "input_tokens": self.input_tokens,
            "output_tokens": self.output_tokens,
            "total_tokens": self.total_tokens,
        }


@dataclass
class StageTimer:
    """Measures individual RAG stage latencies in milliseconds."""

    timings_ms: dict[str, float] = field(default_factory=dict)
    _start_time: float = field(default_factory=time.perf_counter)

    def record(self, stage: str, elapsed_seconds: float) -> None:
        self.timings_ms[stage] = round(elapsed_seconds * 1000.0, 2)

    def total_ms(self) -> float:
        return round((time.perf_counter() - self._start_time) * 1000.0, 2)

    def to_dict(self) -> dict[str, float]:
        payload = dict(self.timings_ms)
        payload["total_ms"] = self.total_ms()
        return payload


def extract_token_usage(response: object) -> TokenUsage:
    """Safely extract token usage metadata from a LangChain AIMessage response."""
    usage = getattr(response, "usage_metadata", None)
    if isinstance(usage, dict):
        inp = int(usage.get("input_tokens") or 0)
        out = int(usage.get("output_tokens") or 0)
        tot = int(usage.get("total_tokens") or (inp + out))
        return TokenUsage(input_tokens=inp, output_tokens=out, total_tokens=tot)

    resp_meta = getattr(response, "response_metadata", None)
    if isinstance(resp_meta, dict):
        token_meta = resp_meta.get("token_usage") or resp_meta.get("usage_metadata")
        if isinstance(token_meta, dict):
            inp = int(token_meta.get("prompt_token_count") or token_meta.get("input_tokens") or 0)
            out = int(token_meta.get("candidates_token_count") or token_meta.get("output_tokens") or 0)
            tot = int(token_meta.get("total_token_count") or token_meta.get("total_tokens") or (inp + out))
            return TokenUsage(input_tokens=inp, output_tokens=out, total_tokens=tot)

    return TokenUsage()


def log_pipeline_event(event: str, **fields: object) -> None:
    """Emit a structured key-value log entry for RAG monitoring."""
    parts = " ".join(f"{k}={v!r}" for k, v in fields.items())
    logger.info("event=%s %s", event, parts)

