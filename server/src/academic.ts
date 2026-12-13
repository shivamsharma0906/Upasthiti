import { AttendanceLogRecord, ClassRecord, SessionRecord, TimetableRecord, UserRecord } from "./types";

export function normAlphaNum(value = ""): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function stripSectionPrefix(value = ""): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/^section[\s_-]*/i, "")
    .replace(/[^a-z0-9]/g, "");
}

export function extractNumberToken(value = ""): string | null {
  const match = value.match(/\d+/);
  return match ? match[0] : null;
}

export function semestersMatch(a = "", b = ""): boolean {
  const na = normAlphaNum(a);
  const nb = normAlphaNum(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  const numA = extractNumberToken(a);
  const numB = extractNumberToken(b);
  return Boolean(numA && numB && numA === numB);
}

export function sectionsMatch(a = "", b = ""): boolean {
  const sa = stripSectionPrefix(a);
  const sb = stripSectionPrefix(b);
  if (!sa || !sb) return false;
  return sa === sb;
}

export function normalizeDepartmentCode(value = ""): string {
  const n = normAlphaNum(value);
  if (!n) return "";
  if (
    n === "aiml" ||
    n === "cseaiml" ||
    n === "computerscienceandengineeringaiml" ||
    n === "computerscienceengineeringaiml" ||
    n === "artificialintelligenceandmachinelearning" ||
    n === "artificialintelligencemachinelearning" ||
    n === "csewithaiml"
  ) {
    return "aiml";
  }
  if (
    n === "cse" ||
    n === "computerscienceandengineering" ||
    n === "computerscienceengineering"
  ) {
    return "cse";
  }
  if (n === "it" || n === "informationtechnology") {
    return "it";
  }
  if (
    n === "ece" ||
    n === "electronicsandcommunicationengineering" ||
    n === "electronicscommunicationengineering"
  ) {
    return "ece";
  }
  if (n === "me" || n === "mechanicalengineering") {
    return "me";
  }
  if (n === "ce" || n === "civilengineering") {
    return "ce";
  }
  if (n === "ee" || n === "electricalengineering") {
    return "ee";
  }
  return n;
}

export function departmentsMatch(a = "", b = ""): boolean {
  const na = normalizeDepartmentCode(a);
  const nb = normalizeDepartmentCode(b);
  if (!na || !nb) return false;
  return na === nb;
}

export function isAttendanceCreditStatus(status?: string): boolean {
  if (!status) return true;
  const s = status.toLowerCase();
  return s === "present" || s === "late" || s === "excused" || s === "approved_leave";
}

export function programsMatch(studentProgram = "", targetProgram = "", studentDept = "", targetDept = ""): boolean {
  const sp = normAlphaNum(studentProgram);
  const tp = normAlphaNum(targetProgram);
  if (!sp || !tp) return false;
  if (sp === tp) return true;

  // Allow generic degree match (e.g. "B.Tech" vs "B.Tech Computer Science & Engineering")
  // ONLY when departments also match cleanly.
  if (studentDept && targetDept && departmentsMatch(studentDept, targetDept)) {
    return tp.startsWith(sp) || sp.startsWith(tp);
  }
  return false;
}

export function isValidDateYMD(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function isValidTimeHM(timeStr: string): boolean {
  if (!/^\d{2}:\d{2}$/.test(timeStr)) return false;
  const [h, m] = timeStr.split(":").map(Number);
  return h >= 0 && h <= 23 && m >= 0 && m <= 59;
}

export function getLocalYMD(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function isSafeHttpOrDataImageUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith("/")) return true;
  if (/^https?:\/\//i.test(trimmed)) return true;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(trimmed)) return true;
  return false;
}

export function getEnrolledStudentsForClass(users: UserRecord[], cls: ClassRecord): UserRecord[] {
  return users.filter((u) => {
    if (u.role !== "student") return false;
    if (!u.department || !u.program || !u.semester || !u.section) return false;

    if (!departmentsMatch(u.department, cls.department)) return false;
    if (!programsMatch(u.program, cls.program, u.department, cls.department)) return false;
    if (cls.year && u.year && normAlphaNum(cls.year) !== normAlphaNum(u.year)) return false;
    if (!semestersMatch(u.semester, cls.semester)) return false;
    if (!sectionsMatch(u.section, cls.section)) return false;
    if (cls.academicSession && u.academicSession && normAlphaNum(cls.academicSession) !== normAlphaNum(u.academicSession)) {
      return false;
    }
    return true;
  });
}

export function findSessionsForClass(
  cls: ClassRecord,
  facultyId: string,
  sessions: SessionRecord[]
): SessionRecord[] {
  return sessions.filter((s) => {
    if (s.teacherId !== facultyId) return false;
    if (s.status === "cancelled") return false;

    if (s.classId) {
      return s.classId === cls.id;
    }

    const subjectMatch =
      normAlphaNum(s.subject) === normAlphaNum(cls.subject) ||
      (Boolean(s.subjectCode) && normAlphaNum(s.subjectCode) === normAlphaNum(cls.subjectCode)) ||
      normAlphaNum(s.subject) === normAlphaNum(cls.subjectCode);

    if (!subjectMatch) return false;
    if (s.section && cls.section && !sectionsMatch(s.section, cls.section)) {
      return false;
    }
    if (s.department && cls.department && !departmentsMatch(s.department, cls.department)) {
      return false;
    }
    return true;
  });
}

export function computeNextClassTime(cls: ClassRecord): string | null {
  const daysOrder = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const now = new Date();
  const currentDayIdx = now.getDay();
  const currentDayName = daysOrder[currentDayIdx];
  const currentMins = now.getHours() * 60 + now.getMinutes();

  const slots =
    cls.slots && cls.slots.length > 0
      ? cls.slots
      : cls.day && cls.startTime && cls.endTime
        ? [{ day: cls.day, startTime: cls.startTime, endTime: cls.endTime }]
        : [];

  if (slots.length === 0) {
    return cls.schedule || null;
  }

  let bestSlot: { day: string; startTime: string; endTime: string; offsetDays: number; startMins: number } | null = null;

  for (const slot of slots) {
    const slotDayIdx = daysOrder.findIndex((d) => d.toLowerCase() === slot.day.toLowerCase());
    if (slotDayIdx === -1) continue;

    const [sh, sm] = slot.startTime.split(":").map(Number);
    const [eh, em] = slot.endTime.split(":").map(Number);
    const startMins = (sh || 0) * 60 + (sm || 0);
    const endMins = (eh || 0) * 60 + (em || 0);

    let offset = (slotDayIdx - currentDayIdx + 7) % 7;
    if (offset === 0 && currentMins >= endMins) {
      offset = 7;
    }

    if (
      !bestSlot ||
      offset < bestSlot.offsetDays ||
      (offset === bestSlot.offsetDays && startMins < bestSlot.startMins)
    ) {
      bestSlot = { ...slot, offsetDays: offset, startMins };
    }
  }

  if (!bestSlot) return cls.schedule || null;
  if (bestSlot.offsetDays === 0 && bestSlot.day.toLowerCase() === currentDayName.toLowerCase()) {
    return `Today ${bestSlot.startTime}–${bestSlot.endTime}`;
  }
  return `${bestSlot.day} ${bestSlot.startTime}–${bestSlot.endTime}`;
}

export function matchTimetableForStudent(
  timetables: TimetableRecord[],
  student: {
    department?: string;
    program?: string;
    year?: string;
    semester?: string;
    section?: string;
    academicSession?: string;
  }
): { timetable: TimetableRecord | null; matchType: "exact" | "none" } {
  if (!student.program?.trim() || !student.semester?.trim() || !student.section?.trim()) {
    return { timetable: null, matchType: "none" };
  }

  const published = timetables.filter((t) => t.isPublished !== false);

  const exact = published.find((t) => {
    if (t.department && student.department && !departmentsMatch(student.department, t.department)) {
      return false;
    }
    if (!programsMatch(student.program, t.program, student.department, t.department)) {
      return false;
    }
    if (student.year && t.year && normAlphaNum(student.year) !== normAlphaNum(t.year)) {
      return false;
    }
    if (!semestersMatch(student.semester, t.semester)) {
      return false;
    }
    if (!sectionsMatch(student.section, t.section)) {
      return false;
    }
    if (
      student.academicSession &&
      t.academicSession &&
      normAlphaNum(student.academicSession) !== normAlphaNum(t.academicSession)
    ) {
      return false;
    }
    return true;
  });

  if (exact) {
    return { timetable: exact, matchType: "exact" };
  }

  return { timetable: null, matchType: "none" };
}

export function deduplicateAttendanceLogs(logs: AttendanceLogRecord[]): AttendanceLogRecord[] {
  const seen = new Set<string>();
  const result: AttendanceLogRecord[] = [];
  for (const log of logs) {
    const key = `${log.sessionId}:${log.studentId}`;
    if (!seen.has(key)) {
      seen.add(key);
      result.push(log);
    }
  }
  return result;
}
