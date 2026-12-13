# Upasthiti 3.0 — AI Architecture (`Upasthiti AI`)

## 1. High-Level Topology

```
+-----------------------------+
|  React 18 + TypeScript UI   |  src/pages/UpasthitiAI.tsx
|  ResultCards + SafeMarkdown |  src/lib/aiApi.ts
+--------------+--------------+
               | HTTPS / JWT (ems_token)
               v
+-----------------------------+
|   Express API Gateway (:5000)|  server/src/aiRoutes.ts
|  - Auth & Role Verification |  - Scoped academic_context extraction
|  - PII Filtering & Multer   |  - Shared X-AI-Service-Secret
+--------------+--------------+
               | HTTP / Internal Secret + X-Verified-* Headers
               v
+-----------------------------+
| Python FastAPI AI (:8000)   |  ai-service/app/main.py
|  - Intent Router (15 types) |  - GeminiService (google-genai)
|  - Deterministic Math Engine|  - Hybrid RAG (FAISS + BM25 + RRF)
|  - Study Planner & Quizzes  |  - Synthetic Academic Data Generator
+--------------+--------------+
               | Optional External Calls (Synthetic/Non-Sensitive Only)
               v
+-----------------------------+
| Google Gemini Developer API |  gemini-3.1-flash-lite (Free Tier)
+-----------------------------+
```

## 2. Zero-Trust Identity & Security Boundary

1. **No Browser-Trusted Identity:** The React client sends only the user prompt, optional selected `document_ids`, language, style, and mode. It never sends trusted `role`, `department`, or other students' IDs.
2. **Express Verification:** `server/src/aiRoutes.ts` protects every `/api/ai/*` endpoint using `requireAuth()`. It derives `VerifiedActor` and scoped `academic_context` directly from JWT-authenticated server records in `server/src/storage.ts`.
3. **Internal Service Verification:** FastAPI validates `X-AI-Service-Secret` and confirms `enforce_request_identity()` so request payload identities strictly match `X-Verified-User-Id` and `X-Verified-Role`.
4. **No Arbitrary DB / SQL Generation:** The LLM never generates SQL or receives database credentials. Only an explicit allowlist of read-only Python functions under `ai-service/app/tools/` can execute:
   - `get_attendance_summary`
   - `get_subject_attendance`
   - `calculate_attendance_impact`
   - `get_today_timetable`
   - `get_weekly_timetable`
   - `get_next_class`
   - `get_pending_assignments`
   - `get_upcoming_exams`
   - `get_course_materials`
   - `search_documents`
   - `get_authorized_class_analytics` (restricted to `teacher` / `admin`)

## 3. Core Service Modules (`ai-service/app/`)

| Layer | File(s) | Responsibility |
| --- | --- | --- |
| API Routers | `api/chat.py`, `documents.py`, `quizzes.py`, `study_plans.py`, `analytics.py`, `health.py` | Internal FastAPI endpoints & streaming NDJSON |
| Core Security & Config | `core/config.py`, `core/security.py`, `core/exceptions.py`, `core/logging.py` | Pydantic settings, per-user rate limit (`usage_guard`), PII scrubber, external privacy gate |
| LLM Provider | `services/gemini_service.py` | `google-genai` SDK wrapper (`gemini-3.1-flash-lite`), timeouts, retries, quota exhaustion handling |
| Deterministic Academic Engines | `tools/attendance_tools.py`, `tools/timetable_tools.py`, `tools/assignment_tools.py`, `tools/subject_tools.py`, `services/study_planner.py` | Exact attendance fractions, zero-record handling, non-overlapping study schedule allocation |
| RAG Pipeline | `rag/pdf_loader.py`, `text_cleaner.py`, `chunking.py`, `embeddings.py`, `vector_store.py`, `retriever.py`, `reranker.py`, `citation_builder.py`, `pipeline.py` | Local document parsing, CPU embeddings, persistent FAISS + JSON store, BM25 + RRF hybrid search, citation verification |
| Interactive Practice & Chat State | `services/quiz_service.py`, `services/conversation_service.py`, `services/academic_service.py`, `services/chat_service.py` | Quiz schema validation & objective grading, conversation persistence, 15-intent deterministic routing |
| Synthetic Data & Evaluation | `services/synthetic_data.py`, `evaluation/retrieval_metrics.py`, `evaluation/evaluation_dataset.py`, `evaluation/benchmark.py` | Reproducible 500-student Indian academic dataset + 105-question evaluation suite |

## 4. Resilience & Degraded Mode

- If `GEMINI_API_KEY` is blank or free-tier quota is exhausted, deterministic attendance math, timetable lookup, assignment queries, study planner, and local extractive RAG answers continue operating offline without failing core Upasthiti modules.
- If the FastAPI `ai-service` process is offline, Express `/api/ai/*` returns HTTP `503` with structured error metadata and existing student/teacher/admin attendance routes remain 100% operational.
