import { apiDelete, apiGet, apiPost, apiPut, getErrorMessage } from '@/lib/api';

export type DayOfWeek = 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday';
export type PeriodType = 'theory' | 'lab' | 'tutorial' | 'recess' | 'free';

export interface TimetablePeriod {
  id: string;
  day: DayOfWeek;
  startTime: string; // HH:mm 24-hr format
  endTime: string;   // HH:mm 24-hr format
  displayTime: string; // "09:00–10:40"
  subject: string;
  subjectCode?: string;
  faculty: string;
  room: string;
  type: PeriodType;
  label?: string;
  program?: string;
  semester?: string;
  section?: string;
}

export interface TimetableRecord {
  id: string;
  program: string;
  department: string;
  year: string;
  semester: string;
  section: string;
  academicSession: string;
  isPublished?: boolean;
  classes: TimetablePeriod[];
  createdAt: number;
  updatedAt: number;
}

export const TIMETABLE_METADATA = {
  program: 'B.Tech AI & ML',
  department: 'Artificial Intelligence & Machine Learning',
  year: '3rd Year',
  semester: '5th Semester',
  section: 'AIML A',
  academicSession: '2024-2025'
};


export const TIME_SLOTS = [
  '09:00–09:50',
  '09:50–10:40',
  '10:40–11:30',
  '11:30–12:20',
  '12:20–13:10',
  '13:10–14:00', // RECESS
  '14:00–14:50',
  '14:50–15:40',
  '15:40–16:30',
  '16:30–17:20'
];

export const TIMETABLE_WEEKDAYS: DayOfWeek[] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday'
];

