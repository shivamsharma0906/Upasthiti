# Upasthiti 3.0

### Intelligent Academic Copilot, QR Attendance & Operations Platform

Upasthiti 3.0 extends the Upasthiti academic management platform (**students, faculty, and administrators**) with **Upasthiti AI** — a source-grounded, privacy-aware academic copilot powered by Google Gemini (`gemini-3.1-flash-lite` free tier), local multilingual embeddings (`sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2`), FAISS + BM25 Hybrid Search, deterministic attendance mathematics, interactive practice quizzes, and personalized conflict-free study planning.

---

## Technology Stack

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, shadcn/ui, React Router v6, TanStack Query, Recharts, Lucide Icons, `react-markdown` + `rehype-sanitize`, `html5-qrcode`
- **Backend Gateway:** Node.js, Express, TypeScript, JWT (`jsonwebtoken`), `bcryptjs`, `multer`, sliding-window rate limiting
- **AI & RAG Microservice:** Python 3.11+ (FastAPI, Uvicorn), official `google-genai` SDK, `sentence-transformers`, `faiss-cpu`, `rank-bm25`, `pypdf`, `python-docx`, `Faker`, `Pandas`, `NumPy`, `scikit-learn`
- **Database Tooling:** PostgreSQL schema & migrations via Prisma ORM (`@prisma/client`), idempotent JSON-to-PostgreSQL importer, mutex-protected atomic JSON fallback store

---

## Local Development Setup (Windows & Cross-Platform)

### Prerequisites

- **Node.js** 18+ and `npm`
- **Python** 3.11+ (verified locally with Python 3.13)
- Optional for PostgreSQL mode: PostgreSQL 15+ and configured `DATABASE_URL`
- Optional for live LLM synthesis: Google AI Studio free-tier `GEMINI_API_KEY` (local deterministic academic tools and Hybrid RAG work without it)

### 1. Install Node & Python Dependencies

```powershell
npm install

python -m venv ai-service\.venv
ai-service\.venv\Scripts\python.exe -m pip install --upgrade pip
ai-service\.venv\Scripts\python.exe -m pip install torch --index-url https://download.pytorch.org/whl/cpu
ai-service\.venv\Scripts\python.exe -m pip install -r ai-service\requirements.txt
```

### 2. Configure Environment Variables

Copy the example templates (never commit real `.env` files):

```powershell
Copy-Item .env.example .env
Copy-Item server\.env.example server\.env
Copy-Item ai-service\.env.example ai-service\.env
```

- **Gemini API Key Location:** Open `ai-service\.env` manually and paste your free-tier key into `GEMINI_API_KEY=`. Set `AI_ALLOW_EXTERNAL_DATA=true` only when testing approved synthetic demo data.
- Leave `VITE_API_BASE` unset in local `.env` to proxy `/api` through Vite to Express (`PORT=5000`).
- Ensure `AI_SERVICE_URL=http://127.0.0.1:8000` and matching `AI_SERVICE_SECRET` exist in both `server\.env` and `ai-service\.env`.

### 3. Run All Services Together (`npm run dev:all`)

```powershell
npm run ai:seed     # One-time synthetic academic dataset initialization (500 students, 5 depts)
npm run dev:all     # Starts React frontend, Express API, and FastAPI AI service together
```

Or run each service in separate terminals:

```powershell
npm run server      # Terminal 1: Express API (:5000)
npm run client      # Terminal 2: Vite Frontend (:8080)
npm run ai:server   # Terminal 3: Python FastAPI AI Service (:8000)
```

---

## Verification, AI Evaluation & Builds

```powershell
# TypeScript, Lint & Full-Stack JS/TS Tests
npm run typecheck     # Frontend (tsconfig.app.json) + Backend (server/tsconfig.json)
npm run lint          # ESLint across repository
npm test              # Vitest + Supertest + React Testing Library

# Python AI Suite & Live RAG Benchmark
npm run ai:test       # Pytest unit & integration tests (ai-service/tests/)
npm run ai:eval       # Runs BM25 vs Dense FAISS vs Hybrid RRF over 105 evaluation queries

# Production Builds & Runtime
npm run build:all     # Builds frontend (dist/) + compiled Express backend (server/dist/)
npm run start:server  # Starts compiled production Express server
npm run preview       # Previews production frontend build
```

---

## Documentation Index

- **[AI Architecture](AI_ARCHITECTURE.md)** — React -> Express -> FastAPI -> Gemini / Local RAG topology and read-only tool allowlist.
- **[AI Setup Guide](AI_SETUP.md)** — Windows `.venv` setup, `.env` keys, startup scripts, and troubleshooting.
- **[RAG Pipeline](RAG_PIPELINE.md)** — Document extraction, token-safe chunking, multilingual CPU embeddings, FAISS + BM25 RRF fusion, and citation verification.
- **[AI Evaluation](AI_EVALUATION.md)** — 105-question evaluation benchmark comparing BM25, Dense FAISS, and Hybrid retrieval.
- **[AI Privacy & Governance](AI_PRIVACY.md)** — PII filtering, free-tier safeguards, and institutional data isolation.
- **[AI API Documentation](AI_API_DOCUMENTATION.md)** — `/api/ai/*` Express proxy and internal FastAPI endpoint contracts.
- **[AI Test Report](AI_TEST_REPORT.md)** — Detailed Pytest, Vitest, Supertest, build, and runtime check results.
- **[AI Implementation Report](AI_IMPLEMENTATION_REPORT.md)** — Delivered features, database changes, limitations, and verification status.
- **[Production Audit Report](PRODUCTION_AUDIT.md)** | **[Deployment Guide](DEPLOYMENT.md)** | **[Database & Migration Guide](DATABASE_MIGRATION.md)**

---

## Project Structure

```text
Upasthiti/
├── src/
│   ├── components/ai/    # SafeMarkdown & interactive Recharts/quiz/study-plan cards
│   ├── components/       # UI primitives, layout shell (Sidebar/Header/MobileNav), QR/session modals
│   ├── lib/              # Centralized API client, aiApi.ts, timetable matching, attendance math
│   └── pages/            # Auth, QR scanner, UpasthitiAI workspace, student/faculty/admin portals
├── server/
│   └── src/              # Express app, aiRoutes.ts proxy, auth/JWT/RBAC, rate limiting, storage mutex
├── ai-service/
│   ├── app/              # FastAPI routers, Gemini client, Hybrid RAG, academic tools, synthetic generator
│   ├── data/             # Sample academic notes, FAISS index directory, synthetic demo dataset
│   ├── notebooks/        # Reproducible Jupyter notebook (upasthiti_rag_evaluation.ipynb)
│   └── tests/            # Pytest test suite
├── prisma/
│   ├── schema.prisma     # PostgreSQL relational schema (core + AI Copilot tables)
│   └── migrations/       # Version-controlled SQL migrations
└── scripts/
    ├── dev-all.js        # Launches Express + Vite + FastAPI AI service concurrently
    └── migrate-json-to-pg.ts
```
