import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { 
  ArrowLeft, 
  BookOpen, 
  Users, 
  Calendar, 
  Clock, 
  MapPin, 
  GraduationCap, 
  Building2, 
  ShieldCheck, 
  CalendarCheck, 
  RefreshCw, 
  AlertCircle, 
  CheckCircle2, 
  Layers, 
  QrCode, 
  ExternalLink,
  Lock,
  UserCheck,
  ChevronRight
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from '@/hooks/use-toast';
import { apiGet, getErrorMessage } from '@/lib/api';

interface StudentRosterItem {
  id: string;
  name: string;
  rollNumber: string;
  email: string;
  avatar?: string;
}

interface DetailedFacultyClass {
  id: string;
  facultyId: string;
  facultyName?: string;
  subject: string;
  subjectCode: string;
  program: string;
  department: string;
  year: string;
  semester: string;
  section: string;
  academicSession: string;
  type: 'theory' | 'lab' | 'tutorial';
  room?: string;
  schedule?: string;
  day?: string;
  startTime?: string;
  endTime?: string;
  enrolledStudentsCount: number;
  classesConducted: number;
  attendanceSessionsCount: number;
  averageAttendance: number | null;
  nextClassTime: string | null;
  enrolledStudents?: StudentRosterItem[];
}

export const FacultyClassDetails: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [classDetails, setClassDetails] = useState<DetailedFacultyClass | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fetchClassDetails = useCallback(
    async (signal?: AbortSignal) => {
      if (!id) return;
      setIsLoading(true);
      setErrorMessage(null);

      try {
        const data = await apiGet<{ class?: DetailedFacultyClass }>(`/faculty/classes/${id}`, { signal });
        setClassDetails(data.class || null);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setErrorMessage(getErrorMessage(err, 'Unable to load class specifications.'));
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [id]
  );

  useEffect(() => {
    const controller = new AbortController();
    void fetchClassDetails(controller.signal);
    return () => controller.abort();
  }, [fetchClassDetails]);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await fetchClassDetails();
    toast({
      title: 'Class Synchronized',
      description: 'Course specifications and student roster updated from backend.',
    });
  };

  if (isLoading) {
    return (
      <div className="p-4 sm:p-6 lg:p-8 max-w-5xl mx-auto space-y-6">
        <Skeleton className="h-8 w-32" />
        <Card className="p-6 space-y-4">
          <Skeleton className="h-6 w-1/3" />
          <Skeleton className="h-4 w-1/4" />
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 pt-4">
            {[1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-20 w-full" />
            ))}
          </div>
        </Card>
      </div>
    );
  }

  if (errorMessage || !classDetails) {
    return (
      <div className="p-4 sm:p-6 lg:p-8 max-w-5xl mx-auto space-y-6">
        <Button
          variant="outline"
          size="sm"
          onClick={() => navigate('/teacher/classes')}
          className="h-8 gap-1.5 text-xs"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Classes
        </Button>

        <Alert variant="destructive" className="py-4">
          <AlertCircle className="h-5 w-5" />
          <AlertTitle className="text-sm font-semibold">Access Restriction / Error</AlertTitle>
          <AlertDescription className="text-xs mt-1">
            {errorMessage || 'Class record not found.'}
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-5xl mx-auto space-y-6">
      {/* Navigation Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate('/teacher/classes')}
            className="h-8 gap-1.5 text-xs text-muted-foreground hover:text-foreground border-border"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            All Classes
          </Button>

          <div className="flex flex-col">
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono font-bold uppercase px-1.5 py-0.5 rounded bg-primary/10 text-primary border border-primary/20">
                {classDetails.subjectCode}
              </span>
              <h1 className="text-xl font-bold tracking-tight text-foreground font-heading">
                {classDetails.subject}
              </h1>
            </div>
            <p className="text-xs text-muted-foreground">
              Section {classDetails.section} • {classDetails.semester} • {classDetails.academicSession}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="h-8 gap-1.5 text-xs border-border"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            Sync
          </Button>

          <Button
            variant="default"
            size="sm"
            onClick={() => navigate('/teacher/upasthiti?mode=modal&active=attendance-alerts')}
            className="h-8 gap-1.5 text-xs font-semibold shadow-xs"
          >
            <CalendarCheck className="h-3.5 w-3.5" />
            Session Attendance
          </Button>
        </div>
      </div>

      {/* Class Overview Real Metrics Banner */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border border-border/80 p-4 bg-card shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-medium">Enrolled Students</span>
            <Users className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-foreground mt-2">
            {classDetails.enrolledStudentsCount > 0 ? classDetails.enrolledStudentsCount : '—'}
          </div>
          <span className="text-[11px] text-muted-foreground">Active in this section</span>
        </Card>

        <Card className="border border-border/80 p-4 bg-card shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-medium">Classes Conducted</span>
            <BookOpen className="h-4 w-4 text-primary" />
          </div>
          <div className="text-2xl font-bold font-mono text-foreground mt-2">
            {classDetails.classesConducted > 0 ? classDetails.classesConducted : '—'}
          </div>
          <span className="text-[11px] text-muted-foreground">Completed terms sessions</span>
        </Card>

        <Card className="border border-border/80 p-4 bg-card shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-medium">Attendance Sessions</span>
            <CalendarCheck className="h-4 w-4 text-primary" />
          </div>
          <div className="text-2xl font-bold font-mono text-foreground mt-2">
            {classDetails.attendanceSessionsCount > 0 ? classDetails.attendanceSessionsCount : '—'}
          </div>
          <span className="text-[11px] text-muted-foreground">Active institutional logs</span>
        </Card>

        <Card className="border border-border/80 p-4 bg-card shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-xs font-medium">Average Attendance</span>
            <GraduationCap className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          </div>
          <div className="text-2xl font-bold font-mono text-foreground mt-2">
            {classDetails.averageAttendance !== null ? `${classDetails.averageAttendance}%` : '—'}
          </div>
          <span className="text-[11px] text-muted-foreground">Verified student check-ins</span>
        </Card>
      </div>

      {/* Main Details Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Academic Allotment Specification */}
        <div className="lg:col-span-7 space-y-6">
          <Card className="border border-border/80 shadow-xs bg-card">
            <CardHeader className="pb-3 border-b border-border/60">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <BookOpen className="h-4 w-4 text-primary" />
                  <CardTitle className="text-sm font-semibold font-heading">
                    Class Allotment Specification
                  </CardTitle>
                </div>
                <Badge variant="outline" className="text-[10px] uppercase font-mono bg-muted/60 text-muted-foreground">
                  <Lock className="h-2.5 w-2.5 mr-1" />
                  Academic Record
                </Badge>
              </div>
              <CardDescription className="text-xs">
                Official curriculum assignment approved by Dean & Registrar.
              </CardDescription>
            </CardHeader>

            <CardContent className="p-5 space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-4 pb-3 border-b border-border/40">
                <div>
                  <span className="text-muted-foreground block text-[11px]">Subject Name</span>
                  <span className="font-semibold text-foreground">{classDetails.subject}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Subject Code</span>
                  <span className="font-mono font-bold text-foreground">{classDetails.subjectCode}</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 pb-3 border-b border-border/40">
                <div>
                  <span className="text-muted-foreground block text-[11px]">Faculty In-Charge</span>
                  <span className="font-medium text-foreground">{user?.name || classDetails.facultyName || 'Authenticated Faculty'}</span>
                  {user?.employeeId && (
                    <span className="text-[10px] text-muted-foreground font-mono block">ID: {user.employeeId}</span>
                  )}
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Class Type</span>
                  <Badge variant="outline" className="capitalize text-[10px] mt-0.5">
                    {classDetails.type}
                  </Badge>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 pb-3 border-b border-border/40">
                <div>
                  <span className="text-muted-foreground block text-[11px]">Department</span>
                  <span className="font-medium text-foreground">{classDetails.department || 'Not provided'}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Program / Stream</span>
                  <span className="font-medium text-foreground">{classDetails.program || 'Not provided'}</span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 pb-3 border-b border-border/40">
                <div>
                  <span className="text-muted-foreground block text-[11px]">Semester</span>
                  <span className="font-semibold text-foreground font-mono">{classDetails.semester}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Section</span>
                  <span className="font-bold text-foreground font-mono">{classDetails.section}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Academic Session</span>
                  <span className="font-mono text-foreground">{classDetails.academicSession}</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 pt-1">
                <div>
                  <span className="text-muted-foreground block text-[11px]">Room / Lab Venue</span>
                  <div className="flex items-center gap-1.5 font-mono font-semibold text-foreground mt-0.5">
                    <MapPin className="h-3.5 w-3.5 text-primary" />
                    <span>{classDetails.room || 'Room not allotted'}</span>
                  </div>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Schedule / Timing</span>
                  <div className="flex items-center gap-1.5 font-mono text-foreground mt-0.5">
                    <Clock className="h-3.5 w-3.5 text-primary" />
                    <span>{classDetails.schedule || classDetails.nextClassTime || 'As per term timetable'}</span>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Enrolled Students Roster */}
          <Card className="border border-border/80 shadow-xs bg-card">
            <CardHeader className="pb-3 border-b border-border/60">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  <CardTitle className="text-sm font-semibold font-heading">
                    Enrolled Student Roster
                  </CardTitle>
                </div>
                <Badge variant="outline" className="text-xs font-mono">
                  {classDetails.enrolledStudents?.length || 0} Registered
                </Badge>
              </div>
              <CardDescription className="text-xs">
                Students officially matriculated into Section {classDetails.section}.
              </CardDescription>
            </CardHeader>

            <CardContent className="p-0">
              {classDetails.enrolledStudents && classDetails.enrolledStudents.length > 0 ? (
                <div className="divide-y divide-border/50 max-h-80 overflow-y-auto">
                  {classDetails.enrolledStudents.map((st) => (
                    <div key={st.id} className="p-3.5 flex items-center justify-between text-xs hover:bg-muted/30">
                      <div className="flex items-center gap-3">
                        <div className="h-8 w-8 rounded-full bg-primary/10 text-primary font-bold flex items-center justify-center text-xs font-mono shrink-0">
                          {st.avatar ? (
                            <img src={st.avatar} alt={st.name} className="h-full w-full rounded-full object-cover" />
                          ) : (
                            st.name.charAt(0)
                          )}
                        </div>
                        <div className="flex flex-col">
                          <span className="font-semibold text-foreground">{st.name}</span>
                          <span className="text-[11px] text-muted-foreground font-mono">
                            Roll: {st.rollNumber}
                          </span>
                        </div>
                      </div>

                      <div className="text-right font-mono text-[11px] text-muted-foreground">
                        {st.email}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-8 text-center text-xs text-muted-foreground space-y-1">
                  <p className="font-medium text-foreground">No students enrolled</p>
                  <p>No student accounts in institutional records currently match Section {classDetails.section}.</p>
                </div>
              )}
            </CardContent>

            <CardFooter className="p-3 border-t border-border/60 bg-muted/20 flex justify-between items-center text-xs">
              <span className="text-muted-foreground text-[11px]">Synchronized with campus registrar</span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate('/teacher/students')}
                className="h-7 text-xs gap-1"
              >
                <span>Full Directory</span>
                <ExternalLink className="h-3 w-3" />
              </Button>
            </CardFooter>
          </Card>
        </div>

        {/* Right Column: Class Operations & Institutional Shortcuts */}
        <div className="lg:col-span-5 space-y-6">
          <Card className="border border-border/80 shadow-xs bg-card">
            <CardHeader className="pb-3 border-b border-border/60">
              <div className="flex items-center gap-2">
                <CalendarCheck className="h-4 w-4 text-primary" />
                <CardTitle className="text-sm font-semibold font-heading">
                  Quick Class Actions
                </CardTitle>
              </div>
              <CardDescription className="text-xs">
                Integrated academic management workflows.
              </CardDescription>
            </CardHeader>

            <CardContent className="p-4 space-y-2.5">
              <Button
                variant="outline"
                onClick={() => navigate('/teacher/upasthiti?mode=modal&active=attendance-alerts')}
                className="w-full text-xs justify-between h-10 border-border hover:bg-muted"
              >
                <div className="flex items-center gap-2.5">
                  <CalendarCheck className="h-4 w-4 text-primary" />
                  <div className="flex flex-col text-left">
                    <span className="font-semibold text-foreground">Take Attendance</span>
                    <span className="text-[10px] text-muted-foreground">Generate session QR & verify check-ins</span>
                  </div>
                </div>
                <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
              </Button>

              <Button
                variant="outline"
                onClick={() => navigate('/teacher/students')}
                className="w-full text-xs justify-between h-10 border-border hover:bg-muted"
              >
                <div className="flex items-center gap-2.5">
                  <Users className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  <div className="flex flex-col text-left">
                    <span className="font-semibold text-foreground">View Enrolled Students</span>
                    <span className="text-[10px] text-muted-foreground">Inspect attendance profiles & roll records</span>
                  </div>
                </div>
                <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
              </Button>

              <Button
                variant="outline"
                onClick={() => navigate('/teacher/upasthiti?mode=modal&active=schedule')}
                className="w-full text-xs justify-between h-10 border-border hover:bg-muted"
              >
                <div className="flex items-center gap-2.5">
                  <Calendar className="h-4 w-4 text-primary" />
                  <div className="flex flex-col text-left">
                    <span className="font-semibold text-foreground">Timetable & Schedule</span>
                    <span className="text-[10px] text-muted-foreground">View institutional room allotments</span>
                  </div>
                </div>
                <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
              </Button>
            </CardContent>
          </Card>

          {/* Academic Governance Notice */}
          <Card className="border border-border/80 shadow-xs bg-muted/20">
            <CardContent className="p-4 space-y-2 text-xs text-muted-foreground">
              <div className="flex items-center gap-2 text-foreground font-semibold">
                <ShieldCheck className="h-4 w-4 text-primary" />
                <span>Institutional Academic Integrity</span>
              </div>
              <p className="text-[11px] leading-relaxed">
                Attendance records logged for this course section ({classDetails.subjectCode}) contribute directly to mandatory 75% university eligibility compliance.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
};

export default FacultyClassDetails;
