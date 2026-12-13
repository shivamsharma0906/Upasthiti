from __future__ import annotations

import time
from typing import Any

from app.core.config import get_settings
from app.core.security import VerifiedActor
from app.evaluation.evaluation_dataset import build_evaluation_dataset
from app.evaluation.retrieval_metrics import hit_rate_at_k, mean_metric, precision_at_k, recall_at_k, reciprocal_rank
from app.rag.pipeline import rag_pipeline
from app.rag.retriever import hybrid_retriever
from app.services.academic_service import classify_academic_intent
from app.services.document_service import seed_sample_academic_documents
from app.tools.attendance_tools import calculate_missable_lectures, calculate_required_consecutive


async def run_full_benchmark(top_k: int = 5) -> dict[str, Any]:
    """
    Execute reproducible offline + local RAG evaluation comparing BM25, Dense Semantic,
    and Hybrid RRF retrieval, plus intent accuracy, attendance math accuracy, and abstention checks.
    Does NOT fabricate or hardcode scores.
    """
    seed_sample_academic_documents()
    settings = get_settings()
    dataset = build_evaluation_dataset()

    eval_actor = VerifiedActor(
        user_id="eval-benchmark-actor",
        role="student",
        first_name="Evaluator",
        department="Computer Science & Engineering",
        is_synthetic_demo=True,
    )

    doc_items = [d for d in dataset if "expected_doc" in d]
    att_items = [d for d in dataset if d.get("category") == "attendance_math" and "attended" in d]
    intent_items = [d for d in dataset if "expected_intent" in d]
    unans_items = [d for d in dataset if d.get("expected_unanswerable")]

    retrieval_results: dict[str, dict[str, Any]] = {}
    for mode in ("keyword", "semantic", "hybrid"):
        p_scores, r_scores, mrr_scores, hr_scores, latencies = [], [], [], [], []
        citation_hits = 0

        for item in doc_items:
            relevant = {str(item["expected_doc"])}
            t0 = time.perf_counter()
            hits, _ = hybrid_retriever.retrieve(
                query=str(item["query"]),
                actor=eval_actor,
                mode=mode,  # type: ignore[arg-type]
                top_k=top_k,
            )
            latencies.append((time.perf_counter() - t0) * 1000.0)
            retrieved_doc_ids = [str(h.chunk["document_id"]) for h in hits]
            # Deduplicate ordered docs while preserving rank for document-level metrics
            seen_docs: list[str] = []
            for did in retrieved_doc_ids:
                if did not in seen_docs:
                    seen_docs.append(did)

            p_scores.append(precision_at_k(retrieved_doc_ids, relevant, top_k))
            r_scores.append(recall_at_k(seen_docs, relevant, top_k))
            mrr_scores.append(reciprocal_rank(seen_docs, relevant))
            hr_scores.append(hit_rate_at_k(seen_docs, relevant, top_k))
            if hits and hits[0].chunk.get("document_id") in relevant:
                citation_hits += 1

        retrieval_results[mode] = {
            f"precision_at_{top_k}": mean_metric(p_scores),
            f"recall_at_{top_k}": mean_metric(r_scores),
            "mrr": mean_metric(mrr_scores),
            f"hit_rate_at_{top_k}": mean_metric(hr_scores),
            "top1_citation_accuracy": round(citation_hits / max(1, len(doc_items)), 4),
            "avg_retrieval_latency_ms": round(sum(latencies) / max(1, len(latencies)), 2),
            "evaluated_queries": len(doc_items),
        }

    # Evaluate deterministic attendance math accuracy
    math_correct = 0
    for item in att_items:
        att = int(item["attended"])
        tot = int(item["total"])
        req = float(item["required_pct"])
        pct = round((att / tot) * 100.0, 2) if tot > 0 else None
        missable = calculate_missable_lectures(att, tot, req)
        needed = calculate_required_consecutive(att, tot, req)
        if pct == item["expected_current_pct"] and missable == item["expected_missable"] and needed == item["expected_needed"]:
            math_correct += 1

    # Evaluate intent classification accuracy
    intent_correct = 0
    for item in intent_items:
        res = classify_academic_intent(str(item["query"]), has_selected_documents=("expected_doc" in item))
        if res.intent == item["expected_intent"]:
            intent_correct += 1

    # Evaluate unanswerable question abstention (local RAG confidence gate)
    abstained = 0
    e2e_latencies = []
    for item in unans_items:
        t0 = time.perf_counter()
        ans = await rag_pipeline.answer_question(
            query=str(item["query"]),
            actor=eval_actor,
            mode="hybrid",
        )
        e2e_latencies.append((time.perf_counter() - t0) * 1000.0)
        if ans.insufficient_evidence:
            abstained += 1

    return {
        "total_evaluation_questions": len(dataset),
        "splits": {
            "document_retrieval_and_qa": len(doc_items),
            "attendance_math": len(att_items),
            "intent_classification": len(intent_items),
            "unanswerable_abstention": len(unans_items),
        },
        "embedding_model": settings.embedding_model,
        "chunk_size": settings.chunk_size,
        "chunk_overlap": settings.chunk_overlap,
        "top_k": top_k,
        "retrieval_comparison": retrieval_results,
        "attendance_calculation_accuracy": round(math_correct / max(1, len(att_items)), 4),
        "intent_classification_accuracy": round(intent_correct / max(1, len(intent_items)), 4),
        "unanswerable_abstention_rate": round(abstained / max(1, len(unans_items)), 4),
        "avg_rag_pipeline_latency_ms": round(sum(e2e_latencies) / max(1, len(e2e_latencies)), 2),
        "not_evaluated_metrics": (
            ["gemini_end_to_end_token_usage"] if not settings.has_gemini_key else []
        ),
        "is_synthetic_dataset": True,
    }
