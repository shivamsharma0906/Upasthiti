from contextlib import asynccontextmanager
import os
import threading

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import analytics, chat, documents, health, quizzes, study_plans
from app.core.config import get_settings
from app.core.logging import logger
from app.rag.embeddings import embedding_service
from app.services.document_service import seed_sample_academic_documents
from app.services.synthetic_data import generate_synthetic_dataset


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    logger.info("Starting Upasthiti AI service (provider=%s, model=%s, demo=%s)", settings.ai_provider, settings.gemini_model, settings.ai_demo_mode)
    if settings.ai_demo_mode:
        syn_path = settings.resolved_synthetic_dir / "dataset.json"
        if not syn_path.exists():
            try:
                generate_synthetic_dataset()
                logger.info("Generated initial isolated synthetic demonstration dataset.")
            except Exception as exc:
                logger.warning("Synthetic demo generation skipped on startup: %s", exc)
        # Sample documents are indexed lazily or when pre-cached so server boot stays fast
        try:
            seed_sample_academic_documents()
        except Exception as exc:
            logger.warning("Sample document indexing deferred: %s", exc)
    if os.environ.get("UPASTHITI_TEST_OFFLINE_EMBEDDER") != "1":
        threading.Thread(target=embedding_service._load_model, daemon=True).start()
    yield


app = FastAPI(
    title="Upasthiti 3.0 AI Service",
    description="Authenticated internal FastAPI service for Upasthiti AI Copilot, Hybrid RAG, Attendance Analytics, Quizzes, and Study Planning.",
    version="3.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://127.0.0.1:5000", "http://localhost:5000"],
    allow_credentials=False,
    allow_methods=["GET", "POST", "PATCH", "DELETE"],
    allow_headers=["*"],
)

app.include_router(health.router)
app.include_router(chat.router)
app.include_router(documents.router)
app.include_router(quizzes.router)
app.include_router(study_plans.router)
app.include_router(analytics.router)
