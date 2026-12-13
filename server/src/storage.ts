import fs from "fs";
import path from "path";
import {
  AttendanceLogRecord,
  SessionRecord,
  TimetableRecord,
  UserRecord,
  NotificationRecord,
  PerformanceRecord,
  AssignmentRecord,
  SubmissionRecord,
  MaterialRecord,
  AnnouncementRecord,
  LeaveRequestRecord,
  AttendanceCorrectionRecord,
  UserSettingsRecord,
  ClassRecord,
  ExamRecord,
  InstitutionConfig,
  Role,
} from "./types";
import {
  extractNumberToken,
  isAttendanceCreditStatus,
  normalizeDepartmentCode,
  stripSectionPrefix,
} from "./academic";

const jsonArrayCache = new Map<string, { mtimeMs: number; size: number; data: unknown[] }>();

export function getDataDir(): string {
  if (process.env.UPASTHITI_DATA_DIR) {
    return path.resolve(process.env.UPASTHITI_DATA_DIR);
  }
  const syntheticDir = path.join(process.cwd(), "server", "data-synthetic");
  if (process.env.UPASTHITI_SYNTHETIC_ENV === "true") {
    return syntheticDir;
  }
  if (
    process.env.NODE_ENV !== "production" &&
    process.env.UPASTHITI_SYNTHETIC_ENV !== "false" &&
    fs.existsSync(path.join(syntheticDir, "dataset-meta.json"))
  ) {
    return syntheticDir;
  }
  return path.join(process.cwd(), "server", "data");
}

export function isSyntheticEnvironmentActive(): boolean {
  const dir = getDataDir();
  return fs.existsSync(path.join(dir, "dataset-meta.json"));
}

function getFilePath(filename: string): string {
  return path.join(getDataDir(), filename);
}

export const DEFAULT_FACULTY_CLASSES: ClassRecord[] = [
  {
    id: "cls-os-aiml-a",
    facultyId: "faculty-ananya-id",
    facultyName: "Dr. Ananya Sen",
    subject: "Operating Systems",
    subjectCode: "CS501",
    program: "B.Tech",
    department: "Computer Science and Engineering (AI & ML)",
    year: "3rd Year",
    semester: "5th Semester",
    section: "Section A",
    academicSession: "2026-2027",
    type: "theory",
    room: "Block A — 301",
    schedule: "Tuesday, Friday 14:00 - 15:40",
    day: "Tuesday",
    startTime: "14:00",
    endTime: "15:40",
    slots: [
      { day: "Tuesday", startTime: "14:00", endTime: "15:40", room: "Block A — 301" },
      { day: "Friday", startTime: "14:00", endTime: "15:40", room: "Block A — 301" },
    ],
    createdAt: 1727913600000,
  },
  {
    id: "cls-ml-aiml-a",
    facultyId: "faculty-ananya-id",
    facultyName: "Dr. Ananya Sen",
    subject: "Machine Learning",
    subjectCode: "AI501",
    program: "B.Tech",
    department: "Computer Science and Engineering (AI & ML)",
    year: "3rd Year",
    semester: "5th Semester",
    section: "Section A",
    academicSession: "2026-2027",
    type: "theory",
    room: "Block A — 302",
    schedule: "Tuesday 15:40 - 17:20, Friday 11:30 - 13:10",
    day: "Tuesday",
    startTime: "15:40",
    endTime: "17:20",
    slots: [
      { day: "Tuesday", startTime: "15:40", endTime: "17:20", room: "Block A — 302" },
      { day: "Friday", startTime: "11:30", endTime: "13:10", room: "Block A — 302" },
    ],
    createdAt: 1727913600000,
  },
  {
    id: "cls-mllab-aiml-a",
    facultyId: "faculty-ananya-id",
    facultyName: "Dr. Ananya Sen",
    subject: "Machine Learning Laboratory",
    subjectCode: "AI502L",
    program: "B.Tech Computer Science & Engineering",
    department: "Computer Science & Engineering",
    year: "3rd Year",
    semester: "5th Semester",
    section: "AIML-A",
    academicSession: "2024-2025",
    type: "lab",
    room: "13013",
    schedule: "Tuesday 09:00 - 11:30",
    day: "Tuesday",
    startTime: "09:00",
    endTime: "11:30",
    slots: [{ day: "Tuesday", startTime: "09:00", endTime: "11:30", room: "13013" }],
    createdAt: 1727913600000,
  },
];

