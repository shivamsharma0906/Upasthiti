# Upasthiti AI — Windows & Cross-Platform Setup Guide

## 1. Prerequisites

- **Node.js** 18+ and `npm`
- **Python** 3.11+ (verified locally with Python 3.13)
- **PostgreSQL** (optional for database-backed mode; Upasthiti also supports local JSON persistence)
- A **Google AI Studio Free-Tier Gemini API Key** (optional for live Gemini inference; offline Hybrid RAG & deterministic analytics run without it)

## 2. Install Node & Python Dependencies

### Frontend & Express Backend

```powershell
npm install
```

### Python FastAPI AI Service (`ai-service/`)

On Windows PowerShell:

```powershell
python -m venv ai-service\.venv
ai-service\.venv\Scripts\python.exe -m pip install --upgrade pip
ai-service\.venv\Scripts\python.exe -m pip install torch --index-url https://download.pytorch.org/whl/cpu
ai-service\.venv\Scripts\python.exe -m pip install -r ai-service\requirements.txt
```

## 3. Configure Environment Variables

### AI Service Environment (`ai-service/.env`)

Copy the template if `ai-service/.env` does not exist:

```powershell
Copy-Item ai-service\.env.example ai-service\.env
```

Edit `c:\Users\SHIVAM\Desktop\projects\Upasthiti\Upasthiti\ai-service\.env` manually and paste your free-tier key into `GEMINI_API_KEY=`:

```dotenv
GEMINI_API_KEY=your_google_ai_studio_free_tier_key_here
GEMINI_MODEL=gemini-3.1-flash-lite
AI_PROVIDER=gemini
AI_SERVICE_PORT=8000
AI_SERVICE_SECRET=upasthiti_local_internal_secret_change_me
AI_ENABLED=true
AI_DEMO_MODE=true
AI_ALLOW_EXTERNAL_DATA=false
EMBEDDING_MODEL=sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2
VECTOR_STORE=faiss
FAISS_INDEX_PATH=./data/vector_indexes
RAG_TOP_K=5
CHUNK_SIZE=800
CHUNK_OVERLAP=150
MAX_UPLOAD_MB=10
MAX_OUTPUT_TOKENS=2048
```

> **Note for Synthetic Recruiter Demo with Gemini:** Set `AI_ALLOW_EXTERNAL_DATA=true` inside `ai-service/.env` only when running the synthetic demo dataset with non-sensitive educational notes. Keep `AI_ALLOW_EXTERNAL_DATA=false` for real institutional student records.

### Express Backend Environment (`server/.env`)

Ensure `AI_SERVICE_URL` and `AI_SERVICE_SECRET` in `server/.env` match `ai-service/.env`:

```dotenv
AI_SERVICE_URL=http://127.0.0.1:8000
AI_SERVICE_SECRET=upasthiti_local_internal_secret_change_me
```

## 4. Initialize Synthetic Dataset & Sample Document Indexes

```powershell
npm run ai:seed
```

## 5. Run Upasthiti 3.0

### Unified Development Startup (Frontend + Express Backend + AI Service)

```powershell
npm run dev:all
```

### Separate Terminal Startup Commands

Terminal 1 (Express Backend):
```powershell
npm run server
```

Terminal 2 (React Frontend):
```powershell
npm run dev
```

Terminal 3 (Python FastAPI AI Service):
```powershell
npm run ai:server
```

## 6. Run Tests & RAG Benchmark

```powershell
# Python AI tests (Pytest)
npm run ai:test

# RAG & Academic Evaluation Benchmark (BM25 vs Dense vs Hybrid)
npm run ai:eval

# Full-stack JS/TS tests (Vitest + Supertest + RTL)
npm test
```

## 7. Troubleshooting (Windows)

- **PyTorch / SentenceTransformer install size:** Installing CPU-only PyTorch (`--index-url https://download.pytorch.org/whl/cpu`) saves ~2 GB compared to CUDA builds.
- **First HuggingFace download:** On first real RAG index build, `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2` downloads locally (~470 MB cached in `~/.cache/huggingface`).
- **`AI Offline` banner in chat:** Verify Terminal 3 (`npm run ai:server`) is listening on `127.0.0.1:8000` and `AI_SERVICE_SECRET` matches between `server/.env` and `ai-service/.env`.
- **Quota exhausted message:** Free-tier limits reset periodically. Attendance calculations, study plans, and local FAISS/BM25 retrieval keep working.
