import React from 'react';
import { CheckCircle2, AlertCircle, AlertTriangle, Clock, PlayCircle, CheckCircle } from 'lucide-react';
import { getLocalYMD, parseLocalDate } from '@/lib/dateUtils';

export type AttendanceTier = 'healthy' | 'warning' | 'critical';

export interface AttendanceStatusInfo {
  tier: AttendanceTier;
  label: string;
  shortLabel: string;
  percentage: number;
  badgeClass: string;
  dotClass: string;
  textClass: string;
  icon: React.ComponentType<{ className?: string }>;
  description: string;
}

export const INSTITUTIONAL_MIN_ATTENDANCE = 75; // 75% mandatory threshold

export function safePercentage(attended: number, total: number, decimals = 1): number {
  if (!Number.isFinite(attended) || !Number.isFinite(total) || total <= 0) {
    return 0;
  }
  const raw = (Math.max(0, attended) / total) * 100;
  const clamped = Math.min(100, Math.max(0, raw));
  const factor = Math.pow(10, decimals);
  return Math.round(clamped * factor) / factor;
}

export interface AuthoritativeSession {
  id: string;
  subject: string;
  subjectCode?: string;
  department?: string;
  section?: string;
  status?: 'active' | 'completed' | 'cancelled' | string;
  startTime?: string;
  endTime?: string;
  startDate?: string;
  endDate?: string;
}

export interface AuthoritativeAttendanceLog {
  id: string;
  sessionId: string;
  studentId: string;
  method?: string;
  status?: 'present' | 'late' | 'excused' | string;
  timestamp: number;
}

export interface AttendanceCalculationResult {
  attended: number;
  total: number;
  absent: number;
  rate: number;
  conductedSessionIds: Set<string>;
  attendedSessionIds: Set<string>;
}

/**
 * Unified, authoritative attendance calculation shared across dashboards and reports:
 * - Excludes cancelled lectures.
 * - Deduplicates attendance logs by sessionId.
 * - Counts unfinalized ('active') sessions only if the student has already recorded attendance,
 *   so ongoing lectures are never prematurely counted as absences.
 * - Prevents division by zero, NaN, and Infinity.
 */
export function calculateAttendanceSummary(params: {
  sessions: AuthoritativeSession[];
  logs: AuthoritativeAttendanceLog[];
  studentId?: string;
  minThreshold?: number;
}): AttendanceCalculationResult {
  const { sessions, logs, studentId } = params;

  const studentLogs = studentId
    ? logs.filter((l) => l.studentId === studentId)
    : logs;

  const validSessionIds = new Set(
    sessions.filter((s) => s.status !== 'cancelled').map((s) => s.id)
  );

  const attendedSessionIds = new Set<string>();
  for (const log of studentLogs) {
    const st = (log.status || 'present').toLowerCase();
    const isCredit = st === 'present' || st === 'late' || st === 'excused' || st === 'approved_leave';
    if (isCredit && validSessionIds.has(log.sessionId)) {
      attendedSessionIds.add(log.sessionId);
    }
  }

  // Only include finalized sessions OR active sessions where the student already checked in
  const conductedSessions = sessions.filter(
    (s) => s.status !== 'cancelled' && (s.status !== 'active' || attendedSessionIds.has(s.id))
  );

  const conductedSessionIds = new Set(conductedSessions.map((s) => s.id));
  const attended = conductedSessions.filter((s) => attendedSessionIds.has(s.id)).length;
  const total = conductedSessions.length;
  const absent = Math.max(0, total - attended);
  const rate = safePercentage(attended, total, 1);

  return {
    attended,
    total,
    absent,
    rate,
    conductedSessionIds,
    attendedSessionIds,
  };
}

/**
 * Returns deterministic status object according to institutional criteria
 */