export const DEFAULT_AIML_A_TIMETABLE: TimetableRecord = {
  id: "initial-aiml-a-5th-sem",
  program: "B.Tech AI & ML",
  department: "Artificial Intelligence & Machine Learning",
  year: "3rd Year",
  semester: "5th Semester",
  section: "AIML A",
  academicSession: "2024-2025",
  classes: [
    { id: "mon-1", day: "Monday", startTime: "09:00", endTime: "10:40", displayTime: "09:00–10:40", subject: "Intro to ML", subjectCode: "AIML501", faculty: "UKS", room: "6010", type: "theory" },
    { id: "mon-2", day: "Monday", startTime: "10:40", endTime: "12:20", displayTime: "10:40–12:20", subject: "IM", subjectCode: "AIML502", faculty: "VFI", room: "6010", type: "theory" },
    { id: "mon-3", day: "Monday", startTime: "12:20", endTime: "13:10", displayTime: "12:20–01:10", subject: "Free Period", faculty: "", room: "", type: "free" },
    { id: "mon-recess", day: "Monday", startTime: "13:10", endTime: "14:00", displayTime: "01:10–02:00", subject: "RECESS", faculty: "", room: "Campus Break", type: "recess" },
    { id: "mon-4", day: "Monday", startTime: "14:00", endTime: "15:40", displayTime: "02:00–03:40", subject: "Pattern Recognition", subjectCode: "AIML503", faculty: "SC", room: "6010", type: "theory" },
    { id: "mon-5", day: "Monday", startTime: "15:40", endTime: "17:20", displayTime: "03:40–05:20", subject: "MATH", subjectCode: "MTH501", faculty: "AP", room: "6010", type: "theory" },

    { id: "tue-1", day: "Tuesday", startTime: "09:00", endTime: "11:30", displayTime: "09:00–11:30", subject: "OOP Lab", subjectCode: "CS501L", faculty: "HB, Sourav, Ritwika", room: "13013", type: "lab" },
    { id: "tue-2", day: "Tuesday", startTime: "11:30", endTime: "13:10", displayTime: "11:30–01:10", subject: "Cloud Computing", subjectCode: "CS502", faculty: "SD1", room: "13014", type: "theory" },
    { id: "tue-recess", day: "Tuesday", startTime: "13:10", endTime: "14:00", displayTime: "01:10–02:00", subject: "RECESS", faculty: "", room: "Campus Break", type: "recess" },
    { id: "tue-3", day: "Tuesday", startTime: "14:00", endTime: "14:50", displayTime: "02:00–02:50", subject: "OS", subjectCode: "CS503", faculty: "HB", room: "7009", type: "theory" },
    { id: "tue-4", day: "Tuesday", startTime: "14:50", endTime: "15:40", displayTime: "02:50–03:40", subject: "MATH", subjectCode: "MTH501", faculty: "AP", room: "7009", type: "theory" },
    { id: "tue-5", day: "Tuesday", startTime: "15:40", endTime: "17:20", displayTime: "03:40–05:20", subject: "OOP", subjectCode: "CS501", faculty: "HB", room: "7009", type: "theory" },

    { id: "wed-1", day: "Wednesday", startTime: "09:00", endTime: "11:30", displayTime: "09:00–11:30", subject: "Free Period", faculty: "", room: "", type: "free" },
    { id: "wed-2", day: "Wednesday", startTime: "11:30", endTime: "12:20", displayTime: "11:30–12:20", subject: "Pattern Recognition", subjectCode: "AIML503", faculty: "SC", room: "6002", type: "theory" },
    { id: "wed-3", day: "Wednesday", startTime: "12:20", endTime: "13:10", displayTime: "12:20–01:10", subject: "Intro to ML", subjectCode: "AIML501", faculty: "UKS", room: "LAB 13", type: "theory" },
    { id: "wed-recess", day: "Wednesday", startTime: "13:10", endTime: "14:00", displayTime: "01:10–02:00", subject: "RECESS", faculty: "", room: "Campus Break", type: "recess" },
    { id: "wed-4", day: "Wednesday", startTime: "14:00", endTime: "17:20", displayTime: "02:00–05:20", subject: "OS Lab", subjectCode: "CS503L", faculty: "SD, PM, Avik", room: "LAB 13", type: "lab" },

    { id: "thu-1", day: "Thursday", startTime: "09:00", endTime: "13:10", displayTime: "09:00–01:10", subject: "Free Period", faculty: "", room: "", type: "free" },
    { id: "thu-recess", day: "Thursday", startTime: "13:10", endTime: "14:00", displayTime: "01:10–02:00", subject: "RECESS", faculty: "", room: "Campus Break", type: "recess" },
    { id: "thu-2", day: "Thursday", startTime: "14:00", endTime: "17:20", displayTime: "02:00–05:20", subject: "ML Lab", subjectCode: "AIML501L", faculty: "New Faculty 2, Avik, Sourav", room: "13013", type: "lab" },

    { id: "fri-1", day: "Friday", startTime: "09:00", endTime: "11:30", displayTime: "09:00–11:30", subject: "Free Period", faculty: "", room: "", type: "free" },
    { id: "fri-2", day: "Friday", startTime: "11:30", endTime: "13:10", displayTime: "11:30–01:10", subject: "OOP", subjectCode: "CS501", faculty: "HB", room: "LAB 13", type: "theory" },
    { id: "fri-recess", day: "Friday", startTime: "13:10", endTime: "14:00", displayTime: "01:10–02:00", subject: "RECESS", faculty: "", room: "Campus Break", type: "recess" },
    { id: "fri-3", day: "Friday", startTime: "14:00", endTime: "15:40", displayTime: "02:00–03:40", subject: "OS", subjectCode: "CS503", faculty: "SD", room: "LAB 13", type: "theory" },
    { id: "fri-4", day: "Friday", startTime: "15:40", endTime: "17:20", displayTime: "03:40–05:20", subject: "Cloud Computing", subjectCode: "CS502", faculty: "SD1", room: "LAB 13", type: "theory" },
  ],
  createdAt: 1727913600000,
  updatedAt: 1727913600000,
};

