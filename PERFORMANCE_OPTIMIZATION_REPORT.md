# Upasthiti 3.0 — Performance, Connectivity & AI Stabilization Report

**Status:** Verified Passing (Local Synthetic Environment)  
**Active Dataset:** Isolated JSON Synthetic Storage (`UPASTHITI_SYNTHETIC_ENV=true` in `server/data-synthetic/`, `data:validate` passed with `0` errors / `0` warnings; PostgreSQL runtime not active locally)  
**Gemini External API Status:** `gemini_configured: false` (no `GEMINI_API_KEY` present in `ai-service/.env`; deterministic academic tools and local hybrid FAISS + BM25 RAG executed locally)

---

## 1. Root Causes Diagnosed

1. **O(N × M) Full-Scan Filtering on Every Request:** Endpoints such as `GET /api/faculty/attendance`, `GET /api/faculty/classes`, `GET /api/sessions`, and `requireAuth()` repeatedly read and filtered `8,567` sessions against `210,575` attendance records per request (up to ~1.8B element checks in worst-case full scans).
2. **Oversized Unpaginated Dashboard Payloads:** Administrative and role views transferred huge unfiltered arrays (e.g., `2,128,140` bytes on `GET /api/attendance` and `469,826` bytes on `GET /api/users?role=student`) and triggered multiple redundant dashboard waterfalls instead of single-call role summaries and paginated rosters.
3. **Synchronous Storage Parsing & Missing Gzip Compression:** Repeated JSON storage reads/cloning without persistent in-memory lookup indexes or HTTP gzip compression bloated response times and memory churn.
4. **Slow Python FastAPI Startup:** Eager `SentenceTransformer` model initialization during FastAPI boot delayed AI readiness to `3,354.1 ms` in baseline startup measurement, even when only deterministic academic queries were needed.
5. **Dev Server Startup & Port Conflicts (`scripts/dev-all.js` & `vite.config.ts`):** Missing strict port enforcement, Windows `PATH` / Python `.venv` checks, IPv6/IPv4 occupied-port detection, and unified startup readiness checks previously risked random fallback ports (such as `61247`) or misleading error states (`ERR_CONNECTION_REFUSED` / `"API server is unreachable"`).
6. **Frontend Request Handling & /ai Fault Isolation:** Needed normalized error classification (`NETWORK_REFUSED`, `TIMEOUT`, `SERVICE_UNAVAILABLE`, `UNAUTHORIZED`, `FORBIDDEN`, `VALIDATION_ERROR`, `SERVER_ERROR`), bounded idempotent `GET` retries without clearing tokens on transient backend delays, `RouteErrorBoundary` around `/ai`, and TanStack Query deduplication keyed per authenticated user (`user?.id`).

---

## 2. Implemented Changes

### Development Runner & Vite Proxy
- `vite.config.ts`: Enforced `host: process.env.VITE_HOST || '127.0.0.1'`, `port: Number(process.env.VITE_PORT) || 5173`, `strictPort: true`, `open: false`, proxy forwarding for `/api` to `http://127.0.0.1:5000`, and `watch.ignored` rules for dataset/index directories (`**/data/**`, `**/data-synthetic/**`, `**/*.log`) so runtime JSON writes never trigger Vite reload loops.
- `scripts/dev-all.js`: Standardized startup on `127.0.0.1:5173` (frontend), `127.0.0.1:5000` (Express), `127.0.0.1:8000` (FastAPI), normalized Windows `System32` / PowerShell `PATH`, detected occupied ports via sequential TCP connect (`127.0.0.1` + `::1`) + bind probes with actionable exit errors (without terminating unrelated user processes), synced internal `AI_SERVICE_SECRET`, kept core academic portals operational if FastAPI is degraded, verified HTTP `/health` readiness before printing the startup banner, and ensured clean `taskkill` tree cleanup on exit.

### Backend Indexing, Summary APIs, Pagination & Compression
- `server/src/storage.ts`: Implemented bounded versioned `StorageIndexes` (`getStorageIndexes()`, max 4 directory caches, file mtime + size signature validation, automatically invalidated on storage writes) indexing `usersById`, `usersByRole`, `studentsByGroup`, `classesById`, `classesByFacultyId`, `sessionsById`, `sessionsByTeacherId`, `sessionsByClassId`, `sessionsByGroup`, deduplicated `attendanceByStudentId`, `attendanceBySessionId`, `creditStudentIdsBySessionId`, `submissionsByAssignmentId`, `submissionsByStudentId`, and `notificationsByUserId`.
- `server/src/auth.ts`: Updated `requireAuth` user resolution to `O(1)` `getStorageIndexes().usersById.get(userId)` lookup.
- `server/src/app.ts`: Added built-in `zlib.gzipSync` middleware for JSON responses `> 4,096` bytes (bypassing SSE `/api/ai/chat/stream`).
- `server/src/routes.ts`:
  - Refactored `computeClassMetricsIndexed`, `/faculty/classes`, `/faculty/classes/:id`, `/faculty/subjects`, `/faculty/attendance`, `/sessions`, `/attendance`, `/users`, `/notifications`, `/assignments`, `/admin/overview`, and `/reports/export` to use `O(1)` index lookups and server-side pagination (`default=25`, `max=100`, with `pagination` metadata).
  - Added dedicated role summary endpoints (`GET /api/student/dashboard`, `GET /api/teacher/dashboard`, `GET /api/admin/dashboard`) backed by versioned cached aggregates (`cachedAdminOverview`).

