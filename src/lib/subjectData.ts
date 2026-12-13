import { apiGet, getErrorMessage } from '@/lib/api';
import {
  AuthoritativeAttendanceLog,
  AuthoritativeSession,
  calculateAttendanceSummary,
} from '@/lib/attendanceStatus';
import {
  DayOfWeek,
  StudentAcademicProfile,
  TimetableRecord,
  fetchTimetablesWithStatus,
  matchStudentTimetable,
} from './timetableData';

export interface SubjectScheduleItem {
  day: DayOfWeek;
  time: string;
  room: string;
}

export interface StudentSubject {
  id: string;
  name: string;
  code: string;
  faculty: string;
  credits: number;
  type: 'Theory' | 'Lab' | 'Tutorial';
  semester: string;
  section: string;
  academicSession: string;
  attendancePercentage: number | null;
  classesConducted: number;
  classesAttended: number;
  schedule: SubjectScheduleItem[];
}

function normKey(value = ''): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Extracts unique academic subjects from the student's matched timetable,
 * and computes real attendance using the unified attendance rules.
 */
export function getSubjectsFromTimetable(
  timetable: TimetableRecord | null | undefined,
  sessions: AuthoritativeSession[] = [],
  attendanceLogs: AuthoritativeAttendanceLog[] = [],
  studentId?: string
): StudentSubject[] {
  if (!timetable || !timetable.classes || timetable.classes.length === 0) {
    return [];
  }

  const academicPeriods = timetable.classes.filter(
    (c) => c.type !== 'recess' && c.type !== 'free' && c.subject && c.subject.trim() !== ''
  );

  const subjectMap = new Map<string, StudentSubject>();

  for (const period of academicPeriods) {
    const key = period.subject.trim().toLowerCase();
    const existing = subjectMap.get(key);

    const scheduleItem: SubjectScheduleItem = {
      day: period.day,
      time: period.displayTime,
      room: period.room || 'TBA',
    };

    if (existing) {
      existing.schedule.push(scheduleItem);
      if (period.faculty && !existing.faculty.includes(period.faculty)) {
        existing.faculty = existing.faculty
          ? `${existing.faculty}, ${period.faculty}`
          : period.faculty;
      }
      if ((!existing.code || existing.code === 'ACAD') && period.subjectCode) {
        existing.code = period.subjectCode;
      }
    } else {
      const isLab = period.type === 'lab';
      const isTutorial = period.type === 'tutorial';

      subjectMap.set(key, {
        id: `subj-${key.replace(/[^a-z0-9]/g, '-')}`,
        name: period.subject.trim(),
        code: period.subjectCode || 'ACAD',
        faculty: period.faculty?.trim() || 'Assigned Faculty',
        credits: isLab ? 2 : isTutorial ? 1 : 4,
        type: isLab ? 'Lab' : isTutorial ? 'Tutorial' : 'Theory',
        semester: timetable.semester,
        section: timetable.section,
        academicSession: timetable.academicSession,
        attendancePercentage: null,
        classesConducted: 0,
        classesAttended: 0,
        schedule: [scheduleItem],
      });
    }
  }

  if (sessions.length > 0) {
    subjectMap.forEach((subject) => {
      const subNameNorm = normKey(subject.name);
      const subCodeNorm = normKey(subject.code);

      const matchingSessions = sessions.filter((s) => {
        if (s.status === 'cancelled') return false;
        const sSubNorm = normKey(s.subject || '');
        const sCodeNorm = normKey(s.subjectCode || '');
        return (
          (subNameNorm && sSubNorm === subNameNorm) ||
          (subCodeNorm && subCodeNorm !== 'acad' && (sCodeNorm === subCodeNorm || sSubNorm === subCodeNorm))
        );
      });

      if (matchingSessions.length > 0) {
        const summary = calculateAttendanceSummary({
          sessions: matchingSessions,
          logs: attendanceLogs,
          studentId,
        });

        subject.classesConducted = summary.total;
        subject.classesAttended = summary.attended;
        subject.attendancePercentage = summary.total > 0 ? summary.rate : null;
      }
    });
  }

  return Array.from(subjectMap.values());
}

/**
 * Loads real subject data for the logged-in student using their matched timetable
 * and authoritative attendance records. Never fabricates or falls back to another department.
 */
export async function fetchStudentSubjects(
  user: StudentAcademicProfile | null | undefined,
  signal?: AbortSignal
): Promise<{
  subjects: StudentSubject[];
  timetable: TimetableRecord | null;
  isTimetableMatched: boolean;
  error?: string;
}> {
  try {
    const [ttResult, attData, sessData] = await Promise.all([
      fetchTimetablesWithStatus({ signal, user }),
      apiGet<{ attendance?: AuthoritativeAttendanceLog[] }>('/attendance', { signal }),
      apiGet<{ sessions?: AuthoritativeSession[] }>('/sessions', { signal }),
    ]);

    if (ttResult.error && ttResult.timetables.length === 0) {
      return {
        subjects: [],
        timetable: null,
        isTimetableMatched: false,
        error: ttResult.error,
      };
    }

    const allLogs = attData.attendance || [];
    const attendanceLogs = user?.id
      ? allLogs.filter((l) => l.studentId === user.id)
      : allLogs;
    const sessions = sessData.sessions || [];

    const { timetable, isMatched } = matchStudentTimetable(ttResult.timetables, user);
    if (!timetable || !isMatched) {
      return { subjects: [], timetable: null, isTimetableMatched: false };
    }

    const subjects = getSubjectsFromTimetable(timetable, sessions, attendanceLogs, user?.id);
    return { subjects, timetable, isTimetableMatched: true };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    return {
      subjects: [],
      timetable: null,
      isTimetableMatched: false,
      error: getErrorMessage(err, 'Failed to load enrolled subjects.'),
    };
  }
}