function atomicWriteSync(filePath: string, content: string): void {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmpFile = `${filePath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`;
  fs.writeFileSync(tmpFile, content, "utf8");
  fs.renameSync(tmpFile, filePath);
}

function ensureFile(filePath: string, defaultContent = "[]"): void {
  if (!fs.existsSync(filePath)) {
    atomicWriteSync(filePath, defaultContent);
  }
}

function ensureDataDir(): void {
  const dataDir = getDataDir();
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  ensureFile(getFilePath("users.json"));
  ensureFile(getFilePath("sessions.json"));
  ensureFile(getFilePath("attendance.json"));
  ensureFile(getFilePath("timetables.json"), "[]");
  ensureFile(getFilePath("notifications.json"));
  ensureFile(getFilePath("performance.json"));
  ensureFile(getFilePath("assignments.json"));
  ensureFile(getFilePath("submissions.json"));
  ensureFile(getFilePath("materials.json"));
  ensureFile(getFilePath("announcements.json"));
  ensureFile(getFilePath("leave_requests.json"));
  ensureFile(getFilePath("attendance_corrections.json"));
  ensureFile(getFilePath("settings.json"));
  ensureFile(getFilePath("classes.json"), "[]");
}

function readJsonArray<T>(filename: string, defaultSeed?: T[]): T[] {
  ensureDataDir();
  const filePath = getFilePath(filename);
  const stat = fs.statSync(filePath);
  const cached = jsonArrayCache.get(filePath);
  if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
    return cached.data.slice() as T[];
  }

  const raw = fs.readFileSync(filePath, "utf8").trim();
  if (!raw) {
    if (defaultSeed && defaultSeed.length > 0) {
      atomicWriteSync(filePath, JSON.stringify(defaultSeed, null, 2));
      return [...defaultSeed];
    }
    return [];
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    // Never overwrite existing file on parse error — preserve user data!
    throw new Error(`Corrupted JSON in ${filename}: ${err instanceof Error ? err.message : String(err)}`);
  }

  if (!Array.isArray(parsed)) {
    throw new Error(`Invalid JSON root in ${filename}: expected an array.`);
  }

  if (parsed.length === 0 && defaultSeed && defaultSeed.length > 0 && process.env.ENABLE_DEMO_SEED === "true") {
    atomicWriteSync(filePath, JSON.stringify(defaultSeed, null, 2));
    return [...defaultSeed];
  }

  jsonArrayCache.set(filePath, { mtimeMs: stat.mtimeMs, size: stat.size, data: parsed });
  return parsed as T[];
}

