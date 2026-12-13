/**
 * Idempotent JSON-to-PostgreSQL Migration Script (Upasthiti 2.0)
 *
 * Reads existing JSON files from server/data/ (never modifying or deleting them)
 * and upserts all records into PostgreSQL via Prisma inside a transaction.
 *
 * Usage:
 *   npx ts-node --project server/tsconfig.json --transpile-only scripts/migrate-json-to-pg.ts --dry-run
 *   npx ts-node --project server/tsconfig.json --transpile-only scripts/migrate-json-to-pg.ts
 */

import fs from "fs";
import path from "path";
import dotenv from "dotenv";
import { PrismaClient } from "@prisma/client";
import type {
  AnnouncementRecord,
  AssignmentRecord,
  AttendanceCorrectionRecord,
  AttendanceLogRecord,
  ClassRecord,
  LeaveRequestRecord,
  MaterialRecord,
  NotificationRecord,
  PerformanceRecord,
  SessionRecord,
  SubmissionRecord,
  TimetableClassEntry,
  TimetableRecord,
  UserRecord,
  UserSettingsRecord,
} from "../server/src/types";

dotenv.config({ path: path.join(process.cwd(), "server", ".env") });

interface MigrationSummary {
  dryRun: boolean;
  dataDir: string;
  counts: Record<string, number>;
  warnings: string[];
}

function readJsonFile<T>(dataDir: string, filename: string): T[] {
  const filePath = path.join(dataDir, filename);
  if (!fs.existsSync(filePath)) return [];
  const raw = fs.readFileSync(filePath, "utf8").trim();
  if (!raw) return [];
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) {
    throw new Error(`Expected array in ${filename}, got ${typeof parsed}`);
  }
  return parsed as T[];
}

function slugify(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "default";
}

