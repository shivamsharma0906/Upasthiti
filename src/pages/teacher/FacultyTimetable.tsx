import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  Calendar as CalendarIcon, 
  Clock, 
  MapPin, 
  Users, 
  AlertTriangle, 
  CheckCircle2, 
  ChevronLeft, 
  ChevronRight, 
  RefreshCw, 
  Search, 
  Layers, 
  BookOpen, 
  Building2, 
  GraduationCap, 
  CalendarCheck, 
  ShieldAlert, 
  ExternalLink,
  X,
  Play,
  AlertCircle
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Skeleton } from '@/components/ui/skeleton';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from '@/hooks/use-toast';
import { apiGet, getErrorMessage } from '@/lib/api';

export interface FacultyTimetablePeriod {
  id: string;
  classId?: string;
  day: 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday';
  startTime: string; // HH:mm
  endTime: string;   // HH:mm
  displayTime: string;
  subject: string;
  subjectCode: string;
  section: string;
  program: string;
  department: string;
  year?: string;
  semester: string;
  academicSession: string;
  room: string;
  type: 'theory' | 'lab' | 'tutorial';
  facultyName?: string;
  conflict?: boolean;
  conflictWith?: string[];
}

export interface TimetableConflict {
  periodA: FacultyTimetablePeriod;
  periodB: FacultyTimetablePeriod;
  day: string;
  message: string;
}

const WEEKDAYS: Array<'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday'> = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

