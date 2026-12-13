# Upasthiti 3.0 — Upasthiti AI Performance Optimization Report

**Status:** Verified Passing (Isolated Synthetic Institutional Dataset: `1,000` students, `80` faculty, `8,567` sessions, `210,575` attendance records, `484` assignments, `231` course materials, `31` indexed RAG documents)  
**External Gemini Status:** `GEMINI_API_KEY` is currently unconfigured (`gemini_configured: false`) in `ai-service/.env`; therefore, `0` external Gemini API calls were executed, and all chat/RAG/math/academic workflows were verified end-to-end using local deterministic pipelines + local hybrid FAISS + BM25 RAG.

---

## 1. Root Causes Diagnosed

1. **Unconditional Full-Dataset Context Loading on Every Chat Request (`server/src/aiRoutes.ts`):**
   - `buildScopedAcademicContext()` previously ran BEFORE intent detection for every `/api/ai/chat` and `/api/ai/chat/stream` request, calling `readSessions()`, `readAttendance()` (210,575 records), `readTimetables()`, `readAssignments()`, `readSubmissions()` (7,984 records), `readMaterials()`, `readAnnouncements()`, `readLeaveRequests()`, `readClasses()`, `readExams()`, and `readPerformance()` even for `"Hi"` or `"What is 2*2?"`, adding ~380 ms to multi-second serialization overhead per turn.
2. **Misclassification & Eager PyTorch/FAISS Activation (`ai-service/app/services/academic_service.py` & `chat_service.py`):**
   - `"What is 2*2?"` matched `"what is"` → `ACADEMIC_EXPLANATION`, which invoked `rag_pipeline.answer_question()`, triggering a **37.3-second** cold CPU `SentenceTransformer` model load and returning a generic greeting fallback instead of `4`.
   - `"Calculate 15% of 1000."` triggered FAISS/BM25 RAG and returned Industrial Management excerpts instead of `150`.
   - `"Summarize my Operating Systems notes."` fell back to `ACADEMIC_EXPLANATION` instead of `DOCUMENT_SUMMARY`.
3. **Unbounded Synchronous JSON Parsing in Python (`conversation_service.py` & `synthetic_data.py`):**
   - `ConversationStore._read_map()` re-read and parsed `conversations.json` from disk on every call, and `load_synthetic_dataset()` re-parsed `dataset.json` linearly on every synthetic lookup.
4. **Missing Query/BM25/Retrieval Caches & Buffered Streaming (`rag/`, `gemini_service.py`, `api/chat.py`, `UpasthitiAI.tsx`):**
   - Repeated BM25 corpus tokenization (`tokenize_technical` + `BM25Okapi`) and embedding forward passes ran on every RAG query.
   - `chat_stream_endpoint` buffered complete responses before yielding words, `UpasthitiAI.tsx` showed `"Upasthiti AI is analyzing authorized context..."` unconditionally, re-rendered the full message list per streamed delta, and displayed hardcoded `(500 students)` instead of the active `1,000`-student count.

---

## 2. Files Modified / Added