function writeJsonArray<T>(filename: string, items: T[]): void {
  ensureDataDir();
  const filePath = getFilePath(filename);
  jsonArrayCache.delete(filePath);
  storageIndexCache.delete(getDataDir());
  const serialized = items.length > 500 ? JSON.stringify(items) : JSON.stringify(items, null, 2);
  atomicWriteSync(filePath, serialized);
}

// ======================= REUSABLE O(1) STORAGE INDEXES =======================

export function makeAcademicGroupKey(department = "", semester = "", section = ""): string {
  return `${normalizeDepartmentCode(department)}|${extractNumberToken(semester) || ""}|${stripSectionPrefix(section)}`;
}

export interface StorageIndexes {
  signature: string;
  users: UserRecord[];
  usersById: Map<string, UserRecord>;
  usersByRole: Map<Role, UserRecord[]>;
  studentsByGroup: Map<string, UserRecord[]>;
  classes: ClassRecord[];
  classesById: Map<string, ClassRecord>;
  classesByFacultyId: Map<string, ClassRecord[]>;
  sessions: SessionRecord[];
  sessionsById: Map<string, SessionRecord>;
  sessionsByTeacherId: Map<string, SessionRecord[]>;
  sessionsByClassId: Map<string, SessionRecord[]>;
  sessionsByGroup: Map<string, SessionRecord[]>;
  attendance: AttendanceLogRecord[];
  attendanceByStudentId: Map<string, AttendanceLogRecord[]>;
  attendanceBySessionId: Map<string, AttendanceLogRecord[]>;
  creditStudentIdsBySessionId: Map<string, Set<string>>;
  submissionsByAssignmentId: Map<string, SubmissionRecord[]>;
  submissionsByStudentId: Map<string, SubmissionRecord[]>;
  notificationsByUserId: Map<string, NotificationRecord[]>;
}

const MAX_INDEXED_DIRS = 4;
const storageIndexCache = new Map<string, StorageIndexes>();

function getFilesSignature(dataDir: string, filenames: string[]): string {
  return filenames
    .map((f) => {
      const p = path.join(dataDir, f);
      if (!fs.existsSync(p)) return `${f}:0`;
      const st = fs.statSync(p);
      return `${f}:${st.mtimeMs}:${st.size}`;
    })
    .join("|");
}