function timeToMinutes(t: string): number {
  const [h, m] = (t || '0:0').split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export const FacultyTimetable: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [timetable, setTimetable] = useState<FacultyTimetablePeriod[]>([]);
  const [conflicts, setConflicts] = useState<TimetableConflict[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Selected period modal
  const [selectedPeriod, setSelectedPeriod] = useState<FacultyTimetablePeriod | null>(null);

  // Week navigation offset (0 = current week, -1 = last week, +1 = next week)
  const [weekOffset, setWeekOffset] = useState<number>(0);

  // Filters
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedSemester, setSelectedSemester] = useState<string>('all');
  const [selectedSession, setSelectedSession] = useState<string>('all');
  const [selectedSection, setSelectedSection] = useState<string>('all');
  const [selectedSubject, setSelectedSubject] = useState<string>('all');

  // Real-time clock to update current/upcoming/completed status
  const [currentMinutes, setCurrentMinutes] = useState(() => {
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes();
  });

  useEffect(() => {
    const interval = setInterval(() => {
      const now = new Date();
      setCurrentMinutes(now.getHours() * 60 + now.getMinutes());
    }, 30000);
    return () => clearInterval(interval);
  }, []);

  // Fetch timetable from backend API
  const fetchTimetable = useCallback(async (signal?: AbortSignal) => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const data = await apiGet<{ timetable?: FacultyTimetablePeriod[]; conflicts?: TimetableConflict[] }>(
        '/faculty/timetable',
        { signal }
      );
      setTimetable(Array.isArray(data.timetable) ? data.timetable : []);
      setConflicts(Array.isArray(data.conflicts) ? data.conflicts : []);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setErrorMessage(getErrorMessage(err, 'Unable to connect to academic timetable service.'));
    } finally {
      if (!signal?.aborted) {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void fetchTimetable(controller.signal);
    return () => controller.abort();
  }, [fetchTimetable]);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await fetchTimetable();
    toast({
      title: 'Timetable Synchronized',
      description: 'Your teaching schedule and classroom allotments have been refreshed.',
    });
  };

  // Compute week dates for the current offset
  const weekInfo = useMemo(() => {
    const now = new Date();
    const dayOfWeek = now.getDay(); // 0 is Sunday, 1 is Monday ...
    // Calculate Monday of current week
    const mondayOffset = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const monday = new Date(now);
    monday.setDate(now.getDate() + mondayOffset + weekOffset * 7);

    const datesByDay: Record<string, { date: Date; dateStr: string; isToday: boolean }> = {};
    const todayStr = now.toDateString();

    WEEKDAYS.forEach((dayName, index) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + index);
      datesByDay[dayName] = {
        date: d,
        dateStr: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        isToday: d.toDateString() === todayStr,
      };
    });

    const friday = new Date(monday);
    friday.setDate(monday.getDate() + 4);

    const rangeStr = `${monday.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
    })} – ${friday.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    })}`;

    return { monday, friday, rangeStr, datesByDay };
  }, [weekOffset]);

  // Today's Day Name
  const todayName = useMemo(() => {
    return new Date().toLocaleDateString('en-US', { weekday: 'long' });
  }, []);

  // Filter options derived from real assignments
  const filterOptions = useMemo(() => {
    const semesters = Array.from(new Set(timetable.map(p => p.semester).filter(Boolean)));
    const sessions = Array.from(new Set(timetable.map(p => p.academicSession).filter(Boolean)));
    const sections = Array.from(new Set(timetable.map(p => p.section).filter(Boolean)));
    const subjects = Array.from(new Set(timetable.map(p => p.subject).filter(Boolean)));
    return { semesters, sessions, sections, subjects };
  }, [timetable]);

  // Filtered timetable
  const filteredTimetable = useMemo(() => {
    return timetable.filter((p) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const mSub = p.subject.toLowerCase().includes(q);
        const mCode = p.subjectCode.toLowerCase().includes(q);
        const mRoom = p.room.toLowerCase().includes(q);
        const mSec = p.section.toLowerCase().includes(q);
        if (!mSub && !mCode && !mRoom && !mSec) return false;
      }
      if (selectedSemester !== 'all' && p.semester !== selectedSemester) return false;
      if (selectedSession !== 'all' && p.academicSession !== selectedSession) return false;
      if (selectedSection !== 'all' && p.section !== selectedSection) return false;
      if (selectedSubject !== 'all' && p.subject !== selectedSubject) return false;
      return true;
    });
  }, [timetable, searchQuery, selectedSemester, selectedSession, selectedSection, selectedSubject]);

  // Classes scheduled for TODAY
  const todayClasses = useMemo(() => {
    return filteredTimetable.filter((p) => p.day === todayName);
  }, [filteredTimetable, todayName]);

  // Helper to determine status for today's classes
  const getClassStatus = (period: FacultyTimetablePeriod) => {
    if (period.day !== todayName) return { status: 'Scheduled', color: 'default' };

    const start = timeToMinutes(period.startTime);
    const end = timeToMinutes(period.endTime);

    if (currentMinutes >= start && currentMinutes <= end) {
      return { status: 'Current Class', color: 'current' as const };
    }
    if (currentMinutes < start) {
      return { status: 'Upcoming Class', color: 'upcoming' as const };
    }
    return { status: 'Completed', color: 'completed' as const };
  };

  // Group periods by day for the weekly timetable grid
  const periodsByDay = useMemo(() => {
    const map: Record<string, FacultyTimetablePeriod[]> = {
      Monday: [],
      Tuesday: [],
      Wednesday: [],
      Thursday: [],
      Friday: [],
    };

    filteredTimetable.forEach((p) => {
      if (map[p.day]) {
        map[p.day].push(p);
      }
    });

    // Sort periods chronologically
    Object.keys(map).forEach((day) => {
      map[day].sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));
    });

    return map;
  }, [filteredTimetable]);

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex flex-col">
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-foreground font-heading">
              Faculty Timetable
            </h1>
            <Badge variant="outline" className="bg-primary/10 text-primary border-primary/20 text-xs font-mono">
              Weekly Routine
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            Institutional teaching schedule, classroom allotments, and schedule conflict monitoring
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
            onClick={() => navigate('/teacher/classes')}
            className="h-8 gap-1.5 text-xs border-border"
          >
            <BookOpen className="h-3.5 w-3.5 text-primary" />
            My Classes
          </Button>
        </div>
      </div>

      {/* Week Navigation Header */}
      <Card className="border border-border/80 shadow-xs bg-card">
        <CardContent className="p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CalendarIcon className="h-4 w-4 text-primary shrink-0" />
            <span className="text-xs font-semibold text-foreground font-mono">
              Academic Term: {weekInfo.rangeStr}
            </span>
            {weekOffset === 0 && (
              <Badge variant="outline" className="text-[10px] bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20 py-0">
                Current Week
              </Badge>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setWeekOffset((prev) => prev - 1)}
              className="h-8 px-2.5 text-xs gap-1 border-border"
              title="View previous week"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span>Previous</span>
            </Button>

            <Button
              variant={weekOffset === 0 ? 'secondary' : 'outline'}
              size="sm"
              onClick={() => setWeekOffset(0)}
              className="h-8 px-3 text-xs border-border font-medium"
            >
              Today / Current Week
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() => setWeekOffset((prev) => prev + 1)}
              className="h-8 px-2.5 text-xs gap-1 border-border"
              title="View next week"
            >
              <span>Next</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Timetable Conflicts Alert */}
      {conflicts.length > 0 && (
        <Alert variant="destructive" className="py-3.5 border-rose-500/30 bg-rose-500/10 text-rose-900 dark:text-rose-200">
          <AlertTriangle className="h-4 w-4 text-rose-600 dark:text-rose-400 mt-0.5" />
          <AlertTitle className="text-xs font-semibold">Timetable Conflict Detected</AlertTitle>
          <AlertDescription className="text-xs mt-1 space-y-1">
            <p>The institutional timetable contains overlapping instructional periods for your profile:</p>
            <ul className="list-disc pl-5 space-y-0.5 font-mono text-[11px]">
              {conflicts.map((c, i) => (
                <li key={i}>{c.message}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      {/* Error Banner */}
      {errorMessage && (
        <Alert variant="destructive" className="py-3">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle className="text-xs font-semibold">Timetable Service Warning</AlertTitle>
          <AlertDescription className="text-xs flex items-center justify-between mt-1">
            <span>{errorMessage}</span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => void fetchTimetable()}
              className="h-7 text-xs ml-3 border-destructive/40 text-destructive hover:bg-destructive/10"
            >
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* SECTION 5: TODAY'S CLASSES */}
      <Card className="border border-border/80 shadow-xs bg-card">
        <CardHeader className="pb-3 border-b border-border/60">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-primary" />
              <CardTitle className="text-sm font-semibold font-heading">
                Today's Classes ({todayName})
              </CardTitle>
            </div>
            <Badge variant="outline" className="text-xs font-mono">
              {todayClasses.length} {todayClasses.length === 1 ? 'Period' : 'Periods'}
            </Badge>
          </div>
          <CardDescription className="text-xs">
            Direct teaching commitments scheduled for today with real-time class status.
          </CardDescription>
        </CardHeader>

        <CardContent className="p-4 sm:p-5">
          {todayClasses.length === 0 ? (
            <div className="p-6 text-center text-xs text-muted-foreground space-y-1 bg-muted/20 rounded-md border border-dashed border-border/60">
              <CalendarCheck className="h-7 w-7 text-muted-foreground/60 mx-auto mb-1" />
              <p className="font-semibold text-foreground">No classes scheduled for today</p>
              <p>You have no instructional commitments on {todayName} according to your institutional timetable.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {todayClasses.map((period) => {
                const { status, color } = getClassStatus(period);

                return (
                  <div
                    key={period.id}
                    onClick={() => setSelectedPeriod(period)}
                    className={`p-4 rounded-lg border transition-all cursor-pointer bg-card flex flex-col justify-between space-y-3 ${
                      color === 'current'
                        ? 'border-primary ring-1 ring-primary/40 bg-primary/5 shadow-xs'
                        : color === 'upcoming'
                        ? 'border-border/80 hover:border-primary/40 shadow-xs'
                        : 'border-border/50 bg-muted/20 opacity-80'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[10px] font-mono font-bold uppercase px-1.5 py-0.5 rounded bg-primary/10 text-primary border border-primary/20">
                            {period.subjectCode}
                          </span>
                          <Badge variant="outline" className="text-[10px] capitalize py-0">
                            {period.type}
                          </Badge>
                        </div>
                        <h4 className="text-sm font-bold text-foreground line-clamp-1">
                          {period.subject}
                        </h4>
                      </div>

                      {color === 'current' && (
                        <Badge className="bg-primary text-primary-foreground text-[10px] font-semibold flex items-center gap-1 animate-pulse">
                          <span className="h-1.5 w-1.5 rounded-full bg-white" />
                          Live Now
                        </Badge>
                      )}
                      {color === 'upcoming' && (
                        <Badge variant="outline" className="bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30 text-[10px]">
                          Upcoming
                        </Badge>
                      )}
                      {color === 'completed' && (
                        <Badge variant="secondary" className="text-[10px] text-muted-foreground">
                          Completed
                        </Badge>
                      )}
                    </div>

                    <div className="space-y-1.5 text-xs text-muted-foreground border-t border-border/40 pt-2">
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1 font-mono font-semibold text-foreground">
                          <Clock className="h-3.5 w-3.5 text-primary" />
                          {period.displayTime}
                        </span>
                        <span className="font-mono bg-muted px-1.5 py-0.2 rounded border border-border/60 font-medium">
                          Sec: {period.section}
                        </span>
                      </div>

                      <div className="flex items-center gap-1 font-mono">
                        <MapPin className="h-3.5 w-3.5 text-primary shrink-0" />
                        <span>Venue: <span className="font-semibold text-foreground">{period.room}</span></span>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-border/40 flex items-center justify-between gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={(e) => {
                          e.stopPropagation();
                          navigate('/teacher/attendance');
                        }}
                        className="h-7 text-xs gap-1 flex-1 font-medium"
                      >
                        <CalendarCheck className="h-3 w-3 text-primary" />
                        Take Attendance
                      </Button>

                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setSelectedPeriod(period)}
                        className="h-7 text-xs px-2 text-muted-foreground"
                      >
                        Details
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Filters Bar */}
      <Card className="border border-border/80 shadow-xs bg-card">
        <CardContent className="p-3 sm:p-4">
          <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
            <div className="relative flex-1">
              <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search timetable by subject, code, room (e.g. 7009), or section..."
                className="pl-9 h-9 text-xs"
              />
            </div>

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

              {filterOptions.sections.length > 0 && (
                <select
                  value={selectedSection}
                  onChange={(e) => setSelectedSection(e.target.value)}
                  className="h-9 px-3 text-xs bg-background border border-border rounded-md text-foreground focus:outline-hidden focus:ring-1 focus:ring-primary"
                >
                  <option value="all">All Sections</option>
                  {filterOptions.sections.map((sec) => (
                    <option key={sec} value={sec}>Section {sec}</option>
                  ))}
                </select>
              )}

              {filterOptions.subjects.length > 0 && (
                <select
                  value={selectedSubject}
                  onChange={(e) => setSelectedSubject(e.target.value)}
                  className="h-9 px-3 text-xs bg-background border border-border rounded-md text-foreground focus:outline-hidden focus:ring-1 focus:ring-primary"
                >
                  <option value="all">All Subjects</option>
                  {filterOptions.subjects.map((sub) => (
                    <option key={sub} value={sub}>{sub}</option>
                  ))}
                </select>
              )}

              {(searchQuery || selectedSemester !== 'all' || selectedSection !== 'all' || selectedSubject !== 'all') && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedSemester('all');
                    setSelectedSection('all');
                    setSelectedSubject('all');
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

      {/* Loading Skeleton */}
      {isLoading && (
        <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
          {WEEKDAYS.map((day) => (
            <Card key={day} className="p-4 space-y-3">
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="h-24 w-full rounded-md" />
              <Skeleton className="h-24 w-full rounded-md" />
            </Card>
          ))}
        </div>
      )}

      {/* Empty State: No Timetable Assigned */}
      {!isLoading && !errorMessage && timetable.length === 0 && (
        <Card className="border border-dashed border-border p-12 text-center bg-card">
          <div className="max-w-md mx-auto space-y-4">
            <div className="h-12 w-12 rounded-full bg-primary/10 text-primary mx-auto flex items-center justify-center">
              <CalendarIcon className="h-6 w-6" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-bold text-foreground">No timetable assigned</h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                There are currently no classes or teaching periods assigned to your faculty profile in institutional records.
              </p>
            </div>
            <div className="pt-2 text-xs text-muted-foreground font-mono">
              Faculty ID: {user?.id}
            </div>
          </div>
        </Card>
      )}

      {/* WEEKLY TIMETABLE GRID (MONDAY -> FRIDAY) */}
      {!isLoading && !errorMessage && timetable.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs text-muted-foreground px-1">
            <span>Weekly Instructional Schedule (Monday → Friday)</span>
            <span className="hidden sm:inline">Click any period to view class details, take attendance, or inspect student roster</span>
          </div>

          <div className="overflow-x-auto pb-2">
            <div className="min-w-[760px] grid grid-cols-5 gap-3.5">
              {WEEKDAYS.map((day) => {
                const dayPeriods = periodsByDay[day] || [];
                const isToday = weekInfo.datesByDay[day]?.isToday;
                const dateStr = weekInfo.datesByDay[day]?.dateStr;

                return (
                  <div
                    key={day}
                    className={`flex flex-col rounded-lg border transition-colors ${
                      isToday
                        ? 'border-primary/50 bg-primary/[0.02] shadow-xs'
                        : 'border-border/70 bg-card'
                    }`}
                  >
                    {/* Day Column Header */}
                    <div
                      className={`p-3 border-b flex flex-col text-center ${
                        isToday
                          ? 'border-primary/30 bg-primary/10 text-primary'
                          : 'border-border/60 bg-muted/30 text-foreground'
                      }`}
                    >
                      <div className="flex items-center justify-center gap-1.5">
                        <span className="text-xs font-bold font-heading uppercase tracking-wide">
                          {day}
                        </span>
                        {isToday && (
                          <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                        )}
                      </div>
                      <span className="text-[11px] text-muted-foreground font-mono mt-0.5">
                        {dateStr}
                      </span>
                    </div>

                    {/* Classes Column Content */}
                    <div className="p-2.5 flex-1 space-y-2.5 min-h-[320px]">
                      {dayPeriods.length === 0 ? (
                        <div className="h-full flex flex-col items-center justify-center text-center p-4 text-xs text-muted-foreground/60 space-y-1">
                          <span className="italic">No classes</span>
                        </div>
                      ) : (
                        dayPeriods.map((period) => {
                          const hasConflict = period.conflict;
                          const { status, color } = getClassStatus(period);

                          return (
                            <div
                              key={period.id}
                              onClick={() => setSelectedPeriod(period)}
                              className={`p-3 rounded-md border text-left cursor-pointer transition-all hover:shadow-xs group ${
                                hasConflict
                                  ? 'border-rose-500/60 bg-rose-500/10'
                                  : color === 'current'
                                  ? 'border-primary ring-1 ring-primary/40 bg-primary/5'
                                  : 'border-border/70 bg-card hover:border-primary/40'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1 mb-1">
                                <span className="text-[9px] font-mono font-bold uppercase px-1 py-0.2 rounded bg-primary/10 text-primary border border-primary/20">
                                  {period.subjectCode}
                                </span>
                                <Badge variant="outline" className="text-[9px] capitalize py-0">
                                  {period.type}
                                </Badge>
                              </div>

                              <div className="text-xs font-bold text-foreground font-heading group-hover:text-primary transition-colors line-clamp-2">
                                {period.subject}
                              </div>

                              <div className="mt-2 pt-2 border-t border-border/40 space-y-1 text-[11px] text-muted-foreground">
                                <div className="flex items-center justify-between font-mono">
                                  <span className="font-semibold text-foreground/90">
                                    {period.displayTime}
                                  </span>
                                  <span className="bg-muted px-1 py-0.2 rounded border border-border/50 text-[10px]">
                                    Sec {period.section}
                                  </span>
                                </div>

                                <div className="flex items-center gap-1 font-mono text-[10px] text-muted-foreground truncate">
                                  <MapPin className="h-3 w-3 shrink-0 text-primary" />
                                  <span className="truncate">{period.room}</span>
                                </div>
                              </div>

                              {hasConflict && (
                                <div className="mt-2 pt-1 border-t border-rose-500/30 flex items-center gap-1 text-[10px] font-semibold text-rose-600 dark:text-rose-400">
                                  <AlertTriangle className="h-3 w-3 shrink-0" />
                                  <span>Schedule Conflict</span>
                                </div>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* SECTION 6: PERIOD ACTION MODAL / DIALOG */}
      <Dialog open={Boolean(selectedPeriod)} onOpenChange={(open) => !open && setSelectedPeriod(null)}>
        {selectedPeriod && (
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono font-bold uppercase px-1.5 py-0.5 rounded bg-primary/10 text-primary border border-primary/20">
                  {selectedPeriod.subjectCode}
                </span>
                <Badge variant="outline" className="text-xs capitalize">
                  {selectedPeriod.type}
                </Badge>
              </div>
              <DialogTitle className="text-base font-bold font-heading text-foreground mt-1">
                {selectedPeriod.subject}
              </DialogTitle>
              <DialogDescription className="text-xs">
                Section {selectedPeriod.section} • {selectedPeriod.semester} • {selectedPeriod.academicSession}
              </DialogDescription>
            </DialogHeader>

            {selectedPeriod.conflict && (
              <Alert variant="destructive" className="py-2.5 text-xs bg-rose-500/10 border-rose-500/30 text-rose-900 dark:text-rose-200">
                <AlertTriangle className="h-4 w-4 text-rose-600 dark:text-rose-400" />
                <AlertTitle className="text-xs font-semibold">Conflict Notice</AlertTitle>
                <AlertDescription className="text-[11px] mt-0.5">
                  This class overlaps with another scheduled commitment on {selectedPeriod.day}.
                </AlertDescription>
              </Alert>
            )}

            <div className="space-y-2.5 text-xs py-2">
              <div className="grid grid-cols-2 gap-3 p-3 bg-muted/30 rounded-md border border-border/50 font-mono">
                <div>
                  <span className="text-[10px] text-muted-foreground block font-sans">Day & Time</span>
                  <span className="font-semibold text-foreground">
                    {selectedPeriod.day}, {selectedPeriod.displayTime}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-muted-foreground block font-sans">Room / Venue</span>
                  <span className="font-semibold text-foreground">
                    {selectedPeriod.room}
                  </span>
                </div>
              </div>

              <div className="p-3 bg-muted/30 rounded-md border border-border/50 space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Department:</span>
                  <span className="font-medium text-foreground">{selectedPeriod.department}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Program:</span>
                  <span className="font-medium text-foreground">{selectedPeriod.program}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Faculty In-Charge:</span>
                  <span className="font-medium text-foreground">{user?.name || selectedPeriod.facultyName}</span>
                </div>
              </div>
            </div>

            <DialogFooter className="flex-col sm:flex-row gap-2 pt-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  const classId = selectedPeriod.classId || selectedPeriod.id;
                  setSelectedPeriod(null);
                  navigate(`/teacher/classes/${classId}`);
                }}
                className="w-full sm:w-auto text-xs gap-1.5 border-border"
              >
                <BookOpen className="h-3.5 w-3.5 text-primary" />
                View Class Details
              </Button>

              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setSelectedPeriod(null);
                  navigate('/teacher/students');
                }}
                className="w-full sm:w-auto text-xs gap-1.5 border-border"
              >
                <Users className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                Enrolled Students
              </Button>

              <Button
                size="sm"
                onClick={() => {
                  setSelectedPeriod(null);
                  navigate('/teacher/upasthiti?mode=modal&active=attendance-alerts');
                }}
                className="w-full sm:w-auto text-xs gap-1.5 font-semibold"
              >
                <CalendarCheck className="h-3.5 w-3.5" />
                Take Attendance
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
};

export default FacultyTimetable;
