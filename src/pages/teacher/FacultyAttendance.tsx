import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  CalendarCheck, 
  Plus, 
  QrCode, 
  Users, 
  Clock, 
  CheckCircle2, 
  XCircle, 
  Filter, 
  Search, 
  RefreshCw, 
  ArrowUpDown, 
  Layers, 
  AlertTriangle,
  StopCircle,
  X,
  MapPin,
  Calendar,
  Check,
  ShieldCheck
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/contexts/AuthContext';
import { CreateSessionModal } from '@/components/upasthiti/CreateSessionModal';
import { OperationalQRModal } from '@/components/upasthiti/OperationalQRModal';

interface FacultySession {
  id: string;
  teacherId: string;
  sessionCode?: string;
  subject: string;
  subjectCode: string;
  department?: string;
  section: string;
  room: string;
  startTime: string;
  endTime: string;
  startDate: string;
  endDate: string;
  status: 'active' | 'completed' | 'cancelled';
  createdAt: number;
  presentCount: number;
  totalEnrolled: number;
}

interface AssignedClass {
  id: string;
  subject: string;
  subjectCode: string;
  section: string;
  department: string;
  year?: string;
  semester?: string;
  room?: string;
  enrolledStudentsCount?: number;
}

interface StudentAttendanceRecord {
  studentId: string;
  name: string;
  rollNumber: string;
  email: string;
  department: string;
  section: string;
  status: 'present' | 'absent';
  markedTime: string | null;
  method: string | null;
}

import { API_BASE, authHeader, apiGet, apiPost, getErrorMessage } from '@/lib/api';
import { toast } from '@/hooks/use-toast';

