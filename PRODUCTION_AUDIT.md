# Upasthiti 2.0 — Complete Codebase Audit & Remediation Report

This document tracks the full-stack security, architecture, database, frontend, and deployment audit conducted on Upasthiti 2.0, organized by severity (`P0`–`P3`).

---

## Summary by Severity

| Severity | Description | Count | Status |
| --- | --- | --- | --- |
| **P0** | Critical production blockers (security bypasses, broken QR verification, CORS wildcard, hardcoded localhost URLs, Vercel SPA 404, auth escalation) | 10 | Fixed |
| **P1** | Major functionality problems (wrong timetable matching, broken attendance calculations, fake API fallbacks, JSON write races, disconnected approvals/alerts) | 12 | Fixed |
| **P2** | Reliability, performance & UX issues (React hook ordering, stale GPS closure, missing AbortController cleanup, large monolithic chunk, dark-mode contrast, TypeScript/ESLint errors) | 11 | Fixed |
| **P3** | Maintainability, developer tooling, testing & documentation | 6 | Fixed |

> **Database Cutover Note:** The Prisma PostgreSQL schema, initial SQL migration, connection pool client, and transactional JSON-to-PostgreSQL importer have been built and validated (`prisma validate`, `prisma generate`, and `--dry-run`). Live PostgreSQL execution awaits provisioning of a `DATABASE_URL` instance; until cutover, the hardened Express API runs on mutex-locked atomic JSON storage without altering existing data.

---

## P0 — Critical Production Blockers

1. **Authentication JWT Decode Bypass & Silent Student Fallback**
   - **Location:** [`server/src/auth.ts`](server/src/auth.ts)
   - **Root Cause:** Previously fell back to unverified `jwt.decode` and silently assigned a student user when token validation failed.
   - **Solution:** Enforced strict `verifyJwt`, removed unverified decode fallback, validated `JWT_SECRET` at production startup (`validateSecurityConfig`), and added `tokenVersion` + `passwordChangedAt` revocation checks in `requireAuth`.

2. **Signup Privilege Escalation & OTP Master Code**
   - **Location:** [`server/src/routes.ts`](server/src/routes.ts)
   - **Root Cause:** Self-signup accepted arbitrary `role` payloads (allowing self-assigned `admin` accounts), and OTP verification accepted a hardcoded master bypass code.
   - **Solution:** Restricted public `/auth/signup` to student accounts only, enforced SHA-256 hashed expiring OTP challenges (`hashOtpCode`) with attempt limits, and restricted dev OTP preview behind `ALLOW_DEV_OTP_PREVIEW`.

3. **Permissive Wildcard CORS & Missing Production Rate Limiting**
   - **Location:** [`server/src/app.ts`](server/src/app.ts), [`server/src/rateLimit.ts`](server/src/rateLimit.ts)
   - **Root Cause:** Allowed arbitrary origins and exposed authentication endpoints without brute-force throttling.
   - **Solution:** Restricted origins via `CORS_ORIGINS` (`isOriginAllowed`) in production and added IP-based sliding-window rate limiters on auth endpoints (`/api/auth/login`, `/api/auth/signup`, `/api/auth/otp`, `/api/auth/change-password`) and global `/api`.

4. **Hardcoded Localhost API URLs Across Frontend Modules**
   - **Location:** [`src/lib/api.ts`](src/lib/api.ts) and frontend page/component API calls
   - **Root Cause:** Multiple pages hardcoded `http://localhost:5000/api/...`, causing `"TypeError: Failed to fetch"` in deployed Vercel builds.
   - **Solution:** Centralized `VITE_API_BASE` normalization (`normalizeApiBase`), prevented duplicate `/api` segments, enforced typed `ApiError` handling, request timeouts, `AbortSignal` propagation, HTML-fallback detection, and `UNAUTHORIZED_EVENT` session cleanup.

5. **Vercel Direct-URL 404 on Nested SPA Routes**
   - **Location:** [`vercel.json`](vercel.json), [`src/App.tsx`](src/App.tsx), [`src/pages/NotFound.tsx`](src/pages/NotFound.tsx)
   - **Root Cause:** Nested paths such as `/student/attendance` returned host 404 on reload without SPA rewrite rules.
   - **Solution:** Added Vercel rewrite rules preserving `/api/*`, `/assets/*`, and file extensions while routing SPA paths to `/index.html`, plus an application-level 404 view.