| File | Optimization Implemented |
|---|---|
| `server/src/aiIntent.ts` *(New)* | Lightweight zero-context pre-router (`inferContextRequirement`) executed in Express before reading any JSON tables (`none`, `attendance_only`, `attendance_and_timetable`, `timetable_only`, `assignments_only`, `exams_only`, `leaves_and_announcements`, `study_plan`, `faculty_analytics`). |
| `server/src/aiRoutes.ts` | Replaced eager `buildScopedAcademicContext()` with `buildLazyAcademicContext()` using `O(1)` `getStorageIndexes()` lookups, added `Server-Timing: context;dur=...` measurement, and updated `/analytics/demo-summary` to merge real active institutional counts (`1,000` students). |
| `ai-service/app/utils/math_engine.py` *(New)* | Deterministic AST-based safe arithmetic & natural-language math/percentage/sqrt evaluator (English, Hindi, Hinglish) with length/depth/exponent/zero-division guards and strict academic keyword exclusion (zero `eval()`/`exec()`). |
| `ai-service/app/schemas/academic.py` | Added explicit `GREETING`, `FAREWELL`, `THANKS`, `BASIC_MATH`, `DATE_TIME`, and `UNKNOWN` intents. |
| `ai-service/app/services/academic_service.py` | Added pure greeting/thanks/farewell/date-time detection (without hijacking compound queries like `"Hi, what is my attendance?"`), safe local math routing, and regex matching for `"Summarize ... notes"` → `DOCUMENT_SUMMARY`. |
| `ai-service/app/services/chat_service.py` | Added instant zero-RAG/zero-Gemini paths for greetings, math, date/time, and conversational queries; skipped unnecessary LLM polish on verified English deterministic answers; strictly gated RAG in `ACADEMIC_EXPLANATION`; added genuine async `stream_chat_events`. |
| `ai-service/app/services/gemini_service.py` & `ai-service/app/api/chat.py` | Replaced simulated word-splitting with live `google-genai` `generate_content_stream` bridged via `asyncio.Queue`, and added `limit` pagination support on `GET /conversations`. |
| `ai-service/app/services/conversation_service.py` | Added mtime+size-validated in-memory map cache in `ConversationStore` and bounded `list_conversations(..., limit=50)`. |
| `ai-service/app/rag/embeddings.py`, `vector_store.py`, `retriever.py` | Added bounded LRU cache (256 queries) for single-query embeddings, versioned `BM25Okapi` index cache (32 entries), and versioned hybrid retrieval cache (128 entries) invalidated automatically on document add/delete (`store.version`). |
| `ai-service/app/services/synthetic_data.py` & `tools/attendance_tools.py` | Cached `load_synthetic_dataset()` by `(mtime, size)` with `O(1)` `students_by_id`, `attendance_by_student`, `sessions_by_group`, and `timetables_by_group` indexes. |
| `src/pages/UpasthitiAI.tsx` | Added intent-aware streaming status labels, memoized `ChatMessageRow`, synchronous `sendingRef` double-submit lock, eliminated redundant conversation list refetches, and dynamically displayed live student count (`1,000 students`). |
| `ai-service/tests/test_ai_service.py` & `tests/backend/api.test.ts` | Added regression tests for fast greeting/math/compound routing, AST safety, zero-RAG/zero-Gemini guarantees, and `inferContextRequirement`. |

---

## 3. Before vs. After Benchmark Comparison (All 15 Prompts)

Measured via `POST /api/ai/chat/stream` against isolated local stack (`VITE_PORT=5175`, `PORT=5001`, `AI_SERVICE_PORT=8001`; `cold` = student 1, `warm` = student 2 within 60 s window).

| # | Prompt | Before Intent & Provider | After Intent & Provider | Before Cold / Warm (ms) | After Cold / Warm (ms) | RAG / Gemini Avoided? |
|---:|---|---|---|---:|---:|---|
| 1 | `Hi` | `GENERAL_CONVERSATION` (`search_documents`, `get_course_materials`) | `GREETING` (`deterministic_engine`) | `2,811.7` / `424.61` | `201.4` / **`96.83`** | **Yes (0 RAG, 0 Gemini)** |
| 2 | `Hello` | `GENERAL_CONVERSATION` | `GREETING` (`deterministic_engine`) | `407.21` / `394.6` | `142.25` / **`79.59`** | **Yes (0 RAG, 0 Gemini)** |
| 3 | `What is 2*2?` | `ACADEMIC_EXPLANATION` *(wrong welcome reply)* | `BASIC_MATH` (`deterministic_math` → `4`) | `37,605.9` / `1,163.06` | `236.79` / **`85.41`** | **Yes (~440× faster)** |
| 4 | `What is 25+75?` | `ACADEMIC_EXPLANATION` *(wrong welcome reply)* | `BASIC_MATH` (`deterministic_math` → `100`) | `699.8` / `963.45` | `145.67` / **`68.77`** | **Yes (~14× faster)** |
| 5 | `Calculate 15% of 1000.` | `ACADEMIC_EXPLANATION` *(wrong RAG citations)* | `BASIC_MATH` (`deterministic_math` → `150`) | `577.38` / `753.59` | `130.0` / **`138.42`** | **Yes (`embedding_loaded: false`)** |
| 6 | `What is my current attendance?` | `ATTENDANCE_SUMMARY` (`81.3%`) | `ATTENDANCE_SUMMARY` (`81.3%`) | `471.7` / `490.99` | `110.32` / `223.45` | Indexed (`13.8–16.7 ms` ctx) |
| 7 | `Which subject has the lowest attendance?` | `SUBJECT_ATTENDANCE` | `SUBJECT_ATTENDANCE` | `520.9` / `229.24` | `214.11` / `161.94` | `0` RAG, `0` Gemini |
| 8 | `Can I miss my next lecture?` | `ATTENDANCE_SIMULATION` | `ATTENDANCE_SIMULATION` | `383.53` / `422.14` | `242.2` / `175.38` | `0` RAG, `0` Gemini |
| 9 | `What is my next class?` | `UPCOMING_CLASS` | `UPCOMING_CLASS` | `459.61` / `427.94` | `194.2` / `119.38` | Timetable only (`0` att.) |
| 10 | `What assignments are pending?` | `ASSIGNMENT_QUERY` | `ASSIGNMENT_QUERY` | `480.78` / `336.36` | `219.17` / `137.6` | `embedding_loaded: false` |
| 11 | `Explain deadlock in simple English.` | `DOCUMENT_QUESTION` (warm) | `DOCUMENT_QUESTION` (cold PyTorch load → warm cached) | `434.86` / `526.04` | `37,292.9` *(cold load)* / **`142.3`** | `5` verified citations |
| 12 | `Explain deadlock in Hinglish.` | `DOCUMENT_QUESTION` | `DOCUMENT_QUESTION` | `725.02` / `572.31` | `123.85` / **`82.58`** | `5` verified citations |
| 13 | `Summarize my Operating Systems notes.` | `ACADEMIC_EXPLANATION` | `DOCUMENT_SUMMARY` | `491.05` / `584.97` | `598.65` / **`93.29`** | `5` verified citations |
| 14 | `Generate five MCQs from my notes.` | `QUIZ_GENERATION` | `QUIZ_GENERATION` | `921.33` / `821.54` | `350.16` / **`90.3`** | `local_grounded` (`5` Qs) |
| 15 | `Create a seven-day revision plan.` | `STUDY_PLAN` | `STUDY_PLAN` | `477.3` / `501.24` | `162.96` / **`209.81`** | Scoped context only |