export function getStorageIndexes(): StorageIndexes {
  const dataDir = getDataDir();
  ensureDataDir();
  const sig = getFilesSignature(dataDir, [
    "users.json",
    "classes.json",
    "sessions.json",
    "attendance.json",
    "submissions.json",
    "notifications.json",
  ]);

  const existing = storageIndexCache.get(dataDir);
  if (existing && existing.signature === sig) {
    return existing;
  }

  // Bounded cache eviction
  if (storageIndexCache.size >= MAX_INDEXED_DIRS && !storageIndexCache.has(dataDir)) {
    const oldestKey = storageIndexCache.keys().next().value;
    if (oldestKey) storageIndexCache.delete(oldestKey);
  }

  const users = readJsonArray<UserRecord>("users.json");
  const classes = readJsonArray<ClassRecord>("classes.json", process.env.NODE_ENV !== "production" ? DEFAULT_FACULTY_CLASSES : undefined);
  const sessions = readJsonArray<SessionRecord>("sessions.json");
  const attendance = readJsonArray<AttendanceLogRecord>("attendance.json");
  const submissions = readJsonArray<SubmissionRecord>("submissions.json");
  const notifications = readJsonArray<NotificationRecord>("notifications.json");

  const usersById = new Map<string, UserRecord>();
  const usersByRole = new Map<Role, UserRecord[]>([
    ["student", []],
    ["teacher", []],
    ["admin", []],
  ]);
  const studentsByGroup = new Map<string, UserRecord[]>();
  for (const u of users) {
    usersById.set(u.id, u);
    const roleArr = usersByRole.get(u.role) || [];
    roleArr.push(u);
    usersByRole.set(u.role, roleArr);
    if (u.role === "student" && u.department && u.semester && u.section) {
      const gk = makeAcademicGroupKey(u.department, u.semester, u.section);
      let gArr = studentsByGroup.get(gk);
      if (!gArr) {
        gArr = [];
        studentsByGroup.set(gk, gArr);
      }
      gArr.push(u);
    }
  }

  const classesById = new Map<string, ClassRecord>();
  const classesByFacultyId = new Map<string, ClassRecord[]>();
  for (const c of classes) {
    classesById.set(c.id, c);
    let fArr = classesByFacultyId.get(c.facultyId);
    if (!fArr) {
      fArr = [];
      classesByFacultyId.set(c.facultyId, fArr);
    }
    fArr.push(c);
  }

  const sessionsById = new Map<string, SessionRecord>();
  const sessionsByTeacherId = new Map<string, SessionRecord[]>();
  const sessionsByClassId = new Map<string, SessionRecord[]>();
  const sessionsByGroup = new Map<string, SessionRecord[]>();
  for (const s of sessions) {
    sessionsById.set(s.id, s);
    let tArr = sessionsByTeacherId.get(s.teacherId);
    if (!tArr) {
      tArr = [];
      sessionsByTeacherId.set(s.teacherId, tArr);
    }
    tArr.push(s);

    if (s.classId) {
      let cArr = sessionsByClassId.get(s.classId);
      if (!cArr) {
        cArr = [];
        sessionsByClassId.set(s.classId, cArr);
      }
      cArr.push(s);
    }

    if (s.department && s.section) {
      const gk = makeAcademicGroupKey(s.department, s.semester || "", s.section);
      let sgArr = sessionsByGroup.get(gk);
      if (!sgArr) {
        sgArr = [];
        sessionsByGroup.set(gk, sgArr);
      }
      sgArr.push(s);
    }
  }

  // Build deduplicated student attendance & session credit maps in a single pass
  const attendanceByStudentId = new Map<string, AttendanceLogRecord[]>();
  const attendanceBySessionId = new Map<string, AttendanceLogRecord[]>();
  const creditStudentIdsBySessionId = new Map<string, Set<string>>();
  const studentSessionPos = new Map<string, Map<string, number>>();

  for (const log of attendance) {
    let sLogs = attendanceBySessionId.get(log.sessionId);
    if (!sLogs) {
      sLogs = [];
      attendanceBySessionId.set(log.sessionId, sLogs);
    }
    sLogs.push(log);

    if (isAttendanceCreditStatus(log.status)) {
      let cSet = creditStudentIdsBySessionId.get(log.sessionId);
      if (!cSet) {
        cSet = new Set<string>();
        creditStudentIdsBySessionId.set(log.sessionId, cSet);
      }
      cSet.add(log.studentId);
    }

    let stuLogs = attendanceByStudentId.get(log.studentId);
    let posMap = studentSessionPos.get(log.studentId);
    if (!stuLogs || !posMap) {
      stuLogs = [];
      posMap = new Map<string, number>();
      attendanceByStudentId.set(log.studentId, stuLogs);
      studentSessionPos.set(log.studentId, posMap);
    }
    const existingIdx = posMap.get(log.sessionId);
    if (existingIdx === undefined) {
      posMap.set(log.sessionId, stuLogs.length);
      stuLogs.push(log);
    } else if (!isAttendanceCreditStatus(stuLogs[existingIdx].status) && isAttendanceCreditStatus(log.status)) {
      stuLogs[existingIdx] = log;
    }
  }

  const submissionsByAssignmentId = new Map<string, SubmissionRecord[]>();
  const submissionsByStudentId = new Map<string, SubmissionRecord[]>();
  for (const sub of submissions) {
    let aArr = submissionsByAssignmentId.get(sub.assignmentId);
    if (!aArr) {
      aArr = [];
      submissionsByAssignmentId.set(sub.assignmentId, aArr);
    }
    aArr.push(sub);

    let stArr = submissionsByStudentId.get(sub.studentId);
    if (!stArr) {
      stArr = [];
      submissionsByStudentId.set(sub.studentId, stArr);
    }
    stArr.push(sub);
  }

  const notificationsByUserId = new Map<string, NotificationRecord[]>();
  for (const n of notifications) {
    let nArr = notificationsByUserId.get(n.userId);
    if (!nArr) {
      nArr = [];
      notificationsByUserId.set(n.userId, nArr);
    }
    nArr.push(n);
  }
  for (const arr of notificationsByUserId.values()) {
    arr.sort((a, b) => b.timestamp - a.timestamp);
  }

  const built: StorageIndexes = {
    signature: sig,
    users,
    usersById,
    usersByRole,
    studentsByGroup,
    classes,
    classesById,
    classesByFacultyId,
    sessions,
    sessionsById,
    sessionsByTeacherId,
    sessionsByClassId,
    sessionsByGroup,
    attendance,
    attendanceByStudentId,
    attendanceBySessionId,
    creditStudentIdsBySessionId,
    submissionsByAssignmentId,
    submissionsByStudentId,
    notificationsByUserId,
  };
  storageIndexCache.set(dataDir, built);
  return built;
}

