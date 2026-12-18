"""Lightweight local ONNX Cross-Encoder reranker (ms-marco-MiniLM-L-6-v2)."""

from __future__ import annotations

import logging
import math
import os
import threading
from functools import lru_cache
from typing import TYPE_CHECKING

from langchain_core.documents import Document

if TYPE_CHECKING:
    import onnxruntime as ort
    from tokenizers import Tokenizer

logger = logging.getLogger(__name__)

RERANKER_REPO = "Xenova/ms-marco-MiniLM-L-6-v2"


def is_reranker_enabled() -> bool:
    """Return True unless ENABLE_RERANKER is explicitly disabled."""
    flag = os.getenv("ENABLE_RERANKER", "true").strip().lower()
    return flag not in {"0", "false", "no", "off"}


class LocalCrossEncoderReranker:
    """Scores (query, chunk) pairs locally using ms-marco-MiniLM-L-6-v2 ONNX."""

    def __init__(self, repo_id: str = RERANKER_REPO, max_length: int = 512) -> None:
        self.repo_id = repo_id
        self.max_length = max_length
        self._lock = threading.Lock()
        self._session: ort.InferenceSession | None = None
        self._tokenizer: Tokenizer | None = None

    def _load_file(self, filename: str) -> str:
        from huggingface_hub import hf_hub_download

        try:
            return hf_hub_download(
                repo_id=self.repo_id,
                filename=filename,
                local_files_only=True,
            )
        except Exception:
            return hf_hub_download(repo_id=self.repo_id, filename=filename)

    def _ensure_loaded(self) -> tuple[ort.InferenceSession, Tokenizer]:
        if self._session is not None and self._tokenizer is not None:
            return self._session, self._tokenizer

        import onnxruntime as ort
        from tokenizers import Tokenizer

        with self._lock:
            if self._session is not None and self._tokenizer is not None:
                return self._session, self._tokenizer

            model_path = self._load_file("onnx/model_quantized.onnx")
            tokenizer_path = self._load_file("tokenizer.json")

            tokenizer = Tokenizer.from_file(tokenizer_path)
            tokenizer.enable_truncation(max_length=self.max_length)
            tokenizer.enable_padding(pad_id=0, pad_token="[PAD]")

            session = ort.InferenceSession(
                model_path,
                providers=["CPUExecutionProvider"],
            )
            self._session = session
            self._tokenizer = tokenizer
            logger.info("Loaded local Cross-Encoder reranker: %s", self.repo_id)
            return session, tokenizer

    @staticmethod
    def _sigmoid(x: float) -> float:
        if x >= 0:
            z = math.exp(-x)
            return 1.0 / (1.0 + z)
        z = math.exp(x)
        return z / (1.0 + z)

    def score_pairs(self, query: str, documents: list[Document]) -> list[float]:
        """Return sigmoid-normalized relevance probabilities in [0.0, 1.0] for each doc."""
        if not documents:
            return []

        import numpy as np

        session, tokenizer = self._ensure_loaded()
        input_names = {inp.name for inp in session.get_inputs()}
        pairs = [(query, doc.page_content) for doc in documents]
        encoded = tokenizer.encode_batch(pairs)

        input_ids = np.array([e.ids for e in encoded], dtype=np.int64)
        attention_mask = np.array([e.attention_mask for e in encoded], dtype=np.int64)
        feeds: dict[str, np.ndarray] = {
            "input_ids": input_ids,
            "attention_mask": attention_mask,
        }
        if "token_type_ids" in input_names:
            feeds["token_type_ids"] = np.array([e.type_ids for e in encoded], dtype=np.int64)

        logits = session.run(None, feeds)[0].reshape(-1).tolist()
        return [self._sigmoid(float(logit)) for logit in logits]


@lru_cache(maxsize=1)
def get_reranker() -> LocalCrossEncoderReranker:
    """Return a cached local Cross-Encoder reranker."""
    return LocalCrossEncoderReranker()