export const FacultyAttendance: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();

  const [isLoading, setIsLoading] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);

  const [activeSession, setActiveSession] = useState<FacultySession | null>(null);
  const [recentSessions, setRecentSessions] = useState<FacultySession[]>([]);
  const [assignedClasses, setAssignedClasses] = useState<AssignedClass[]>([]);

  // Modal States
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isQrModalOpen, setIsQrModalOpen] = useState(false);
  const [qrModalSessionData, setQrModalSessionData] = useState<{
    id: string;
    sessionId: string;
    sessionCode?: string;
    subject: string;
    code: string;
    room: string;
    department?: string;
    totalEnrolled: number;
    radius?: number;
    autoRotateSeconds?: number;
    initialPresentCount?: number;
  } | null>(null);

  // View Attendance Roster Modal
  const [isRosterModalOpen, setIsRosterModalOpen] = useState(false);
  const [rosterSession, setRosterSession] = useState<FacultySession | null>(null);
  const [rosterRecords, setRosterRecords] = useState<StudentAttendanceRecord[]>([]);
  const [isRosterLoading, setIsRosterLoading] = useState(false);
  const [rosterSearch, setRosterSearch] = useState('');

  // History Filters
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [sectionFilter, setSectionFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('');

  // Load Faculty Attendance Data
  const loadAttendanceData = async (signal?: AbortSignal) => {
    setIsLoading(true);
    setApiError(null);
    try {
      const data = await apiGet<{
        activeSession?: FacultySession | null;
        recentSessions?: FacultySession[];
        assignedClasses?: AssignedClass[];
      }>('/faculty/attendance', { signal });

      setActiveSession(data.activeSession || null);
      setRecentSessions(data.recentSessions || []);
      setAssignedClasses(data.assignedClasses || []);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setApiError(getErrorMessage(err, 'Unable to connect to attendance service.'));
    } finally {
      if (!signal?.aborted) setIsLoading(false);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    void loadAttendanceData(controller.signal);
    return () => controller.abort();
  }, []);

  // Handle Create Session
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
      const data = await apiPost<{ session?: FacultySession & { sessionCode?: string } }>(
        '/sessions',
        {
          classId: sessionPayload.classId,
          subject: sessionPayload.subject,
          subjectCode: sessionPayload.code,
          department: sessionPayload.department,
          program: sessionPayload.program,
          year: sessionPayload.year,
          semester: sessionPayload.semester,
          section: sessionPayload.section,
          academicSession: sessionPayload.academicSession,
          room: sessionPayload.room,
          startTime: sessionPayload.startTime,
          endTime: sessionPayload.endTime,
          startDate: sessionPayload.startDate,
          endDate: sessionPayload.endDate,
        }
      );
      await loadAttendanceData();

      if (data.session) {
        setQrModalSessionData({
          id: data.session.id,
          sessionId: data.session.id,
          sessionCode: data.session.sessionCode,
          subject: data.session.subject,
          code: data.session.subjectCode || sessionPayload.code,
          room: data.session.room,
          department: data.session.department,
          totalEnrolled: sessionPayload.totalEnrolled,
          radius: sessionPayload.radius,
          autoRotateSeconds: sessionPayload.autoRotateSeconds,
        });
        setIsQrModalOpen(true);
      }
    } catch (err) {
      toast({
        title: 'Session Launch Failed',
        description: getErrorMessage(err, 'Failed to start attendance session.'),
        variant: 'destructive',
      });
    }
  };

  // Handle End Session
  const handleEndSession = async (sessionId: string) => {
    try {
      await apiPost(`/sessions/${sessionId}/end`);
      setIsQrModalOpen(false);
      toast({
        title: 'Session Ended',
        description: 'Attendance session closed. Students can no longer submit scans.',
      });
      await loadAttendanceData();
    } catch (err) {
      toast({
        title: 'Error Ending Session',
        description: getErrorMessage(err, 'Failed to end session.'),
        variant: 'destructive',
      });
    }
  };

  // Open QR modal for an active session
  const handleOpenQR = (session: FacultySession) => {
    setQrModalSessionData({
      id: session.id,
      sessionId: session.id,
      sessionCode: session.sessionCode,
      subject: session.subject,
      code: session.subjectCode,
      room: session.room,
      totalEnrolled: session.totalEnrolled,
      initialPresentCount: session.presentCount,
    });
    setIsQrModalOpen(true);
  };

  // View Attendance Roster
  const handleViewAttendance = async (session: FacultySession) => {
    setRosterSession(session);
    setIsRosterModalOpen(true);
    setIsRosterLoading(true);
    setRosterRecords([]);
    setRosterSearch('');

    try {
      const data = await apiGet<{ records?: StudentAttendanceRecord[] }>(
        `/sessions/${session.id}/attendance`
      );
      setRosterRecords(data.records || []);
    } catch (err) {
      toast({
        title: 'Roster Error',
        description: getErrorMessage(err, 'Could not fetch attendance records.'),
        variant: 'destructive',
      });
    } finally {
      setIsRosterLoading(false);
    }
  };

  // Unique subjects and sections for filtering
  const uniqueSubjects = useMemo(() => {
    const set = new Set<string>();
    recentSessions.forEach((s) => s.subject && set.add(s.subject));
    return Array.from(set);
  }, [recentSessions]);

  const uniqueSections = useMemo(() => {
    const set = new Set<string>();
    recentSessions.forEach((s) => s.section && set.add(s.section));
    return Array.from(set);
  }, [recentSessions]);

  // Filtered Sessions
  const filteredSessions = useMemo(() => {
    return recentSessions.filter((s) => {
      if (subjectFilter !== 'all' && s.subject !== subjectFilter) return false;
      if (sectionFilter !== 'all' && s.section !== sectionFilter) return false;
      if (dateFilter && s.startDate !== dateFilter) return false;
      return true;
    });
  }, [recentSessions, subjectFilter, sectionFilter, dateFilter]);

  // Filtered Roster Records in View Attendance Modal
  const filteredRoster = useMemo(() => {
    if (!rosterSearch.trim()) return rosterRecords;
    const q = rosterSearch.toLowerCase();
    return rosterRecords.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.rollNumber.toLowerCase().includes(q) ||
        r.email.toLowerCase().includes(q)
    );
  }, [rosterRecords, rosterSearch]);

  if (isLoading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-10 bg-muted/60 rounded-md w-1/3" />
        <div className="h-44 bg-muted/40 rounded-xl" />
        <div className="h-80 bg-muted/30 rounded-xl" />
      </div>
    );
  }

  if (apiError) {
    return (
      <div className="p-8 bg-destructive/10 border border-destructive/20 rounded-xl text-center space-y-4 max-w-lg mx-auto my-12">
        <AlertTriangle className="h-10 w-10 text-destructive mx-auto" />
        <div>
          <h2 className="text-base font-bold text-destructive">Attendance Service Unavailable</h2>
          <p className="text-xs text-foreground/80 mt-1">{apiError}</p>
        </div>
        <Button onClick={() => void loadAttendanceData()} size="sm" variant="outline" className="gap-2">
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Retry Connection</span>
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border/60 pb-5">
        <div>
          <div className="flex items-center gap-2">
            <CalendarCheck className="h-6 w-6 text-primary" />
            <h1 className="text-2xl font-bold font-heading text-foreground tracking-tight">
              Attendance Control Center
            </h1>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Real-time institutional attendance management, QR generation, and session records
          </p>
        </div>

        <Button
          onClick={() => setIsCreateModalOpen(true)}
          className="gap-2 h-10 font-semibold text-xs shadow-xs"
        >
          <Plus className="h-4 w-4" />
          <span>Start Attendance</span>
        </Button>
      </div>

      {/* SECTION B: ACTIVE SESSION */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold font-heading uppercase tracking-wider text-muted-foreground">
            Active Session
          </h2>
          {activeSession && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-600"></span>
              </span>
              <span>Live Attendance Active</span>
            </span>
          )}
        </div>

        {activeSession ? (
          <div className="bg-card border-2 border-primary/30 rounded-xl p-5 sm:p-6 shadow-soft space-y-5 transition-all">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-border/60">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded text-xs font-mono font-bold bg-primary/10 text-primary">
                    {activeSession.subjectCode}
                  </span>
                  <span className="px-2 py-0.5 rounded text-xs font-semibold bg-muted text-muted-foreground">
                    Section {activeSession.section}
                  </span>
                </div>
                <h3 className="text-xl font-bold font-heading text-foreground">
                  {activeSession.subject}
                </h3>
                <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground pt-1">
                  <span className="flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5 text-primary" />
                    <span>{activeSession.room}</span>
                  </span>
                  <span>•</span>
                  <span className="flex items-center gap-1 font-mono">
                    <Clock className="h-3.5 w-3.5 text-primary" />
                    <span>{activeSession.startTime}–{activeSession.endTime}</span>
                  </span>
                  <span>•</span>
                  <span>{activeSession.startDate}</span>
                </div>
              </div>

              {/* Attendance Count Metric */}
              <div className="bg-muted/40 border border-border/60 rounded-lg p-3.5 sm:text-right min-w-[180px]">
                <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                  Students Marked Present
                </span>
                <div className="text-2xl font-bold font-heading text-foreground tabular-nums mt-0.5">
                  {activeSession.presentCount}{' '}
                  {activeSession.totalEnrolled > 0 && (
                    <span className="text-sm font-normal text-muted-foreground">
                      / {activeSession.totalEnrolled}
                    </span>
                  )}
                </div>
                {activeSession.totalEnrolled > 0 && (
                  <div className="w-full bg-border rounded-full h-1.5 mt-2 overflow-hidden">
                    <div
                      className="bg-emerald-500 h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.round((activeSession.presentCount / activeSession.totalEnrolled) * 100)
                        )}%`,
                      }}
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Actions Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-2">
                <Button
                  onClick={() => handleOpenQR(activeSession)}
                  className="gap-2 h-9 text-xs font-semibold"
                >
                  <QrCode className="h-4 w-4" />
                  <span>Open QR Code</span>
                </Button>

                <Button
                  variant="outline"
                  onClick={() => handleViewAttendance(activeSession)}
                  className="gap-2 h-9 text-xs font-semibold"
                >
                  <Users className="h-4 w-4" />
                  <span>View Attendance</span>
                </Button>
              </div>

              <Button
                variant="destructive"
                onClick={() => handleEndSession(activeSession.id)}
                className="gap-2 h-9 text-xs font-semibold"
              >
                <StopCircle className="h-4 w-4" />
                <span>End Session</span>
              </Button>
            </div>
          </div>
        ) : (
          <div className="bg-card border border-border/80 rounded-xl p-8 text-center space-y-3">
            <div className="h-10 w-10 rounded-full bg-muted/60 text-muted-foreground flex items-center justify-center mx-auto">
              <CalendarCheck className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-foreground">No Active Attendance Session</h3>
              <p className="text-xs text-muted-foreground mt-0.5 max-w-sm mx-auto">
                There are no open attendance sessions right now. Start a new session to begin taking live attendance.
              </p>
            </div>
            <Button
              onClick={() => setIsCreateModalOpen(true)}
              variant="outline"
              size="sm"
              className="gap-2 text-xs font-semibold"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Start Attendance Session</span>
            </Button>
          </div>
        )}
      </div>

      {/* SECTION C: RECENT ATTENDANCE */}
      <div className="space-y-4 pt-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold font-heading uppercase tracking-wider text-muted-foreground">
              Recent Attendance Sessions
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Historical lecture attendance records and verification audits
            </p>
          </div>

          {/* Simple Filters */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Subject Filter */}
            {uniqueSubjects.length > 0 && (
              <select
                value={subjectFilter}
                onChange={(e) => setSubjectFilter(e.target.value)}
                className="h-8 rounded-md border border-input bg-card px-2.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
              >
                <option value="all">All Subjects</option>
                {uniqueSubjects.map((sub) => (
                  <option key={sub} value={sub}>{sub}</option>
                ))}
              </select>
            )}

            {/* Section Filter */}
            {uniqueSections.length > 0 && (
              <select
                value={sectionFilter}
                onChange={(e) => setSectionFilter(e.target.value)}
                className="h-8 rounded-md border border-input bg-card px-2.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
              >
                <option value="all">All Sections</option>
                {uniqueSections.map((sec) => (
                  <option key={sec} value={sec}>Section {sec}</option>
                ))}
              </select>
            )}

            {/* Date Filter */}
            <Input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="h-8 w-36 text-xs bg-card"
            />

            {(subjectFilter !== 'all' || sectionFilter !== 'all' || dateFilter) && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSubjectFilter('all');
                  setSectionFilter('all');
                  setDateFilter('');
                }}
                className="h-8 text-xs text-muted-foreground"
              >
                Reset
              </Button>
            )}
          </div>
        </div>

        {/* Sessions Table / List */}
        {filteredSessions.length > 0 ? (
          <div className="border border-border/80 bg-card rounded-xl overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-muted/50 border-b border-border text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                  <tr>
                    <th className="py-3 px-4">Date & Time</th>
                    <th className="py-3 px-4">Subject</th>
                    <th className="py-3 px-4">Section</th>
                    <th className="py-3 px-4">Room</th>
                    <th className="py-3 px-4">Present / Total</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {filteredSessions.map((session) => (
                    <tr key={session.id} className="hover:bg-muted/30 transition-colors">
                      <td className="py-3.5 px-4 font-mono font-medium text-foreground whitespace-nowrap">
                        <div>{session.startDate}</div>
                        <div className="text-[11px] text-muted-foreground">{session.startTime}–{session.endTime}</div>
                      </td>

                      <td className="py-3.5 px-4 font-semibold text-foreground">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[11px] text-primary">{session.subjectCode}</span>
                          <span>•</span>
                          <span>{session.subject}</span>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-muted text-muted-foreground">
                          {session.section}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap text-muted-foreground">
                        {session.room}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap font-mono font-bold text-foreground">
                        {session.presentCount}{' '}
                        {session.totalEnrolled > 0 && (
                          <span className="text-muted-foreground font-normal">/ {session.totalEnrolled}</span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                            session.status === 'active'
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700'
                              : 'bg-muted text-muted-foreground'
                          }`}
                        >
                          {session.status === 'active' ? 'Active' : 'Completed'}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleViewAttendance(session)}
                          className="h-7 text-xs px-2.5 font-medium gap-1.5"
                        >
                          <Users className="h-3 w-3" />
                          <span>View Attendance</span>
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="bg-card border border-border/80 rounded-xl p-10 text-center space-y-2">
            <p className="text-sm font-semibold text-foreground">No attendance sessions found.</p>
            <p className="text-xs text-muted-foreground max-w-sm mx-auto">
              No sessions match your filter criteria or no sessions have been conducted yet.
            </p>
          </div>
        )}
      </div>

      {/* REUSED COMPONENT 1: CreateSessionModal */}
      <CreateSessionModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        classes={assignedClasses}
        onSessionCreated={handleSessionCreated}
      />

      {/* REUSED COMPONENT 2: OperationalQRModal */}
      {qrModalSessionData && (
        <OperationalQRModal
          isOpen={isQrModalOpen}
          onClose={() => setIsQrModalOpen(false)}
          sessionData={qrModalSessionData}
          onEndSession={loadAttendanceData}
        />
      )}

      {/* VIEW ATTENDANCE ROSTER MODAL */}
      {isRosterModalOpen && rosterSession && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-2xl bg-card text-card-foreground border border-border rounded-xl shadow-modal overflow-hidden flex flex-col max-h-[85vh]">
            {/* Modal Header */}
            <div className="p-4 sm:p-5 border-b border-border flex items-center justify-between bg-muted/40">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-primary/10 text-primary">
                    {rosterSession.subjectCode}
                  </span>
                  <h3 className="text-base font-bold font-heading text-foreground">
                    {rosterSession.subject}
                  </h3>
                </div>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Section {rosterSession.section} • {rosterSession.startDate} • {rosterSession.startTime}–{rosterSession.endTime}
                </p>
              </div>

              <Button
                variant="ghost"
                size="icon"
                onClick={() => setIsRosterModalOpen(false)}
                className="h-8 w-8 text-muted-foreground"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>

            {/* Metrics & Search Bar */}
            <div className="p-4 border-b border-border bg-card flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-4">
                <div>
                  <span className="text-muted-foreground font-semibold uppercase text-[10px] tracking-wider">Present</span>
                  <div className="text-lg font-bold font-heading text-emerald-600 dark:text-emerald-400">
                    {rosterRecords.filter((r) => r.status === 'present').length}
                  </div>
                </div>
                <div>
                  <span className="text-muted-foreground font-semibold uppercase text-[10px] tracking-wider">Total Enrolled</span>
                  <div className="text-lg font-bold font-heading text-foreground">
                    {rosterRecords.length}
                  </div>
                </div>
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="h-3.5 w-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
                <Input
                  placeholder="Search student or roll number..."
                  value={rosterSearch}
                  onChange={(e) => setRosterSearch(e.target.value)}
                  className="h-8 pl-8 text-xs bg-muted/30"
                />
              </div>
            </div>

            {/* Students Table */}
            <div className="flex-1 overflow-y-auto p-4">
              {isRosterLoading ? (
                <div className="py-12 text-center text-xs text-muted-foreground space-y-2">
                  <RefreshCw className="h-6 w-6 text-primary animate-spin mx-auto" />
                  <p>Loading session attendance records...</p>
                </div>
              ) : filteredRoster.length > 0 ? (
                <table className="w-full text-xs text-left">
                  <thead className="border-b border-border text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                    <tr>
                      <th className="py-2.5 px-3">Student</th>
                      <th className="py-2.5 px-3">Roll Number</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3">Check-in Time</th>
                      <th className="py-2.5 px-3">Method</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {filteredRoster.map((record) => (
                      <tr key={record.studentId} className="hover:bg-muted/20">
                        <td className="py-2.5 px-3 font-medium text-foreground">
                          <div>{record.name}</div>
                          <div className="text-[10px] text-muted-foreground">{record.email}</div>
                        </td>

                        <td className="py-2.5 px-3 font-mono text-muted-foreground whitespace-nowrap">
                          {record.rollNumber}
                        </td>

                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {record.status === 'present' ? (
                            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-semibold">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              <span>Present</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-muted-foreground font-medium">
                              <XCircle className="h-3.5 w-3.5 text-muted-foreground/60" />
                              <span>Absent</span>
                            </span>
                          )}
                        </td>

                        <td className="py-2.5 px-3 font-mono text-muted-foreground whitespace-nowrap">
                          {record.markedTime || '—'}
                        </td>

                        <td className="py-2.5 px-3 whitespace-nowrap uppercase font-mono text-[10px] text-muted-foreground">
                          {record.method || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <div className="py-12 text-center text-xs text-muted-foreground">
                  No students found matching your search.
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-3 border-t border-border bg-muted/20 flex justify-end">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsRosterModalOpen(false)}
                className="h-8 text-xs font-semibold"
              >
                Close Roster
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default FacultyAttendance;
