import { Router } from "express";
import crypto from "crypto";
import { v4 as uuidv4 } from "uuid";

import {
  AttendanceLogRecord,
  QrTokenPayload,
  SessionRecord,
  TimetableRecord,
  UserRecord,
  NotificationRecord,
  SubmissionRecord,
  LeaveRequestRecord,
  AttendanceCorrectionRecord,
  UserSettingsRecord,
  ClassRecord,
  FacultyTimetablePeriod,
} from "./types";
import {
  readAttendance,
  readSessions,
  readTimetables,
  readUsers,
  writeAttendance,
  writeSessions,
  writeTimetables,
  writeUsers,
  readNotifications,
  writeNotifications,
  readPerformance,
  readAssignments,
  readSubmissions,
  writeSubmissions,
  readMaterials,
  readAnnouncements,
  readLeaveRequests,
  writeLeaveRequests,
  readAttendanceCorrections,
  writeAttendanceCorrections,
  readSettings,
  writeSettings,
  readClasses,
  writeClasses,
  withStorageLock,
} from "./storage";
import {
  AuthRequest,
  comparePassword,
  hashOtpCode,
  hashPassword,
  requireAuth,
  signJwt,
  verifyJwt,
} from "./auth";
import {
  computeNextClassTime,
  deduplicateAttendanceLogs,
  departmentsMatch,
  findSessionsForClass,
  getEnrolledStudentsForClass,
  getLocalYMD,
  isSafeHttpOrDataImageUrl,
  isValidDateYMD,
  isValidTimeHM,
  matchTimetableForStudent,
  normAlphaNum,
  programsMatch,
  sectionsMatch,
  semestersMatch,
} from "./academic";
import { checkDatabaseConnection, isDatabaseConfigured } from "./db";

