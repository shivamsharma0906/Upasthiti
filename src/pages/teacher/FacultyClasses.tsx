import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  BookOpen, 
  Layers, 
  Users, 
  Calendar, 
  Clock, 
  MapPin, 
  Search, 
  Filter, 
  RefreshCw, 
  ArrowRight, 
  AlertCircle, 
  GraduationCap, 
  Building2, 
  CheckCircle2, 
  CalendarCheck,
  ChevronRight,
  ShieldCheck,
  FileText
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from '@/hooks/use-toast';
import { apiGet, getErrorMessage } from '@/lib/api';

export interface FacultyClassItem {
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
}

export const FacultyClasses: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [classes, setClasses] = useState<FacultyClassItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedSemester, setSelectedSemester] = useState<string>('all');
  const [selectedSession, setSelectedSession] = useState<string>('all');
  const [selectedType, setSelectedType] = useState<string>('all');

  const fetchClasses = useCallback(async (signal?: AbortSignal) => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const data = await apiGet<{ classes?: FacultyClassItem[] }>('/faculty/classes', { signal });
      setClasses(Array.isArray(data.classes) ? data.classes : []);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setErrorMessage(getErrorMessage(err, 'Unable to communicate with academic management service.'));
    } finally {
      if (!signal?.aborted) {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void fetchClasses(controller.signal);
    return () => controller.abort();
  }, [fetchClasses]);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await fetchClasses();
    toast({
      title: 'Classes Synchronized',
      description: 'Your assigned course sections and attendance metrics have been updated.',
    });
  };

  // Distinct filter options derived from real assigned classes
  const filterOptions = useMemo(() => {
    const semesters = Array.from(new Set(classes.map(c => c.semester).filter(Boolean)));
    const sessions = Array.from(new Set(classes.map(c => c.academicSession).filter(Boolean)));
    const types = Array.from(new Set(classes.map(c => c.type).filter(Boolean)));
    return { semesters, sessions, types };
  }, [classes]);

  // Filtered & Searched classes
  const filteredClasses = useMemo(() => {
    return classes.filter(cls => {
      // Search matching subject name, code, or section
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase().trim();
        const matchName = cls.subject.toLowerCase().includes(query);
        const matchCode = cls.subjectCode.toLowerCase().includes(query);
        const matchSec = cls.section.toLowerCase().includes(query);
        const matchDept = cls.department?.toLowerCase().includes(query);
        if (!matchName && !matchCode && !matchSec && !matchDept) return false;
      }

      if (selectedSemester !== 'all' && cls.semester !== selectedSemester) {
        return false;
      }

      if (selectedSession !== 'all' && cls.academicSession !== selectedSession) {
        return false;
      }

      if (selectedType !== 'all' && cls.type !== selectedType) {
        return false;
      }

      return true;
    });
  }, [classes, searchQuery, selectedSemester, selectedSession, selectedType]);

  // High-level real statistics
  const summaryStats = useMemo(() => {
    const totalClasses = classes.length;
    const totalStudents = classes.reduce((sum, c) => sum + (c.enrolledStudentsCount || 0), 0);
    const totalSessions = classes.reduce((sum, c) => sum + (c.attendanceSessionsCount || 0), 0);
    const classesWithAvg = classes.filter(c => c.averageAttendance !== null);
    const avgAttendance = classesWithAvg.length > 0
      ? Math.round(classesWithAvg.reduce((sum, c) => sum + (c.averageAttendance || 0), 0) / classesWithAvg.length)
      : null;

    return { totalClasses, totalStudents, totalSessions, avgAttendance };
  }, [classes]);

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-6xl mx-auto space-y-6">
      {/* Page Title & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex flex-col">
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-foreground font-heading">
              My Assigned Classes
            </h1>
            <Badge variant="outline" className="bg-primary/10 text-primary border-primary/20 text-xs font-mono">
              {classes.length} {classes.length === 1 ? 'Section' : 'Sections'}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            Official academic teaching allotments, room schedules, and enrolled student cohorts
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleRefresh}
            disabled={isLoading || isRefreshing}
            className="h-8 gap-1.5 text-xs text-muted-foreground hover:text-foreground border-border"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            Sync
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate('/teacher/subjects')}
            className="h-8 gap-1.5 text-xs border-border"
          >
            <Layers className="h-3.5 w-3.5 text-primary" />
            View Subjects
          </Button>
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border border-border/80 shadow-xs bg-card p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">Assigned Classes</span>
            <BookOpen className="h-4 w-4 text-primary" />
          </div>
          <div className="text-2xl font-bold text-foreground mt-2 font-mono">
            {classes.length}
          </div>
          <span className="text-[11px] text-muted-foreground">Active teaching sections</span>
        </Card>

        <Card className="border border-border/80 shadow-xs bg-card p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">Total Enrolled</span>
            <Users className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="text-2xl font-bold text-foreground mt-2 font-mono">
            {summaryStats.totalStudents > 0 ? summaryStats.totalStudents : '—'}
          </div>
          <span className="text-[11px] text-muted-foreground">Registered student cohort</span>
        </Card>

        <Card className="border border-border/80 shadow-xs bg-card p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">Sessions Conducted</span>
            <CalendarCheck className="h-4 w-4 text-primary" />
          </div>
          <div className="text-2xl font-bold text-foreground mt-2 font-mono">
            {summaryStats.totalSessions}
          </div>
          <span className="text-[11px] text-muted-foreground">Verified attendance sessions</span>
        </Card>

        <Card className="border border-border/80 shadow-xs bg-card p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">Average Attendance</span>
            <GraduationCap className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          </div>
          <div className="text-2xl font-bold text-foreground mt-2 font-mono">
            {summaryStats.avgAttendance !== null ? `${summaryStats.avgAttendance}%` : '—'}
          </div>
          <span className="text-[11px] text-muted-foreground">Across assigned sections</span>
        </Card>
      </div>

      {/* Filter & Search Bar */}
      <Card className="border border-border/80 shadow-xs bg-card">
        <CardContent className="p-3 sm:p-4">
          <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
            {/* Search Input */}
            <div className="relative flex-1">
              <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by subject name, code (e.g. CS301), section, or department..."
                className="pl-9 h-9 text-xs"
              />
            </div>

            {/* Filter Dropdowns */}
            <div className="flex flex-wrap items-center gap-2">
              {filterOptions.semesters.length > 0 && (
                <select
                  value={selectedSemester}
                  onChange={(e) => setSelectedSemester(e.target.value)}
                  className="h-9 px-3 text-xs bg-background border border-border rounded-md text-foreground focus:outline-hidden focus:ring-1 focus:ring-primary"
                >
                  <option value="all">All Semesters</option>
                  {filterOptions.semesters.map((sem) => (
                    <option key={sem} value={sem}>{sem}</option>
                  ))}
                </select>
              )}

              {filterOptions.sessions.length > 0 && (
                <select
                  value={selectedSession}
                  onChange={(e) => setSelectedSession(e.target.value)}
                  className="h-9 px-3 text-xs bg-background border border-border rounded-md text-foreground focus:outline-hidden focus:ring-1 focus:ring-primary"
                >
                  <option value="all">All Sessions</option>
                  {filterOptions.sessions.map((sess) => (
                    <option key={sess} value={sess}>{sess}</option>
                  ))}
                </select>
              )}

              {filterOptions.types.length > 0 && (
                <select
                  value={selectedType}
                  onChange={(e) => setSelectedType(e.target.value)}
                  className="h-9 px-3 text-xs bg-background border border-border rounded-md text-foreground focus:outline-hidden focus:ring-1 focus:ring-primary capitalize"
                >
                  <option value="all">All Types</option>
                  {filterOptions.types.map((t) => (
                    <option key={t} value={t} className="capitalize">{t}</option>
                  ))}
                </select>
              )}

              {(searchQuery || selectedSemester !== 'all' || selectedSession !== 'all' || selectedType !== 'all') && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedSemester('all');
                    setSelectedSession('all');
                    setSelectedType('all');
                  }}
                  className="h-9 text-xs text-muted-foreground hover:text-foreground"
                >
                  Reset
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Error State */}
      {errorMessage && (
        <Alert variant="destructive" className="py-3">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle className="text-xs font-semibold">Service Error</AlertTitle>
          <AlertDescription className="text-xs flex items-center justify-between mt-1">
            <span>{errorMessage}</span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void fetchClasses()}
              className="h-7 text-xs ml-3 border-destructive/40 text-destructive hover:bg-destructive/10"
            >
              Retry Loading
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* Loading Skeletons */}
      {isLoading && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map((i) => (
            <Card key={i} className="border border-border/80 p-5 space-y-4">
              <div className="flex justify-between items-start">
                <Skeleton className="h-5 w-3/4" />
                <Skeleton className="h-4 w-12" />
              </div>
              <Skeleton className="h-4 w-1/2" />
              <div className="space-y-2 pt-2">
                <Skeleton className="h-3 w-full" />
                <Skeleton className="h-3 w-full" />
                <Skeleton className="h-3 w-2/3" />
              </div>
              <Skeleton className="h-9 w-full rounded-md mt-4" />
            </Card>
          ))}
        </div>
      )}

      {/* Empty State: No Classes Assigned */}
      {!isLoading && !errorMessage && classes.length === 0 && (
        <Card className="border border-dashed border-border p-12 text-center bg-card">
          <div className="max-w-md mx-auto space-y-4">
            <div className="h-12 w-12 rounded-full bg-primary/10 text-primary mx-auto flex items-center justify-center">
              <BookOpen className="h-6 w-6" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-bold text-foreground">No classes assigned</h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                No classes have been assigned to your account. Please contact your academic coordinator.
              </p>
            </div>
            <div className="pt-2 text-xs text-muted-foreground font-mono">
              Instructor ID: {user?.id}
            </div>
          </div>
        </Card>
      )}

      {/* Filtered Empty State */}
      {!isLoading && !errorMessage && classes.length > 0 && filteredClasses.length === 0 && (
        <Card className="border border-dashed border-border p-8 text-center bg-card">
          <div className="space-y-2">
            <p className="text-xs font-semibold text-foreground">No matching classes found</p>
            <p className="text-xs text-muted-foreground">
              No assigned sections matched your current filter criteria.
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setSearchQuery('');
                setSelectedSemester('all');
                setSelectedSession('all');
                setSelectedType('all');
              }}
              className="h-8 text-xs mt-2"
            >
              Clear Filters
            </Button>
          </div>
        </Card>
      )}

      {/* Assigned Classes Cards Grid */}
      {!isLoading && !errorMessage && filteredClasses.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredClasses.map((cls) => (
            <Card
              key={cls.id}
              className="border border-border/80 shadow-xs hover:shadow-md hover:border-primary/40 transition-all flex flex-col justify-between bg-card group"
            >
              <CardHeader className="pb-3 border-b border-border/50">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[10px] font-mono font-bold uppercase px-1.5 py-0.5 rounded bg-primary/10 text-primary border border-primary/20">
                        {cls.subjectCode}
                      </span>
                      <Badge 
                        variant="outline" 
                        className={`text-[10px] capitalize font-medium py-0 ${
                          cls.type === 'lab' 
                            ? 'bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/30' 
                            : 'bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/30'
                        }`}
                      >
                        {cls.type}
                      </Badge>
                    </div>
                    <CardTitle className="text-base font-bold text-foreground font-heading group-hover:text-primary transition-colors line-clamp-1">
                      {cls.subject}
                    </CardTitle>
                  </div>
                </div>

                <CardDescription className="text-xs font-medium text-foreground/80 flex items-center gap-1 pt-1">
                  <span>Section:</span>
                  <span className="font-bold text-foreground font-mono bg-muted/60 px-1.5 py-0.2 rounded border border-border/60">
                    {cls.section}
                  </span>
                  <span>•</span>
                  <span>{cls.semester}</span>
                </CardDescription>
              </CardHeader>

              <CardContent className="p-4 space-y-3 flex-1 text-xs">
                {/* Program & Department */}
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5 text-muted-foreground truncate">
                    <Building2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground/80" />
                    <span className="truncate">{cls.department || 'Department not specified'}</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-muted-foreground truncate">
                    <GraduationCap className="h-3.5 w-3.5 shrink-0 text-muted-foreground/80" />
                    <span className="truncate">{cls.program}</span>
                  </div>
                </div>

                {/* Timing & Location */}
                <div className="pt-2 border-t border-border/40 space-y-1.5">
                  {cls.room && (
                    <div className="flex items-center gap-1.5 text-muted-foreground">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-muted-foreground/80" />
                      <span>Room / Venue: <span className="font-semibold text-foreground font-mono">{cls.room}</span></span>
                    </div>
                  )}

                  <div className="flex items-center gap-1.5 text-muted-foreground">
                    <Clock className="h-3.5 w-3.5 shrink-0 text-muted-foreground/80" />
                    <span>Next Class: </span>
                    {cls.nextClassTime ? (
                      <span className="font-semibold text-foreground font-mono">{cls.nextClassTime}</span>
                    ) : (
                      <span className="text-muted-foreground italic">—</span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 text-muted-foreground">
                    <Calendar className="h-3.5 w-3.5 shrink-0 text-muted-foreground/80" />
                    <span>Session: <span className="font-mono text-foreground/80">{cls.academicSession}</span></span>
                  </div>
                </div>

                {/* Real Metrics Row */}
                <div className="grid grid-cols-3 gap-2 pt-3 border-t border-border/40 text-center">
                  <div className="bg-muted/40 p-2 rounded-md border border-border/50">
                    <span className="text-[10px] text-muted-foreground block">Enrolled</span>
                    <span className="text-xs font-bold font-mono text-foreground">
                      {cls.enrolledStudentsCount > 0 ? cls.enrolledStudentsCount : '—'}
                    </span>
                  </div>

                  <div className="bg-muted/40 p-2 rounded-md border border-border/50">
                    <span className="text-[10px] text-muted-foreground block">Sessions</span>
                    <span className="text-xs font-bold font-mono text-foreground">
                      {cls.attendanceSessionsCount}
                    </span>
                  </div>

                  <div className="bg-muted/40 p-2 rounded-md border border-border/50">
                    <span className="text-[10px] text-muted-foreground block">Avg Attd</span>
                    <span className="text-xs font-bold font-mono text-foreground">
                      {cls.averageAttendance !== null ? `${cls.averageAttendance}%` : '—'}
                    </span>
                  </div>
                </div>
              </CardContent>

              <CardFooter className="p-3 border-t border-border/60 bg-muted/20">
                <Button
                  onClick={() => navigate(`/teacher/classes/${cls.id}`)}
                  className="w-full text-xs h-8 justify-between font-semibold group-hover:bg-primary"
                >
                  <span>Class Details & Roster</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </CardFooter>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
};

export default FacultyClasses;