// Async lock queue to prevent concurrent read-modify-write race conditions
let lockChain: Promise<void> = Promise.resolve();

export async function withStorageLock<T>(fn: () => T | Promise<T>): Promise<T> {
  let release!: () => void;
  const nextLock = new Promise<void>((resolve) => {
    release = resolve;
  });
  const prev = lockChain;
  lockChain = nextLock;
  await prev;
  try {
    return await fn();
  } finally {
    release();
  }
}

export function readUsers(): UserRecord[] {
  return readJsonArray<UserRecord>("users.json");
}
export function writeUsers(users: UserRecord[]): void {
  writeJsonArray("users.json", users);
}

export function readSessions(): SessionRecord[] {
  return readJsonArray<SessionRecord>("sessions.json");
}
export function writeSessions(sessions: SessionRecord[]): void {
  writeJsonArray("sessions.json", sessions);
}

export function readAttendance(): AttendanceLogRecord[] {
  return readJsonArray<AttendanceLogRecord>("attendance.json");
}
export function writeAttendance(logs: AttendanceLogRecord[]): void {
  writeJsonArray("attendance.json", logs);
}

export function readTimetables(): TimetableRecord[] {
  const seed = process.env.NODE_ENV !== "production" ? [DEFAULT_AIML_A_TIMETABLE] : undefined;
  return readJsonArray<TimetableRecord>("timetables.json", seed);
}
export function writeTimetables(timetables: TimetableRecord[]): void {
  writeJsonArray("timetables.json", timetables);
}