export const REAL_TIMETABLE: TimetablePeriod[] = [
  // ================= MONDAY =================
  {
    id: 'mon-1',
    day: 'Monday',
    startTime: '09:00',
    endTime: '10:40',
    displayTime: '09:00–10:40',
    subject: 'Intro to ML',
    faculty: 'UKS',
    room: '6010',
    type: 'theory',
    program: 'B.Tech AI & ML',
    semester: '5th Semester',
    section: 'AIML A'
  },
  {
    id: 'mon-2',
    day: 'Monday',
    startTime: '10:40',
    endTime: '12:20',
    displayTime: '10:40–12:20',
    subject: 'IM',
    faculty: 'VFI',
    room: '6010',
    type: 'theory',
    program: 'B.Tech AI & ML',
    semester: '5th Semester',
    section: 'AIML A'
  },
  {
    id: 'mon-3',
    day: 'Monday',
    startTime: '12:20',
    endTime: '13:10',
    displayTime: '12:20–01:10',
    subject: 'Free Period',
    faculty: '',
    room: '',
    type: 'free',
    program: 'B.Tech AI & ML',
    semester: '5th Semester',
    section: 'AIML A'
  },
  {
    id: 'mon-recess',
    day: 'Monday',
    startTime: '13:10',
    endTime: '14:00',
    displayTime: '01:10–02:00',
    subject: 'RECESS',
    faculty: '',
    room: 'Campus Break',
    type: 'recess',
    program: 'B.Tech AI & ML',
    semester: '5th Semester',
    section: 'AIML A'
  },
  {
    id: 'mon-4',
    day: 'Monday',
    startTime: '14:00',
    endTime: '15:40',
    displayTime: '02:00–03:40',
    subject: 'Pattern Recognition',
    faculty: 'SC',
    room: '6010',
    type: 'theory',
    program: 'B.Tech AI & ML',
    semester: '5th Semester',
    section: 'AIML A'
  },
  {
    id: 'mon-5',
    day: 'Monday',
    startTime: '15:40',
    endTime: '17:20',
    displayTime: '03:40–05:20',
    subject: 'MATH',
    faculty: 'AP',
    room: '6010',
    type: 'theory',
    program: 'B.Tech AI & ML',
    semester: '5th Semester',
    section: 'AIML A'
  },

  // ================= TUESDAY =================
  {
    id: 'tue-1',
    day: 'Tuesday',
    startTime: '09:00',
    endTime: '11:30',
    displayTime: '09:00–11:30',
    subject: 'OOP Lab',
    faculty: 'HB, Sourav, Ritwika',
    room: '13013',
    type: 'lab',
    program: 'B.Tech AI & ML',
    semester: '5th Semester',
    section: 'AIML A'
  },
  {
    id: 'tue-2',
    day: 'Tuesday',
    startTime: '11:30',
    endTime: '13:10',
    displayTime: '11:30–01:10',
    subject: 'Cloud Computing',
    faculty: 'SD1',
    room: '13014',
    type: 'theory',
    program: 'B.Tech AI & ML',
    semester: '5th Semester',
    section: 'AIML A'
  },
  {
    id: 'tue-recess',
    day: 'Tuesday',
    startTime: '13:10',
    endTime: '14:00',
    displayTime: '01:10–02:00',
    subject: 'RECESS',
    faculty: '',
    room: 'Campus Break',
    type: 'recess',
    program: 'B.Tech AI & ML',
    semester: '5th Semester',
    section: 'AIML A'
  },
  {
    id: 'tue-3',
    day: 'Tuesday',
    startTime: '14:00',
    endTime: '14:50',
    displayTime: '02:00–02:50',
    subject: 'OS',
    faculty: 'HB',
    room: '7009',
    type: 'theory',
    program: 'B.Tech AI & ML',
    semester: '5th Semester',
    section: 'AIML A'
  },
  {
    id: 'tue-4',
    day: 'Tuesday',
    startTime: '14:50',
    endTime: '15:40',
    displayTime: '02:50–03:40',
    subject: 'MATH',
    faculty: 'AP',
    room: '7009',
    type: 'theory',
    program: 'B.Tech AI & ML',
    semester: '5th Semester',
    section: 'AIML A'
  },
  {
    id: 'tue-5',
    day: 'Tuesday',
    startTime: '15:40',
    endTime: '17:20',
    displayTime: '03:40–05:20',
    subject: 'OOP',
    faculty: 'HB',
    room: '7009',
    type: 'theory',
    program: 'B.Tech AI & ML',
    semester: '5th Semester',
    section: 'AIML A'
  },

  // ================= WEDNESDAY =================
  {
    id: 'wed-1',
    day: 'Wednesday',
    startTime: '09:00',
    endTime: '11:30',
    displayTime: '09:00–11:30',
    subject: 'Free Period',
    faculty: '',
    room: '',
    type: 'free',
    program: 'B.Tech AI & ML',
    semester: '5th Semester',
    section: 'AIML A'
  },
  {
    id: 'wed-2',
    day: 'Wednesday',
    startTime: '11:30',
    endTime: '12:20',
    displayTime: '11:30–12:20',
    subject: 'Pattern Recognition',
    faculty: 'SC',
    room: '6002',
    type: 'theory',
    program: 'B.Tech AI & ML',
    semester: '5th Semester',
    section: 'AIML A'
  },
  {
    id: 'wed-3',
    day: 'Wednesday',
    startTime: '12:20',
    endTime: '13:10',
    displayTime: '12:20–01:10',
    subject: 'Intro to ML',
    faculty: 'UKS',
    room: 'LAB 13',
    type: 'theory',
    program: 'B.Tech AI & ML',
    semester: '5th Semester',
    section: 'AIML A'
  },
  {
    id: 'wed-recess',
    day: 'Wednesday',
    startTime: '13:10',
    endTime: '14:00',
    displayTime: '01:10–02:00',
    subject: 'RECESS',
    faculty: '',
    room: 'Campus Break',
    type: 'recess',
    program: 'B.Tech AI & ML',
    semester: '5th Semester',
    section: 'AIML A'
  },
  {
    id: 'wed-4',
    day: 'Wednesday',
    startTime: '14:00',
    endTime: '17:20',
    displayTime: '02:00–05:20',
    subject: 'OS Lab',
    faculty: 'SD, PM, Avik',
    room: 'LAB 13',
    type: 'lab',
    program: 'B.Tech AI & ML',
    semester: '5th Semester',
    section: 'AIML A'
  },

  // ================= THURSDAY =================
  {
    id: 'thu-1',
    day: 'Thursday',
    startTime: '09:00',
    endTime: '13:10',
    displayTime: '09:00–01:10',
    subject: 'Free Period',
    faculty: '',
    room: '',
    type: 'free',
    program: 'B.Tech AI & ML',
    semester: '5th Semester',
    section: 'AIML A'
  },
  {
    id: 'thu-recess',
    day: 'Thursday',
    startTime: '13:10',
    endTime: '14:00',
    displayTime: '01:10–02:00',
    subject: 'RECESS',
    faculty: '',
    room: 'Campus Break',
    type: 'recess',
    program: 'B.Tech AI & ML',
    semester: '5th Semester',
    section: 'AIML A'
  },
  {
    id: 'thu-2',
    day: 'Thursday',
    startTime: '14:00',
    endTime: '17:20',
    displayTime: '02:00–05:20',
    subject: 'ML Lab',
    faculty: 'New Faculty 2, Avik, Sourav',
    room: '13013',
    type: 'lab',
    program: 'B.Tech AI & ML',
    semester: '5th Semester',
    section: 'AIML A'
  },

  // ================= FRIDAY =================
  {
    id: 'fri-1',
    day: 'Friday',
    startTime: '09:00',
    endTime: '11:30',
    displayTime: '09:00–11:30',
    subject: 'Free Period',
    faculty: '',
    room: '',
    type: 'free',
    program: 'B.Tech AI & ML',
    semester: '5th Semester',
    section: 'AIML A'
  },
  {
    id: 'fri-2',
    day: 'Friday',
    startTime: '11:30',
    endTime: '13:10',
    displayTime: '11:30–01:10',
    subject: 'OOP',
    faculty: 'HB',
    room: 'LAB 13',
    type: 'theory',
    program: 'B.Tech AI & ML',
    semester: '5th Semester',
    section: 'AIML A'
  },
  {
    id: 'fri-recess',
    day: 'Friday',
    startTime: '13:10',
    endTime: '14:00',
    displayTime: '01:10–02:00',
    subject: 'RECESS',
    faculty: '',
    room: 'Campus Break',
    type: 'recess',
    program: 'B.Tech AI & ML',
    semester: '5th Semester',
    section: 'AIML A'
  },
  {
    id: 'fri-3',
    day: 'Friday',
    startTime: '14:00',
    endTime: '15:40',
    displayTime: '02:00–03:40',
    subject: 'OS',
    faculty: 'SD',
    room: 'LAB 13',
    type: 'theory',
    program: 'B.Tech AI & ML',
    semester: '5th Semester',
    section: 'AIML A'
  },
  {
    id: 'fri-4',
    day: 'Friday',
    startTime: '15:40',
    endTime: '17:20',
    displayTime: '03:40–05:20',
    subject: 'Cloud Computing',
    faculty: 'SD1',
    room: 'LAB 13',
    type: 'theory',
    program: 'B.Tech AI & ML',
    semester: '5th Semester',
    section: 'AIML A'
  }
];

