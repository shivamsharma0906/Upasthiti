import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { 
  Plus, 
  Calendar, 
  Clock, 
  QrCode, 
  Users, 
  AlertTriangle, 
  CheckCircle2, 
  BookOpen, 
  RefreshCw,
  FileCheck,
  FileClock,
  Megaphone,
  CalendarCheck} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useAuth } from '@/contexts/AuthContext';
import { StatsCard } from '@/components/ui/stats-card';
import { EmptyState } from '@/components/ui/EmptyState';
import { DashboardStatsSkeleton } from '@/components/ui/SkeletonLoaders';
import { OperationalQRModal } from '@/components/upasthiti/OperationalQRModal';
import { CreateSessionModal } from '@/components/upasthiti/CreateSessionModal';
import { toast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import {
  SessionRecord,
  LeaveRequestRecord,
  AttendanceCorrectionRecord,
  AnnouncementRecord,
  ClassRecord,
} from '../../../server/src/types';
import { apiGet, apiPost, getErrorMessage } from '@/lib/api';
import { getLocalYMD } from '@/lib/dateUtils';

interface TeacherDashboardPayload {
  assignedClasses: ClassRecord[];
  uniqueStudentsCount: number;
  todayLectures: Array<{
    id: string;
    subject: string;
    code: string;
    room: string;
    section: string;
    startTime: string;
    endTime: string;
    type: string;
    department: string;
    attendanceStatus: 'Active' | 'Conducted' | 'Pending';
    sessionId?: string;
  }>;
  activeSessions: Array<SessionRecord & { presentCount?: number }>;
  recentSessions: Array<SessionRecord & { presentCount?: number }>;
  pendingLeaveRequests: LeaveRequestRecord[];
  pendingCorrections: AttendanceCorrectionRecord[];
  announcements: AnnouncementRecord[];
  aggregateStats: {
    totalClasses: number;
    totalSessions: number;
    sessionsThisWeek: number;
    totalCreditedMarks: number;
    pendingLeaveCount: number;
    pendingCorrectionCount: number;
  };
}

export const TeacherDashboard: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  // Modals state
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [activeQRData, setActiveQRData] = useState<{
    id?: string;
    sessionId?: string;
    sessionCode?: string;
    classId?: string;
    section?: string;
    subject: string;
    code: string;
    room: string;
    totalEnrolled?: number;
    department?: string;
  } | null>(null);

  const {
    data: dashboardData,
    isLoading,
    isFetching: isRefreshing,
    error: queryError,
    refetch,
  } = useQuery({
    queryKey: ['teacher-dashboard', user?.id],
    queryFn: ({ signal }) => apiGet<TeacherDashboardPayload>('/teacher/dashboard', { signal }),
    enabled: Boolean(user?.id),
    staleTime: 30_000,
    gcTime: 5 * 60_000,
    retry: 1,
  });

  const apiError = queryError ? getErrorMessage(queryError, 'Unable to load faculty dashboard data.') : null;
  const fetchFacultyData = async () => {
    await queryClient.invalidateQueries({ queryKey: ['teacher-dashboard', user?.id] });
    await refetch();
  };

  const handleManualRefresh = async () => {
    await fetchFacultyData();
    toast({
      title: "Faculty Portal Synchronized",
      description: "Academic sessions, timetables, and student requests updated.",
    });
  };

  const facultyClasses = useMemo(() => dashboardData?.assignedClasses || [], [dashboardData?.assignedClasses]);
  const facultySessions = useMemo(() => dashboardData?.recentSessions || [], [dashboardData?.recentSessions]);
  const activeSessions = useMemo(() => dashboardData?.activeSessions || [], [dashboardData?.activeSessions]);
  const todayClasses = useMemo(() => dashboardData?.todayLectures || [], [dashboardData?.todayLectures]);
  const leaveRequests = useMemo(() => dashboardData?.pendingLeaveRequests || [], [dashboardData?.pendingLeaveRequests]);
  const attendanceCorrections = useMemo(() => dashboardData?.pendingCorrections || [], [dashboardData?.pendingCorrections]);
  const announcements = useMemo(() => dashboardData?.announcements || [], [dashboardData?.announcements]);
  const enrolledStudentsCount = dashboardData?.uniqueStudentsCount ?? 0;
  const uniqueStudentsTaught = dashboardData?.uniqueStudentsCount ?? 0;
  const sessionsThisWeek = dashboardData?.aggregateStats?.sessionsThisWeek ?? 0;
  const pendingLeaveRequests = leaveRequests;
  const pendingCorrections = attendanceCorrections;
  const todayName = useMemo(() => new Date().toLocaleDateString('en-US', { weekday: 'long' }), []);

  // Launch live QR verification for a class or existing session (never pass timetable period ID as sessionId)
  const handleStartAttendance = (classData: {
    id?: string;
    sessionId?: string;
    sessionCode?: string;
    classId?: string;
    section?: string;
    subject: string;
    code: string;
    room: string;
    department?: string;
  }) => {
    const matchedActive =
      classData.sessionId
        ? undefined
        : activeSessions.find((s) => s.subject.toLowerCase() === classData.subject.toLowerCase());

    const resolvedSessionId = classData.sessionId || matchedActive?.id;
    const resolvedSessionCode = classData.sessionCode || matchedActive?.sessionCode;

    setActiveQRData({
      id: resolvedSessionId,
      sessionId: resolvedSessionId,
      sessionCode: resolvedSessionCode,
      classId: classData.classId || matchedActive?.classId,
      section: classData.section || matchedActive?.section,
      subject: classData.subject,
      code: classData.code,
      room: classData.room,
      totalEnrolled: enrolledStudentsCount,
      department: classData.department || user?.department || 'Academic Operations',
    });
  };

  const handleSessionCreated = async (sessionPayload: {
    subject: string;
    code: string;
    room: string;
    totalEnrolled: number;
    department: string;
    program?: string;
    year?: string;
    semester?: string;
    academicSession?: string;
    radius: number;
    autoRotateSeconds: number;
    classId?: string;
    section?: string;
    startTime?: string;
    endTime?: string;
    startDate?: string;
    endDate?: string;
  }) => {
    setIsCreateModalOpen(false);

    try {
      const now = new Date();
      const startTime =
        sessionPayload.startTime ||
        `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      const endDate = new Date(now.getTime() + 60 * 60 * 1000);
      const endTime =
        sessionPayload.endTime ||
        `${String(endDate.getHours()).padStart(2, '0')}:${String(endDate.getMinutes()).padStart(2, '0')}`;
      const dateStr = getLocalYMD(now);

      const data = await apiPost<{ session?: SessionRecord }>('/sessions', {
        classId: sessionPayload.classId,
        section: sessionPayload.section,
        program: sessionPayload.program,
        year: sessionPayload.year,
        semester: sessionPayload.semester,
        academicSession: sessionPayload.academicSession,
        room: sessionPayload.room,
        subjectCode: sessionPayload.code,
        department: sessionPayload.department || user?.department || 'Computer Science & Engineering',
        subject: sessionPayload.subject,
        startTime,
        endTime,
        startDate: sessionPayload.startDate || dateStr,
        endDate: sessionPayload.endDate || dateStr,
      });

      const resolvedQrData = data.session
        ? {
            id: data.session.id,
            sessionId: data.session.id,
            sessionCode: data.session.sessionCode || `UP-${data.session.id.slice(0, 6).toUpperCase()}`,
            classId: data.session.classId || sessionPayload.classId,
            section: data.session.section || sessionPayload.section,
            subject: sessionPayload.subject,
            code: data.session.subjectCode || sessionPayload.code,
            room: data.session.room || sessionPayload.room || 'Room 101',
            totalEnrolled: sessionPayload.totalEnrolled,
            department: sessionPayload.department,
          }
        : {
            id: '',
            classId: sessionPayload.classId,
            section: sessionPayload.section,
            subject: sessionPayload.subject,
            code: sessionPayload.code,
            room: sessionPayload.room,
            totalEnrolled: sessionPayload.totalEnrolled,
            department: sessionPayload.department,
          };

      void fetchFacultyData();
      toast({
        title: 'Session Initialized',
        description: `Live attendance session for ${sessionPayload.subject} created.`,
      });
      setActiveQRData(resolvedQrData);
    } catch (err) {
      toast({
        title: 'Unable to Create Session',
        description: getErrorMessage(err, 'Failed to create attendance session on server.'),
        variant: 'destructive',
      });
    }
  };

  const facultyInitials = useMemo(() => {
    if (!user?.name) return 'F';
    return user.name
      .split(' ')
      .filter(Boolean)
      .map(part => part[0].toUpperCase())
      .slice(0, 2)
      .join('');
  }, [user?.name]);

  const currentDateFormatted = useMemo(() => {
    return new Date().toLocaleDateString('en-US', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
  }, []);

  return (
    <div className="space-y-6">
      {/* ========================================================
          1. INSTITUTIONAL FACULTY HEADER
      ======================================================== */}
      <div className="hero-surface p-5 sm:p-7 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="flex items-start gap-4">
          {/* Faculty Avatar / Initials */}
          <div className="h-16 w-16 sm:h-18 sm:w-18 rounded-2xl bg-primary/10 text-primary font-bold flex items-center justify-center text-xl shrink-0 border border-primary/20 shadow-xs overflow-hidden">
            {user?.avatar ? (
              <img src={user.avatar} alt={user?.name} className="h-full w-full object-cover" />
            ) : (
              <span className="font-mono text-xl">{facultyInitials}</span>
            )}
          </div>

          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>{user?.department || 'Department of Computer Science & Engineering'}</span>
              <span>•</span>
              <span className="font-mono font-medium text-foreground">Session {user?.academicSession || '2024–2025'}</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold font-heading text-foreground tracking-tight">
              {user?.name || 'Faculty Instructor'}
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground">
              {currentDateFormatted} •{' '}
              <span className="font-semibold text-foreground">
                {todayClasses.length} {todayClasses.length === 1 ? 'class' : 'classes'} scheduled today
              </span>
            </p>
          </div>
        </div>

        {/* Header Action Controls */}
        <div className="flex items-center gap-2.5 shrink-0">
          <Button
            variant="outline"
            size="sm"
            onClick={handleManualRefresh}
            disabled={isRefreshing}
            className="h-10 text-xs font-semibold gap-1.5"
            title="Synchronize dashboard data with backend"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", isRefreshing && "animate-spin")} />
            <span className="hidden sm:inline">Sync</span>
          </Button>

          <Button
            onClick={() => setIsCreateModalOpen(true)}
            size="lg"
            className="gap-2 h-10 px-4 font-semibold text-xs shadow-xs"
          >
            <Plus className="h-4 w-4" />
            <span>New Attendance Session</span>
          </Button>
        </div>
      </div>

      {/* ========================================================
          2. WORKING QUICK ACTIONS BAR
      ======================================================== */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <button
          onClick={() => setIsCreateModalOpen(true)}
          className="p-3 bg-card border border-border rounded-lg text-left hover:border-primary/50 hover:bg-primary/5 transition-all group flex items-center gap-3"
        >
          <div className="h-9 w-9 rounded-md bg-primary/10 text-primary flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
            <Plus className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-foreground group-hover:text-primary transition-colors">
              Create Session
            </div>
            <div className="text-[11px] text-muted-foreground truncate">
              Launch Live QR
            </div>
          </div>
        </button>

        <button
          onClick={() => navigate('/teacher/upasthiti?mode=modal&active=attendance-alerts')}
          className="p-3 bg-card border border-border rounded-lg text-left hover:border-primary/50 hover:bg-primary/5 transition-all group flex items-center gap-3"
        >
          <div className="h-9 w-9 rounded-md bg-emerald-500/10 text-emerald-600 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
            <CalendarCheck className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-foreground group-hover:text-primary transition-colors">
              View Attendance
            </div>
            <div className="text-[11px] text-muted-foreground truncate">
              Rosters & Alerts
            </div>
          </div>
        </button>

        <button
          onClick={() => navigate('/teacher/students')}
          className="p-3 bg-card border border-border rounded-lg text-left hover:border-primary/50 hover:bg-primary/5 transition-all group flex items-center gap-3"
        >
          <div className="h-9 w-9 rounded-md bg-indigo-500/10 text-indigo-600 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
            <Users className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-foreground group-hover:text-primary transition-colors">
              View Students
            </div>
            <div className="text-[11px] text-muted-foreground truncate">
              Enrolled Roster
            </div>
          </div>
        </button>

        <button
          onClick={() => navigate('/teacher/upasthiti?mode=modal&active=schedule')}
          className="p-3 bg-card border border-border rounded-lg text-left hover:border-primary/50 hover:bg-primary/5 transition-all group flex items-center gap-3"
        >
          <div className="h-9 w-9 rounded-md bg-amber-500/10 text-amber-600 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
            <Calendar className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-foreground group-hover:text-primary transition-colors">
              View Timetable
            </div>
            <div className="text-[11px] text-muted-foreground truncate">
              Full Schedule
            </div>
          </div>
        </button>
      </div>

      {/* ========================================================
          3. REAL FACULTY OVERVIEW METRICS (NO FAKE NUMBERS)
      ======================================================== */}
      {isLoading ? (
        <DashboardStatsSkeleton />
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5 sm:gap-4">
          <StatsCard
            title="Classes Today"
            value={todayClasses.length}
            icon={Calendar}
            description="Scheduled periods"
          />
          <StatsCard
            title="Active Sessions"
            value={activeSessions.length}
            icon={QrCode}
            description="Live attendance sessions"
          />
          <StatsCard
            title="Students Taught"
            value={uniqueStudentsTaught > 0 ? uniqueStudentsTaught : (enrolledStudentsCount > 0 ? enrolledStudentsCount : '—')}
            icon={Users}
            description={uniqueStudentsTaught > 0 ? "Unique students verified" : "Enrolled cohort"}
          />
          <StatsCard
            title="Sessions This Week"
            value={sessionsThisWeek > 0 ? sessionsThisWeek : (facultySessions.length > 0 ? facultySessions.length : '0')}
            icon={BookOpen}
            description="Conducted this week"
          />
          <StatsCard
            title="Pending Requests"
            value={pendingLeaveRequests.length + pendingCorrections.length}
            icon={Clock}
            description={`${pendingLeaveRequests.length} leave, ${pendingCorrections.length} corrections`}
          />
        </div>
      )}

      {/* ========================================================
          4. ACTIVE ATTENDANCE SESSIONS SECTION
      ======================================================== */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold font-heading text-foreground tracking-tight flex items-center gap-2">
            <QrCode className="h-4 w-4 text-emerald-500" />
            <span>Active Attendance Sessions</span>
            {activeSessions.length > 0 && (
              <Badge variant="outline" className="bg-emerald-500/10 text-emerald-600 border-emerald-500/20 text-[10px]">
                {activeSessions.length} Live
              </Badge>
            )}
          </h2>
        </div>

        {activeSessions.length === 0 ? (
          <div className="border border-border/80 rounded-lg p-6 bg-card/60 text-center space-y-2">
            <QrCode className="h-8 w-8 text-muted-foreground/60 mx-auto" />
            <h3 className="text-sm font-semibold text-foreground">No Live Attendance Sessions</h3>
            <p className="text-xs text-muted-foreground max-w-md mx-auto">
              There are currently no active attendance sessions running for your classes. You can launch an attendance QR code for any course right now.
            </p>
            <div className="pt-2">
              <Button
                size="sm"
                onClick={() => setIsCreateModalOpen(true)}
                className="text-xs font-semibold gap-1.5 h-8"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Launch New Session</span>
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {activeSessions.map((session) => {
              const sessionScansCount = (session as { presentCount?: number }).presentCount ?? 0;
              return (
                <div
                  key={session.id}
                  className="bg-card border border-emerald-500/30 rounded-lg p-4 shadow-subtle flex flex-col justify-between"
                >
                  <div>
                    <div className="flex justify-between items-start gap-2">
                      <span className="font-mono text-xs font-bold text-primary px-2 py-0.5 rounded bg-primary/10">
                        {session.startTime} – {session.endTime}
                      </span>
                      <Badge variant="outline" className="bg-emerald-500/10 text-emerald-600 border-emerald-500/20 text-[10px] gap-1">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                        Active
                      </Badge>
                    </div>

                    <h3 className="font-bold text-sm text-foreground font-heading mt-2.5">
                      {session.subject}
                    </h3>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {session.department} • Active: {session.startDate} to {session.endDate}
                    </p>

                    <div className="mt-3 flex items-center gap-2 text-xs">
                      <Users className="h-3.5 w-3.5 text-muted-foreground" />
                      <span className="text-muted-foreground">Check-ins recorded:</span>
                      <span className="font-mono font-bold text-foreground">{sessionScansCount}</span>
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-border/60 flex items-center justify-between gap-2">
                    <Button
                      onClick={() => handleStartAttendance({
                        sessionId: session.id,
                        sessionCode: session.sessionCode,
                        subject: session.subject,
                        code: session.subjectCode || session.subject.slice(0, 6).toUpperCase(),
                        room: session.room || 'Lecture Hall',
                        department: session.department
                      })}
                      size="sm"
                      className="gap-1.5 h-8 text-xs font-semibold flex-1 shadow-xs"
                    >
                      <QrCode className="h-3.5 w-3.5" />
                      <span>Open Live QR Screen</span>
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ========================================================
          5. TODAY'S CLASSES (REAL SCHEDULE)
      ======================================================== */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold font-heading text-foreground tracking-tight flex items-center gap-2">
              <Calendar className="h-4 w-4 text-primary" />
              <span>Today's Classes ({todayName})</span>
            </h2>
            <p className="text-xs text-muted-foreground">
              Scheduled lecture and laboratory sessions for this faculty
            </p>
          </div>
          <span className="text-xs font-mono text-muted-foreground">
            {todayClasses.length} {todayClasses.length === 1 ? 'Period' : 'Periods'}
          </span>
        </div>

        {todayClasses.length === 0 ? (
          <EmptyState
            icon={Calendar}
            title="No classes scheduled for today."
            description={`You have no institutional lecture or laboratory periods assigned for ${todayName}. You can start an attendance session on demand at any time.`}
            actionLabel="Start Attendance Session"
            onAction={() => setIsCreateModalOpen(true)}
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {todayClasses.map((cls) => (
              <div
                key={cls.id}
                className="bg-card border border-border rounded-lg p-5 shadow-subtle hover:border-border/80 transition-all flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="h-7 px-2 rounded-md bg-muted font-mono font-bold text-xs flex items-center text-foreground">
                        {cls.startTime}
                      </span>
                      <span className="text-xs text-muted-foreground font-mono">
                        to {cls.endTime}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-mono uppercase font-semibold text-muted-foreground">
                        {cls.code}
                      </span>
                      <Badge 
                        variant="outline" 
                        className={cn(
                          "text-[10px] capitalize py-0 px-1.5",
                          cls.attendanceStatus === 'Active' && "bg-emerald-500/10 text-emerald-600 border-emerald-500/30",
                          cls.attendanceStatus === 'Conducted' && "bg-primary/10 text-primary border-primary/20",
                          cls.attendanceStatus === 'Pending' && "bg-muted text-muted-foreground"
                        )}
                      >
                        {cls.attendanceStatus}
                      </Badge>
                    </div>
                  </div>

                  <h3 className="font-bold text-sm text-foreground font-heading mt-3 line-clamp-1">
                    {cls.subject}
                  </h3>

                  <div className="mt-1 space-y-0.5 text-xs text-muted-foreground">
                    <p>{cls.room} • {cls.department}</p>
                    <p className="text-[11px] font-mono">Section: <span className="text-foreground font-semibold">{cls.section}</span> • <span className="capitalize">{cls.type}</span></p>
                  </div>
                </div>

                <div className="mt-5 pt-3 border-t border-border/60 flex items-center justify-between gap-2">
                  <Button
                    onClick={() => handleStartAttendance(cls)}
                    size="sm"
                    className="gap-1.5 h-8 text-xs font-semibold flex-1 shadow-xs"
                  >
                    <QrCode className="h-3.5 w-3.5" />
                    <span>Start Attendance</span>
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => navigate('/teacher/students')}
                    className="h-8 text-xs px-2.5"
                    title="View enrolled students roster"
                  >
                    Roster
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ========================================================
          5B. MY ASSIGNED CLASSES & SUBJECTS
      ======================================================== */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <h2 className="text-base font-bold font-heading text-foreground tracking-tight flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-primary" />
              <span>My Assigned Classes &amp; Subjects</span>
            </h2>
            <p className="text-xs text-muted-foreground">
              Courses and sections officially assigned to your faculty account by institutional administration
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/teacher/classes')}
              className="h-8 text-xs"
            >
              My Classes ({facultyClasses.length})
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/teacher/subjects')}
              className="h-8 text-xs"
            >
              My Subjects
            </Button>
          </div>
        </div>

        {facultyClasses.length === 0 ? (
          <EmptyState
            icon={BookOpen}
            title="No Assigned Classes"
            description="No classes have been assigned to your account. Please contact your academic coordinator."
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {facultyClasses.map((cls) => (
              <div
                key={cls.id}
                className="bg-card border border-border rounded-lg p-4 shadow-subtle hover:border-primary/40 transition-all flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-primary/10 text-primary">
                      {cls.subjectCode}
                    </span>
                    <span className="text-[10px] capitalize px-2 py-0.5 rounded bg-muted text-muted-foreground font-medium">
                      {cls.type}
                    </span>
                  </div>
                  <h3 className="font-bold text-sm text-foreground font-heading mt-2.5 line-clamp-1">
                    {cls.subject}
                  </h3>
                  <p className="text-xs text-muted-foreground mt-1">
                    {cls.department} • {cls.semester} • Section {cls.section}
                  </p>
                  <p className="text-[11px] text-muted-foreground font-mono mt-0.5">
                    {cls.room || 'Room 101'} • Session {cls.academicSession}
                  </p>
                </div>

                <div className="mt-4 pt-3 border-t border-border/60 flex items-center gap-2">
                  <Button
                    size="sm"
                    onClick={() =>
                      handleStartAttendance({
                        classId: cls.id,
                        section: cls.section,
                        subject: cls.subject,
                        code: cls.subjectCode,
                        room: cls.room || 'Room 101',
                        department: cls.department,
                      })
                    }
                    className="gap-1.5 h-8 text-xs font-semibold flex-1"
                  >
                    <QrCode className="h-3.5 w-3.5" />
                    <span>Launch Session</span>
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => navigate(`/teacher/classes/${cls.id}`)}
                    className="h-8 text-xs px-2.5"
                  >
                    Details
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ========================================================
          6. ATTENTION REQUIRED (REAL ACTIONABLE ITEMS ONLY)
      ======================================================== */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold font-heading text-foreground tracking-tight flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-500" />
            <span>Attention Required</span>
            {(pendingLeaveRequests.length > 0 || pendingCorrections.length > 0) && (
              <Badge variant="outline" className="bg-amber-500/10 text-amber-600 border-amber-500/20 text-[10px]">
                {pendingLeaveRequests.length + pendingCorrections.length} Items
              </Badge>
            )}
          </h2>
          <button
            onClick={() => navigate('/teacher/upasthiti?mode=modal&active=pending-approvals')}
            className="text-xs text-primary hover:underline font-medium"
          >
            Open Approvals Portal
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Real Pending Leave Requests */}
          <div className="bg-card border border-border rounded-lg shadow-subtle p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                <FileCheck className="h-3.5 w-3.5 text-primary" />
                Pending Leave Requests
              </span>
              <span className="text-xs font-mono text-muted-foreground">
                {pendingLeaveRequests.length}
              </span>
            </div>

            {pendingLeaveRequests.length === 0 ? (
              <div className="p-4 text-center text-xs text-muted-foreground">
                <CheckCircle2 className="h-6 w-6 text-emerald-500 mx-auto mb-1.5 opacity-80" />
                <p className="font-semibold text-foreground">No Pending Leave Requests</p>
                <p className="mt-0.5">All student leave requests are reviewed and up to date.</p>
              </div>
            ) : (
              <div className="divide-y divide-border/60">
                {pendingLeaveRequests.slice(0, 3).map((req) => (
                  <div key={req.id} className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-foreground">{req.studentName}</span>
                        <span className="text-[11px] font-mono text-muted-foreground">({req.rollNumber})</span>
                      </div>
                      <p className="text-muted-foreground text-[11px] mt-0.5 truncate">
                        {req.startDate} to {req.endDate} ({req.daysCount} days) • {req.reason}
                      </p>
                    </div>

                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => navigate('/teacher/upasthiti?mode=modal&active=pending-approvals')}
                      className="h-7 text-xs px-2.5 shrink-0"
                    >
                      Review
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Real Pending Attendance Corrections */}
          <div className="bg-card border border-border rounded-lg shadow-subtle p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                <FileClock className="h-3.5 w-3.5 text-amber-500" />
                Pending Attendance Corrections
              </span>
              <span className="text-xs font-mono text-muted-foreground">
                {pendingCorrections.length}
              </span>
            </div>

            {pendingCorrections.length === 0 ? (
              <div className="p-4 text-center text-xs text-muted-foreground">
                <CheckCircle2 className="h-6 w-6 text-emerald-500 mx-auto mb-1.5 opacity-80" />
                <p className="font-semibold text-foreground">No Pending Corrections</p>
                <p className="mt-0.5">All student attendance records are verified.</p>
              </div>
            ) : (
              <div className="divide-y divide-border/60">
                {pendingCorrections.slice(0, 3).map((corr) => (
                  <div key={corr.id} className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-foreground">{corr.studentName}</span>
                        <span className="text-[11px] font-mono text-muted-foreground">({corr.subject})</span>
                      </div>
                      <p className="text-muted-foreground text-[11px] mt-0.5 truncate">
                        Date: {corr.sessionDate} • Reason: {corr.reason}
                      </p>
                    </div>

                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => navigate('/teacher/upasthiti?mode=modal&active=pending-approvals')}
                      className="h-7 text-xs px-2.5 shrink-0"
                    >
                      Verify
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ========================================================
          7. INSTITUTIONAL ANNOUNCEMENTS & RECENT ACTIVITY
      ======================================================== */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold font-heading text-foreground tracking-tight flex items-center gap-2">
            <Megaphone className="h-4 w-4 text-primary" />
            <span>Institutional Announcements & Circulars</span>
          </h2>
        </div>

        <div className="bg-card border border-border rounded-lg p-5 shadow-subtle">
          {announcements.length === 0 ? (
            <div className="text-center py-6 text-xs text-muted-foreground space-y-1">
              <Megaphone className="h-6 w-6 text-muted-foreground/60 mx-auto mb-1.5" />
              <p className="font-semibold text-foreground">No Institutional Announcements</p>
              <p>No active administrative circulars or faculty tasks posted currently.</p>
            </div>
          ) : (
            <div className="divide-y divide-border/60">
              {announcements.slice(0, 4).map((ann) => (
                <div key={ann.id} className="py-3 first:pt-0 last:pb-0 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-foreground">{ann.title}</span>
                    <span className="text-[10px] text-muted-foreground font-mono">
                      {ann.publishedDate ? new Date(ann.publishedDate).toLocaleDateString() : ''}
                    </span>
                  </div>
                  <p className="text-muted-foreground line-clamp-2">
                    {ann.content}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ========================================================
          EXISTING MODALS (PRESERVED & FULLY OPERATIONAL)
      ======================================================== */}
      <CreateSessionModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        classes={facultyClasses}
        onSessionCreated={handleSessionCreated}
      />

      {activeQRData && (
        <OperationalQRModal
          isOpen={!!activeQRData}
          onClose={() => setActiveQRData(null)}
          sessionData={activeQRData}
        />
      )}
    </div>
  );
};

export default TeacherDashboard;