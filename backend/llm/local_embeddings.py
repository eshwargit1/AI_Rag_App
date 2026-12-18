"""Local semantic embedding model using ONNX Runtime (BAAI/bge-small-en-v1.5)."""

from __future__ import annotations

import logging
import threading
from typing import TYPE_CHECKING, Sequence

from langchain_core.embeddings import Embeddings

if TYPE_CHECKING:
    import onnxruntime as ort
    from tokenizers import Tokenizer

logger = logging.getLogger(__name__)

LOCAL_EMBEDDING_MODEL = "BAAI/bge-small-en-v1.5"
LOCAL_ONNX_REPO = "Xenova/bge-small-en-v1.5"
LOCAL_EMBEDDING_DIM = 384
BGE_QUERY_INSTRUCTION = "Represent this sentence for searching relevant passages: "


class LocalBGEEmbeddings(Embeddings):
    """Local offline-capable 384-dim BGE semantic embeddings via ONNX Runtime."""

    def __init__(
        self,
        repo_id: str = LOCAL_ONNX_REPO,
        max_length: int = 512,
        batch_size: int = 32,
    ) -> None:
        self.repo_id = repo_id
        self.max_length = max_length
        self.batch_size = batch_size
        self._lock = threading.Lock()
        self._session: ort.InferenceSession | None = None
        self._tokenizer: Tokenizer | None = None

    def _load_file(self, filename: str) -> str:
        """Load model asset from local HuggingFace cache first, downloading if absent."""
        from huggingface_hub import hf_hub_download

        try:
            return hf_hub_download(
                repo_id=self.repo_id,
                filename=filename,
                local_files_only=True,
            )
        except Exception:
            logger.info("Downloading %s/%s to local HuggingFace cache...", self.repo_id, filename)
            return hf_hub_download(repo_id=self.repo_id, filename=filename)

    def _ensure_loaded(self) -> tuple[ort.InferenceSession, Tokenizer]:
        if self._session is not None and self._tokenizer is not None:
            return self._session, self._tokenizer

        with self._lock:
            if self._session is not None and self._tokenizer is not None:
                return self._session, self._tokenizer

            import onnxruntime as ort
            from tokenizers import Tokenizer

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
            logger.info("Loaded local semantic embedding model: %s (%dd)", LOCAL_EMBEDDING_MODEL, LOCAL_EMBEDDING_DIM)
            return session, tokenizer

    def _encode(self, texts: Sequence[str]) -> list[list[float]]:
        if not texts:
            return []

        import numpy as np

        session, tokenizer = self._ensure_loaded()
        input_names = {inp.name for inp in session.get_inputs()}
        all_vectors: list[list[float]] = []

        for start in range(0, len(texts), self.batch_size):
            batch = [str(t or "").strip() or " " for t in texts[start : start + self.batch_size]]
            encoded = tokenizer.encode_batch(batch)
            input_ids = np.array([enc.ids for enc in encoded], dtype=np.int64)
            attention_mask = np.array([enc.attention_mask for enc in encoded], dtype=np.int64)

            feeds: dict[str, np.ndarray] = {
                "input_ids": input_ids,
                "attention_mask": attention_mask,
            }
            if "token_type_ids" in input_names:
                feeds["token_type_ids"] = np.zeros_like(input_ids, dtype=np.int64)

            outputs = session.run(None, feeds)[0]
            # BGE-v1.5 uses CLS token pooling followed by L2 normalization.
            cls_embeddings = outputs[:, 0, :].astype(np.float32)
            norms = np.linalg.norm(cls_embeddings, axis=1, keepdims=True)
            norms = np.clip(norms, a_min=1e-12, a_max=None)
            normalized = cls_embeddings / norms
            all_vectors.extend(normalized.tolist())

        return all_vectors

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        """Embed document passages without retrieval query prefix."""
        return self._encode(texts)

    def embed_query(self, text: str) -> list[float]:
        """Embed a search query using the standard BGE retrieval instruction prefix."""
        clean = str(text or "").strip()
        prefixed = f"{BGE_QUERY_INSTRUCTION}{clean}" if clean else BGE_QUERY_INSTRUCTION
        return self._encode([prefixed])[0]