export const DEFAULT_AIML_A_RECORD: TimetableRecord = {
  id: 'initial-aiml-a-5th-sem',
  program: 'B.Tech AI & ML',
  department: 'Artificial Intelligence & Machine Learning',
  year: '3rd Year',
  semester: '5th Semester',
  section: 'AIML A',
  academicSession: '2024-2025',
  classes: REAL_TIMETABLE,
  createdAt: 1727913600000,
  updatedAt: 1727913600000
};

export const ALL_TIMETABLE_DAYS: DayOfWeek[] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday'
];

// Helper to get minutes from "HH:mm"
export function timeToMinutes(timeStr: string): number {
  if (!timeStr) return 0;
  const [h, m] = timeStr.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

// Get classes for a specific day from an optional period list (defaulting to REAL_TIMETABLE)
export function getClassesForDay(day: DayOfWeek, periods: TimetablePeriod[] = REAL_TIMETABLE): TimetablePeriod[] {
  return periods
    .filter((p) => p.day === day)
    .sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));
}

// Determine current and next class for today
export function getTodayClassStatus(
  day: DayOfWeek,
  currentMinutes: number,
  periods: TimetablePeriod[] = REAL_TIMETABLE
): {
  currentClass: TimetablePeriod | null;
  nextClass: TimetablePeriod | null;
} {
  const dayPeriods = getClassesForDay(day, periods);
  let currentClass: TimetablePeriod | null = null;
  let nextClass: TimetablePeriod | null = null;

  for (const period of dayPeriods) {
    const start = timeToMinutes(period.startTime);
    const end = timeToMinutes(period.endTime);

    if (currentMinutes >= start && currentMinutes < end) {
      currentClass = period;
    } else if (currentMinutes < start && !nextClass) {
      nextClass = period;
    }
  }

  return { currentClass, nextClass };
}

// ======================= API CLIENT & MATCHING HELPERS =======================

function normAlphaNum(value = ''): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function stripSectionPrefix(value = ''): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/^section[\s_-]*/i, '')
    .replace(/[^a-z0-9]/g, '');
}

function extractNumberToken(value = ''): string | null {
  const m = value.match(/\d+/);
  return m ? m[0] : null;
}

