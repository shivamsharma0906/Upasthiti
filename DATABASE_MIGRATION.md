# Upasthiti 2.0 — PostgreSQL & Prisma Database Migration Guide

## 1. Current Storage & Migration Status

Upasthiti 2.0 originally stored all academic records in JSON files under `server/data/` (`users.json`, `classes.json`, `timetables.json`, `sessions.json`, `attendance.json`, `assignments.json`, `submissions.json`, `materials.json`, `announcements.json`, `leave_requests.json`, `attendance_corrections.json`, `notifications.json`, `performance.json`, `settings.json`).

**Important Status Note:**
- All existing JSON files in `server/data/` remain untouched.
- A complete normalized PostgreSQL schema ([`prisma/schema.prisma`](prisma/schema.prisma)), versioned SQL migration ([`prisma/migrations/0001_init/migration.sql`](prisma/migrations/0001_init/migration.sql)), pooled Prisma client module ([`server/src/db.ts`](server/src/db.ts)), and idempotent JSON-to-PostgreSQL importer ([`scripts/migrate-json-to-pg.ts`](scripts/migrate-json-to-pg.ts)) are implemented and validated against `prisma validate`, `prisma generate`, and `--dry-run`.
- **Live PostgreSQL cutover has NOT been executed yet** because no live `DATABASE_URL` / PostgreSQL instance was provisioned in this environment. Runtime API handlers currently continue to persist against hardened mutex-locked JSON storage (`withStorageLock` + atomic temp-file writes) while reporting PostgreSQL readiness via `GET /api/health`.

---

## 2. Schema Overview

The Prisma schema models all 23 domain entities across institutional, user, academic, attendance, and workflow boundaries:

- **Institutional & Academic Structure:** `Institution`, `Department`, `AcademicSession`, `Program`, `Semester`, `Section`, `Subject`
- **Accounts & Profiles:** `User`, `StudentProfile`, `FacultyProfile`, `AdminProfile`
- **Scheduling & Enrollments:** `CourseClass`, `Enrollment`, `Timetable`, `TimetablePeriod`
- **Sessions & Attendance:** `LectureSession`, `AttendanceRecord` (with `@@unique([sessionId, studentId])` to prevent duplicate attendance)
- **Academic Workflows:** `Assignment`, `Submission`, `CourseMaterial`, `Announcement`, `LeaveRequest`, `AttendanceCorrection`, `Notification`, `PerformanceRecord`, `SubjectMark`, `UserSettings`, `OtpChallenge`

Key protections in [`prisma/schema.prisma`](prisma/schema.prisma):
- Foreign-key constraints with cascading / controlled deletes
- Composite unique constraints preventing duplicate `(sessionId, studentId)` scans, `(assignmentId, studentId)` submissions, and `(studentId, classId)` enrollments
- Query indexes across `(department, semester, section, academicSession)`, `(studentId, timestamp)`, `(teacherId, startDate)`, and `isPublished`

---

## 3. Step-by-Step PostgreSQL Setup & Migration

### Prerequisites

1. Provision PostgreSQL 15+ (local Docker, Neon, Supabase, RDS, or Railway).
2. Set `DATABASE_URL` in `server/.env`:

```env
DATABASE_URL="postgresql://USER:PASSWORD@HOST:5432/upasthiti?schema=public&connection_limit=10"
```

### Generate Client & Validate Schema

```bash
npm run prisma:generate
npx prisma validate
```

### Always Test With Dry Run First

Before touching PostgreSQL, validate referential integrity and check for orphaned/duplicate JSON records:

```bash
npm run db:migrate-json -- --dry-run
```

This reads `server/data/*.json` (or `UPASTHITI_DATA_DIR`) in read-only mode, checks foreign keys (`studentId`, `sessionId`, `assignmentId`, `teacherId`, `facultyId`), flags duplicate `(sessionId, studentId)` attendance entries, and prints counts without writing anything.

### Apply Versioned Prisma Migrations

```bash
npm run prisma:migrate
```

### Execute the Transactional JSON-to-PostgreSQL Import

```bash
npm run db:migrate-json
```

The importer wraps all inserts/upserts in a single `prisma.$transaction(...)` and uses deterministic upserts keyed by original record IDs and unique constraints, making re-runs idempotent.

---

## 4. Backup & Rollback Procedures

### Pre-Migration Backup (JSON + PostgreSQL)

1. Archive existing JSON data before running any migration:

```bash
tar -czf backup-json-$(date +%Y%m%d-%H%M%S).tar.gz server/data/
```

2. If an existing PostgreSQL database already has data, snapshot it first:

```bash
pg_dump "$DATABASE_URL" --format=custom --file=backup-pg-$(date +%Y%m%d-%H%M%S).dump
```

### Rollback Procedure

- **If `db:migrate-json` fails mid-run:** Because the importer runs inside `prisma.$transaction(...)`, PostgreSQL automatically rolls back all writes on error. Zero partial data is committed.
- **If you need to revert PostgreSQL to a pre-migration state:**

```bash
pg_restore --clean --if-exists --dbname="$DATABASE_URL" backup-pg-YYYYMMDD-HHMMSS.dump
```

- **JSON preservation guarantee:** [`scripts/migrate-json-to-pg.ts`](scripts/migrate-json-to-pg.ts) never deletes, truncates, or overwrites files in `server/data/`.