export function readClasses(): ClassRecord[] {
  const seed = process.env.NODE_ENV !== "production" ? DEFAULT_FACULTY_CLASSES : undefined;
  return readJsonArray<ClassRecord>("classes.json", seed);
}
export function writeClasses(classes: ClassRecord[]): void {
  writeJsonArray("classes.json", classes);
}

export function readNotifications(): NotificationRecord[] {
  return readJsonArray<NotificationRecord>("notifications.json");
}
export function writeNotifications(notifications: NotificationRecord[]): void {
  writeJsonArray("notifications.json", notifications);
}

export function readPerformance(): PerformanceRecord[] {
  return readJsonArray<PerformanceRecord>("performance.json");
}
export function writePerformance(records: PerformanceRecord[]): void {
  writeJsonArray("performance.json", records);
}

export function readAssignments(): AssignmentRecord[] {
  return readJsonArray<AssignmentRecord>("assignments.json");
}
export function writeAssignments(assignments: AssignmentRecord[]): void {
  writeJsonArray("assignments.json", assignments);
}

export function readSubmissions(): SubmissionRecord[] {
  return readJsonArray<SubmissionRecord>("submissions.json");
}
export function writeSubmissions(submissions: SubmissionRecord[]): void {
  writeJsonArray("submissions.json", submissions);
}

export function readMaterials(): MaterialRecord[] {
  return readJsonArray<MaterialRecord>("materials.json");
}
export function writeMaterials(materials: MaterialRecord[]): void {
  writeJsonArray("materials.json", materials);
}

export function readAnnouncements(): AnnouncementRecord[] {
  return readJsonArray<AnnouncementRecord>("announcements.json");
}
export function writeAnnouncements(announcements: AnnouncementRecord[]): void {
  writeJsonArray("announcements.json", announcements);
}

export function readLeaveRequests(): LeaveRequestRecord[] {
  return readJsonArray<LeaveRequestRecord>("leave_requests.json");
}
export function writeLeaveRequests(requests: LeaveRequestRecord[]): void {
  writeJsonArray("leave_requests.json", requests);
}

export function readAttendanceCorrections(): AttendanceCorrectionRecord[] {
  return readJsonArray<AttendanceCorrectionRecord>("attendance_corrections.json");
}
export function writeAttendanceCorrections(corrections: AttendanceCorrectionRecord[]): void {
  writeJsonArray("attendance_corrections.json", corrections);
}

export function readSettings(): UserSettingsRecord[] {
  return readJsonArray<UserSettingsRecord>("settings.json");
}
export function writeSettings(settings: UserSettingsRecord[]): void {
  writeJsonArray("settings.json", settings);
}

export function readExams(): ExamRecord[] {
  const filePath = getFilePath("exams.json");
  if (!fs.existsSync(filePath)) return [];
  return readJsonArray<ExamRecord>("exams.json");
}
export function writeExams(exams: ExamRecord[]): void {
  writeJsonArray("exams.json", exams);
}

export function readInstitution(): InstitutionConfig | null {
  const filePath = getFilePath("institution.json");
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8")) as InstitutionConfig;
  } catch {
    return null;
  }
}
export function writeInstitution(config: InstitutionConfig): void {
  ensureDataDir();
  atomicWriteSync(getFilePath("institution.json"), JSON.stringify(config, null, 2));
}
