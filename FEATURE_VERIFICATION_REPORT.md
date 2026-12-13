# Upasthiti 3.0 — Feature & System Verification Report

**Prepared from verified command outputs on `2026-12-13`.**

## 1. Automated Verification Matrix

| Check | Command | Scope & Result |
| --- | --- | --- |
| **TypeScript Typecheck** | `npm run typecheck` | Passed (`tsc -p tsconfig.app.json --noEmit` & `tsc -p server/tsconfig.json --noEmit`, `0` errors) |
| **ESLint Static Analysis** | `npm run lint` | Passed (`0` errors, `10` pre-existing `react-refresh` export warnings) |
| **Prisma Schema Validation** | `npx prisma validate` | Passed (`prisma/schema.prisma` valid, migration `0003_synthetic_college_records` added) |
| **Backend & Frontend Vitest Suite** | `npm test` | **21 / 21 passed** (`tests/backend/api.test.ts`: `10/10`; `tests/frontend/core.test.tsx`: `11/11`) |
| **AI Service Pytest Suite** | `npm run ai:test` | **8 / 8 passed** (`ai-service/tests/test_ai_service.py`) |
| **Dataset Quality Validator** | `npm run data:validate` | Passed (`0` errors, `0` warnings across 1,083 users, 40 timetables, 8,567 sessions, 210,575 attendance records) |
| **Production Builds** | `npm run build:all` | Passed (`vite build` + `tsc -p server/tsconfig.json`, `0` errors) |
| **Live E2E API + AI + Chrome Check** | `scratch/verify_college_live.py` | Passed across compiled `server/dist/index.js`, `uvicorn` AI service, and headless Chrome CDP |

## 2. Live Showcase Profile & Endpoint Verification

- **Student Showcase — Aarav Mukherjee (`aarav.mukherjee24@students.ait.example`):**
  - Authenticated `/api/attendance` (`262` session logs), `/api/timetables/match` (`matched: true`, `21` periods across balanced Mon–Fri schedule), `/api/assignments` (`14` Sem 5 AIML Sec A assignments, `0` cross-department leak), `/api/materials` (`10` Sem 5 AIML materials + verified `1,728`-byte `.md` download via `/api/materials/:id/download`), `/api/performance` (`5` semester records), `/api/exams` (`4` upcoming exams).
  - Live Upasthiti AI queries (`data_mode: "live_academic"`):
    - `"What is my current attendance?"` -> `81.37% (214/263 lectures)` (updated dynamically after live QR scan!)
    - `"Which subject has my lowest attendance?"` -> `Computer Networks (64.71% — 22/34)`
    - `"Do I have classes tomorrow?"` -> Returns Aarav's exact Monday (`2026-12-14`) timetable (`Operating Systems 09:00–09:50`, `DBMS 09:50–10:40`, ...).
- **Faculty Showcase — Dr. Ananya Sen (`ananya.sen@faculty.ait.example`):**
  - Verified `/api/faculty/classes` (`6` assigned classes including Sem 5 AIML Sec A `Machine Learning` & `Machine Learning Laboratory`), `/api/faculty/timetable` (`15` periods, `0` conflicts).
  - End-to-end transaction verified: Generated live QR JWT (`sess-live-ananya-ml-sec-a`) -> Aarav scanned QR (`201` confirmed receipt) -> Aarav submitted assignment (`200`) -> Dr. Ananya Sen graded submission `94/100 (O)` (`200`).
- **Administrator Showcase — Dr. Sayan Bhattacharya (`sayan.bhattacharya@admin.ait.example`):**
  - `/api/admin/overview` computed single-pass metrics across all `1,000` students, `80` faculty, `5` departments, `242` class assignments, `40` timetables, `8,567` sessions, `210,575` attendance records (`167,308` present/late/excused), `484` assignments, `7,984` submissions, `160` exams, `40` pending leaves, `37` pending corrections.

## 3. Headless Chrome Responsive Render Verification (`1440×900` & `390×844`)

All **19** route/viewport inspections rendered cleanly (`0` runtime exceptions, `0` `5xx` API responses, `horizontalOverflow: false`, `0` placeholder strings such as `Student Demo` / `Teacher Demo` / `student@edu.com`):
- Public: `/login`
- Student (`1440×900` & `390×844`): `/student`, `/student/attendance`, `/student/timetable`, `/student/assignments`, `/student/materials`, `/student/performance`, `/ai`
- Faculty (`1440×900`): `/teacher`, `/teacher/classes`, `/teacher/subjects`, `/teacher/timetable`, `/teacher/attendance`
- Admin (`1440×900`): `/admin`, `/admin/classes`, `/admin/students`, `/admin/teachers`

## 4. Known Non-Executed / External Blockers

- **PostgreSQL Live Migration (`prisma migrate deploy` / `npm run db:migrate-json`):** `psql`/`pg_isready` is not installed locally and no `DATABASE_URL` server is running in this environment. Schema changes (`prisma/schema.prisma`) and migration SQL (`0003_synthetic_college_records`) validated cleanly offline via `npx prisma validate`, while live API runtime uses the isolated JSON storage engine in `server/data-synthetic/`.
- **Live Gemini Cloud Inference:** Not invoked without a funded/active user `GEMINI_API_KEY` in this shell; Upasthiti AI verified deterministic academic tool execution (`live_academic`) and local FAISS+BM25 hybrid RAG retrieval (`25` college materials + `6` sample docs indexed).
