# Upasthiti 3.0 — AI Copilot Implementation Report

## 1. Features Implemented & Preserved

- **Dedicated FastAPI Microservice (`ai-service/`):** Built behind authenticated Express `/api/ai/*` routes (`server/src/aiRoutes.ts`) enforcing `X-AI-Service-Secret` and verified JWT identity (`X-Verified-User-Id`, `X-Verified-Role`).
- **Google Gemini Integration (`gemini-3.1-flash-lite` via `google-genai`):** Configurable provider abstraction with external data privacy gate, PII scrubbing, timeouts, transient retries, and quota-exhaustion message handling.
- **Hybrid RAG Document Intelligence:** Supports `.pdf`, `.txt`, `.docx`, and `.md` up to `10 MB`; local CPU multilingual embeddings (`sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2`), persistent FAISS `IndexFlatIP`, JSON chunk metadata, `BM25Okapi` technical keyword search, RRF fusion, deduplication reranker, clickable citations, and abstention gate (`"I could not find enough information in the selected documents to answer this confidently."`).
- **Deterministic Academic Tools & Attendance Simulation Engine:** Zero LLM reliance for attendance fractions, division-by-zero safety, `missable_classes`, `classes_needed_for_target`, timetable matching, upcoming lecture lookup, assignments, and role-gated (`teacher`/`admin`) classroom analytics.
- **AI Practice Quiz Generator & Interactive Grader:** Structured JSON schema validation, distinct MCQ options, pre-submission answer hiding, objective scoring, topic breakdown, advisory short/viva feedback, and quiz history.
- **Deterministic Conflict-Free Study Planner:** Schedules daily, 7-day, 14-day, 30-day, and exam-focused blocks avoiding active timetable classes, with checklist persistence and PDF print export.
- **Multilingual & Hinglish Support:** Auto/manual support for English, Hindi (Devanagari), and Hinglish plus 7 explanation styles (`simple`, `detailed`, `exam`, `interview`, `short_notes`, `step_by_step`, `viva`), sanitized via `rehype-sanitize`.
- **Upasthiti AI Workspace (`src/pages/UpasthitiAI.tsx`):** Accessible via `/ai` across Student, Faculty, and Admin sidebars (`Sidebar.tsx`) and quick header button (`Header.tsx`), preserving existing dashboards, QR attendance, Faculty assignments, and JSON data intact.
- **AI Evaluation & Recruiter Lab Showcase:** Restricted teacher/admin tab in `/ai` plus `ai:eval` benchmark script and Jupyter notebook (`ai-service/notebooks/upasthiti_rag_evaluation.ipynb`).

## 2. Database Schema Changes (`prisma/schema.prisma` & `prisma/migrations/0002_ai_copilot/migration.sql`)

Added 11 relational entities linked to `User`:
`AIConversation`, `AIMessage`, `AIDocument`, `DocumentChunk`, `AICitation`, `AIQuiz`, `AIQuizAttempt`, `AIStudyPlan`, `AIStudyTask`, `AIFeedback`, and `AIUsage`.

## 3. Manual Configuration Path for Your Gemini API Key

Enter your Google AI Studio free-tier key manually at:
- **`c:\Users\SHIVAM\Desktop\projects\Upasthiti\Upasthiti\ai-service\.env`** -> set `GEMINI_API_KEY=<your_key>`
- To test Gemini with the synthetic demo corpus and sample notes, set `AI_ALLOW_EXTERNAL_DATA=true` inside that same file (keep `false` for confidential institutional environments).

## 4. Exact Windows Startup Commands

```powershell
# Optional once (synthetic dataset already seeded at ai-service/data/synthetic/)
npm run ai:seed

# Recommended: launch Express API, React Frontend, and Python FastAPI AI service together
npm run dev:all

# Or run separately in 3 terminals:
npm run server      # Express Backend (:5000)
npm run client      # React Vite Frontend (:8080)
npm run ai:server   # FastAPI AI Service (:8000)
```

## 5. Remaining Limitations

1. Live Gemini responses and token accounting remain blocked until `GEMINI_API_KEY` is entered locally in `ai-service/.env`.
2. AI conversation, quiz, study plan, and vector metadata persist locally on disk (`ai-service/data/state/` and `ai-service/data/vector_indexes/`) until PostgreSQL (`DATABASE_URL`) is provisioned and Prisma migrations are applied.
3. Cold first-time CPU load of `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2` (~470 MB cached locally) takes ~30–55 seconds in a background thread after `uvicorn` boot; subsequent document queries run in ~43 ms.
