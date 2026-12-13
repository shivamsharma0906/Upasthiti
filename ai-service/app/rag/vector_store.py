from __future__ import annotations

import hashlib
import json
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

import faiss
import numpy as np

from app.core.config import get_settings
from app.core.security import VerifiedActor
from app.rag.chunking import ChunkItem
from app.rag.embeddings import embedding_service


class PersistentVectorStore:
    """
    Persistent FAISS IndexFlatIP + safe JSON metadata store (never uses pickle).
    Enforces strict document access isolation before retrieval.
    """

    def __init__(self, index_dir: Optional[Path] = None) -> None:
        self._custom_dir = index_dir
        self._lock = threading.RLock()
        self._documents: dict[str, dict[str, Any]] = {}
        self._chunks: list[dict[str, Any]] = []
        self._index: Optional[faiss.IndexFlatIP] = None
        self._loaded = False
        self._version: int = 0

    @property
    def version(self) -> int:
        return self._version

    @property
    def base_dir(self) -> Path:
        return self._custom_dir or get_settings().resolved_index_dir

    @property
    def docs_file(self) -> Path:
        return self.base_dir / "documents.json"

    @property
    def chunks_file(self) -> Path:
        return self.base_dir / "chunks.json"

    @property
    def faiss_file(self) -> Path:
        return self.base_dir / "index.faiss"

    def ensure_loaded(self) -> None:
        if self._loaded:
            return
        with self._lock:
            if self._loaded:
                return
            self.base_dir.mkdir(parents=True, exist_ok=True)
            if self.docs_file.exists():
                self._documents = json.loads(self.docs_file.read_text(encoding="utf-8"))
            else:
                self._documents = {}

            if self.chunks_file.exists():
                self._chunks = json.loads(self.chunks_file.read_text(encoding="utf-8"))
            else:
                self._chunks = []

            if self.faiss_file.exists() and len(self._chunks) > 0:
                self._index = faiss.read_index(str(self.faiss_file))
            else:
                self._index = None
            self._loaded = True

    def _persist_locked(self) -> None:
        self.base_dir.mkdir(parents=True, exist_ok=True)
        self.docs_file.write_text(json.dumps(self._documents, indent=2), encoding="utf-8")
        self.chunks_file.write_text(json.dumps(self._chunks, indent=2), encoding="utf-8")
        if self._index is not None and self._index.ntotal > 0:
            faiss.write_index(self._index, str(self.faiss_file))
        elif self.faiss_file.exists():
            self.faiss_file.unlink()

    @staticmethod
    def compute_hash(payload: bytes) -> str:
        return hashlib.sha256(payload).hexdigest()

    @staticmethod
    def can_access_document(doc: dict[str, Any], actor: VerifiedActor) -> bool:
        if actor.role == "admin":
            return True
        if doc.get("owner_id") == actor.user_id:
            return True
        # Shared institutional/synthetic course reference docs only if non-sensitive and matching scope
        if doc.get("is_shared_academic") and not doc.get("is_sensitive"):
            dept = doc.get("department")
            if not dept or not actor.department or dept.lower() == actor.department.lower():
                return True
            if doc.get("is_synthetic_demo"):
                return True
        return False

    def find_duplicate(self, owner_id: str, file_hash: str) -> Optional[dict[str, Any]]:
        self.ensure_loaded()
        with self._lock:
            for doc in self._documents.values():
                if doc.get("owner_id") == owner_id and doc.get("file_hash") == file_hash:
                    return doc
        return None

    def add_document(
        self,
        *,
        document_id: str,
        owner_id: str,
        owner_role: str,
        department: Optional[str],
        subject: Optional[str],
        filename: str,
        file_ext: str,
        file_hash: str,
        byte_size: int,
        page_count: Optional[int],
        chunks: list[ChunkItem],
        is_synthetic_demo: bool = True,
        is_sensitive: bool = False,
        is_shared_academic: bool = False,
    ) -> dict[str, Any]:
        self.ensure_loaded()
        vectors = embedding_service.encode([c.text for c in chunks])
        dim = vectors.shape[1] if vectors.shape[0] > 0 else embedding_service.dimension

        doc_meta = {
            "document_id": document_id,
            "owner_id": owner_id,
            "owner_role": owner_role,
            "department": department,
            "subject": subject,
            "filename": filename,
            "file_ext": file_ext,
            "file_hash": file_hash,
            "byte_size": byte_size,
            "page_count": page_count,
            "chunk_count": len(chunks),
            "is_synthetic_demo": is_synthetic_demo,
            "is_sensitive": is_sensitive,
            "is_shared_academic": is_shared_academic,
            "status": "ready",
            "created_at": datetime.now(timezone.utc).isoformat(),
        }

        with self._lock:
            if self._index is None or self._index.d != dim:
                if self._chunks:
                    # Re-encode existing chunks cleanly if dimension changed
                    existing_vecs = embedding_service.encode([c["text"] for c in self._chunks])
                    self._index = faiss.IndexFlatIP(existing_vecs.shape[1])
                    self._index.add(existing_vecs)
                else:
                    self._index = faiss.IndexFlatIP(dim)

            start_vector_idx = len(self._chunks)
            if vectors.shape[0] > 0:
                self._index.add(vectors)

            for offset, c in enumerate(chunks):
                self._chunks.append(
                    {
                        "vector_idx": start_vector_idx + offset,
                        "chunk_id": c.chunk_id,
                        "document_id": c.document_id,
                        "filename": c.filename,
                        "subject": c.subject,
                        "page": c.page,
                        "text": c.text,
                        "token_count": c.token_count,
                    }
                )
            self._documents[document_id] = doc_meta
            self._persist_locked()
            self._version += 1

        return doc_meta

    def list_documents(self, actor: VerifiedActor) -> list[dict[str, Any]]:
        self.ensure_loaded()
        with self._lock:
            return [doc for doc in self._documents.values() if self.can_access_document(doc, actor)]

    def get_document(self, document_id: str, actor: VerifiedActor) -> Optional[dict[str, Any]]:
        self.ensure_loaded()
        with self._lock:
            doc = self._documents.get(document_id)
            if doc and self.can_access_document(doc, actor):
                return doc
        return None

    def get_document_chunks(
        self,
        actor: VerifiedActor,
        document_ids: Optional[list[str]] = None,
    ) -> list[dict[str, Any]]:
        self.ensure_loaded()
        with self._lock:
            allowed_ids = {
                doc_id
                for doc_id, doc in self._documents.items()
                if self.can_access_document(doc, actor)
                and (not document_ids or doc_id in document_ids)
            }
            return [c for c in self._chunks if c["document_id"] in allowed_ids]

    def delete_document(self, document_id: str, actor: VerifiedActor) -> bool:
        self.ensure_loaded()
        with self._lock:
            doc = self._documents.get(document_id)
            if not doc:
                return False
            if actor.role != "admin" and doc.get("owner_id") != actor.user_id:
                raise PermissionError("You do not have permission to delete this document.")

            del self._documents[document_id]
            remaining = [c for c in self._chunks if c["document_id"] != document_id]
            self._rebuild_index_locked(remaining)
            self._persist_locked()
            self._version += 1
            return True

    def _rebuild_index_locked(self, remaining_chunks: list[dict[str, Any]]) -> None:
        self._chunks = []
        if not remaining_chunks:
            self._index = None
            return
        vecs = embedding_service.encode([c["text"] for c in remaining_chunks])
        self._index = faiss.IndexFlatIP(vecs.shape[1])
        self._index.add(vecs)
        for idx, c in enumerate(remaining_chunks):
            self._chunks.append({**c, "vector_idx": idx})

    def dense_search(
        self,
        *,
        query: str,
        actor: VerifiedActor,
        document_ids: Optional[list[str]] = None,
        top_k: int = 5,
    ) -> list[tuple[dict[str, Any], float]]:
        self.ensure_loaded()
        with self._lock:
            if not self._chunks or self._index is None or self._index.ntotal == 0:
                return []

            allowed_doc_ids = {
                doc_id
                for doc_id, doc in self._documents.items()
                if self.can_access_document(doc, actor)
                and (not document_ids or doc_id in document_ids)
            }
            if not allowed_doc_ids:
                return []

        # Compute query embedding outside store lock so concurrent /health and metadata reads never block.
        q_vec = embedding_service.encode([query])

        with self._lock:
            if not self._chunks or self._index is None or self._index.ntotal == 0:
                return []
            search_k = min(len(self._chunks), max(top_k * 5, 25))
            scores, indices = self._index.search(q_vec, search_k)

            results: list[tuple[dict[str, Any], float]] = []
            for score, idx in zip(scores[0], indices[0]):
                if idx < 0 or idx >= len(self._chunks):
                    continue
                chunk = self._chunks[idx]
                if chunk["document_id"] not in allowed_doc_ids:
                    continue
                results.append((chunk, float(score)))
                if len(results) >= top_k:
                    break
            return results

    def stats(self) -> dict[str, int]:
        self.ensure_loaded()
        with self._lock:
            return {
                "documents": len(self._documents),
                "chunks": len(self._chunks),
                "vectors": int(self._index.ntotal) if self._index is not None else 0,
            }

    def reset_for_tests(self) -> None:
        with self._lock:
            self._documents.clear()
            self._chunks.clear()
            self._index = None
            self._loaded = False
            self._version += 1


vector_store = PersistentVectorStore()
