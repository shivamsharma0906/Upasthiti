-- Upasthiti 3.0 — Synthetic Engineering College Environment & Examination Schema Migration

ALTER TYPE "AttendanceMethod" ADD VALUE IF NOT EXISTS 'synthetic_import';
ALTER TYPE "AttendanceStatus" ADD VALUE IF NOT EXISTS 'absent';
ALTER TYPE "AttendanceStatus" ADD VALUE IF NOT EXISTS 'pending_review';
ALTER TYPE "SubmissionStatus" ADD VALUE IF NOT EXISTS 'late';
ALTER TYPE "SubmissionStatus" ADD VALUE IF NOT EXISTS 'returned';

ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "isSynthetic" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "AttendanceRecord" ADD COLUMN IF NOT EXISTS "isSynthetic" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "PerformanceRecord" ADD COLUMN IF NOT EXISTS "isSynthetic" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS "Exam" (
  "id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "examType" TEXT NOT NULL,
  "subject" TEXT NOT NULL,
  "subjectCode" TEXT NOT NULL,
  "department" TEXT NOT NULL,
  "program" TEXT NOT NULL,
  "year" TEXT NOT NULL,
  "semester" TEXT NOT NULL,
  "section" TEXT NOT NULL,
  "academicSession" TEXT NOT NULL,
  "date" TEXT NOT NULL,
  "startTime" TEXT NOT NULL,
  "endTime" TEXT NOT NULL,
  "room" TEXT NOT NULL,
  "maxMarks" INTEGER NOT NULL DEFAULT 100,
  "facultyId" TEXT,
  "facultyName" TEXT,
  "isSynthetic" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "Exam_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "Exam_department_semester_section_idx" ON "Exam"("department", "semester", "section");
CREATE INDEX IF NOT EXISTS "Exam_date_idx" ON "Exam"("date");