### Frontend Client, Dashboards & AI Workspace Fault Tolerance
- `src/lib/api.ts`: Added typed `ErrorKind` classification, HTML/proxy gateway error detection, single bounded `250 ms` retry on transient idempotent `GET` network/5xx errors, and strict preservation of user sessions during non-401 backend outages.
- `src/pages/student/StudentDashboard.tsx`, `src/pages/teacher/TeacherDashboard.tsx`, `src/pages/admin/AdminDashboard.tsx`: Replaced multi-endpoint request waterfalls with single-call TanStack Query hooks (`['student-dashboard', user?.id]`, `['teacher-dashboard', user?.id]`, `['admin-dashboard', user?.id]`, `staleTime: 30_000`, `gcTime: 300_000`, `retry: 1`).
- `src/pages/admin/Students.tsx`: Added server-side paginated directory queries (`page`, `limit=25`, `250 ms` debounced search, `Prev` / `Next` pagination controls).
- `src/components/layout/Header.tsx`: Limited notification bell fetch to `/notifications?limit=10`.
- `src/components/ErrorBoundary.tsx` & `src/App.tsx`: Wrapped `/ai` in `RouteErrorBoundary` (`"Upasthiti AI is temporarily unavailable"`).
- `src/pages/UpasthitiAI.tsx`: Renders the AI workspace immediately regardless of FastAPI state, displays `"Upasthiti AI is temporarily unavailable. Please retry in a moment."` with a functional `Retry Connection` button if offline, and skips duplicate initial search requests on mount.

### Python FastAPI Lazy Initialization
- `ai-service/app/main.py`: Removed eager `SentenceTransformer` startup initialization; reuses persisted FAISS vector indexes (`31` documents, `70` chunks/vectors) unless empty, loading the embedding model lazily only on first vector/RAG operation.
- `ai-service/app/api/health.py`: Added `GET /health` and `GET /health/ready` reporting granular feature readiness (`academic_tools`, `gemini`, `embedding_model`, `vector_index`, `document_retrieval`) without triggering external paid/free LLM requests.

---

## 3. Before vs. After Performance Benchmarks

Baseline recorded prior to optimization (`scratch/benchmark_before.py`); after-optimization measured on fresh `dev-all.js` processes (`VITE_PORT=5174` used to coexist peacefully with an existing external user Vite process occupying `5173`, `PORT=5000`, `AI_SERVICE_PORT=8000`) over the full **210,575-record** synthetic dataset:

| Metric / Endpoint | Before (Warm Median / Boot) | After (Warm Median / Boot) | After `p95` | Payload Change |
|---|---:|---:|---:|---|
| Express Backend Boot | `1,158.6 ms` | `2,208.9 ms` (clean ts-node spawn check) | — | — |
| FastAPI AI Boot | `3,354.1 ms` (eager model) | `1,057.1 ms` (lazy embedder) | — | `embedding_loaded: false` on boot |
| `GET /api/health` | `15.83 ms` | `15.14 ms` | `15.94 ms` | `166 B` |
| `GET /api/auth/me` | `16.24 ms` | `7.04 ms` | `21.86 ms` | `495 B` |
| `GET /api/student/dashboard` | *N/A (3-call waterfall)* | `32.23 ms` | `48.37 ms` | `29,556 B` |
| `GET /api/teacher/dashboard` | *N/A (multi-call waterfall)* | `24.86 ms` | `45.29 ms` | `38,965 B` |
| `GET /api/faculty/classes` | `77.36 ms` | `29.45 ms` | `34.04 ms` | `5,549 B` |
| `GET /api/faculty/attendance` | `357.83 ms` | **`10.69 ms`** (**~33.5× faster**) | `11.93 ms` | `124,099 B` → `29,123 B` (**-76.5%**) |
| `GET /api/users?role=student` | `27.85 ms` (`1000` rows) | `27.08 ms` (`page=1&limit=25`) | `35.08 ms` | `469,826 B` → `11,833 B` (**-97.5%**) |
| `GET /api/admin/dashboard` | *N/A* | `40.39 ms` | `47.87 ms` | `4,466 B` |
| `GET /api/admin/overview` | `66.82 ms` | `39.85 ms` | `47.49 ms` | `4,466 B` |
| `GET /api/attendance` (Admin) | `32.61 ms` (`all` rows) | **`12.22 ms`** (`page=1&limit=25`) | `14.03 ms` | `2,128,140 B` → **`10,861 B`** (**-99.5%**) |

