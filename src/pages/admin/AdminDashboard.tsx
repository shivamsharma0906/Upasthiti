import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users,
  GraduationCap,
  BookOpen,
  Building2,
  Activity,
  AlertTriangle,
  Download,
  CheckCircle2,
  ShieldCheck,
  RefreshCw,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { StatsCard } from '@/components/ui/stats-card';
import { AttendanceBadge } from '@/components/ui/StatusBadge';
import { cn } from '@/lib/utils';
import { apiGet, getErrorMessage } from '@/lib/api';
import { toast } from '@/hooks/use-toast';

interface AdminOverviewResponse {
  counts: {
    students: number;
    teachers: number;
    classes: number;
    timetables: number;
    sessions: number;
    activeSessions: number;
    attendanceRecords: number;
    pendingLeaveRequests: number;
    pendingCorrections: number;
  };
  departments: Array<{
    name: string;
    students: number;
    sessions: number;
    attendanceRate: number | null;
  }>;
  recentSessions: Array<{
    id: string;
    subject: string;
    department: string;
    room?: string;
    status: string;
    startDate: string;
    startTime: string;
    createdAt: number;
  }>;
}

export const AdminDashboard: React.FC = () => {
  const navigate = useNavigate();
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);

  const loadOverview = useCallback(async (signal?: AbortSignal) => {
    setIsLoading(true);
    setApiError(null);
    try {
      const data = await apiGet<AdminOverviewResponse>('/admin/overview', { signal });
      setOverview(data);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setApiError(getErrorMessage(err, 'Unable to load institutional overview.'));
    } finally {
      if (!signal?.aborted) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadOverview(controller.signal);
    return () => controller.abort();
  }, [loadOverview]);

  const departments = overview?.departments || [];
  const counts = overview?.counts;
  const recentSessions = overview?.recentSessions || [];

  const rates = departments
    .map((d) => d.attendanceRate)
    .filter((r): r is number => typeof r === 'number');
  const avgRate =
    rates.length > 0
      ? Math.round((rates.reduce((a, b) => a + b, 0) / rates.length) * 10) / 10
      : null;

  const handleExportReport = () => {
    if (!overview) return;
    const headers = ['Department', 'Students', 'Sessions', 'Attendance Rate (%)'];
    const rows = departments.map((d) => [
      `"${d.name}"`,
      String(d.students),
      String(d.sessions),
      d.attendanceRate !== null ? String(d.attendanceRate) : 'N/A',
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `upasthiti_compliance_report.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast({
      title: 'Compliance Report Exported',
      description: 'Institutional department metrics downloaded as CSV.',
    });
  };

  return (
    <div className="space-y-6">
      {/* 1. INSTITUTIONAL HERO HEADER */}
      <div className="hero-surface p-5 sm:p-7 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <span className="h-2 w-2 rounded-full bg-primary" />
            <span>Upasthiti Institutional Governance Console</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold font-heading text-foreground tracking-tight">
            Institutional Operations Overview
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground">
            Live telemetry across academic sessions, attendance adherence, and regulatory compliance.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
          <Button
            size="sm"
            onClick={() => navigate('/admin/classes')}
            className="gap-2 h-9 text-xs font-semibold shadow-xs"
          >
            <BookOpen className="h-3.5 w-3.5" />
            <span>Assign Faculty &amp; Classes</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void loadOverview()}
            disabled={isLoading}
            className="gap-2 h-9 text-xs font-medium"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', isLoading && 'animate-spin')} />
            <span>Refresh</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleExportReport}
            disabled={!overview || departments.length === 0}
            className="gap-2 h-9 text-xs font-medium"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export Compliance Report</span>
          </Button>
        </div>
      </div>

      {apiError && (
        <div className="bg-destructive/10 border border-destructive/30 rounded-xl p-4 flex items-center justify-between gap-3 text-xs text-destructive">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{apiError}</span>
          </div>
          <Button size="sm" variant="outline" onClick={() => void loadOverview()} className="h-7 text-xs">
            Retry
          </Button>
        </div>
      )}

      {/* 2. CORE INSTITUTIONAL METRICS */}
      {!apiError && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <StatsCard
            title="Avg Institutional Rate"
            value={isLoading ? '...' : avgRate !== null ? `${avgRate}%` : '--'}
            icon={Activity}
            description={`${counts?.attendanceRecords ?? 0} verified check-ins`}
            statusBadge={
              !isLoading && avgRate !== null ? <AttendanceBadge percentage={avgRate} size="sm" /> : undefined
            }
          />
          <StatsCard
            title="Active Live Sessions"
            value={isLoading ? '...' : counts?.activeSessions ?? 0}
            icon={Activity}
            description={`${counts?.sessions ?? 0} total sessions`}
          />
          <StatsCard
            title="Enrolled Students"
            value={isLoading ? '...' : counts?.students ?? 0}
            icon={GraduationCap}
            description={`${departments.length} Academic Departments`}
          />
          <StatsCard
            title="Faculty Roster"
            value={isLoading ? '...' : counts?.teachers ?? 0}
            icon={Users}
            description="Registered instructors"
          />
          <StatsCard
            title="Course Offerings"
            value={isLoading ? '...' : counts?.classes ?? 0}
            icon={BookOpen}
            description={`${counts?.timetables ?? 0} published timetables`}
          />
        </div>
      )}

      {/* 3. DEPARTMENT COMPARISON & PENDING GOVERNANCE */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold font-heading text-foreground tracking-tight">
                Department Attendance Adherence
              </h2>
              <p className="text-xs text-muted-foreground">
                Comparing student presence by academic branch
              </p>
            </div>
            <span className="text-xs font-mono text-muted-foreground">75% Required Threshold</span>
          </div>

          <div className="bg-card border border-border rounded-lg p-5 space-y-4 shadow-subtle">
            {isLoading ? (
              <p className="text-xs text-muted-foreground text-center py-6">Loading department telemetry...</p>
            ) : departments.length === 0 ? (
              <div className="text-center py-6 text-xs text-muted-foreground">
                <Building2 className="h-7 w-7 mx-auto mb-2 opacity-40" />
                No departmental records available yet.
              </div>
            ) : (
              departments.map((dept) => (
                <div key={dept.name} className="space-y-1.5">
                  <div className="flex justify-between items-center text-xs gap-2">
                    <span className="font-semibold text-foreground truncate max-w-xs">{dept.name}</span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-muted-foreground text-[11px] font-mono">
                        {dept.students} students • {dept.sessions} sessions
                      </span>
                      <span className="font-mono font-bold text-foreground">
                        {dept.attendanceRate !== null ? `${dept.attendanceRate}%` : '--'}
                      </span>
                    </div>
                  </div>
                  <div className="h-2 rounded-full bg-muted overflow-hidden">
                    <div
                      className={cn(
                        'h-full rounded-full transition-all duration-500',
                        (dept.attendanceRate ?? 0) >= 75 ? 'bg-emerald-500' : 'bg-amber-500'
                      )}
                      style={{ width: `${dept.attendanceRate ?? 0}%` }}
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="lg:col-span-5 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold font-heading text-foreground tracking-tight flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-primary" />
                <span>Pending Academic Reviews</span>
              </h2>
              <p className="text-xs text-muted-foreground">
                Leave and attendance correction queue across departments
              </p>
            </div>
          </div>

          <div className="bg-card border border-border rounded-lg p-5 shadow-subtle space-y-3">
            <div className="flex items-center justify-between p-3 rounded-lg bg-muted/40 border border-border/60 text-xs">
              <span className="font-medium text-foreground">Pending Leave Requests</span>
              <span className="font-mono font-bold text-primary">
                {counts?.pendingLeaveRequests ?? 0}
              </span>
            </div>
            <div className="flex items-center justify-between p-3 rounded-lg bg-muted/40 border border-border/60 text-xs">
              <span className="font-medium text-foreground">Pending Attendance Corrections</span>
              <span className="font-mono font-bold text-amber-600 dark:text-amber-400">
                {counts?.pendingCorrections ?? 0}
              </span>
            </div>
            {(counts?.pendingLeaveRequests ?? 0) === 0 &&
              (counts?.pendingCorrections ?? 0) === 0 && (
                <div className="pt-2 text-center text-xs text-muted-foreground">
                  <CheckCircle2 className="h-5 w-5 text-emerald-500 mx-auto mb-1" />
                  All student workflow requests are up to date.
                </div>
              )}
          </div>
        </div>
      </div>

      {/* 4. RECENT LECTURE SESSIONS */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold font-heading text-foreground tracking-tight flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-primary" />
            <span>Recent Lecture Sessions</span>
          </h2>
          <span className="text-xs text-muted-foreground font-mono">Authoritative Audit Log</span>
        </div>

        <div className="bg-card border border-border rounded-lg divide-y divide-border/60 shadow-subtle">
          {recentSessions.length === 0 ? (
            <div className="p-6 text-center text-xs text-muted-foreground">
              No lecture sessions recorded yet.
            </div>
          ) : (
            recentSessions.map((sess) => (
              <div
                key={sess.id}
                className="p-3.5 sm:p-4 text-xs flex items-center justify-between gap-4 hover:bg-muted/20 transition-colors"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="h-7 w-7 rounded-md bg-muted flex items-center justify-center shrink-0 mt-0.5">
                    <Activity className="h-3.5 w-3.5 text-primary" />
                  </div>
                  <div className="min-w-0">
                    <span className="font-semibold text-foreground block truncate">{sess.subject}</span>
                    <p className="text-muted-foreground text-xs mt-0.5 truncate">
                      {sess.department} • {sess.room || 'Room'} • Status: {sess.status}
                    </p>
                  </div>
                </div>
                <span className="text-[11px] font-mono text-muted-foreground shrink-0">
                  {sess.startDate} {sess.startTime}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