const router = Router();

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const VALID_DAYS = new Set(["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]);
const VALID_PERIOD_TYPES = new Set(["theory", "lab", "tutorial", "recess", "free"]);
const VALID_LEAVE_TYPES = new Set(["Medical", "Academic", "Personal", "Other"]);
const VALID_THEMES = new Set(["system", "light", "dark"]);

function stripPasswordHash<T extends { passwordHash?: string }>(user: T): Omit<T, "passwordHash"> {
  const { passwordHash: _ph, ...safe } = user;
  return safe;
}

function matchesStudentTarget(
  user: { program?: string; semester?: string; section?: string; department?: string },
  target: { program?: string; semester?: string; section?: string }
): boolean {
  if (!target.program && !target.semester && !target.section) {
    return true;
  }
  const studentProg = normAlphaNum(user.program);
  const studentSem = user.semester || "";
  const studentSec = user.section || "";

  if (target.program) {
    if (!studentProg) return false;
    if (!programsMatch(user.program, target.program, user.department, user.department)) {
      return false;
    }
  }
  if (target.semester) {
    if (!studentSem || !semestersMatch(studentSem, target.semester)) {
      return false;
    }
  }
  if (target.section) {
    if (!studentSec || !sectionsMatch(studentSec, target.section)) {
      return false;
    }
  }
  return true;
}

// ======================= HEALTH =======================

router.get("/health", async (_req, res) => {
  const dbStatus = await checkDatabaseConnection();
  res.json({
    ok: true,
    status: "healthy",
    timestamp: Date.now(),
    storage: isDatabaseConfigured() ? "postgresql" : "json",
    database: dbStatus,
  });
});

// ======================= AUTH =======================

// Public self-registration (strictly restricted to student accounts)
router.post("/auth/signup", async (req, res) => {
  const { name, email, password, role, personalEmail, phone, avatar } = req.body as {
    name?: string;
    email?: string;
    password?: string;
    role?: UserRecord["role"];
    personalEmail?: string;
    phone?: string;
    avatar?: string;
  };

  if (!name?.trim() || !email?.trim() || !password) {
    return res.status(400).json({ error: "Full name, email, and password are required." });
  }

  const normalizedEmail = email.toLowerCase().trim();
  if (!EMAIL_REGEX.test(normalizedEmail)) {
    return res.status(400).json({ error: "Please provide a valid email address." });
  }

  if (password.trim().length < 6) {
    return res.status(400).json({ error: "Password must be at least 6 non-space characters." });
  }

  // Prevent privilege escalation via self-assigned teacher/admin role
  if (role && role !== "student") {
    return res.status(403).json({
      error: "Self-registration is restricted to student accounts. Contact an institution administrator for faculty or admin provisioning.",
    });
  }

  if (personalEmail && personalEmail.trim() && !EMAIL_REGEX.test(personalEmail.trim())) {
    return res.status(400).json({ error: "Personal email format is invalid." });
  }

  if (avatar && !isSafeHttpOrDataImageUrl(avatar)) {
    return res.status(400).json({ error: "Avatar must be an http(s) URL, relative path, or image data URI." });
  }

  const created = await withStorageLock(() => {
    const users = readUsers();
    if (users.some((u) => u.email.toLowerCase() === normalizedEmail)) {
      return { conflict: true as const };
    }

    const user: UserRecord = {
      id: uuidv4(),
      name: name.trim(),
      email: normalizedEmail,
      role: "student",
      passwordHash: hashPassword(password),
      personalEmail: personalEmail?.trim().toLowerCase() || undefined,
      phone: phone?.trim() || undefined,
      avatar: avatar?.trim() || undefined,
    };

    users.push(user);
    writeUsers(users);
    return { conflict: false as const, user };
  });

  if (created.conflict) {
    return res.status(409).json({ error: "Email already registered" });
  }

  const token = signJwt({ id: created.user.id, tokenVersion: created.user.tokenVersion ?? 0 });
  res.status(201).json({ token, user: stripPasswordHash(created.user) });
});

// In-memory OTP challenge store (hashed OTP, attempt-limited, expiring)
const otpStore = new Map<string, { codeHash: string; expiresAt: number; userId: string; attempts: number }>();

export function clearOtpStoreForTests(): void {
  otpStore.clear();
}

function findUserByLoginIdentifier(users: UserRecord[], identifier: string): UserRecord | undefined {
  const query = identifier.trim().toLowerCase();
  const rawTrim = identifier.trim();
  return users.find((u) => {
    const primaryEmail = (u.email || "").toLowerCase().trim();
    const personalEmail = (u.personalEmail || "").toLowerCase().trim();
    const rollNumber = (u.rollNumber || "").toLowerCase().trim();
    const phone = (u.phone || "").trim();

    return (
      (primaryEmail && primaryEmail === query) ||
      (personalEmail && personalEmail === query) ||
      (rollNumber && rollNumber === query) ||
      (phone && phone === rawTrim)
    );
  });
}

// Login
router.post("/auth/login", (req, res) => {
  const { email, password } = req.body as { email?: string; password?: string };
  if (!email?.trim() || !password) {
    return res.status(400).json({ error: "Email, roll number, or phone and password are required" });
  }

  const users = readUsers();
  const user = findUserByLoginIdentifier(users, email);

  if (!user || !comparePassword(password, user.passwordHash)) {
    return res.status(401).json({ error: "Invalid credentials" });
  }

  const token = signJwt({ id: user.id, tokenVersion: user.tokenVersion ?? 0 });
  res.json({ token, user: stripPasswordHash(user) });
});

// Request OTP
router.post("/auth/otp/send", (req, res) => {
  const { contact } = req.body as { contact?: string };
  if (!contact || !contact.trim()) {
    return res.status(400).json({ error: "Mobile number or email is required" });
  }

  const query = contact.trim().toLowerCase();
  const users = readUsers();
  const user = findUserByLoginIdentifier(users, contact);

  if (!user) {
    return res.status(404).json({ error: "No account found for this contact. Please check details or create an account." });
  }

  const code = String(crypto.randomInt(100000, 1000000));
  const expiresAt = Date.now() + 10 * 60 * 1000;

  otpStore.set(query, {
    codeHash: hashOtpCode(code),
    expiresAt,
    userId: user.id,
    attempts: 0,
  });

  const allowPreview =
    process.env.NODE_ENV !== "production" && process.env.ALLOW_DEV_OTP_PREVIEW === "true";

  res.json({
    ok: true,
    message: "OTP challenge generated successfully",
    role: user.role,
    name: user.name,
    expiresInSeconds: 600,
    ...(allowPreview ? { code } : {}),
  });
});

// Verify OTP (strictly validates hashed OTP challenge, no master backdoor)
router.post("/auth/otp/verify", (req, res) => {
  const { contact, code } = req.body as { contact?: string; code?: string };
  if (!contact?.trim() || !code?.trim()) {
    return res.status(400).json({ error: "Contact and OTP code are required" });
  }

  const query = contact.trim().toLowerCase();
  const stored = otpStore.get(query);

  if (!stored) {
    return res.status(400).json({ error: "No active OTP request found for this contact. Please request a new OTP." });
  }

  if (Date.now() > stored.expiresAt) {
    otpStore.delete(query);
    return res.status(400).json({ error: "OTP has expired. Please request a new code." });
  }

  if (stored.attempts >= 5) {
    otpStore.delete(query);
    return res.status(429).json({ error: "Too many invalid OTP attempts. Please request a new OTP." });
  }

  const submittedHash = hashOtpCode(code.trim());
  const isMatch = crypto.timingSafeEqual(
    Buffer.from(stored.codeHash, "hex"),
    Buffer.from(submittedHash, "hex")
  );

  if (!isMatch) {
    stored.attempts += 1;
    return res.status(400).json({ error: "Invalid OTP code. Please try again." });
  }

  otpStore.delete(query);

  const users = readUsers();
  const user = users.find((u) => u.id === stored.userId);
  if (!user) {
    return res.status(404).json({ error: "User not found" });
  }

  const token = signJwt({ id: user.id, tokenVersion: user.tokenVersion ?? 0 });
  res.json({ token, user: stripPasswordHash(user) });
});

// Authenticated user details
router.get("/auth/me", requireAuth(), (req: AuthRequest, res) => {
  res.json({ user: req.user });
});

// Update Profile (Student Profile Completion / Self-service updates)
router.put("/auth/profile", requireAuth(), async (req: AuthRequest, res) => {
  const authUser = req.user!;
  const {
    name,
    personalEmail,
    phone,
    avatar,
    rollNumber,
    department,
    program,
    year,
    semester,
    section,
    academicSession,
  } = req.body as Partial<UserRecord>;

  if (personalEmail && personalEmail.trim() && !EMAIL_REGEX.test(personalEmail.trim())) {
    return res.status(400).json({ error: "Invalid personal email format." });
  }

  if (avatar && !isSafeHttpOrDataImageUrl(avatar)) {
    return res.status(400).json({ error: "Invalid avatar URL format." });
  }

  const result = await withStorageLock(() => {
    const users = readUsers();
    const index = users.findIndex((u) => u.id === authUser.id);
    if (index === -1) {
      return { status: 404 as const, error: "User not found" };
    }

    const target = users[index];

    if (target.role === "student") {
      if (
        !rollNumber?.trim() ||
        !department?.trim() ||
        !program?.trim() ||
        !year?.trim() ||
        !semester?.trim() ||
        !section?.trim() ||
        !academicSession?.trim()
      ) {
        return {
          status: 400 as const,
          error:
            "All required academic fields (roll number, department, program, year, semester, section, session) must be completed.",
        };
      }
    }

    if (name?.trim()) target.name = name.trim();
    if (personalEmail !== undefined) {
      target.personalEmail = personalEmail ? personalEmail.trim().toLowerCase() : undefined;
    }
    if (phone !== undefined) target.phone = phone ? phone.trim() : undefined;
    if (avatar !== undefined) target.avatar = avatar ? avatar.trim() : undefined;

    if (target.role === "student" || authUser.role === "admin") {
      if (rollNumber?.trim()) target.rollNumber = rollNumber.trim();
      if (department?.trim()) target.department = department.trim();
      if (program?.trim()) target.program = program.trim();
      if (year?.trim()) target.year = year.trim();
      if (semester?.trim()) target.semester = semester.trim();
      if (section?.trim()) target.section = section.trim();
      if (academicSession?.trim()) target.academicSession = academicSession.trim();
    }

    writeUsers(users);
    return { status: 200 as const, user: stripPasswordHash(target) };
  });

  if (result.status !== 200) {
    return res.status(result.status).json({ error: result.error });
  }

  res.json({ user: result.user });
});

// ======================= FACULTY PROFILE (/api/faculty/me) =======================

router.get("/faculty/me", requireAuth(["teacher", "admin"]), (req: AuthRequest, res) => {
  const authUser = req.user!;
  const users = readUsers();
  const user = users.find((u) => u.id === authUser.id);
  if (!user) {
    return res.status(404).json({ error: "Faculty member record not found." });
  }
  res.json({ faculty: stripPasswordHash(user) });
});

router.patch("/faculty/me", requireAuth(["teacher", "admin"]), async (req: AuthRequest, res) => {
  const authUser = req.user!;
  const { name, personalEmail, phone, avatar } = req.body as {
    name?: string;
    personalEmail?: string;
    phone?: string;
    avatar?: string;
  };

  if (name !== undefined && !name.trim()) {
    return res.status(400).json({ error: "Full Name cannot be empty." });
  }
  if (personalEmail && personalEmail.trim() && !EMAIL_REGEX.test(personalEmail.trim())) {
    return res.status(400).json({ error: "Invalid personal email format." });
  }
  if (avatar && !isSafeHttpOrDataImageUrl(avatar)) {
    return res.status(400).json({ error: "Invalid avatar URL format." });
  }

  const result = await withStorageLock(() => {
    const users = readUsers();
    const userIndex = users.findIndex((u) => u.id === authUser.id);
    if (userIndex === -1) {
      return { status: 404 as const, error: "Faculty member record not found." };
    }

    const target = users[userIndex];
    if (name !== undefined) target.name = name.trim();
    if (personalEmail !== undefined) {
      const trimmedPersonal = personalEmail.trim().toLowerCase();
      target.personalEmail = trimmedPersonal || undefined;
    }
    if (phone !== undefined) {
      const trimmedPhone = phone.trim();
      target.phone = trimmedPhone || undefined;
    }
    if (avatar !== undefined) {
      target.avatar = avatar ? avatar.trim() : undefined;
    }

    writeUsers(users);
    return { status: 200 as const, faculty: stripPasswordHash(target) };
  });

  if (result.status !== 200) {
    return res.status(result.status).json({ error: result.error });
  }

  res.json({ ok: true, faculty: result.faculty });
});

// ======================= FACULTY CLASSES & SUBJECTS =======================

function computeClassMetrics(
  cls: ClassRecord,
  users: UserRecord[],
  sessions: SessionRecord[],
  attendanceLogs: AttendanceLogRecord[]
) {
  const enrolled = getEnrolledStudentsForClass(users, cls);
  const enrolledStudentsCount = enrolled.length;

  // Always scope to cls.facultyId (fixes Admin viewing faculty classes)
  const classSessions = findSessionsForClass(cls, cls.facultyId, sessions);
  const sessionsCount = classSessions.length;
  const sessionIds = new Set(classSessions.map((s) => s.id));

  const dedupedLogs = deduplicateAttendanceLogs(
    attendanceLogs.filter((a) => sessionIds.has(a.sessionId))
  );

  let averageAttendance: number | null = null;
  if (sessionsCount > 0 && enrolledStudentsCount > 0) {
    averageAttendance = Math.min(
      100,
      Math.round((dedupedLogs.length / (sessionsCount * enrolledStudentsCount)) * 100)
    );
  }

  return {
    enrolledStudentsCount,
    classesConducted: sessionsCount,
    attendanceSessionsCount: sessionsCount,
    averageAttendance,
    totalAttendanceLogs: dedupedLogs.length,
    nextClassTime: computeNextClassTime(cls),
    enrolledStudents: enrolled.map((s) => ({
      id: s.id,
      name: s.name,
      rollNumber: s.rollNumber || "Not provided",
      avatar: s.avatar,
      email: s.email,
    })),
  };
}

router.get("/faculty/classes", requireAuth(["teacher", "admin"]), (req: AuthRequest, res) => {
  const authUser = req.user!;
  const allClasses = readClasses();
  const users = readUsers();
  const sessions = readSessions();
  const attendanceLogs = readAttendance();

  const facultyClasses =
    authUser.role === "admin"
      ? allClasses
      : allClasses.filter((c) => c.facultyId === authUser.id);

  const enrichedClasses = facultyClasses.map((cls) => {
    const metrics = computeClassMetrics(cls, users, sessions, attendanceLogs);
    const { enrolledStudents: _es, totalAttendanceLogs: _tal, ...summaryMetrics } = metrics;
    return {
      ...cls,
      ...summaryMetrics,
    };
  });

  res.json({ classes: enrichedClasses });
});

router.get("/faculty/classes/:id", requireAuth(["teacher", "admin"]), (req: AuthRequest, res) => {
  const authUser = req.user!;
  const { id } = req.params;
  const allClasses = readClasses();
  const cls = allClasses.find((c) => c.id === id);

  if (!cls) {
    return res.status(404).json({ error: "Class not found." });
  }

  if (authUser.role !== "admin" && cls.facultyId !== authUser.id) {
    return res.status(403).json({ error: "Access denied. You are not assigned to this class." });
  }

  const users = readUsers();
  const sessions = readSessions();
  const attendanceLogs = readAttendance();
  const metrics = computeClassMetrics(cls, users, sessions, attendanceLogs);

  res.json({
    class: {
      ...cls,
      ...metrics,
    },
  });
});

router.get("/faculty/subjects", requireAuth(["teacher", "admin"]), (req: AuthRequest, res) => {
  const authUser = req.user!;
  const allClasses = readClasses();
  const users = readUsers();
  const sessions = readSessions();
  const attendanceLogs = readAttendance();

  const facultyClasses =
    authUser.role === "admin"
      ? allClasses
      : allClasses.filter((c) => c.facultyId === authUser.id);

  interface SubjectAggregate {
    id: string;
    subject: string;
    subjectCode: string;
    program: string;
    department: string;
    semester: string;
    academicSession: string;
    types: Set<string>;
    sections: Set<string>;
    classes: Array<{
      id: string;
      section: string;
      type: string;
      room?: string;
      schedule?: string;
      enrolledStudentsCount: number;
      sessionsCount: number;
      averageAttendance: number | null;
    }>;
    totalEnrolled: number;
    sessionsCount: number;
    weightedAttended: number;
    weightedExpected: number;
  }
  const subjectMap = new Map<string, SubjectAggregate>();

  for (const cls of facultyClasses) {
    const key = (cls.subjectCode || cls.subject).trim().toUpperCase();
    let entry = subjectMap.get(key);
    if (!entry) {
      entry = {
        id: key,
        subject: cls.subject,
        subjectCode: cls.subjectCode || key,
        program: cls.program,
        department: cls.department,
        semester: cls.semester,
        academicSession: cls.academicSession,
        types: new Set<string>(),
        sections: new Set<string>(),
        classes: [],
        totalEnrolled: 0,
        sessionsCount: 0,
        weightedAttended: 0,
        weightedExpected: 0,
      };
      subjectMap.set(key, entry);
    }
    if (cls.type) entry.types.add(cls.type);
    if (cls.section) entry.sections.add(cls.section);

    const metrics = computeClassMetrics(cls, users, sessions, attendanceLogs);
    entry.classes.push({
      id: cls.id,
      section: cls.section,
      type: cls.type,
      room: cls.room,
      schedule: cls.schedule,
      enrolledStudentsCount: metrics.enrolledStudentsCount,
      sessionsCount: metrics.attendanceSessionsCount,
      averageAttendance: metrics.averageAttendance,
    });

    entry.totalEnrolled += metrics.enrolledStudentsCount;
    entry.sessionsCount += metrics.attendanceSessionsCount;
    entry.weightedAttended += metrics.totalAttendanceLogs;
    entry.weightedExpected += metrics.attendanceSessionsCount * metrics.enrolledStudentsCount;
  }

  const subjects = Array.from(subjectMap.values()).map((entry) => {
    const averageAttendance =
      entry.weightedExpected > 0
        ? Math.min(100, Math.round((entry.weightedAttended / entry.weightedExpected) * 100))
        : null;

    return {
      id: entry.id,
      subject: entry.subject,
      subjectCode: entry.subjectCode,
      program: entry.program,
      department: entry.department,
      semester: entry.semester,
      academicSession: entry.academicSession,
      types: Array.from(entry.types),
      sections: Array.from(entry.sections),
      classes: entry.classes,
      totalClasses: entry.classes.length,
      totalEnrolled: entry.totalEnrolled,
      sessionsCount: entry.sessionsCount,
      averageAttendance,
    };
  });

  res.json({ subjects });
});

router.get("/faculty/timetable", requireAuth(["teacher", "admin"]), (req: AuthRequest, res) => {
  const authUser = req.user!;
  const allClasses = readClasses();
  const allTimetables = readTimetables();

  const { academicSession, semester, section, subject } = req.query as {
    academicSession?: string;
    semester?: string;
    section?: string;
    subject?: string;
  };

  const facultyClasses =
    authUser.role === "admin"
      ? allClasses
      : allClasses.filter((c) => c.facultyId === authUser.id);

  const periods: FacultyTimetablePeriod[] = [];
  const processedSlotSignatures = new Set<string>();

  const buildSlotSig = (day: string, start: string, end: string, subj: string, sec: string) =>
    `${day.toLowerCase()}|${start}|${end}|${normAlphaNum(subj)}|${normAlphaNum(sec)}`;

  for (const cls of facultyClasses) {
    const slots =
      cls.slots && cls.slots.length > 0
        ? cls.slots
        : cls.day && cls.startTime && cls.endTime
          ? [{ day: cls.day as FacultyTimetablePeriod["day"], startTime: cls.startTime, endTime: cls.endTime, room: cls.room }]
          : [];

    for (const slot of slots) {
      const sig = buildSlotSig(slot.day, slot.startTime, slot.endTime, cls.subject, cls.section);
      if (!processedSlotSignatures.has(sig)) {
        processedSlotSignatures.add(sig);
        periods.push({
          id: `${cls.id}-${slot.day.toLowerCase()}-${slot.startTime.replace(":", "")}`,
          classId: cls.id,
          day: slot.day,
          startTime: slot.startTime,
          endTime: slot.endTime,
          displayTime: `${slot.startTime}–${slot.endTime}`,
          subject: cls.subject,
          subjectCode: cls.subjectCode,
          section: cls.section,
          program: cls.program,
          department: cls.department,
          year: cls.year,
          semester: cls.semester,
          academicSession: cls.academicSession,
          room: slot.room || cls.room || "Room 101",
          type: cls.type,
          facultyName: authUser.name || cls.facultyName,
        });
      }
    }
  }

  const normText = (s = "") => s.toLowerCase().trim();
  const teacherName = normText(authUser.name || "");
  const teacherEmpId = normText(authUser.employeeId || "");

  for (const tt of allTimetables) {
    if (tt.isPublished === false) continue;
    for (const cls of tt.classes || []) {
      if (cls.type === "recess" || cls.type === "free") continue;
      const facultyField = normText(cls.faculty || "");
      const facultyTokens = facultyField
        .split(/[,/]/)
        .map((t) => t.trim())
        .filter(Boolean);

      const isMatch =
        ((cls as { facultyId?: string }).facultyId &&
          (cls as { facultyId?: string }).facultyId === authUser.id) ||
        (teacherName && facultyTokens.some((tok) => tok === teacherName)) ||
        (teacherEmpId && facultyTokens.some((tok) => tok === teacherEmpId));

      if (isMatch) {
        const sig = buildSlotSig(cls.day, cls.startTime, cls.endTime, cls.subject, tt.section);
        if (!processedSlotSignatures.has(sig)) {
          processedSlotSignatures.add(sig);
          periods.push({
            id: `${tt.id}-${cls.id}`,
            day: cls.day,
            startTime: cls.startTime,
            endTime: cls.endTime,
            displayTime: cls.displayTime || `${cls.startTime}–${cls.endTime}`,
            subject: cls.subject,
            subjectCode: cls.subjectCode || cls.subject.slice(0, 6).toUpperCase(),
            section: tt.section,
            program: tt.program,
            department: tt.department,
            year: tt.year,
            semester: tt.semester,
            academicSession: tt.academicSession,
            room: cls.room || "Room 101",
            type: cls.type,
            facultyName: cls.faculty || authUser.name,
          });
        }
      }
    }
  }

  let filteredPeriods = periods;
  if (academicSession && academicSession !== "all") {
    filteredPeriods = filteredPeriods.filter((p) => normText(p.academicSession) === normText(academicSession));
  }
  if (semester && semester !== "all") {
    filteredPeriods = filteredPeriods.filter((p) => semestersMatch(p.semester, semester));
  }
  if (section && section !== "all") {
    filteredPeriods = filteredPeriods.filter((p) => sectionsMatch(p.section, section));
  }
  if (subject && subject !== "all") {
    filteredPeriods = filteredPeriods.filter(
      (p) => normText(p.subject) === normText(subject) || normText(p.subjectCode) === normText(subject)
    );
  }

  function toMinutes(t: string): number {
    const [h, m] = (t || "0:0").split(":").map(Number);
    return (h || 0) * 60 + (m || 0);
  }

  const conflicts: Array<{
    periodA: FacultyTimetablePeriod;
    periodB: FacultyTimetablePeriod;
    day: string;
    message: string;
  }> = [];

  for (let i = 0; i < filteredPeriods.length; i++) {
    for (let j = i + 1; j < filteredPeriods.length; j++) {
      const p1 = filteredPeriods[i];
      const p2 = filteredPeriods[j];

      if (p1.day === p2.day) {
        const start1 = toMinutes(p1.startTime);
        const end1 = toMinutes(p1.endTime);
        const start2 = toMinutes(p2.startTime);
        const end2 = toMinutes(p2.endTime);

        if (start1 < end2 && end1 > start2) {
          p1.conflict = true;
          p1.conflictWith = [...(p1.conflictWith || []), p2.id];
          p2.conflict = true;
          p2.conflictWith = [...(p2.conflictWith || []), p1.id];

          conflicts.push({
            periodA: p1,
            periodB: p2,
            day: p1.day,
            message: `Overlapping schedule on ${p1.day}: ${p1.subject} (${p1.startTime}–${p1.endTime}) and ${p2.subject} (${p2.startTime}–${p2.endTime}) in section ${p1.section}/${p2.section}.`,
          });
        }
      }
    }
  }

  const dayOrder: Record<string, number> = {
    Monday: 1,
    Tuesday: 2,
    Wednesday: 3,
    Thursday: 4,
    Friday: 5,
    Saturday: 6,
  };

  filteredPeriods.sort((a, b) => {
    const dayDiff = (dayOrder[a.day] || 99) - (dayOrder[b.day] || 99);
    if (dayDiff !== 0) return dayDiff;
    return toMinutes(a.startTime) - toMinutes(b.startTime);
  });

  res.json({
    timetable: filteredPeriods,
    conflicts,
    totalClasses: filteredPeriods.length,
  });
});

// ======================= SESSIONS =======================

router.post("/sessions", requireAuth(["teacher", "admin"]), async (req: AuthRequest, res) => {
  const authUser = req.user!;
  const {
    department,
    program,
    year,
    semester,
    academicSession,
    subject,
    subjectCode,
    section,
    room,
    classId,
    startTime,
    endTime,
    startDate,
    endDate,
  } = req.body as {
    department?: string;
    program?: string;
    year?: string;
    semester?: string;
    academicSession?: string;
    subject?: string;
    subjectCode?: string;
    section?: string;
    room?: string;
    classId?: string;
    startTime?: string;
    endTime?: string;
    startDate?: string;
    endDate?: string;
  };

  if (!subject?.trim() || !startTime || !endTime || !startDate || !endDate) {
    return res.status(400).json({ error: "Subject, startTime, endTime, startDate, and endDate are required." });
  }

  if (!isValidTimeHM(startTime) || !isValidTimeHM(endTime)) {
    return res.status(400).json({ error: "startTime and endTime must use HH:mm format." });
  }

  if (!isValidDateYMD(startDate) || !isValidDateYMD(endDate)) {
    return res.status(400).json({ error: "startDate and endDate must use YYYY-MM-DD format." });
  }

  if (endDate < startDate) {
    return res.status(400).json({ error: "endDate must be on or after startDate." });
  }

  if (startDate === endDate && endTime <= startTime) {
    return res.status(400).json({ error: "endTime must be later than startTime." });
  }

  const allClasses = readClasses();
  let matchedClass: ClassRecord | undefined;

  if (classId && classId.trim()) {
    matchedClass = allClasses.find((c) => c.id === classId.trim());
    if (!matchedClass) {
      return res.status(404).json({ error: "Assigned class not found." });
    }
  } else {
    matchedClass = allClasses.find(
      (c) =>
        (authUser.role === "admin" || c.facultyId === authUser.id) &&
        (normAlphaNum(c.subject) === normAlphaNum(subject) ||
          (Boolean(c.subjectCode) && normAlphaNum(c.subjectCode) === normAlphaNum(subject))) &&
        (!department || departmentsMatch(c.department, department)) &&
        (!semester || semestersMatch(c.semester, semester)) &&
        (!section || sectionsMatch(c.section, section))
    );
  }

  if (authUser.role !== "admin") {
    const isAssigned = Boolean(matchedClass && matchedClass.facultyId === authUser.id);
    if (!isAssigned) {
      return res.status(403).json({
        error: "Unauthorized: You are not assigned to this class, subject, or section.",
      });
    }
  }

  const session = await withStorageLock(() => {
    const sessions = readSessions();
    const sessionCode = `UP-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
    const newSession: SessionRecord = {
      id: uuidv4(),
      sessionCode,
      teacherId: authUser.id,
      department: matchedClass?.department || department?.trim() || authUser.department || "General",
      program: matchedClass?.program || program?.trim() || undefined,
      year: matchedClass?.year || year?.trim() || undefined,
      semester: matchedClass?.semester || semester?.trim() || undefined,
      academicSession: matchedClass?.academicSession || academicSession?.trim() || undefined,
      subject: matchedClass?.subject || subject.trim(),
      subjectCode: matchedClass?.subjectCode || subjectCode?.trim() || subject.trim().slice(0, 6).toUpperCase(),
      section: matchedClass?.section || section?.trim() || undefined,
      room: room?.trim() || matchedClass?.room || "Room 101",
      classId: matchedClass?.id || classId?.trim() || undefined,
      status: "active",
      startTime,
      endTime,
      startDate,
      endDate,
      createdAt: Date.now(),
    };

    sessions.push(newSession);
    writeSessions(sessions);
    return newSession;
  });

  res.status(201).json({ session });
});

router.patch("/sessions/:id", requireAuth(["teacher", "admin"]), async (req: AuthRequest, res) => {
  const authUser = req.user!;
  const { id } = req.params;
  const { startTime, endTime, room } = req.body as {
    startTime?: string;
    endTime?: string;
    room?: string;
  };

  if (startTime && !isValidTimeHM(startTime)) {
    return res.status(400).json({ error: "startTime must use HH:mm format." });
  }
  if (endTime && !isValidTimeHM(endTime)) {
    return res.status(400).json({ error: "endTime must use HH:mm format." });
  }

  const result = await withStorageLock(() => {
    const sessions = readSessions();
    const sessionIndex = sessions.findIndex((s) => s.id === id);
    if (sessionIndex === -1) {
      return { status: 404 as const, error: "Session not found" };
    }

    const session = sessions[sessionIndex];
    if (authUser.role !== "admin" && session.teacherId !== authUser.id) {
      return { status: 403 as const, error: "Unauthorized: You do not own this attendance session." };
    }

    const nextStart = startTime || session.startTime;
    const nextEnd = endTime || session.endTime;
    if (session.startDate === session.endDate && nextEnd <= nextStart) {
      return { status: 400 as const, error: "endTime must be later than startTime." };
    }

    session.startTime = nextStart;
    session.endTime = nextEnd;
    if (room !== undefined && room.trim()) {
      session.room = room.trim();
    }
    sessions[sessionIndex] = session;
    writeSessions(sessions);
    return { status: 200 as const, session };
  });

  if (result.status !== 200) {
    return res.status(result.status).json({ error: result.error });
  }

  res.json({ ok: true, session: result.session });
});

router.post("/sessions/:id/end", requireAuth(["teacher", "admin"]), async (req: AuthRequest, res) => {
  const authUser = req.user!;
  const { id } = req.params;

  const result = await withStorageLock(() => {
    const sessions = readSessions();
    const sessionIndex = sessions.findIndex((s) => s.id === id);

    if (sessionIndex === -1) {
      return { status: 404 as const, error: "Session not found" };
    }

    const session = sessions[sessionIndex];
    if (authUser.role !== "admin" && session.teacherId !== authUser.id) {
      return { status: 403 as const, error: "Unauthorized: You do not own this attendance session." };
    }

    session.status = "completed";
    sessions[sessionIndex] = session;
    writeSessions(sessions);
    return { status: 200 as const, session };
  });

  if (result.status !== 200) {
    return res.status(result.status).json({ error: result.error });
  }

  res.json({ ok: true, session: result.session });
});

router.get("/sessions/:id/attendance", requireAuth(["teacher", "admin"]), (req: AuthRequest, res) => {
  const authUser = req.user!;
  const { id } = req.params;
  const sessions = readSessions();
  const session = sessions.find((s) => s.id === id);

  if (!session) {
    return res.status(404).json({ error: "Session not found" });
  }

  if (authUser.role !== "admin" && session.teacherId !== authUser.id) {
    return res.status(403).json({ error: "Unauthorized: You do not own this attendance session." });
  }

  const allClasses = readClasses();
  const allUsers = readUsers();
  const allLogs = deduplicateAttendanceLogs(readAttendance());

  const cls = session.classId
    ? allClasses.find((c) => c.id === session.classId)
    : allClasses.find(
        (c) =>
          normAlphaNum(c.subject) === normAlphaNum(session.subject) &&
          (!session.section || sectionsMatch(c.section, session.section))
      );

  const enrolledStudents = cls
    ? getEnrolledStudentsForClass(allUsers, cls)
    : allUsers.filter(
        (u) =>
          u.role === "student" &&
          (!session.department || (u.department && departmentsMatch(u.department, session.department))) &&
          (!session.section || (u.section && sectionsMatch(u.section, session.section)))
      );

  const sessionLogs = allLogs.filter((l) => l.sessionId === session.id);
  const logMap = new Map<string, AttendanceLogRecord>();
  sessionLogs.forEach((l) => logMap.set(l.studentId, l));

  const records = enrolledStudents.map((student) => {
    const log = logMap.get(student.id);
    return {
      studentId: student.id,
      name: student.name,
      rollNumber: student.rollNumber || "N/A",
      email: student.email,
      department: student.department || session.department,
      section: student.section || session.section,
      status: log ? ("present" as const) : ("absent" as const),
      markedTime: log
        ? new Date(log.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })
        : null,
      method: log ? log.method : null,
    };
  });

  sessionLogs.forEach((log) => {
    if (!records.some((r) => r.studentId === log.studentId)) {
      const extraUser = allUsers.find((u) => u.id === log.studentId);
      records.push({
        studentId: log.studentId,
        name: extraUser?.name || "Student",
        rollNumber: extraUser?.rollNumber || "N/A",
        email: extraUser?.email || "",
        department: extraUser?.department || session.department,
        section: extraUser?.section || session.section,
        status: "present",
        markedTime: new Date(log.timestamp).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        }),
        method: log.method,
      });
    }
  });

  const presentCount = records.filter((r) => r.status === "present").length;
  const totalEnrolled = enrolledStudents.length > 0 ? enrolledStudents.length : records.length;

  res.json({
    session,
    records,
    presentCount,
    totalEnrolled,
  });
});

router.post(
  "/sessions/:id/manual-attendance",
  requireAuth(["teacher", "admin"]),
  async (req: AuthRequest, res) => {
    const authUser = req.user!;
    const { id } = req.params;
    const { studentId, rollNumber, email, status = "present" } = req.body as {
      studentId?: string;
      rollNumber?: string;
      email?: string;
      status?: "present" | "absent";
    };

    if (!studentId?.trim() && !rollNumber?.trim() && !email?.trim()) {
      return res.status(400).json({ error: "Student ID, Roll Number, or Email is required" });
    }

    if (status !== "present" && status !== "absent") {
      return res.status(400).json({ error: "Status must be 'present' or 'absent'" });
    }

    const result = await withStorageLock(() => {
      const sessions = readSessions();
      const session = sessions.find(
        (s) => s.id === id || (s.sessionCode && s.sessionCode.toLowerCase() === id.toLowerCase())
      );

      if (!session) {
        return { status: 404 as const, error: "Session not found" };
      }

      if (authUser.role !== "admin" && session.teacherId !== authUser.id) {
        return { status: 403 as const, error: "Unauthorized: You do not own this attendance session." };
      }

      const allUsers = readUsers();
      let targetStudent: UserRecord | undefined;

      if (studentId?.trim()) {
        targetStudent = allUsers.find((u) => u.id === studentId.trim() && u.role === "student");
      } else if (rollNumber?.trim()) {
        const q = rollNumber.trim().toLowerCase();
        targetStudent = allUsers.find((u) => u.role === "student" && u.rollNumber?.toLowerCase().trim() === q);
      } else if (email?.trim()) {
        const q = email.trim().toLowerCase();
        targetStudent = allUsers.find((u) => u.role === "student" && u.email.toLowerCase().trim() === q);
      }

      if (!targetStudent) {
        return { status: 404 as const, error: "Student record not found. Verify student ID, roll number, or email." };
      }

      let logs = readAttendance();

      if (status === "absent") {
        logs = logs.filter((l) => !(l.sessionId === session.id && l.studentId === targetStudent!.id));
        writeAttendance(logs);
        return { status: 200 as const, payload: { ok: true, removed: true, studentId: targetStudent.id } };
      }

      const existingIndex = logs.findIndex(
        (l) => l.sessionId === session.id && l.studentId === targetStudent!.id
      );
      let entry: AttendanceLogRecord;

      if (existingIndex >= 0) {
        entry = logs[existingIndex];
        entry.method = "manual";
        entry.timestamp = Date.now();
        logs[existingIndex] = entry;
      } else {
        entry = {
          id: uuidv4(),
          sessionId: session.id,
          studentId: targetStudent.id,
          method: "manual",
          timestamp: Date.now(),
        };
        logs.push(entry);
      }

      writeAttendance(logs);

      return {
        status: 200 as const,
        payload: {
          ok: true,
          entry,
          student: {
            id: targetStudent.id,
            name: targetStudent.name,
            rollNumber: targetStudent.rollNumber || "N/A",
          },
        },
      };
    });

    if (result.status !== 200) {
      return res.status(result.status).json({ error: result.error });
    }

    res.json(result.payload);
  }
);

router.get("/faculty/attendance", requireAuth(["teacher", "admin"]), (req: AuthRequest, res) => {
  const authUser = req.user!;
  const allClasses = readClasses();
  const allSessions = readSessions();
  const allLogs = deduplicateAttendanceLogs(readAttendance());
  const allUsers = readUsers();

  const facultyClasses =
    authUser.role === "admin"
      ? allClasses
      : allClasses.filter((c) => c.facultyId === authUser.id);

  const facultySessions =
    authUser.role === "admin"
      ? allSessions
      : allSessions.filter((s) => s.teacherId === authUser.id);

  const sessionsWithMetrics = facultySessions.map((session) => {
    const cls = session.classId
      ? allClasses.find((c) => c.id === session.classId)
      : allClasses.find(
          (c) =>
            normAlphaNum(c.subject) === normAlphaNum(session.subject) &&
            (!session.section || sectionsMatch(c.section, session.section))
        );

    const enrolled = cls
      ? getEnrolledStudentsForClass(allUsers, cls)
      : allUsers.filter(
          (u) =>
            u.role === "student" &&
            (!session.department || (u.department && departmentsMatch(u.department, session.department))) &&
            (!session.section || (u.section && sectionsMatch(u.section, session.section)))
        );

    const sessionLogs = allLogs.filter((l) => l.sessionId === session.id);
    const presentCount = sessionLogs.length;

    return {
      id: session.id,
      sessionCode: session.sessionCode || `UP-${session.id.slice(0, 6).toUpperCase()}`,
      teacherId: session.teacherId,
      department: session.department || cls?.department || "",
      semester: session.semester || cls?.semester || "",
      subject: session.subject,
      subjectCode: session.subjectCode || session.subject.slice(0, 6).toUpperCase(),
      section: session.section || cls?.section || "",
      room: session.room || cls?.room || "Room 101",
      startTime: session.startTime,
      endTime: session.endTime,
      startDate: session.startDate,
      endDate: session.endDate,
      status: session.status || "completed",
      createdAt: session.createdAt,
      presentCount,
      totalEnrolled: enrolled.length,
    };
  });

  sessionsWithMetrics.sort((a, b) => b.createdAt - a.createdAt);

  const activeSession = sessionsWithMetrics.find((s) => s.status === "active") || null;

  res.json({
    activeSession,
    recentSessions: sessionsWithMetrics,
    assignedClasses: facultyClasses.map((cls) => ({
      ...cls,
      enrolledStudentsCount: getEnrolledStudentsForClass(allUsers, cls).length,
    })),
  });
});

// List sessions (students only see relevant non-cancelled sessions without private sessionCode)
router.get("/sessions", requireAuth(), (req: AuthRequest, res) => {
  const user = req.user!;
  const allSessions = readSessions();

  if (user.role === "student") {
    const filtered = allSessions
      .filter((s) => {
        if (s.status === "cancelled") return false;
        if (s.department && user.department && !departmentsMatch(s.department, user.department)) {
          return false;
        }
        if (s.section && user.section && !sectionsMatch(s.section, user.section)) {
          return false;
        }
        return true;
      })
      .map(({ sessionCode: _sc, ...rest }) => rest);

    return res.json({ sessions: filtered });
  }

  const scoped =
    user.role === "admin" ? allSessions : allSessions.filter((s) => s.teacherId === user.id);

  res.json({
    sessions: scoped.map((s) => ({
      ...s,
      sessionCode: s.sessionCode || `UP-${s.id.slice(0, 6).toUpperCase()}`,
    })),
  });
});

// Generate short-lived expiring QR JWT
router.post("/sessions/:id/qr", requireAuth(["teacher", "admin"]), (req: AuthRequest, res) => {
  const authUser = req.user!;
  const { id } = req.params;
  const { lat, lng, radius, ttlSeconds } = req.body as {
    lat?: number;
    lng?: number;
    radius?: number;
    ttlSeconds?: number;
  };

  const sessions = readSessions();
  const session = sessions.find(
    (s) => s.id === id || (s.sessionCode && s.sessionCode.toLowerCase() === id.toLowerCase())
  );
  if (!session) {
    return res.status(404).json({ error: "Session not found" });
  }

  if (authUser.role !== "admin" && session.teacherId !== authUser.id) {
    return res.status(403).json({ error: "Unauthorized: You do not own this attendance session." });
  }

  if (session.status && session.status !== "active") {
    return res.status(400).json({ error: `Cannot generate QR code for a ${session.status} session.` });
  }

  const payload: { sessionId: string; lat?: number; lng?: number; radius?: number } = {
    sessionId: session.id,
  };

  if (typeof lat === "number" && typeof lng === "number" && Number.isFinite(lat) && Number.isFinite(lng)) {
    const safeRadius = typeof radius === "number" && radius > 0 ? Math.min(radius, 2000) : 75;
    payload.lat = lat;
    payload.lng = lng;
    payload.radius = safeRadius;
  }

  const boundedTtl =
    typeof ttlSeconds === "number" && ttlSeconds >= 30 && ttlSeconds <= 1800 ? Math.floor(ttlSeconds) : 300;
  const token = signJwt(payload, boundedTtl);
  const expiresAt = Date.now() + boundedTtl * 1000;
  const sessionCode = session.sessionCode || `UP-${session.id.slice(0, 6).toUpperCase()}`;

  res.json({
    token,
    sessionId: session.id,
    sessionCode,
    subject: session.subject,
    room: session.room,
    expiresAt,
    expiresInSeconds: boundedTtl,
  });
});

// ======================= ATTENDANCE =======================

// Real QR & Session-Code Attendance Verification (no simulated fallback)
router.post(
  "/attendance/scan",
  requireAuth(["student", "teacher", "admin"]),
  async (req: AuthRequest, res) => {
    const authUser = req.user!;
    const { token, currentLat, currentLng } = req.body as {
      token?: string;
      currentLat?: number;
      currentLng?: number;
    };

    if (!token || typeof token !== "string" || !token.trim()) {
      return res.status(400).json({ error: "QR token or session code is required" });
    }

    let cleanToken = token.trim();
    if (cleanToken.includes("token=") || cleanToken.includes("session=")) {
      try {
        const urlToParse = cleanToken.startsWith("http") ? cleanToken : `http://localhost/${cleanToken}`;
        const u = new URL(urlToParse);
        const queryToken = u.searchParams.get("token");
        const querySession = u.searchParams.get("session");
        if (queryToken) cleanToken = queryToken;
        else if (querySession) cleanToken = querySession;
      } catch {
        // Ignore URL parse error and treat as raw token
      }
    }

    const sessions = readSessions();
    const jwtPayload = verifyJwt<QrTokenPayload>(cleanToken);
    let matchedSession: SessionRecord | undefined;
    let payload: QrTokenPayload | null = jwtPayload;

    if (jwtPayload && jwtPayload.sessionId) {
      matchedSession = sessions.find((s) => s.id === jwtPayload.sessionId);
    } else if (!cleanToken.includes(".")) {
      // Only allow exact active sessionCode (e.g. UP-AB12CD) when not submitting a malformed/expired JWT
      const tokenUpper = cleanToken.toUpperCase();
      matchedSession = sessions.find(
        (s) => s.sessionCode && s.sessionCode.toUpperCase() === tokenUpper
      );
      if (matchedSession) {
        payload = {
          sessionId: matchedSession.id,
          exp: Math.floor(Date.now() / 1000) + 60,
        };
      }
    }

    if (!payload || !matchedSession) {
      return res.status(400).json({ error: "Invalid or expired QR code or session code." });
    }

    // Reject closed or cancelled lecture sessions
    if (matchedSession.status && matchedSession.status !== "active") {
      return res.status(400).json({
        error: `This lecture session has been ${matchedSession.status} and is no longer accepting attendance.`,
      });
    }

    // Validate session date window in local calendar date
    const todayLocal = getLocalYMD();
    if (
      matchedSession.startDate &&
      matchedSession.endDate &&
      (todayLocal < matchedSession.startDate || todayLocal > matchedSession.endDate)
    ) {
      return res.status(400).json({
        error: "This lecture session is outside its scheduled validity dates.",
      });
    }

    // Validate enrollment / academic group match for students
    if (authUser.role === "student") {
      if (matchedSession.classId) {
        const allClasses = readClasses();
        const cls = allClasses.find((c) => c.id === matchedSession!.classId);
        if (cls && authUser.department && authUser.section && authUser.semester) {
          const enrolled = getEnrolledStudentsForClass([authUser as UserRecord], cls);
          if (enrolled.length === 0) {
            return res.status(403).json({
              error: "You are not enrolled in this class section.",
            });
          }
        }
      } else if (
        matchedSession.department &&
        authUser.department &&
        !departmentsMatch(matchedSession.department, authUser.department)
      ) {
        return res.status(403).json({
          error: "This attendance session belongs to a different academic department.",
        });
      } else if (
        matchedSession.section &&
        authUser.section &&
        !sectionsMatch(matchedSession.section, authUser.section)
      ) {
        return res.status(403).json({
          error: "This attendance session belongs to a different class section.",
        });
      }
    }

    // Enforce geofencing strictly whenever coordinates are embedded in the QR token
    let locationVerified = false;
    if (
      typeof payload.lat === "number" &&
      typeof payload.lng === "number" &&
      typeof payload.radius === "number" &&
      payload.radius > 0
    ) {
      if (typeof currentLat !== "number" || typeof currentLng !== "number" || !Number.isFinite(currentLat) || !Number.isFinite(currentLng)) {
        return res.status(400).json({
          error: "Location permission and GPS coordinates are required for this geofenced session.",
        });
      }

      const distance = haversineMeters(payload.lat, payload.lng, currentLat, currentLng);
      if (distance > payload.radius) {
        return res.status(403).json({
          error: `Out of classroom range (${Math.round(distance)}m away, allowed ${payload.radius}m).`,
        });
      }
      locationVerified = true;
    }

    const lockResult = await withStorageLock(() => {
      const logs = deduplicateAttendanceLogs(readAttendance());
      const existing = logs.find(
        (l) => l.sessionId === matchedSession!.id && l.studentId === authUser.id
      );

      if (existing) {
        return { duplicate: true as const, entry: existing };
      }

      const entry: AttendanceLogRecord = {
        id: uuidv4(),
        sessionId: matchedSession!.id,
        studentId: authUser.id,
        method: "qr",
        timestamp: Date.now(),
      };
      logs.push(entry);
      writeAttendance(logs);
      return { duplicate: false as const, entry };
    });

    if (lockResult.duplicate) {
      return res.status(409).json({
        ok: false,
        alreadyMarked: true,
        error: "Attendance has already been recorded for this session.",
        entry: lockResult.entry,
      });
    }

    const entry = lockResult.entry;
    const confirmedAt = new Date(entry.timestamp);

    res.status(201).json({
      ok: true,
      entry,
      receipt: {
        referenceId: entry.id,
        sessionId: matchedSession.id,
        subject: matchedSession.subject,
        code: matchedSession.subjectCode || matchedSession.subject.slice(0, 6).toUpperCase(),
        room: matchedSession.room || "Classroom",
        section: matchedSession.section || "",
        department: matchedSession.department,
        method: entry.method,
        timestamp: entry.timestamp,
        time: confirmedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
        date: getLocalYMD(confirmedAt),
        locationStatus: locationVerified ? "Geofence Verified" : "Session Verified",
      },
    });
  }
);

// View attendance logs (strictly scoped by role)
router.get("/attendance", requireAuth(), (req: AuthRequest, res) => {
  const user = req.user!;
  const logs = deduplicateAttendanceLogs(readAttendance());

  if (user.role === "student") {
    return res.json({ attendance: logs.filter((l) => l.studentId === user.id) });
  }

  if (user.role === "teacher") {
    const teacherSessionIds = new Set(
      readSessions()
        .filter((s) => s.teacherId === user.id)
        .map((s) => s.id)
    );
    return res.json({ attendance: logs.filter((l) => teacherSessionIds.has(l.sessionId)) });
  }

  res.json({ attendance: logs });
});

// List users (teachers only receive student directory; admins receive all users)
router.get("/users", requireAuth(["teacher", "admin"]), (req: AuthRequest, res) => {
  const authUser = req.user!;
  const users = readUsers().map((u) => stripPasswordHash(u));

  if (authUser.role === "teacher") {
    const students = users
      .filter((u) => u.role === "student")
      .map(({ personalEmail: _pe, phone: _ph, ...studentPublic }) => studentPublic);
    return res.json({ users: students });
  }

  res.json({ users });
});

// ======================= ADMIN USER & CLASS MANAGEMENT =======================

router.get("/admin/overview", requireAuth(["admin"]), (_req, res) => {
  const users = readUsers();
  const classes = readClasses();
  const sessions = readSessions();
  const attendance = deduplicateAttendanceLogs(readAttendance());
  const timetables = readTimetables();
  const leaveRequests = readLeaveRequests();
  const corrections = readAttendanceCorrections();

  const students = users.filter((u) => u.role === "student");
  const teachers = users.filter((u) => u.role === "teacher");
  const activeSessions = sessions.filter((s) => s.status === "active");

  const deptMap = new Map<string, { students: number; sessions: number; logs: number; expected: number }>();
  for (const s of students) {
    const d = s.department || "Unassigned";
    if (!deptMap.has(d)) deptMap.set(d, { students: 0, sessions: 0, logs: 0, expected: 0 });
    deptMap.get(d)!.students += 1;
  }

  for (const sess of sessions) {
    if (sess.status === "cancelled") continue;
    const d = sess.department || "General";
    if (!deptMap.has(d)) deptMap.set(d, { students: 0, sessions: 0, logs: 0, expected: 0 });
    const entry = deptMap.get(d)!;
    entry.sessions += 1;
    const sessLogs = attendance.filter((a) => a.sessionId === sess.id).length;
    entry.logs += sessLogs;
    entry.expected += Math.max(entry.students, sessLogs);
  }

  const departments = Array.from(deptMap.entries()).map(([name, info]) => ({
    name,
    students: info.students,
    sessions: info.sessions,
    attendanceRate:
      info.expected > 0 ? Math.min(100, Math.round((info.logs / info.expected) * 1000) / 10) : null,
  }));

  res.json({
    counts: {
      students: students.length,
      teachers: teachers.length,
      classes: classes.length,
      timetables: timetables.length,
      sessions: sessions.length,
      activeSessions: activeSessions.length,
      attendanceRecords: attendance.length,
      pendingLeaveRequests: leaveRequests.filter((r) => r.status === "Pending").length,
      pendingCorrections: corrections.filter((c) => c.status === "Pending").length,
    },
    departments,
    recentSessions: sessions.slice(-10).reverse().map((s) => ({
      id: s.id,
      subject: s.subject,
      department: s.department,
      room: s.room,
      status: s.status || "completed",
      startDate: s.startDate,
      startTime: s.startTime,
      createdAt: s.createdAt,
    })),
  });
});

router.post("/admin/users", requireAuth(["admin"]), async (req, res) => {
  const { name, email, password, role, department, program, year, semester, section, rollNumber, employeeId, designation } =
    req.body as Partial<UserRecord> & { password?: string };

  if (!name?.trim() || !email?.trim() || !password || !role) {
    return res.status(400).json({ error: "Name, email, password, and role are required." });
  }
  const normalizedEmail = email.trim().toLowerCase();
  if (!EMAIL_REGEX.test(normalizedEmail)) {
    return res.status(400).json({ error: "Valid email is required." });
  }
  if (!["student", "teacher", "admin"].includes(role)) {
    return res.status(400).json({ error: "Role must be student, teacher, or admin." });
  }
  if (password.trim().length < 6) {
    return res.status(400).json({ error: "Password must be at least 6 characters." });
  }

  const result = await withStorageLock(() => {
    const users = readUsers();
    if (users.some((u) => u.email.toLowerCase() === normalizedEmail)) {
      return { conflict: true as const };
    }
    const user: UserRecord = {
      id: uuidv4(),
      name: name.trim(),
      email: normalizedEmail,
      role,
      passwordHash: hashPassword(password),
      department: department?.trim() || undefined,
      program: program?.trim() || undefined,
      year: year?.trim() || undefined,
      semester: semester?.trim() || undefined,
      section: section?.trim() || undefined,
      rollNumber: rollNumber?.trim() || undefined,
      employeeId: employeeId?.trim() || undefined,
      designation: designation?.trim() || undefined,
    };
    users.push(user);
    writeUsers(users);
    return { conflict: false as const, user: stripPasswordHash(user) };
  });

  if (result.conflict) {
    return res.status(409).json({ error: "Email already registered" });
  }
  res.status(201).json({ ok: true, user: result.user });
});

router.delete("/admin/users/:id", requireAuth(["admin"]), async (req: AuthRequest, res) => {
  const authUser = req.user!;
  const { id } = req.params;
  if (id === authUser.id) {
    return res.status(400).json({ error: "Cannot delete your own active administrator account." });
  }

  const result = await withStorageLock(() => {
    const users = readUsers();
    const idx = users.findIndex((u) => u.id === id);
    if (idx === -1) return { found: false as const };
    users.splice(idx, 1);
    writeUsers(users);
    return { found: true as const };
  });

  if (!result.found) {
    return res.status(404).json({ error: "User not found" });
  }
  res.json({ ok: true });
});

router.get("/classes", requireAuth(["teacher", "admin"]), (req: AuthRequest, res) => {
  const authUser = req.user!;
  const users = readUsers();
  const userById = new Map(users.map((u) => [u.id, u]));
  const allClasses = readClasses().map((cls) => {
    const assignedTeacher = userById.get(cls.facultyId);
    return {
      ...cls,
      facultyName: assignedTeacher?.name || cls.facultyName,
      facultyEmail: assignedTeacher?.email,
    };
  });

  if (authUser.role === "teacher") {
    return res.json({ classes: allClasses.filter((c) => c.facultyId === authUser.id) });
  }

  res.json({ classes: allClasses });
});

router.post("/classes", requireAuth(["admin"]), async (req, res) => {
  const {
    facultyId,
    subject,
    subjectCode,
    program,
    department,
    year,
    semester,
    section,
    academicSession,
    type,
    room,
    schedule,
    day,
    startTime,
    endTime,
  } = req.body as Partial<ClassRecord>;

  if (
    !facultyId?.trim() ||
    !subject?.trim() ||
    !subjectCode?.trim() ||
    !department?.trim() ||
    !program?.trim() ||
    !semester?.trim() ||
    !section?.trim()
  ) {
    return res.status(400).json({
      error: "Teacher (facultyId), subject, subjectCode, department, program, semester, and section are required.",
    });
  }

  const users = readUsers();
  const teacher = users.find((u) => u.id === facultyId.trim() && u.role === "teacher");
  if (!teacher) {
    return res.status(400).json({
      error: "Selected teacher account does not exist or does not have faculty role.",
    });
  }

  const normalizedSession = academicSession?.trim() || "2024-2025";
  const normalizedYear = year?.trim() || "3rd Year";

  const created = await withStorageLock(() => {
    const classes = readClasses();
    const duplicate = classes.find(
      (c) =>
        c.facultyId === teacher.id &&
        normAlphaNum(c.subjectCode || c.subject) === normAlphaNum(subjectCode || subject) &&
        departmentsMatch(c.department, department) &&
        semestersMatch(c.semester, semester) &&
        sectionsMatch(c.section, section) &&
        normAlphaNum(c.academicSession) === normAlphaNum(normalizedSession)
    );

    if (duplicate) {
      return { conflict: true as const };
    }

    const record: ClassRecord = {
      id: uuidv4(),
      facultyId: teacher.id,
      facultyName: teacher.name,
      subject: subject.trim(),
      subjectCode: subjectCode.trim().toUpperCase(),
      program: program.trim(),
      department: department.trim(),
      year: normalizedYear,
      semester: semester.trim(),
      section: section.trim(),
      academicSession: normalizedSession,
      type: type || "theory",
      room: room?.trim() || "Room 101",
      schedule: schedule?.trim() || (day && startTime && endTime ? `${day} ${startTime} - ${endTime}` : undefined),
      day: day?.trim() || undefined,
      startTime: startTime?.trim() || undefined,
      endTime: endTime?.trim() || undefined,
      slots:
        day && startTime && endTime
          ? [
              {
                day: day.trim() as NonNullable<ClassRecord["slots"]>[number]["day"],
                startTime: startTime.trim(),
                endTime: endTime.trim(),
                room: room?.trim() || undefined,
              },
            ]
          : undefined,
      createdAt: Date.now(),
    };
    classes.push(record);
    writeClasses(classes);
    return { conflict: false as const, record };
  });

  if (created.conflict) {
    return res.status(409).json({
      error: "This faculty member is already assigned to this subject, semester, section, and academic session.",
    });
  }

  res.status(201).json({
    ok: true,
    class: {
      ...created.record,
      facultyEmail: teacher.email,
    },
  });
});

async function updateClassAssignmentHandler(req: AuthRequest, res: import("express").Response) {
  const { id } = req.params;
  const {
    facultyId,
    subject,
    subjectCode,
    program,
    department,
    year,
    semester,
    section,
    academicSession,
    type,
    room,
    schedule,
    day,
    startTime,
    endTime,
  } = req.body as Partial<ClassRecord>;

  const users = readUsers();
  let targetTeacher: UserRecord | undefined;
  if (facultyId !== undefined) {
    if (!facultyId.trim()) {
      return res.status(400).json({ error: "Valid teacher (facultyId) is required." });
    }
    targetTeacher = users.find((u) => u.id === facultyId.trim() && u.role === "teacher");
    if (!targetTeacher) {
      return res.status(400).json({ error: "Selected teacher account does not exist or does not have faculty role." });
    }
  }

  const updated = await withStorageLock(() => {
    const classes = readClasses();
    const idx = classes.findIndex((c) => c.id === id);
    if (idx === -1) return { status: 404 as const, error: "Class assignment not found." };

    const existing = classes[idx];
    const resolvedTeacher =
      targetTeacher || users.find((u) => u.id === existing.facultyId && u.role === "teacher");

    const nextClass: ClassRecord = {
      ...existing,
      facultyId: resolvedTeacher ? resolvedTeacher.id : existing.facultyId,
      facultyName: resolvedTeacher ? resolvedTeacher.name : existing.facultyName,
      subject: subject !== undefined ? subject.trim() : existing.subject,
      subjectCode: subjectCode !== undefined ? subjectCode.trim().toUpperCase() : existing.subjectCode,
      program: program !== undefined ? program.trim() : existing.program,
      department: department !== undefined ? department.trim() : existing.department,
      year: year !== undefined ? year.trim() : existing.year,
      semester: semester !== undefined ? semester.trim() : existing.semester,
      section: section !== undefined ? section.trim() : existing.section,
      academicSession: academicSession !== undefined ? academicSession.trim() : existing.academicSession,
      type: type || existing.type,
      room: room !== undefined ? room.trim() || "Room 101" : existing.room,
      schedule: schedule !== undefined ? schedule.trim() || undefined : existing.schedule,
      day: day !== undefined ? day.trim() || undefined : existing.day,
      startTime: startTime !== undefined ? startTime.trim() || undefined : existing.startTime,
      endTime: endTime !== undefined ? endTime.trim() || undefined : existing.endTime,
    };

    if (
      !nextClass.subject ||
      !nextClass.subjectCode ||
      !nextClass.department ||
      !nextClass.program ||
      !nextClass.semester ||
      !nextClass.section
    ) {
      return {
        status: 400 as const,
        error: "Subject, subjectCode, department, program, semester, and section cannot be empty.",
      };
    }

    const duplicate = classes.find(
      (c) =>
        c.id !== id &&
        c.facultyId === nextClass.facultyId &&
        normAlphaNum(c.subjectCode || c.subject) === normAlphaNum(nextClass.subjectCode || nextClass.subject) &&
        departmentsMatch(c.department, nextClass.department) &&
        semestersMatch(c.semester, nextClass.semester) &&
        sectionsMatch(c.section, nextClass.section) &&
        normAlphaNum(c.academicSession) === normAlphaNum(nextClass.academicSession)
    );
    if (duplicate) {
      return {
        status: 409 as const,
        error: "An identical assignment already exists for this faculty member.",
      };
    }

    classes[idx] = nextClass;
    writeClasses(classes);
    return {
      status: 200 as const,
      class: {
        ...nextClass,
        facultyEmail: resolvedTeacher?.email,
      },
    };
  });

  if (updated.status !== 200) {
    return res.status(updated.status).json({ error: updated.error });
  }

  res.json({ ok: true, class: updated.class });
}

router.put("/classes/:id", requireAuth(["admin"]), (req: AuthRequest, res) => void updateClassAssignmentHandler(req, res));
router.patch("/classes/:id", requireAuth(["admin"]), (req: AuthRequest, res) => void updateClassAssignmentHandler(req, res));

router.delete("/classes/:id", requireAuth(["admin"]), async (req, res) => {
  const { id } = req.params;
  const found = await withStorageLock(() => {
    const classes = readClasses();
    const idx = classes.findIndex((c) => c.id === id);
    if (idx === -1) return false;
    classes.splice(idx, 1);
    writeClasses(classes);
    return true;
  });
  if (!found) return res.status(404).json({ error: "Class not found" });
  res.json({ ok: true });
});

// ======================= TIMETABLES =======================

function normalizeAcademicKey(program = "", year = "", semester = "", section = "", session = "") {
  return `${normAlphaNum(program)}_${normAlphaNum(year)}_${normAlphaNum(semester)}_${normAlphaNum(section)}_${normAlphaNum(session)}`;
}

function validateTimetableClasses(classes: unknown[]): string | null {
  for (let i = 0; i < classes.length; i++) {
    const item = classes[i] as Record<string, unknown>;
    if (!item || typeof item !== "object") return `Invalid timetable period at index ${i}.`;
    if (typeof item.day !== "string" || !VALID_DAYS.has(item.day)) {
      return `Invalid day in timetable period at index ${i}.`;
    }
    if (typeof item.startTime !== "string" || !isValidTimeHM(item.startTime)) {
      return `Invalid startTime in timetable period at index ${i}.`;
    }
    if (typeof item.endTime !== "string" || !isValidTimeHM(item.endTime)) {
      return `Invalid endTime in timetable period at index ${i}.`;
    }
    if (item.endTime <= item.startTime) {
      return `endTime must be after startTime at index ${i}.`;
    }
    if (typeof item.type !== "string" || !VALID_PERIOD_TYPES.has(item.type)) {
      return `Invalid period type at index ${i}.`;
    }
    if (typeof item.subject !== "string" || !item.subject.trim()) {
      return `Subject is required in timetable period at index ${i}.`;
    }
  }
  return null;
}

router.get("/timetables", requireAuth(["student", "teacher", "admin"]), (req: AuthRequest, res) => {
  const user = req.user!;
  const timetables = readTimetables();
  if (user.role === "student") {
    return res.json({ timetables: timetables.filter((t) => t.isPublished !== false) });
  }
  res.json({ timetables });
});

// Strict timetable matching — never returns another department's schedule as fallback
router.get("/timetables/match", requireAuth(["student", "teacher", "admin"]), (req: AuthRequest, res) => {
  const authUser = req.user!;
  const { department, program, year, semester, section, academicSession } = req.query as {
    department?: string;
    program?: string;
    year?: string;
    semester?: string;
    section?: string;
    academicSession?: string;
  };

  const timetables = readTimetables();
  const result = matchTimetableForStudent(timetables, {
    department: department || authUser.department,
    program: program || authUser.program,
    year: year || authUser.year,
    semester: semester || authUser.semester,
    section: section || authUser.section,
    academicSession: academicSession || authUser.academicSession,
  });

  res.json({
    timetable: result.timetable,
    isMatched: result.matchType === "exact",
    matchType: result.matchType,
  });
});

router.post("/timetables", requireAuth(["admin"]), async (req, res) => {
  const { program, department, year, semester, section, academicSession, classes, isPublished } = req.body as {
    program?: string;
    department?: string;
    year?: string;
    semester?: string;
    section?: string;
    academicSession?: string;
    classes?: unknown[];
    isPublished?: boolean;
  };

  if (!program?.trim() || !semester?.trim() || !section?.trim()) {
    return res.status(400).json({ error: "Program, Semester, and Section are required." });
  }

  if (classes !== undefined) {
    if (!Array.isArray(classes)) {
      return res.status(400).json({ error: "classes must be an array." });
    }
    const validationError = validateTimetableClasses(classes);
    if (validationError) {
      return res.status(400).json({ error: validationError });
    }
  }

  const result = await withStorageLock(() => {
    const timetables = readTimetables();
    const targetKey = normalizeAcademicKey(program, year || "", semester, section, academicSession || "2024-2025");

    const duplicate = timetables.find(
      (t) => normalizeAcademicKey(t.program, t.year, t.semester, t.section, t.academicSession) === targetKey
    );

    if (duplicate) {
      return {
        conflict: true as const,
        existingId: duplicate.id,
        error: `A timetable already exists for ${program} • ${semester} • Section ${section} (${academicSession || "2024-2025"}).`,
      };
    }

    const newTimetable: TimetableRecord = {
      id: uuidv4(),
      program: program.trim(),
      department: department?.trim() || "",
      year: year?.trim() || "",
      semester: semester.trim(),
      section: section.trim(),
      academicSession: academicSession?.trim() || "2024-2025",
      isPublished: isPublished !== false,
      classes: Array.isArray(classes) ? (classes as TimetableRecord["classes"]) : [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    timetables.push(newTimetable);
    writeTimetables(timetables);
    return { conflict: false as const, timetable: newTimetable };
  });

  if (result.conflict) {
    return res.status(409).json({ error: result.error, existingId: result.existingId });
  }

  res.status(201).json({ ok: true, timetable: result.timetable });
});

router.put("/timetables/:id", requireAuth(["admin"]), async (req, res) => {
  const { id } = req.params;
  const { program, department, year, semester, section, academicSession, classes, isPublished } = req.body;

  if (classes !== undefined) {
    if (!Array.isArray(classes)) {
      return res.status(400).json({ error: "classes must be an array." });
    }
    const validationError = validateTimetableClasses(classes);
    if (validationError) {
      return res.status(400).json({ error: validationError });
    }
  }

  const result = await withStorageLock(() => {
    const timetables = readTimetables();
    const index = timetables.findIndex((t) => t.id === id);

    if (index === -1) {
      return { status: 404 as const, error: "Timetable not found." };
    }

    if (program && semester && section) {
      const targetKey = normalizeAcademicKey(program, year || "", semester, section, academicSession || "");
      const conflict = timetables.find(
        (t) =>
          t.id !== id &&
          normalizeAcademicKey(t.program, t.year, t.semester, t.section, t.academicSession) === targetKey
      );
      if (conflict) {
        return {
          status: 409 as const,
          error: `Another timetable already exists for ${program} • ${semester} • Section ${section} (${academicSession}).`,
        };
      }
    }

    const existing = timetables[index];
    const updated: TimetableRecord = {
      ...existing,
      program: program?.trim() || existing.program,
      department: department !== undefined ? department.trim() : existing.department,
      year: year !== undefined ? year.trim() : existing.year,
      semester: semester?.trim() || existing.semester,
      section: section?.trim() || existing.section,
      academicSession: academicSession?.trim() || existing.academicSession,
      isPublished: typeof isPublished === "boolean" ? isPublished : existing.isPublished,
      classes: Array.isArray(classes) ? classes : existing.classes,
      updatedAt: Date.now(),
    };

    timetables[index] = updated;
    writeTimetables(timetables);
    return { status: 200 as const, timetable: updated };
  });

  if (result.status !== 200) {
    return res.status(result.status).json({ error: result.error });
  }

  res.json({ ok: true, timetable: result.timetable });
});

router.delete("/timetables/:id", requireAuth(["admin"]), async (req, res) => {
  const { id } = req.params;
  const result = await withStorageLock(() => {
    const timetables = readTimetables();
    const index = timetables.findIndex((t) => t.id === id);
    if (index === -1) return { status: 404 as const, error: "Timetable not found." };
    if (timetables.length <= 1) {
      return { status: 400 as const, error: "Cannot delete the sole active timetable in the institution." };
    }
    timetables.splice(index, 1);
    writeTimetables(timetables);
    return { status: 200 as const };
  });

  if (result.status !== 200) {
    return res.status(result.status).json({ error: result.error });
  }
  res.json({ ok: true });
});

// ======================= NOTIFICATIONS =======================

router.get("/notifications", requireAuth(["student", "teacher", "admin"]), (req: AuthRequest, res) => {
  const user = req.user!;
  const notifications = readNotifications()
    .filter((n) => n.userId === user.id)
    .sort((a, b) => b.timestamp - a.timestamp);
  res.json({ notifications });
});

router.put("/notifications/:id/read", requireAuth(["student", "teacher", "admin"]), async (req: AuthRequest, res) => {
  const user = req.user!;
  const { id } = req.params;
  await withStorageLock(() => {
    const notifications = readNotifications();
    const index = notifications.findIndex((n) => n.id === id && n.userId === user.id);
    if (index !== -1) {
      notifications[index].isRead = true;
      writeNotifications(notifications);
    }
  });
  res.json({ ok: true });
});

router.put("/notifications/read-all", requireAuth(["student", "teacher", "admin"]), async (req: AuthRequest, res) => {
  const user = req.user!;
  await withStorageLock(() => {
    const notifications = readNotifications().map((n) =>
      n.userId === user.id ? { ...n, isRead: true } : n
    );
    writeNotifications(notifications);
  });
  res.json({ ok: true });
});

// ======================= PERFORMANCE =======================

router.get("/performance", requireAuth(["student", "teacher", "admin"]), (req: AuthRequest, res) => {
  const user = req.user!;
  const { studentId, semester } = req.query as { studentId?: string; semester?: string };
  const targetStudentId =
    user.role === "student" ? user.id : studentId || user.id;

  const records = readPerformance().filter((p) => p.studentId === targetStudentId);
  const matched = semester
    ? records.find((p) => semestersMatch(p.semester, semester))
    : records[records.length - 1];

  res.json({ performance: matched || null, records });
});

// ======================= ASSIGNMENTS =======================

router.get("/assignments", requireAuth(["student", "teacher", "admin"]), (req: AuthRequest, res) => {
  const user = req.user!;
  const assignments = readAssignments();
  const submissions = readSubmissions().filter((s) => s.studentId === user.id);

  const relevant =
    user.role === "student"
      ? assignments.filter((a) => matchesStudentTarget(user, a))
      : assignments;

  const result = relevant.map((a) => {
    const submission = submissions.find((s) => s.assignmentId === a.id);
    return {
      ...a,
      submission: submission || null,
      status: submission ? (submission.grade ? "graded" : "submitted") : "pending",
    };
  });

  res.json({ assignments: result });
});

router.post("/assignments/:id/submit", requireAuth(["student"]), async (req: AuthRequest, res) => {
  const user = req.user!;
  const { id } = req.params;
  const { notes, fileUrl } = req.body as { notes?: string; fileUrl?: string };

  if (!notes?.trim() && !fileUrl?.trim()) {
    return res.status(400).json({ error: "Submission notes or an attachment URL is required." });
  }

  if (fileUrl && !isSafeHttpOrDataImageUrl(fileUrl)) {
    return res.status(400).json({ error: "Invalid attachment URL." });
  }

  const assignments = readAssignments();
  const assignment = assignments.find((a) => a.id === id);
  if (!assignment) return res.status(404).json({ error: "Assignment not found" });

  const result = await withStorageLock(() => {
    const submissions = readSubmissions();
    const existingIdx = submissions.findIndex((s) => s.assignmentId === id && s.studentId === user.id);

    if (existingIdx !== -1 && submissions[existingIdx].status === "graded") {
      return { status: 409 as const, error: "This assignment has already been graded and cannot be overwritten." };
    }

    const entry: SubmissionRecord = {
      id: existingIdx !== -1 ? submissions[existingIdx].id : uuidv4(),
      assignmentId: id,
      studentId: user.id,
      studentName: user.name,
      notes: notes?.trim() || "",
      fileUrl: fileUrl?.trim() || undefined,
      submittedAt: Date.now(),
      status: "submitted",
    };

    if (existingIdx !== -1) {
      submissions[existingIdx] = entry;
    } else {
      submissions.push(entry);
    }
    writeSubmissions(submissions);
    return { status: 200 as const, submission: entry };
  });

  if (result.status !== 200) {
    return res.status(result.status).json({ error: result.error });
  }

  res.json({ ok: true, submission: result.submission });
});

// ======================= MATERIALS & ANNOUNCEMENTS =======================

router.get("/materials", requireAuth(["student", "teacher", "admin"]), (req: AuthRequest, res) => {
  const user = req.user!;
  const materials = readMaterials();
  const relevant =
    user.role === "student"
      ? materials.filter((m) => matchesStudentTarget(user, m))
      : materials;

  res.json({ materials: relevant });
});

router.get("/announcements", requireAuth(["student", "teacher", "admin"]), (req: AuthRequest, res) => {
  const user = req.user!;
  const announcements = readAnnouncements();
  const relevant =
    user.role === "student"
      ? announcements.filter((a) => matchesStudentTarget(user, a))
      : announcements;

  res.json({ announcements: relevant });
});

// ======================= LEAVE REQUESTS =======================

router.get("/leave-requests", requireAuth(["student", "teacher", "admin"]), (req: AuthRequest, res) => {
  const user = req.user!;
  const requests = readLeaveRequests();
  if (user.role === "student") {
    return res.json({ requests: requests.filter((r) => r.studentId === user.id) });
  }
  res.json({ requests });
});

router.post("/leave-requests", requireAuth(["student"]), async (req: AuthRequest, res) => {
  const user = req.user!;
  const { startDate, endDate, reason, type, attachmentUrl } = req.body as {
    startDate?: string;
    endDate?: string;
    reason?: string;
    type?: LeaveRequestRecord["type"];
    attachmentUrl?: string;
  };

  if (!startDate || !endDate || !reason?.trim()) {
    return res.status(400).json({ error: "Start date, end date, and reason are required." });
  }

  if (!isValidDateYMD(startDate) || !isValidDateYMD(endDate)) {
    return res.status(400).json({ error: "Start date and end date must use YYYY-MM-DD format." });
  }

  const start = new Date(`${startDate}T00:00:00Z`).getTime();
  const end = new Date(`${endDate}T00:00:00Z`).getTime();
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) {
    return res.status(400).json({ error: "End date must be on or after start date." });
  }

  const safeType = type && VALID_LEAVE_TYPES.has(type) ? type : "Personal";
  if (attachmentUrl && !isSafeHttpOrDataImageUrl(attachmentUrl)) {
    return res.status(400).json({ error: "Invalid attachment URL." });
  }

  const diffDays = Math.round((end - start) / (1000 * 60 * 60 * 24)) + 1;

  const newRequest: LeaveRequestRecord = await withStorageLock(() => {
    const record: LeaveRequestRecord = {
      id: uuidv4(),
      studentId: user.id,
      studentName: user.name,
      rollNumber: user.rollNumber,
      startDate,
      endDate,
      daysCount: diffDays,
      reason: reason.trim(),
      type: safeType,
      attachmentUrl: attachmentUrl?.trim() || undefined,
      status: "Pending",
      submittedAt: Date.now(),
    };

    const requests = readLeaveRequests();
    requests.push(record);
    writeLeaveRequests(requests);
    return record;
  });

  res.status(201).json({ ok: true, request: newRequest });
});

router.patch("/leave-requests/:id", requireAuth(["teacher", "admin"]), async (req: AuthRequest, res) => {
  const { id } = req.params;
  const { status, comments } = req.body as { status?: "Approved" | "Rejected"; comments?: string };

  if (status !== "Approved" && status !== "Rejected") {
    return res.status(400).json({ error: "Status must be 'Approved' or 'Rejected'." });
  }

  const result = await withStorageLock(() => {
    const requests = readLeaveRequests();
    const idx = requests.findIndex((r) => r.id === id);
    if (idx === -1) return { found: false as const };

    requests[idx] = {
      ...requests[idx],
      status,
      reviewedAt: Date.now(),
      comments: comments?.trim() || undefined,
    };
    writeLeaveRequests(requests);

    const notifications = readNotifications();
    notifications.push({
      id: uuidv4(),
      userId: requests[idx].studentId,
      title: `Leave Request ${status}`,
      message: `Your leave request (${requests[idx].startDate} to ${requests[idx].endDate}) was ${status.toLowerCase()}.`,
      type: status === "Approved" ? "success" : "warning",
      timestamp: Date.now(),
      isRead: false,
      link: "/student/leave-requests",
    } as NotificationRecord);
    writeNotifications(notifications);

    return { found: true as const, request: requests[idx] };
  });

  if (!result.found) {
    return res.status(404).json({ error: "Leave request not found." });
  }

  res.json({ ok: true, request: result.request });
});

// ======================= ATTENDANCE CORRECTIONS =======================

router.get("/attendance-corrections", requireAuth(["student", "teacher", "admin"]), (req: AuthRequest, res) => {
  const user = req.user!;
  const corrections = readAttendanceCorrections();
  if (user.role === "student") {
    return res.json({ corrections: corrections.filter((c) => c.studentId === user.id) });
  }
  res.json({ corrections });
});

router.post("/attendance-corrections", requireAuth(["student"]), async (req: AuthRequest, res) => {
  const user = req.user!;
  const { sessionId, subject, sessionDate, reason } = req.body as {
    sessionId?: string;
    subject?: string;
    sessionDate?: string;
    reason?: string;
  };

  if (!subject?.trim() || !sessionDate || !reason?.trim()) {
    return res.status(400).json({ error: "Subject, session date, and reason are required." });
  }

  if (!isValidDateYMD(sessionDate)) {
    return res.status(400).json({ error: "sessionDate must use YYYY-MM-DD format." });
  }

  const cleanSessionId = sessionId?.trim() || "";
  if (cleanSessionId && cleanSessionId !== "unspecified") {
    const sessionExists = readSessions().some((s) => s.id === cleanSessionId);
    if (!sessionExists) {
      return res.status(404).json({ error: "Referenced lecture session was not found." });
    }
  }

  const newCorrection: AttendanceCorrectionRecord = await withStorageLock(() => {
    const record: AttendanceCorrectionRecord = {
      id: uuidv4(),
      studentId: user.id,
      studentName: user.name,
      rollNumber: user.rollNumber,
      sessionId: cleanSessionId || "unspecified",
      subject: subject.trim(),
      sessionDate,
      reason: reason.trim(),
      requestedStatus: "Present",
      status: "Pending",
      submittedAt: Date.now(),
    };

    const corrections = readAttendanceCorrections();
    corrections.push(record);
    writeAttendanceCorrections(corrections);
    return record;
  });

  res.status(201).json({ ok: true, correction: newCorrection });
});

router.patch("/attendance-corrections/:id", requireAuth(["teacher", "admin"]), async (req: AuthRequest, res) => {
  const { id } = req.params;
  const { status, reviewerComments } = req.body as {
    status?: "Approved" | "Rejected";
    reviewerComments?: string;
  };

  if (status !== "Approved" && status !== "Rejected") {
    return res.status(400).json({ error: "Status must be 'Approved' or 'Rejected'." });
  }

  const result = await withStorageLock(() => {
    const corrections = readAttendanceCorrections();
    const idx = corrections.findIndex((c) => c.id === id);
    if (idx === -1) return { found: false as const };

    const updated: AttendanceCorrectionRecord = {
      ...corrections[idx],
      status,
      reviewedAt: Date.now(),
      reviewerComments: reviewerComments?.trim() || undefined,
    };
    corrections[idx] = updated;
    writeAttendanceCorrections(corrections);

    // If approved and linked to a real session, persist authoritative attendance record
    if (status === "Approved" && updated.sessionId && updated.sessionId !== "unspecified") {
      const sessions = readSessions();
      const sessionExists = sessions.some((s) => s.id === updated.sessionId);
      if (sessionExists) {
        const logs = deduplicateAttendanceLogs(readAttendance());
        const already = logs.some(
          (l) => l.sessionId === updated.sessionId && l.studentId === updated.studentId
        );
        if (!already) {
          logs.push({
            id: uuidv4(),
            sessionId: updated.sessionId,
            studentId: updated.studentId,
            method: "manual",
            timestamp: Date.now(),
          });
          writeAttendance(logs);
        }
      }
    }

    const notifications = readNotifications();
    notifications.push({
      id: uuidv4(),
      userId: updated.studentId,
      title: `Attendance Correction ${status}`,
      message: `Your attendance correction for ${updated.subject} (${updated.sessionDate}) was ${status.toLowerCase()}.`,
      type: status === "Approved" ? "success" : "warning",
      timestamp: Date.now(),
      isRead: false,
      link: "/student/attendance-correction",
    });
    writeNotifications(notifications);

    return { found: true as const, correction: updated };
  });

  if (!result.found) {
    return res.status(404).json({ error: "Attendance correction request not found." });
  }

  res.json({ ok: true, correction: result.correction });
});

// ======================= SETTINGS & PASSWORD CHANGE =======================

router.get("/settings", requireAuth(["student", "teacher", "admin"]), (req: AuthRequest, res) => {
  const user = req.user!;
  const settingsList = readSettings();
  const userSettings = settingsList.find((s) => s.userId === user.id) || {
    userId: user.id,
    emailNotifications: true,
    attendanceAlerts: true,
    assignmentReminders: true,
    announcementAlerts: true,
    theme: "system",
    updatedAt: Date.now(),
  };
  res.json({ settings: userSettings });
});

router.put("/settings", requireAuth(["student", "teacher", "admin"]), async (req: AuthRequest, res) => {
  const user = req.user!;
  const { emailNotifications, attendanceAlerts, assignmentReminders, announcementAlerts, theme } = req.body as Partial<UserSettingsRecord>;

  if (theme !== undefined && !VALID_THEMES.has(theme)) {
    return res.status(400).json({ error: "Invalid theme preference." });
  }

  const updated = await withStorageLock(() => {
    const settingsList = readSettings();
    const index = settingsList.findIndex((s) => s.userId === user.id);
    const prev: UserSettingsRecord =
      index !== -1
        ? settingsList[index]
        : {
            userId: user.id,
            emailNotifications: true,
            attendanceAlerts: true,
            assignmentReminders: true,
            announcementAlerts: true,
            theme: "system",
            updatedAt: Date.now(),
          };

    const next: UserSettingsRecord = {
      userId: user.id,
      emailNotifications:
        typeof emailNotifications === "boolean" ? emailNotifications : prev.emailNotifications,
      attendanceAlerts:
        typeof attendanceAlerts === "boolean" ? attendanceAlerts : prev.attendanceAlerts,
      assignmentReminders:
        typeof assignmentReminders === "boolean" ? assignmentReminders : prev.assignmentReminders,
      announcementAlerts:
        typeof announcementAlerts === "boolean" ? announcementAlerts : prev.announcementAlerts,
      theme: theme ?? prev.theme ?? "system",
      updatedAt: Date.now(),
    };

    if (index !== -1) {
      settingsList[index] = next;
    } else {
      settingsList.push(next);
    }
    writeSettings(settingsList);
    return next;
  });

  res.json({ ok: true, settings: updated });
});

router.put("/auth/change-password", requireAuth(), async (req: AuthRequest, res) => {
  const authUser = req.user!;
  const { currentPassword, newPassword } = req.body as {
    currentPassword?: string;
    newPassword?: string;
  };

  if (!currentPassword || !newPassword || newPassword.trim().length < 6) {
    return res.status(400).json({ error: "New password must be at least 6 non-space characters." });
  }

  const result = await withStorageLock(() => {
    const users = readUsers();
    const user = users.find((u) => u.id === authUser.id);
    if (!user) return { status: 404 as const, error: "User not found" };

    if (!comparePassword(currentPassword, user.passwordHash)) {
      return { status: 401 as const, error: "Current password does not match institutional records." };
    }

    user.passwordHash = hashPassword(newPassword);
    user.passwordChangedAt = Date.now();
    user.tokenVersion = (user.tokenVersion ?? 0) + 1;
    writeUsers(users);
    return { status: 200 as const };
  });

  if (result.status !== 200) {
    return res.status(result.status).json({ error: result.error });
  }

  res.json({ ok: true, message: "Password updated successfully." });
});

// ======================= UTILS =======================

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (v: number) => (v * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export default router;