function semestersMatch(a = '', b = ''): boolean {
  const na = normAlphaNum(a);
  const nb = normAlphaNum(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  const numA = extractNumberToken(a);
  const numB = extractNumberToken(b);
  return Boolean(numA && numB && numA === numB);
}

function sectionsMatch(a = '', b = ''): boolean {
  const sa = stripSectionPrefix(a);
  const sb = stripSectionPrefix(b);
  if (!sa || !sb) return false;
  return sa === sb;
}

function departmentsMatch(a = '', b = ''): boolean {
  const na = normAlphaNum(a);
  const nb = normAlphaNum(b);
  if (!na || !nb) return false;
  return na === nb;
}

function programsMatch(
  studentProgram = '',
  targetProgram = '',
  studentDept = '',
  targetDept = ''
): boolean {
  const sp = normAlphaNum(studentProgram);
  const tp = normAlphaNum(targetProgram);
  if (!sp || !tp) return false;
  if (sp === tp) return true;

  if (studentDept && targetDept && departmentsMatch(studentDept, targetDept)) {
    return tp.startsWith(sp) || sp.startsWith(tp);
  }
  return false;
}

export interface StudentAcademicProfile {
  id?: string;
  program?: string;
  department?: string;
  year?: string;
  semester?: string;
  section?: string;
  academicSession?: string;
}

function getTimetableCacheKey(profile?: StudentAcademicProfile | null): string {
  if (!profile?.id) return 'cached_timetables_anon';
  const groupKey = [
    normAlphaNum(profile.department),
    normAlphaNum(profile.program),
    normAlphaNum(profile.semester),
    stripSectionPrefix(profile.section),
    normAlphaNum(profile.academicSession),
  ].join('_');
  return `cached_timetables_${profile.id}_${groupKey}`;
}

export interface FetchTimetablesResult {
  timetables: TimetableRecord[];
  fromCache: boolean;
  error: string | null;
}

export async function fetchTimetablesWithStatus(options?: {
  signal?: AbortSignal;
  user?: StudentAcademicProfile | null;
}): Promise<FetchTimetablesResult> {
  const cacheKey = getTimetableCacheKey(options?.user);
  try {
    const data = await apiGet<{ timetables?: TimetableRecord[] }>('/timetables', {
      signal: options?.signal,
    });
    const list = Array.isArray(data.timetables) ? data.timetables : [];
    try {
      localStorage.setItem(cacheKey, JSON.stringify(list));
    } catch {
      // Ignore storage quota errors
    }
    return { timetables: list, fromCache: false, error: null };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }

    const cached = localStorage.getItem(cacheKey);
    if (cached) {
      try {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) {
          return {
            timetables: parsed,
            fromCache: true,
            error: getErrorMessage(err, 'Unable to reach timetable service.'),
          };
        }
      } catch {
        // Ignore corrupted cache
      }
    }

    return {
      timetables: [],
      fromCache: false,
      error: getErrorMessage(err, 'Unable to connect to timetable service.'),
    };
  }
}

export async function fetchAllTimetables(signal?: AbortSignal): Promise<TimetableRecord[]> {
  const res = await fetchTimetablesWithStatus({ signal });
  return res.timetables;
}

export async function saveTimetableApi(
  record: Omit<TimetableRecord, 'id' | 'createdAt' | 'updatedAt'>,
  id?: string
): Promise<{ ok: boolean; timetable?: TimetableRecord; error?: string }> {
  try {
    const data = id
      ? await apiPut<{ timetable?: TimetableRecord }>(`/timetables/${id}`, record)
      : await apiPost<{ timetable?: TimetableRecord }>('/timetables', record);
    return { ok: true, timetable: data.timetable };
  } catch (err) {
    return { ok: false, error: getErrorMessage(err, 'Failed to save timetable') };
  }
}

export async function deleteTimetableApi(id: string): Promise<{ ok: boolean; error?: string }> {
  try {
    await apiDelete(`/timetables/${id}`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: getErrorMessage(err, 'Failed to delete timetable') };
  }
}

/**
 * Matches a student's official timetable strictly by institution/department,
 * program, academic year, academic session, semester, and section.
 * Never returns another department's timetable or an arbitrary fallback.
 */
export function matchStudentTimetable(
  timetables: TimetableRecord[],
  student: StudentAcademicProfile | null | undefined
): { timetable: TimetableRecord | null; isMatched: boolean } {
  if (!timetables || timetables.length === 0 || !student) {
    return { timetable: null, isMatched: false };
  }

  if (!student.program?.trim() || !student.semester?.trim() || !student.section?.trim()) {
    return { timetable: null, isMatched: false };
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
    return { timetable: exact, isMatched: true };
  }

  return { timetable: null, isMatched: false };
}

export function getNextScheduledLecture(
  timetable: TimetableRecord | null | undefined,
  now: Date = new Date()
): { day: DayOfWeek; period: TimetablePeriod } | null {
  if (!timetable || !timetable.classes || timetable.classes.length === 0) return null;

  const daysMap: DayOfWeek[] = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const jsDay = now.getDay(); // 0 Sun .. 6 Sat
  const currentMins = now.getHours() * 60 + now.getMinutes();

  for (let offset = 0; offset < 7; offset++) {
    const checkJsDay = (jsDay + offset) % 7;
    if (checkJsDay === 0) continue; // Sunday
    const dayName = daysMap[checkJsDay - 1];
    const dayClasses = getClassesForDay(dayName, timetable.classes).filter(
      (c) => c.type !== 'recess' && c.type !== 'free'
    );

    for (const period of dayClasses) {
      if (offset === 0 && timeToMinutes(period.startTime) <= currentMins) {
        continue;
      }
      return { day: dayName, period };
    }
  }
  return null;
}