6. **Simulated QR Attendance & Locally Fabricated Receipts**
   - **Location:** [`src/pages/qr-scanner.tsx`](src/pages/qr-scanner.tsx), [`src/components/upasthiti/OperationalQRModal.tsx`](src/components/upasthiti/OperationalQRModal.tsx), [`server/src/routes.ts`](server/src/routes.ts)
   - **Root Cause:** Contained simulation buttons, predictable static token fallback (`upasthiti-live-`), stale geolocation closures, and client-side confirmation without server persistence guarantees.
   - **Solution:** Removed simulated attendance actions and static token fallbacks; wired real camera scanning (`Html5Qrcode`), awaited GPS capture where needed, guarded against concurrent scan submissions, and enforced server-side token expiration, closed-session checks, geofence distance (`haversineMeters`), enrollment/group matching, and duplicate prevention (`409 Conflict`).

7. **Offline Demo Login Fallback & Unauthenticated Protected Routes Flash**
   - **Location:** [`src/contexts/AuthContext.tsx`](src/contexts/AuthContext.tsx), [`src/components/ProtectedRoute.tsx`](src/components/ProtectedRoute.tsx)
   - **Root Cause:** `AuthContext` masked profile update failures with `{ success: true }` and lacked `/auth/me` verification hydration on boot.
   - **Solution:** Hydrated user session from `/api/auth/me` on mount, respected `UNAUTHORIZED_EVENT` globally, disabled demo login shortcuts in production, and guarded protected routes with `isLoading` checks.

---

## P1 — Major Functionality Problems

1. **Incorrect Timetable Matching (Showing Wrong Department Routine)**
   - **Location:** [`src/lib/timetableData.ts`](src/lib/timetableData.ts), [`src/pages/student/Timetable.tsx`](src/pages/student/Timetable.tsx), [`server/src/academic.ts`](server/src/academic.ts)
   - **Root Cause:** Permissive partial string matching and first-record / default department fallback caused CSE students to view an AI & ML schedule. Cached fallback also masked connection errors when cached records did not match.
   - **Solution:** Replaced with strict multi-field matching across institution, department, program, year, semester, section, and academic session (`isPublished !== false`); isolated caches by user + academic group; surfaced explicit `"Your timetable has not been published yet. Please contact your department coordinator."` for missing routines vs connection errors when backend fails.

2. **Inconsistent Attendance Calculations & Misleading 0% Error States**
   - **Location:** [`src/lib/attendanceStatus.ts`](src/lib/attendanceStatus.ts), [`src/pages/student/Attendance.tsx`](src/pages/student/Attendance.tsx), [`src/pages/student/StudentDashboard.tsx`](src/pages/student/StudentDashboard.tsx)
   - **Root Cause:** Division by zero, `NaN`, duplicate log counting, inclusion of cancelled/pending sessions, and displaying `0%` safe/warning metrics when API calls failed.
   - **Solution:** Standardized `calculateAttendanceSummary` and `safePercentage` across student/faculty/admin views, excluded cancelled sessions, deduplicated logs per session, and separated Loading / Loaded / Empty / Connection-Error UI states.

3. **JSON Storage Race Conditions & Corruption Risk**
   - **Location:** [`server/src/storage.ts`](server/src/storage.ts)
   - **Root Cause:** Concurrent `fs.writeFileSync` calls risked race loss or truncating files on parse errors.
   - **Solution:** Added async mutex locking (`withStorageLock`), atomic temp-file + rename writes, `UPASTHITI_DATA_DIR` support for isolated tests, and preserved corrupt JSON files instead of overwriting.

4. **Missing Backend Authorization & Workflow Endpoints**
   - **Location:** [`server/src/routes.ts`](server/src/routes.ts), [`src/components/upasthiti/PendingApprovals.tsx`](src/components/upasthiti/PendingApprovals.tsx), [`src/pages/admin/*`](src/pages/admin/AdminDashboard.tsx)
   - **Root Cause:** Leave/correction approval endpoints and admin overview endpoints were incomplete or disconnected.
   - **Solution:** Implemented strict role-scoped routes, `PATCH /leave-requests/:id`, `PATCH /attendance-corrections/:id` (with transactional attendance credit on approval), and `/admin/overview`, `/admin/users`, and `/classes` management endpoints.