---

## 4. AI Capabilities Verification (Synthetic Environment)

Tested via `POST /api/ai/chat` against live Express + FastAPI (`embedding_loaded` verified `false` on cold boot and `true` after RAG execution):

| Prompt | Intent Classified | Provider Used | Latency | Verified Result Summary |
|---|---|---|---:|---|
| `"What is my current attendance?"` | `ATTENDANCE_SUMMARY` | `deterministic_engine` | `281.12 ms` | `81.3%` (`213/262` lectures), `22` safe miss buffer |
| `"Which subject has the lowest attendance?"` | `SUBJECT_ATTENDANCE` | `deterministic_engine` | `339.08 ms` | Lowest Subject: `Computer Networks` (`64.71%`) |
| `"How many classes can I miss?"` | `ATTENDANCE_SIMULATION` | `deterministic_engine` | `359.28 ms` | Maximum additional classes missable at `75%`: `22` |
| `"What is my next lecture?"` | `UPCOMING_CLASS` | `deterministic_engine` | `288.87 ms` | `Operating Systems (CS501)` `09:00–09:50`, `Block B — 401` |
| `"Explain deadlock in Hinglish."` | `DOCUMENT_QUESTION` | `local_extractive_rag` | `37,102.89 ms` *(first lazy load of SentenceTransformer)* | `5` verified citations (`Deadlock Conditions & Prevention`) |
| `"Summarize my Operating Systems notes."` | `ACADEMIC_EXPLANATION` | `local_extractive_rag` | `1,163.09 ms` *(warm embedder)* | `5` verified citations (`Operating Systems Laboratory`) |

> **Blocked External Check:** External Gemini LLM synthesis (`gemini-3.1-flash-lite`) was not executed because no `GEMINI_API_KEY` is configured locally (`gemini_configured: false`). All deterministic academic tools and local hybrid FAISS + BM25 RAG retrieval operated offline without failure.

---

## 5. End-to-End Headless Chrome UI & Mobile Verification

Executed via Chrome DevTools Protocol against live Vite (`5174`) + Express (`5000`) + FastAPI (`8000`) with `consoleErrors: []` and `networkFailures: []` (`0` errors / `0` failed requests `>= 400`):

- **Desktop (`1440×900`):**
  - Student interactive login (`Aarav Mukherjee`) → `/student` verified `81.3%` (`1,337.6 ms`), `/student/attendance` (`645.7 ms`), `/student/subjects` (`326.4 ms`), `/student/timetable` (`322.4 ms`), `/ai` (`484.4 ms`), `/ai` browser refresh (`347.3 ms`), `/ai` live chat submission (`"What is my current attendance?"` → `81.3%` & `213/262` rendered in `636.6 ms`).
  - Faculty interactive login (`Dr. Ananya Sen`) → `/teacher` (`752.6 ms`), `/teacher/classes` (`304.5 ms`), `/teacher/attendance` (`392.6 ms`).
  - Admin interactive login (`Sayan Bhattacharya`) → `/admin` verified `1,000` students (`1,354.9 ms`), `/admin/students` verified server-side pagination `Page 1 / 40` (`491.5 ms`), `/admin/classes` (`491.3 ms`).
- **Mobile (`390×844`):**
  - `/login` (`164.6 ms`, `overflow: false`), `/student` (`360.6 ms`, `overflow: false`), `/ai` (`175.1 ms`, `overflow: false`).
- **Port Conflict Guard Check:** Running `npm run dev:all` with `5173` occupied exited cleanly with code `1` and an actionable error naming port `5173` without killing the external process.

---

## 6. Automated Test & Build Matrix

All checks executed cleanly after the final source edits:

| Command | Scope | Result |
|---|---|---|
| `npm run typecheck` | Frontend (`tsconfig.app.json`) & Backend (`server/tsconfig.json`) | **Passed** (`0` errors) |
| `npm run lint` | ESLint across workspace | **Passed** (`0` errors, `10` pre-existing fast-refresh warnings) |
| `npm test` | Vitest (`api.test.ts` + `core.test.tsx`) | **21/21 Passed** (`10` backend + `11` frontend) |
| `npm run build` | Production Vite build (`vite build`, 3,324 modules) | **Passed** (`14.50s`) |
| `npm run build:server` | Express TypeScript compile (`tsc -p server/tsconfig.json`) | **Passed** (`0` errors) |
| `npm run ai:test` | Python FastAPI `pytest ai-service/tests -v` | **8/8 Passed** (`4.42s`) |
| `npm run data:validate` | Full synthetic dataset integrity & attendance verification | **Passed** (`0` errors, `0` warnings; `210,575` records, `40` timetables, `0` conflicts) |

---

## 7. Startup Runbook (Windows)

```powershell
# Standard integrated startup (Frontend :5173, Backend :5000, AI Service :8000)
npm run dev:all

# If port 5173 is already used by another local app on your machine, override VITE_PORT explicitly:
$env:VITE_PORT="5174"; npm run dev:all
```
