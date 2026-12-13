# Upasthiti AI — API Documentation

All browser requests route through the Express backend (`/api/ai/*`) guarded by `requireAuth()` JWT authentication. Express attaches `X-AI-Service-Secret` and verified user identity headers before forwarding to the internal FastAPI AI service (`http://127.0.0.1:8000`).

---

## 1. Health & Diagnostics

- **`GET /api/ai/health`** (Auth optional proxy to `/health`)
  Returns AI service reachability, active Gemini model name, whether `GEMINI_API_KEY` is configured (`gemini_configured`), embedding model name, and FAISS index stats (`documents`, `chunks`, `vectors`). Returns HTTP `503` `{ ok: false, service: "upasthiti-ai", error: "AI service offline" }` when the Python process is unreachable.

---

## 2. Chat & Conversation History

- **`POST /api/ai/chat`** (`requireAuth()`)
  - Body: `{ message, conversation_id?, document_ids?, language?, response_style?, retrieval_mode?, use_synthetic_demo?, synthetic_student_id? }`
  - Response: `{ conversation_id, message_id, intent, detected_language, answer_markdown, source_kind, data_mode, provider_used, model_used, latency_ms, token_usage, tools_invoked, citations, structured_cards, retrieval_comparison?, warning? }`
- **`POST /api/ai/chat/stream`** (`requireAuth()`)
  - Streams NDJSON events (`{"type":"delta","text":"..."}` followed by `{"type":"done","payload":{...}}` or `{"type":"error","error":"..."}`).
- **`GET /api/ai/conversations?search=`** (`requireAuth()`) — List user-owned pinned and recent conversations.
- **`GET /api/ai/conversations/:id`** (`requireAuth()`) — Fetch full message transcript for one conversation owned by the caller.
- **`PATCH /api/ai/conversations/:id`** (`requireAuth()`) — Update `{ title?, pinned? }`.
- **`DELETE /api/ai/conversations/:id`** (`requireAuth()`) — Delete one conversation.
- **`DELETE /api/ai/conversations`** (`requireAuth()`) — Clear all conversations owned by the authenticated user.
- **`POST /api/ai/feedback`** (`requireAuth()`) — Submit `{ conversation_id, message_id, rating: "helpful" | "not_helpful", comment? }`.

---

## 3. Document Intelligence & Hybrid Search

- **`GET /api/ai/documents`** (`requireAuth()`) — Lists documents accessible to the authenticated user (own uploads + approved shared/demo course materials).
- **`POST /api/ai/documents/upload`** (`requireAuth()`, `multipart/form-data`)
  - Fields: `file` (`.pdf`, `.docx`, `.txt`, `.md`, <= 10 MB), `subject?`, `is_sensitive?`, `is_shared_academic?`.
  - Extracts text, detects SHA-256 duplicates, generates CPU SentenceTransformer embeddings, and persists into FAISS + JSON chunk metadata.
- **`POST /api/ai/documents/search`** (`requireAuth()`)
  - Body: `{ query, document_ids?, mode: "hybrid" | "semantic" | "keyword", top_k?, compare_modes? }` (`compare_modes` honored only for `teacher` / `admin`).
- **`POST /api/ai/documents/seed-demo`** (`requireAuth()`) — Indexes sample synthetic course notes under `ai-service/data/sample_documents/`.
- **`DELETE /api/ai/documents/:id`** (`requireAuth()`) — Verifies ownership/admin permission, deletes chunk metadata, and rebuilds FAISS vectors.

---

## 4. Practice Quizzes

- **`POST /api/ai/quizzes/generate`** (`requireAuth()`)
  - Body: `{ subject, topic?, document_ids?, difficulty, question_count: 5|10|15|20, question_type, language, timed_minutes? }`
  - Returns practice quiz with `correct_answer` stripped prior to client submission.
- **`POST /api/ai/quizzes/submit`** (`requireAuth()`)
  - Body: `{ quiz_id, answers }`
  - Grades objective questions deterministically, computes topic breakdown, provides advisory feedback for short/viva responses, and returns explanations.
- **`GET /api/ai/quizzes/history`** (`requireAuth()`) — Lists saved practice quizzes and attempts for the authenticated user.

---

## 5. Study Planner

- **`POST /api/ai/study-plans/generate`** (`requireAuth()`)
  - Body: `{ subjects, exam_dates?, daily_study_hours, preferred_slot, plan_horizon, confidence_levels?, weak_topics? }`
  - Returns conflict-free study schedule avoiding existing class timetable windows.
- **`GET /api/ai/study-plans`** (`requireAuth()`) — Lists saved plans.
- **`PATCH /api/ai/study-plans/:planId/tasks/:taskId`** (`requireAuth()`) — Toggles `{ completed: boolean }` and recalculates `completion_pct`.

---

## 6. Analytics & AI Evaluation Benchmark

- **`POST /api/ai/analytics/attendance-math`** (`requireAuth()`) — Direct deterministic calculation & simulation endpoint (`attended`, `total`, `required_pct`, `target_pct`, `miss_next_n`, `attend_next_n`).
- **`POST /api/ai/analytics/evaluation?top_k=5`** (`requireAuth(["teacher", "admin"])`) — Restricted developer/faculty/recruiter showcase running live BM25 vs Dense FAISS vs Hybrid RRF benchmarks.
- **`GET /api/ai/analytics/demo-summary`** (`requireAuth()`) — Synthetic dataset statistics.
- **`POST /api/ai/analytics/demo-seed`** (`requireAuth(["admin", "teacher"])`) — Regenerates synthetic academic demonstration dataset.
