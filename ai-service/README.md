# Upasthiti AI Microservice (`ai-service/`)

FastAPI internal microservice powering **Upasthiti AI** (`gemini-3.1-flash-lite` + CPU SentenceTransformer FAISS + BM25 Hybrid RAG + deterministic academic engines).

- **Start standalone:** `npm run ai:server` (from repo root) or `ai-service\.venv\Scripts\python.exe -m uvicorn app.main:app --app-dir ai-service --host 127.0.0.1 --port 8000`
- **API Key Path:** Paste your free-tier Google AI Studio key into `GEMINI_API_KEY=` inside `ai-service/.env` (see `.env.example`).
- **Tests:** `npm run ai:test`
- **RAG Benchmark:** `npm run ai:eval`
- **Seed Synthetic Data:** `npm run ai:seed`
