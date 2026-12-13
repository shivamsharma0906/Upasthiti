from __future__ import annotations

import re
import time
from dataclasses import dataclass
from typing import Any, Literal, Optional

from rank_bm25 import BM25Okapi

from app.core.security import VerifiedActor
from app.rag.vector_store import PersistentVectorStore, vector_store

TOKEN_RE = re.compile(r"[a-zA-Z0-9\+\*#]+")


def tokenize_technical(text: str) -> list[str]:
    """Tokenize text while preserving CS technical terms like C++, B+, A*, FCFS, SSTF, ACID."""
    return [tok.lower() for tok in TOKEN_RE.findall(text)]


@dataclass
class RetrievedChunk:
    chunk: dict[str, Any]
    score: float
    semantic_score: float = 0.0
    keyword_score: float = 0.0
    mode: str = "hybrid"


class HybridRetriever:
    """Supports Semantic (FAISS), Keyword (BM25), and Hybrid (RRF) retrieval."""

    def __init__(self, store: Optional[PersistentVectorStore] = None) -> None:
        self._store = store or vector_store

    def keyword_search(
        self,
        *,
        query: str,
        actor: VerifiedActor,
        document_ids: Optional[list[str]] = None,
        top_k: int = 5,
    ) -> list[RetrievedChunk]:
        chunks = self._store.get_document_chunks(actor, document_ids=document_ids)
        if not chunks:
            return []

        query_tokens = tokenize_technical(query)
        if not query_tokens:
            return []

        corpus = [tokenize_technical(c["text"]) for c in chunks]
        bm25 = BM25Okapi(corpus)
        raw_scores = bm25.get_scores(query_tokens)

        ranked_idx = sorted(
            range(len(chunks)),
            key=lambda i: float(raw_scores[i]),
            reverse=True,
        )[:top_k]

        results: list[RetrievedChunk] = []
        for idx in ranked_idx:
            s = float(raw_scores[idx])
            if s > 0.0:
                results.append(
                    RetrievedChunk(
                        chunk=chunks[idx],
                        score=s,
                        keyword_score=s,
                        mode="keyword",
                    )
                )
        return results

    def semantic_search(
        self,
        *,
        query: str,
        actor: VerifiedActor,
        document_ids: Optional[list[str]] = None,
        top_k: int = 5,
    ) -> list[RetrievedChunk]:
        dense_hits = self._store.dense_search(
            query=query,
            actor=actor,
            document_ids=document_ids,
            top_k=top_k,
        )
        return [
            RetrievedChunk(
                chunk=c,
                score=float(score),
                semantic_score=float(score),
                mode="semantic",
            )
            for c, score in dense_hits
        ]

    def hybrid_search(
        self,
        *,
        query: str,
        actor: VerifiedActor,
        document_ids: Optional[list[str]] = None,
        top_k: int = 5,
        rrf_k: int = 60,
    ) -> list[RetrievedChunk]:
        pool_k = max(top_k * 3, 12)
        dense_hits = self.semantic_search(
            query=query,
            actor=actor,
            document_ids=document_ids,
            top_k=pool_k,
        )
        bm25_hits = self.keyword_search(
            query=query,
            actor=actor,
            document_ids=document_ids,
            top_k=pool_k,
        )

        fused: dict[str, RetrievedChunk] = {}

        for rank, item in enumerate(dense_hits, start=1):
            cid = item.chunk["chunk_id"]
            rrf = 1.0 / (rrf_k + rank)
            fused[cid] = RetrievedChunk(
                chunk=item.chunk,
                score=rrf,
                semantic_score=item.semantic_score,
                keyword_score=0.0,
                mode="hybrid",
            )

        for rank, item in enumerate(bm25_hits, start=1):
            cid = item.chunk["chunk_id"]
            rrf = 1.0 / (rrf_k + rank)
            if cid in fused:
                fused[cid].score += rrf
                fused[cid].keyword_score = item.keyword_score
            else:
                fused[cid] = RetrievedChunk(
                    chunk=item.chunk,
                    score=rrf,
                    semantic_score=0.0,
                    keyword_score=item.keyword_score,
                    mode="hybrid",
                )

        ordered = sorted(fused.values(), key=lambda x: x.score, reverse=True)
        return ordered[:top_k]

    def retrieve(
        self,
        *,
        query: str,
        actor: VerifiedActor,
        document_ids: Optional[list[str]] = None,
        mode: Literal["hybrid", "semantic", "keyword"] = "hybrid",
        top_k: int = 5,
    ) -> tuple[list[RetrievedChunk], float]:
        t0 = time.perf_counter()
        if mode == "semantic":
            hits = self.semantic_search(query=query, actor=actor, document_ids=document_ids, top_k=top_k)
        elif mode == "keyword":
            hits = self.keyword_search(query=query, actor=actor, document_ids=document_ids, top_k=top_k)
        else:
            hits = self.hybrid_search(query=query, actor=actor, document_ids=document_ids, top_k=top_k)
        latency_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        return hits, latency_ms


hybrid_retriever = HybridRetriever()
