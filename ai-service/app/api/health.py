from fastapi import APIRouter

from app.core.config import get_settings
from app.rag.embeddings import embedding_service
from app.rag.vector_store import vector_store

router = APIRouter(tags=["health"])


@router.get("/health")
def ai_health() -> dict:
    settings = get_settings()
    syn_summary_path = settings.resolved_synthetic_dir / "summary.json"
    return {
        "ok": True,
        "service": "upasthiti-ai",
        "ai_enabled": settings.ai_enabled,
        "ai_provider": settings.ai_provider,
        "model": settings.gemini_model,
        "gemini_configured": settings.has_gemini_key,
        "demo_mode": settings.ai_demo_mode,
        "allow_external_data": settings.ai_allow_external_data,
        "embedding_model": settings.embedding_model,
        "embedding_loaded": embedding_service.is_loaded,
        "vector_store": settings.vector_store,
        "index_stats": vector_store.stats(),
        "synthetic_dataset_ready": syn_summary_path.exists(),
    }