export async function runJsonToPostgresMigration(options: {
  dryRun?: boolean;
  dataDir?: string;
} = {}): Promise<MigrationSummary> {
  const dryRun = options.dryRun ?? process.argv.includes("--dry-run");
  const dataDir = options.dataDir || process.env.UPASTHITI_DATA_DIR || path.join(process.cwd(), "server", "data");

  const users = readJsonFile<UserRecord>(dataDir, "users.json");
  const classes = readJsonFile<ClassRecord>(dataDir, "classes.json");
  const timetables = readJsonFile<TimetableRecord>(dataDir, "timetables.json");
  const sessions = readJsonFile<SessionRecord>(dataDir, "sessions.json");
  const attendance = readJsonFile<AttendanceLogRecord>(dataDir, "attendance.json");
  const assignments = readJsonFile<AssignmentRecord>(dataDir, "assignments.json");
  const submissions = readJsonFile<SubmissionRecord>(dataDir, "submissions.json");
  const materials = readJsonFile<MaterialRecord>(dataDir, "materials.json");
  const announcements = readJsonFile<AnnouncementRecord>(dataDir, "announcements.json");
  const leaveRequests = readJsonFile<LeaveRequestRecord>(dataDir, "leave_requests.json");
  const corrections = readJsonFile<AttendanceCorrectionRecord>(dataDir, "attendance_corrections.json");
  const notifications = readJsonFile<NotificationRecord>(dataDir, "notifications.json");
  const performance = readJsonFile<PerformanceRecord>(dataDir, "performance.json");
  const settings = readJsonFile<UserSettingsRecord>(dataDir, "settings.json");

  const warnings: string[] = [];
  const userIds = new Set(users.map((u) => u.id));
  const sessionIds = new Set(sessions.map((s) => s.id));
  const assignmentIds = new Set(assignments.map((a) => a.id));

  // Pre-validate referential integrity before executing writes
  const seenAttPairs = new Set<string>();
  const validAttendance = attendance.filter((a) => {
    if (!userIds.has(a.studentId) || !sessionIds.has(a.sessionId)) {
      warnings.push(`Skipping orphaned attendance record ${a.id} (studentId=${a.studentId}, sessionId=${a.sessionId})`);
      return false;
    }
    const pairKey = `${a.sessionId}:${a.studentId}`;
    if (seenAttPairs.has(pairKey)) {
      warnings.push(`Skipping duplicate attendance record ${a.id} for (${a.sessionId}, ${a.studentId})`);
      return false;
    }
    seenAttPairs.add(pairKey);
    return true;
  });

  const validSessions = sessions.filter((s) => {
    if (!userIds.has(s.teacherId)) {
      warnings.push(`Skipping orphaned session ${s.id} (teacherId=${s.teacherId})`);
      return false;
    }
    return true;
  });

  const validClasses = classes.filter((c) => {
    if (!userIds.has(c.facultyId)) {
      warnings.push(`Skipping orphaned class ${c.id} (facultyId=${c.facultyId})`);
      return false;
    }
    return true;
  });

  const validSubmissions = submissions.filter((sub) => {
    if (!userIds.has(sub.studentId) || !assignmentIds.has(sub.assignmentId)) {
      warnings.push(`Skipping orphaned submission ${sub.id}`);
      return false;
    }
    return true;
  });

  const validLeaveRequests = leaveRequests.filter((r) => userIds.has(r.studentId));
  const validCorrections = corrections.filter((c) => userIds.has(c.studentId));
  const validNotifications = notifications.filter((n) => userIds.has(n.userId));
  const validPerformance = performance.filter((p) => userIds.has(p.studentId));
  const validSettings = settings.filter((s) => userIds.has(s.userId));

  const counts = {
    users: users.length,
    classes: validClasses.length,
    timetables: timetables.length,
    sessions: validSessions.length,
    attendance: validAttendance.length,
    assignments: assignments.length,
    submissions: validSubmissions.length,
    materials: materials.length,
    announcements: announcements.length,
    leaveRequests: validLeaveRequests.length,
    corrections: validCorrections.length,
    notifications: validNotifications.length,
    performance: validPerformance.length,
    settings: validSettings.length,
  };

  if (dryRun) {
    return { dryRun: true, dataDir, counts, warnings };
  }

  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL environment variable is required to run live PostgreSQL migration.");
  }

  const prisma = new PrismaClient();
  try {
    await prisma.$transaction(async (tx) => {
      const institutionId = "inst-default";
      await tx.institution.upsert({
        where: { id: institutionId },
        create: { id: institutionId, name: "Upasthiti Institution", code: "UPASTHITI" },
        update: {},
      });

      // Ensure academic sessions and departments exist
      const deptNames = new Set<string>();
      const sessionLabels = new Set<string>(["2024-2025"]);
      for (const u of users) {
        if (u.department) deptNames.add(u.department);
        if (u.academicSession) sessionLabels.add(u.academicSession);
      }
      for (const t of timetables) {
        if (t.department) deptNames.add(t.department);
        if (t.academicSession) sessionLabels.add(t.academicSession);
      }
      for (const c of validClasses) {
        if (c.department) deptNames.add(c.department);
        if (c.academicSession) sessionLabels.add(c.academicSession);
      }

      const deptIdMap = new Map<string, string>();
      for (const deptName of deptNames) {
        const deptId = `dept-${slugify(deptName)}`;
        deptIdMap.set(deptName, deptId);
        await tx.department.upsert({
          where: { id: deptId },
          create: { id: deptId, institutionId, name: deptName, code: slugify(deptName).toUpperCase().slice(0, 12) },
          update: { name: deptName },
        });
      }

      const acadSessMap = new Map<string, string>();
      for (const label of sessionLabels) {
        const acadId = `acad-${slugify(label)}`;
        acadSessMap.set(label, acadId);
        await tx.academicSession.upsert({
          where: { id: acadId },
          create: { id: acadId, institutionId, label, isCurrent: label === "2024-2025" },
          update: {},
        });
      }

      for (const u of users) {
        await tx.user.upsert({
          where: { id: u.id },
          create: {
            id: u.id,
            institutionId,
            name: u.name,
            email: u.email,
            passwordHash: u.passwordHash,
            role: u.role,
            avatar: u.avatar ?? null,
            personalEmail: u.personalEmail ?? null,
            phone: u.phone ?? null,
            rollNumber: u.rollNumber ?? null,
            department: u.department ?? null,
            program: u.program ?? null,
            year: u.year ?? null,
            semester: u.semester ?? null,
            section: u.section ?? null,
            academicSession: u.academicSession ?? null,
            employeeId: u.employeeId ?? null,
            designation: u.designation ?? null,
            joiningDate: u.joiningDate ?? null,
          },
          update: {
            name: u.name,
            email: u.email,
            passwordHash: u.passwordHash,
            role: u.role,
            avatar: u.avatar ?? null,
            personalEmail: u.personalEmail ?? null,
            phone: u.phone ?? null,
            rollNumber: u.rollNumber ?? null,
            department: u.department ?? null,
            program: u.program ?? null,
            year: u.year ?? null,
            semester: u.semester ?? null,
            section: u.section ?? null,
            academicSession: u.academicSession ?? null,
            employeeId: u.employeeId ?? null,
            designation: u.designation ?? null,
            joiningDate: u.joiningDate ?? null,
          },
        });
      }

      for (const c of validClasses) {
        await tx.courseClass.upsert({
          where: { id: c.id },
          create: {
            id: c.id,
            facultyId: c.facultyId,
            facultyName: c.facultyName ?? null,
            subject: c.subject,
            subjectCode: c.subjectCode,
            program: c.program,
            department: c.department,
            year: c.year,
            semester: c.semester,
            section: c.section,
            academicSession: c.academicSession,
            type: c.type || "theory",
            room: c.room ?? null,
            schedule: c.schedule ?? null,
            day: c.day ?? null,
            startTime: c.startTime ?? null,
            endTime: c.endTime ?? null,
            slots: c.slots ?? undefined,
            departmentId: deptIdMap.get(c.department) ?? null,
            academicSessionId: acadSessMap.get(c.academicSession) ?? null,
            createdAt: BigInt(c.createdAt || Date.now()),
          },
          update: {
            facultyId: c.facultyId,
            facultyName: c.facultyName ?? null,
            subject: c.subject,
            subjectCode: c.subjectCode,
            program: c.program,
            department: c.department,
            year: c.year,
            semester: c.semester,
            section: c.section,
            academicSession: c.academicSession,
            room: c.room ?? null,
            slots: c.slots ?? undefined,
          },
        });
      }

      for (const t of timetables) {
        await tx.timetable.upsert({
          where: { id: t.id },
          create: {
            id: t.id,
            program: t.program,
            department: t.department,
            year: t.year,
            semester: t.semester,
            section: t.section,
            academicSession: t.academicSession,
            isPublished: true,
            departmentId: deptIdMap.get(t.department) ?? null,
            academicSessionId: acadSessMap.get(t.academicSession) ?? null,
            createdAt: BigInt(t.createdAt || Date.now()),
            updatedAt: BigInt(t.updatedAt || Date.now()),
          },
          update: {
            program: t.program,
            department: t.department,
            year: t.year,
            semester: t.semester,
            section: t.section,
            academicSession: t.academicSession,
            updatedAt: BigInt(t.updatedAt || Date.now()),
          },
        });

        await tx.timetablePeriod.deleteMany({ where: { timetableId: t.id } });
        if (Array.isArray(t.classes) && t.classes.length > 0) {
          await tx.timetablePeriod.createMany({
            data: t.classes.map((cls: TimetableClassEntry, idx: number) => ({
              id: `${t.id}-${cls.id || idx}`,
              timetableId: t.id,
              day: cls.day,
              startTime: cls.startTime,
              endTime: cls.endTime,
              displayTime: cls.displayTime || `${cls.startTime}–${cls.endTime}`,
              subject: cls.subject,
              subjectCode: cls.subjectCode ?? null,
              faculty: cls.faculty || "",
              room: cls.room || "",
              type: cls.type || "theory",
              label: cls.label ?? null,
            })),
            skipDuplicates: true,
          });
        }
      }

      for (const s of validSessions) {
        await tx.lectureSession.upsert({
          where: { id: s.id },
          create: {
            id: s.id,
            sessionCode: s.sessionCode ?? null,
            teacherId: s.teacherId,
            department: s.department,
            subject: s.subject,
            subjectCode: s.subjectCode ?? null,
            section: s.section ?? null,
            room: s.room ?? null,
            classId: validClasses.some((c) => c.id === s.classId) ? s.classId : null,
            status: s.status || "active",
            startTime: s.startTime,
            endTime: s.endTime,
            startDate: s.startDate,
            endDate: s.endDate,
            createdAt: BigInt(s.createdAt || Date.now()),
          },
          update: {
            status: s.status || "active",
            sessionCode: s.sessionCode ?? null,
          },
        });
      }

      for (const a of validAttendance) {
        await tx.attendanceRecord.upsert({
          where: {
            sessionId_studentId: { sessionId: a.sessionId, studentId: a.studentId },
          },
          create: {
            id: a.id,
            sessionId: a.sessionId,
            studentId: a.studentId,
            method: a.method || "qr",
            status: "present",
            timestamp: BigInt(a.timestamp || Date.now()),
          },
          update: {},
        });
      }

      for (const asgn of assignments) {
        await tx.assignment.upsert({
          where: { id: asgn.id },
          create: { ...asgn },
          update: { ...asgn },
        });
      }

      for (const sub of validSubmissions) {
        await tx.submission.upsert({
          where: { id: sub.id },
          create: { ...sub, submittedAt: BigInt(sub.submittedAt || Date.now()) },
          update: { notes: sub.notes, fileUrl: sub.fileUrl ?? null, status: sub.status },
        });
      }

      for (const mat of materials) {
        await tx.courseMaterial.upsert({
          where: { id: mat.id },
          create: { ...mat },
          update: { ...mat },
        });
      }

      for (const ann of announcements) {
        await tx.announcement.upsert({
          where: { id: ann.id },
          create: { ...ann },
          update: { ...ann },
        });
      }

      for (const lr of validLeaveRequests) {
        await tx.leaveRequest.upsert({
          where: { id: lr.id },
          create: {
            id: lr.id,
            studentId: lr.studentId,
            studentName: lr.studentName,
            rollNumber: lr.rollNumber ?? null,
            startDate: lr.startDate,
            endDate: lr.endDate,
            daysCount: lr.daysCount,
            reason: lr.reason,
            type: lr.type || "Personal",
            attachmentUrl: lr.attachmentUrl ?? null,
            status: lr.status || "Pending",
            submittedAt: BigInt(lr.submittedAt || Date.now()),
            reviewedAt: lr.reviewedAt ? BigInt(lr.reviewedAt) : null,
            comments: lr.comments ?? null,
          },
          update: { status: lr.status || "Pending", comments: lr.comments ?? null },
        });
      }

      for (const corr of validCorrections) {
        await tx.attendanceCorrection.upsert({
          where: { id: corr.id },
          create: {
            id: corr.id,
            studentId: corr.studentId,
            studentName: corr.studentName,
            rollNumber: corr.rollNumber ?? null,
            sessionId: corr.sessionId,
            subject: corr.subject,
            sessionDate: corr.sessionDate,
            reason: corr.reason,
            requestedStatus: corr.requestedStatus || "Present",
            status: corr.status || "Pending",
            submittedAt: BigInt(corr.submittedAt || Date.now()),
            reviewedAt: corr.reviewedAt ? BigInt(corr.reviewedAt) : null,
            reviewerComments: corr.reviewerComments ?? null,
          },
          update: { status: corr.status || "Pending", reviewerComments: corr.reviewerComments ?? null },
        });
      }

      for (const n of validNotifications) {
        await tx.notification.upsert({
          where: { id: n.id },
          create: { ...n, timestamp: BigInt(n.timestamp || Date.now()) },
          update: { isRead: Boolean(n.isRead) },
        });
      }

      for (const p of validPerformance) {
        await tx.performanceRecord.upsert({
          where: { id: p.id },
          create: {
            id: p.id,
            studentId: p.studentId,
            semester: p.semester,
            academicSession: p.academicSession,
            cgpa: p.cgpa ?? null,
            sgpa: p.sgpa ?? null,
            updatedAt: BigInt(p.updatedAt || Date.now()),
          },
          update: { cgpa: p.cgpa ?? null, sgpa: p.sgpa ?? null, updatedAt: BigInt(p.updatedAt || Date.now()) },
        });
      }

      for (const st of validSettings) {
        await tx.userSettings.upsert({
          where: { userId: st.userId },
          create: { ...st, updatedAt: BigInt(st.updatedAt || Date.now()) },
          update: { ...st, updatedAt: BigInt(st.updatedAt || Date.now()) },
        });
      }
    });

    return { dryRun: false, dataDir, counts, warnings };
  } finally {
    await prisma.$disconnect();
  }
}

import { pathToFileURL } from "url";

// CLI entrypoint
const isDirectExecution =
  typeof process !== "undefined" &&
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectExecution) {
  runJsonToPostgresMigration()
    .then((summary) => {
      console.log(JSON.stringify(summary, null, 2));
    })
    .catch((err) => {
      console.error("Migration failed:", err);
      process.exit(1);
    });
}