export function getAttendanceStatus(
  percentage: number,
  minThreshold: number = INSTITUTIONAL_MIN_ATTENDANCE
): AttendanceStatusInfo {
  const safeValue = Number.isFinite(percentage) ? Math.min(100, Math.max(0, percentage)) : 0;
  const rounded = Math.round(safeValue * 10) / 10;

  if (rounded >= minThreshold) {
    return {
      tier: 'healthy',
      label: 'On track',
      shortLabel: 'On track',
      percentage: rounded,
      badgeClass:
        'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60',
      dotClass: 'bg-emerald-500',
      textClass: 'text-emerald-600 dark:text-emerald-400',
      icon: CheckCircle2,
      description: 'Meets institutional requirement',
    };
  }

  if (rounded >= Math.max(0, minThreshold - 10)) {
    return {
      tier: 'warning',
      label: 'Needs attention',
      shortLabel: 'Attention',
      percentage: rounded,
      badgeClass:
        'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60',
      dotClass: 'bg-amber-500',
      textClass: 'text-amber-600 dark:text-amber-400',
      icon: AlertCircle,
      description: 'At risk of debarment',
    };
  }

  return {
    tier: 'critical',
    label: 'Below requirement',
    shortLabel: 'Critical',
    percentage: rounded,
    badgeClass:
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/60',
    dotClass: 'bg-rose-500',
    textClass: 'text-rose-600 dark:text-rose-400',
    icon: AlertTriangle,
    description: 'Immediate action required',
  };
}

/**
 * Calculate classes needed to reach threshold or classes that can be missed safely
 */
export function getAttendanceAdvice(
  attended: number,
  total: number,
  minThreshold: number = INSTITUTIONAL_MIN_ATTENDANCE
) {
  if (!Number.isFinite(attended) || !Number.isFinite(total) || total <= 0) {
    return { type: 'neutral', message: 'No finalized classes held yet' };
  }

  const safeAttended = Math.max(0, Math.min(attended, total));
  const currentRate = (safeAttended / total) * 100;
  const targetRatio = minThreshold / 100;

  if (currentRate < minThreshold) {
    const needed = Math.max(
      1,
      Math.ceil((targetRatio * total - safeAttended) / (1 - targetRatio))
    );
    return {
      type: 'recovery',
      needed,
      message: `Attend next ${needed} ${needed === 1 ? 'class' : 'classes'} to reach ${minThreshold}%`,
    };
  }

  const canMiss = Math.floor(Math.max(0, (safeAttended - targetRatio * total) / targetRatio));
  return {
    type: 'safe',
    canMiss,
    message:
      canMiss > 0
        ? `Can safely miss ${canMiss} ${canMiss === 1 ? 'class' : 'classes'}`
        : 'On threshold: do not miss upcoming classes',
  };
}

export type SessionState = 'live' | 'upcoming' | 'completed' | 'cancelled';

export interface SessionStatusInfo {
  state: SessionState;
  label: string;
  badgeClass: string;
  icon: React.ComponentType<{ className?: string }>;
}

export function getSessionStatus(
  startTime: string,
  endTime: string,
  dateStr?: string
): SessionStatusInfo {
  const now = new Date();
  const todayStr = getLocalYMD(now);
  const targetDate = dateStr || todayStr;

  const [startH, startM] = startTime.split(':').map(Number);
  const [endH, endM] = endTime.split(':').map(Number);

  const startDt = parseLocalDate(targetDate);
  startDt.setHours(startH || 0, startM || 0, 0, 0);

  const endDt = parseLocalDate(targetDate);
  endDt.setHours(endH || 0, endM || 0, 0, 0);

  if (targetDate === todayStr && now >= startDt && now <= endDt) {
    return {
      state: 'live',
      label: 'LIVE',
      badgeClass:
        'bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700',
      icon: PlayCircle,
    };
  }

  if (now < startDt) {
    return {
      state: 'upcoming',
      label: 'Upcoming',
      badgeClass:
        'bg-slate-50 text-slate-700 border-slate-200 dark:bg-slate-800/40 dark:text-slate-300 dark:border-slate-700',
      icon: Clock,
    };
  }

  return {
    state: 'completed',
    label: 'Completed',
    badgeClass:
      'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-900/40 dark:text-slate-400 dark:border-slate-800',
    icon: CheckCircle,
  };
}