5. **PostgreSQL + Prisma Schema & Versioned Migration Infrastructure**
   - **Location:** [`prisma/schema.prisma`](prisma/schema.prisma), [`prisma/migrations/0001_init/migration.sql`](prisma/migrations/0001_init/migration.sql), [`server/src/db.ts`](server/src/db.ts), [`scripts/migrate-json-to-pg.ts`](scripts/migrate-json-to-pg.ts)
   - **Solution:** Designed full normalized schema covering all 23 domain entities with foreign keys, unique attendance constraints (`@@unique([sessionId, studentId])`), indexes, connection pooling, and an idempotent JSON importer supporting `--dry-run`.

---

## P2 — Reliability, Performance & UI Fixes

1. **React Hooks Ordering Violation & Stale Geolocation Closure in QR Scanner**
   - **Location:** [`src/pages/qr-scanner.tsx`](src/pages/qr-scanner.tsx)
   - **Solution:** Fixed conditional hook ordering, stored live coordinates in `userLocationRef`, awaited GPS resolution prior to URL token auto-verification, prevented simultaneous duplicate requests, and cleaned up camera streams on unmount.

2. **Monolithic Frontend Bundle Size**
   - **Location:** [`src/App.tsx`](src/App.tsx), [`vite.config.ts`](vite.config.ts)
   - **Solution:** Introduced route-level `React.lazy` code splitting and manual vendor chunks (`react-vendor`, `ui-vendor`, `query-vendor`), reducing the main entry bundle from over 1.1 MB to ~205 kB.

3. **Request Cancellation & Duplicate Notification Polling**
   - **Location:** [`src/components/layout/Header.tsx`](src/components/layout/Header.tsx), student/teacher portal pages
   - **Solution:** Attached `AbortController` cleanup across effects, fixed missing `useEffect` dependency warnings with `useCallback`, and deduplicated auth redirects (`?redirect=`).

4. **Timezone & Date Drift on Session Creation**
   - **Location:** [`src/lib/dateUtils.ts`](src/lib/dateUtils.ts), [`server/src/academic.ts`](server/src/academic.ts)
   - **Solution:** Replaced UTC `.toISOString().split('T')[0]` date strings with local calendar `getLocalYMD` helpers so sessions created near midnight match institutional dates.

5. **TypeScript Errors, ESLint Errors & Dark-Mode Text Contrast**
   - **Location:** Admin pages (`Classes`, `Students`, `Teachers`, `System`, `Timetables`), student/faculty portals, [`tailwind.config.ts`](tailwind.config.ts), [`scripts/migrate-json-to-pg.ts`](scripts/migrate-json-to-pg.ts)
   - **Solution:** Replaced all explicit `any` types, fixed empty-interface lint errors, updated ESM `tailwindcss-animate` import, replaced dark-mode-breaking `text-gray-900` classes with semantic `text-foreground`, and fixed mobile header/modal layout issues.

---

## P3 — Maintainability, Testing & Documentation

1. **Separate Production Backend Compilation (`server/dist/`)**
   - Configured `npm run build:server`, `npm run start:server`, `npm run build:all`, `npm run typecheck`, `npm run lint`, and Prisma/migration npm scripts in [`package.json`](package.json).
2. **Automated Vitest + Supertest + React Testing Library Regression Suite**
   - Created [`vitest.config.ts`](vitest.config.ts), [`tests/setup.ts`](tests/setup.ts), [`tests/backend/api.test.ts`](tests/backend/api.test.ts), and [`tests/frontend/core.test.tsx`](tests/frontend/core.test.tsx) covering auth, JWT expiry/revocation, RBAC, profile isolation, timetable matching, concurrent QR scans, geofencing, leave/correction workflows, attendance calculation states, SPA routing/404, logout cleanup, and JSON-to-PostgreSQL `--dry-run`.
3. **Deployment, Migration & Environment Documentation**
   - Created [`.env.example`](.env.example), [`server/.env.example`](server/.env.example), [`DEPLOYMENT.md`](DEPLOYMENT.md), [`DATABASE_MIGRATION.md`](DATABASE_MIGRATION.md), and updated [`README.md`](README.md).
