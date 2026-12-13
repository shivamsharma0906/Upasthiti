from __future__ import annotations

import hashlib
import os
import threading
from collections import OrderedDict
from typing import Optional

import numpy as np

from app.core.config import get_settings
from app.core.logging import logger

FALLBACK_HASH_DIM = 384
MAX_QUERY_EMBED_CACHE = 256


class EmbeddingService:
    """Lazy-loaded CPU SentenceTransformer encoder with bounded query cache and L2 cosine normalization."""

    def __init__(self) -> None:
        self._model = None
        self._lock = threading.Lock()
        self._cache_lock = threading.Lock()
        self._query_cache: OrderedDict[str, np.ndarray] = OrderedDict()
        self._dimension: int = 384
        self._using_fallback_hash: bool = False

    @property
    def model_name(self) -> str:
        return get_settings().embedding_model

    @property
    def dimension(self) -> int:
        return self._dimension

    @property
    def is_loaded(self) -> bool:
        return self._model is not None

    def _load_model(self) -> None:
        if self._model is not None or self._using_fallback_hash:
            return
        with self._lock:
            if self._model is not None or self._using_fallback_hash:
                return
            if os.environ.get("UPASTHITI_TEST_OFFLINE_EMBEDDER") == "1":
                self._using_fallback_hash = True
                self._dimension = FALLBACK_HASH_DIM
                return
            try:
                from sentence_transformers import SentenceTransformer

                model_id = self.model_name
                logger.info("Loading CPU embedding model: %s", model_id)
                try:
                    model = SentenceTransformer(model_id, device="cpu", local_files_only=True)
                except Exception:
                    model = SentenceTransformer(model_id, device="cpu")
                dim = (
                    model.get_embedding_dimension()
                    if hasattr(model, "get_embedding_dimension")
                    else model.get_sentence_embedding_dimension()
                )
                if isinstance(dim, int) and dim > 0:
                    self._dimension = dim
                self._model = model
            except Exception as exc:
                logger.error("Failed loading SentenceTransformer (%s): %s", self.model_name, exc)
                raise

    @staticmethod
    def _deterministic_test_vectors(texts: list[str], dim: int = FALLBACK_HASH_DIM) -> np.ndarray:
        """Feature-hashed unit vector used strictly when UPASTHITI_TEST_OFFLINE_EMBEDDER=1 in unit tests."""
        mat = np.zeros((len(texts), dim), dtype="float32")
        for row_idx, txt in enumerate(texts):
            tokens = [t for t in txt.lower().split() if t]
            if not tokens:
                mat[row_idx, 0] = 1.0
                continue
            for tok in tokens:
                digest = hashlib.sha256(tok.encode("utf-8")).digest()
                idx = int.from_bytes(digest[:4], "little") % dim
                sign = 1.0 if (digest[4] & 1) == 0 else -1.0
                mat[row_idx, idx] += sign
            norm = float(np.linalg.norm(mat[row_idx]))
            if norm > 0:
                mat[row_idx] /= norm
        return mat

    def encode(self, texts: list[str], batch_size: int = 32) -> np.ndarray:
        if not texts:
            return np.zeros((0, self._dimension), dtype="float32")
        single_key: Optional[str] = texts[0] if len(texts) == 1 else None
        if single_key is not None:
            with self._cache_lock:
                cached = self._query_cache.get(single_key)
                if cached is not None:
                    self._query_cache.move_to_end(single_key)
                    return cached

        self._load_model()
        if self._using_fallback_hash:
            vecs = self._deterministic_test_vectors(texts, self._dimension)
        else:
            assert self._model is not None
            vecs = self._model.encode(
                texts,
                batch_size=batch_size,
                show_progress_bar=False,
                normalize_embeddings=True,
                convert_to_numpy=True,
            )
            vecs = np.asarray(vecs, dtype="float32")
            norms = np.linalg.norm(vecs, axis=1, keepdims=True)
            norms[norms == 0] = 1.0
            vecs = vecs / norms

        if single_key is not None:
            with self._cache_lock:
                self._query_cache[single_key] = vecs
                self._query_cache.move_to_end(single_key)
                while len(self._query_cache) > MAX_QUERY_EMBED_CACHE:
                    self._query_cache.popitem(last=False)
        return vecs

    def reset_for_tests(self) -> None:
        self._model = None
        self._using_fallback_hash = False
        with self._cache_lock:
            self._query_cache.clear()


embedding_service = EmbeddingService()