### Key Verification Metrics
- **Lazy Embedding Isolation Proof:** `embedding_loaded` remained **`false`** after executing Prompts #1–#5 (`embeddingLoadedAfterMath: false`) AND after Prompts #6–#10 (`embeddingLoadedAfterAcademic: false`), initializing `SentenceTransformer` (~37.2 s CPU cold load) **only** upon Prompt #11 (`Explain deadlock in simple English.`).
- **Gemini Calls Avoided:** `0` Gemini calls across all 15 prompts (because `GEMINI_API_KEY` is unconfigured, and Prompts #1–#10 + #15 never enter the LLM path even when a key is present).
- **Express Context Resolution (`Server-Timing`):** `0.07–1.23 ms` for greetings, math, RAG, and quiz prompts (compared to full 210,575-record reads previously); `11.4–44.1 ms` for scoped attendance/timetable/assignment/study-plan prompts.
- **Process Memory (RSS at Benchmark Completion):** Frontend Vite (`5175`): `136.9 MB`; Express (`5001`): `218.0 MB`; Python FastAPI (`8001`, after warm PyTorch + FAISS load): `1,228.4 MB`.

---

## 4. End-to-End Headless Chrome UI Results

Executed live against `/ai` (`1440×900`, `consoleExceptions: []`, `networkFailures: []`):
- Sidebar dynamically displays **`1,000 students`** (matching `demoSummaryCounts.students: 1000`).
- Live interactive prompt timings (send click → complete answer rendered in DOM):
  - `"What is 2*2?"` → **`496.2 ms`** (`2*2 = 4`)
  - `"Calculate 15% of 1000."` → **`308.3 ms`** (`= 150`)
  - `"Hi, what is my attendance?"` → **`425.0 ms`** (`81.3%`)

---

## 5. Automated Test & Build Results

| Command | Result | Details |
|---|---|---|
| `npm run typecheck` | **Passed** (`0` errors) | Frontend + Backend TS |
| `npm run lint` | **Passed** (`0` errors) | 10 pre-existing `react-refresh` warnings in UI primitives/context |
| `npm test` | **22/22 Passed** (`18.58 s`) | `11` backend tests (`tests/backend/api.test.ts`, including Test 16 pre-router) + `11` frontend tests |
| `npm run build` | **Passed** (`30.21 s`) | `3,324` Vite modules transformed |
| `npm run build:server` | **Passed** (`0` errors) | Compiled Express + `aiIntent.ts` to `server/dist/` |
| `npm run ai:test` | **9/9 Passed** (`4.43 s`) | Includes `test_fast_greeting_math_and_rag_gating` asserting zero RAG/Gemini invocations |

---

## 6. Remaining Bottlenecks & Notes

1. **Cold CPU Embedding Initialization (~37.2 s once per worker):** The very first document RAG query in a fresh FastAPI process loads `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2` into CPU memory (`1.23 GB` RSS); subsequent RAG/search queries run in `82–142 ms`. Greetings, arithmetic, attendance, timetables, assignments, exams, and study plans **never** pay this cost.
2. **Gemini Live Streaming Verification Blocked Locally:** `GEMINI_API_KEY` is currently empty in `ai-service/.env` (`gemini_configured: false`). Live token streaming in `GeminiService.stream_text` (`generate_content_stream`) is wired and verified by unit/type checks, but live remote Gemini API latency cannot be measured without a configured key.
