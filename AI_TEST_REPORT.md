# Upasthiti AI — Automated & Runtime Test Report

## 1. Summary of Executed Verification Suites

All checks below were executed directly in the workspace against isolated test fixtures or synthetic demonstration data (zero live user records modified, zero skipped tests). Live Google Gemini API calls remain **mocked inside Pytest only** because `GEMINI_API_KEY` in `ai-service/.env` is intentionally blank.

| Suite / Command | Scope Covered | Result | Details |
| --- | --- | --- | --- |
| `npm run typecheck` | Frontend (`tsconfig.app.json`) & Express Backend (`server/tsconfig.json`) | **PASSED (exit 0)** | Zero TypeScript errors across `UpasthitiAI.tsx`, `aiApi.ts`, `ResultCards.tsx`, `SafeMarkdown.tsx`, `aiRoutes.ts` |
| `npm run lint` | ESLint across full JS/TS repo | **PASSED (0 errors)** | 10 pre-existing `react-refresh/only-export-components` warnings in UI primitives / `AuthContext.tsx`; zero errors |
| `npm test` (Vitest) | `tests/backend/api.test.ts` (10 tests) + `tests/frontend/core.test.tsx` (11 tests) | **PASSED (21 / 21)** | Includes JWT auth enforcement, RBAC evaluation block (`403`), offline AI degradation (`503`), and `UpasthitiAI` UI welcome + 6 prompt cards |
| `npm run ai:test` (Pytest) | `ai-service/tests/test_ai_service.py` (8 integration/unit tests) | **PASSED (8 / 8)** | Covers `/health`, internal secret + spoofed actor rejection (`401`/`403`), missing Gemini key + mocked `QuotaExhaustedError`, FAISS + BM25 hybrid retrieval + citations + deletion + isolation, English/Hindi/Hinglish detection, zero-attendance math (`has_records: False`), synthetic dataset date ceiling, study planner non-overlap, quiz grading, and conversation isolation |
| `npm run ai:seed` | `ai-service/app/services/synthetic_data.py` | **PASSED (exit 0)** | Generated `500` students, `30` faculty, `5` depts, `15` sections, `30` subjects, `1,365` sessions, `37,052` attendance records |
| `npm run ai:eval` | `ai-service/app/evaluation/benchmark.py` | **PASSED (exit 0)** | Evaluated 105 queries using real CPU `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2`, FAISS `IndexFlatIP`, and BM25 |
| `npx prisma validate` | `prisma/schema.prisma` | **PASSED (exit 0)** | Validated all core + 11 new AI Copilot models against an ephemeral local connection string |
| `npm run build:all` | Vite production bundle + `tsc -p server/tsconfig.json` | **PASSED (exit 0)** | Generated lazy-split `dist/assets/UpasthitiAI-*.js` (`562.18 kB`, gzip `166.91 kB`) and compiled `server/dist/` |
| Notebook check | `ai-service/notebooks/upasthiti_rag_evaluation.ipynb` | **VALIDATED JSON** | Valid nbformat v4 schema (`10` cells) via `nbformat.read` |
| Live Express + FastAPI HTTP smoke test | Compiled `server/dist/index.js` + FastAPI `uvicorn` (`smoke.cjs`) | **PASSED all HTTP calls (`200`)** | Verified `/api/ai/health` (`documents=6, chunks=18`), login (`200`), attendance simulation (`200 ATTENDANCE_SIMULATION 1`), hybrid document RAG (`200 DOCUMENT_QUESTION 5` citations), 7-day study planner (`200`, `21` tasks), and offline quiz generation (`200`, `5` MCQs) |

---

## 2. Not Tested / Blocked Without Credentials

- **Live Google Gemini Cloud Generation (`gemini-3.1-flash-lite`):** **BLOCKED** pending manual user entry of `GEMINI_API_KEY` inside `ai-service/.env`. Verified via mocked `google-genai` client calls inside `ai-service/tests/test_ai_service.py` (including quota-exhaustion string `"Upasthiti AI has temporarily reached its usage limit. Please try again later."`).
- **Live PostgreSQL Server Migration Execution:** **NOT TESTED** against a running PostgreSQL instance (`DATABASE_URL` not configured for a live server in local `server/.env`); schema syntax (`npx prisma validate`) and SQL migration (`prisma/migrations/0002_ai_copilot/migration.sql`) are ready.
- **Live Interactive Browser Click-Through Screenshot Verification:** Headless Playwright browser execution was not run (`playwright` is not installed in `node_modules`). React DOM rendering for `UpasthitiAI` was verified under `jsdom` via Vitest + React Testing Library.
