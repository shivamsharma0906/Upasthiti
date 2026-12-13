import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  Layers, 
  BookOpen, 
  Users, 
  Calendar, 
  GraduationCap, 
  Building2, 
  Search, 
  RefreshCw, 
  AlertCircle, 
  ChevronRight, 
  ChevronDown,
  Clock, 
  MapPin, 
  ArrowRight,
  ExternalLink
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

export interface AssignedSubjectClass {
  id: string;
  section: string;
  type: string;
  room?: string;
  schedule?: string;
  enrolledStudentsCount: number;
  sessionsCount: number;
  averageAttendance: number | null;
}

export interface FacultySubjectItem {
  id: string;
  subject: string;
  subjectCode: string;
  program: string;
  department: string;
  semester: string;
  academicSession: string;
  types: string[];
  sections: string[];
  classes: AssignedSubjectClass[];
  totalClasses: number;
  totalEnrolled: number;
  sessionsCount: number;
  averageAttendance: number | null;
}

export const FacultySubjects: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [subjects, setSubjects] = useState<FacultySubjectItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Search & filter
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [expandedSubjectId, setExpandedSubjectId] = useState<string | null>(null);

  const fetchSubjects = useCallback(async (signal?: AbortSignal) => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const data = await apiGet<{ subjects?: FacultySubjectItem[] }>('/faculty/subjects', { signal });
      const list = Array.isArray(data.subjects) ? data.subjects : [];
      setSubjects(list);
      if (list.length > 0) {
        setExpandedSubjectId(list[0].id);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setErrorMessage(getErrorMessage(err, 'Unable to connect to academic subjects service.'));
    } finally {
      if (!signal?.aborted) {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void fetchSubjects(controller.signal);
    return () => controller.abort();
  }, [fetchSubjects]);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await fetchSubjects();
    toast({
      title: 'Subjects Synchronized',
      description: 'Your assigned curriculum subjects and class mappings have been refreshed.',
    });
  };

  const filteredSubjects = useMemo(() => {
    if (!searchQuery.trim()) return subjects;
    const q = searchQuery.toLowerCase().trim();
    return subjects.filter(s => 
      s.subject.toLowerCase().includes(q) ||
      s.subjectCode.toLowerCase().includes(q) ||
      s.department?.toLowerCase().includes(q) ||
      s.sections.some(sec => sec.toLowerCase().includes(q))
    );
  }, [subjects, searchQuery]);

  const toggleExpand = (id: string) => {
    setExpandedSubjectId(prev => (prev === id ? null : id));
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-5xl mx-auto space-y-6">
      {/* Title & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex flex-col">
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-foreground font-heading">
              Assigned Subjects
            </h1>
            <Badge variant="outline" className="bg-primary/10 text-primary border-primary/20 text-xs font-mono">
              {subjects.length} {subjects.length === 1 ? 'Course' : 'Courses'}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            Curriculum subjects and course allocations officially assigned to your faculty profile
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
            View Classes
          </Button>
        </div>
      </div>

      {/* Search Bar */}
      <Card className="border border-border/80 shadow-xs bg-card">
        <CardContent className="p-3 sm:p-4">
          <div className="relative">
            <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by subject name, code (e.g. CS301), department, or section..."
              className="pl-9 h-9 text-xs"
            />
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
              onClick={() => void fetchSubjects()}
              className="h-7 text-xs ml-3 border-destructive/40 text-destructive hover:bg-destructive/10"
            >
              Retry Loading
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* Loading Skeletons */}
      {isLoading && (
        <div className="space-y-4">
          {[1, 2, 3].map((i) => (
            <Card key={i} className="p-5 space-y-3 border border-border/80">
              <Skeleton className="h-6 w-1/3" />
              <Skeleton className="h-4 w-1/2" />
              <div className="flex gap-2 pt-2">
                <Skeleton className="h-5 w-20" />
                <Skeleton className="h-5 w-20" />
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Empty State: No Subjects Assigned */}
      {!isLoading && !errorMessage && subjects.length === 0 && (
        <Card className="border border-dashed border-border p-12 text-center bg-card">
          <div className="max-w-md mx-auto space-y-4">
            <div className="h-12 w-12 rounded-full bg-primary/10 text-primary mx-auto flex items-center justify-center">
              <Layers className="h-6 w-6" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-bold text-foreground">No subjects assigned</h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                There are currently no curriculum subjects mapped to your faculty profile in institutional records.
              </p>
            </div>
          </div>
        </Card>
      )}

      {/* Filtered Empty State */}
      {!isLoading && !errorMessage && subjects.length > 0 && filteredSubjects.length === 0 && (
        <Card className="border border-dashed border-border p-8 text-center bg-card">
          <div className="space-y-2">
            <p className="text-xs font-semibold text-foreground">No matching subjects found</p>
            <p className="text-xs text-muted-foreground">
              No assigned courses matched "{searchQuery}".
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setSearchQuery('')}
              className="h-8 text-xs mt-2"
            >
              Clear Search
            </Button>
          </div>
        </Card>
      )}

      {/* Subjects List */}
      {!isLoading && !errorMessage && filteredSubjects.length > 0 && (
        <div className="space-y-4">
          {filteredSubjects.map((sub) => {
            const isExpanded = expandedSubjectId === sub.id;

            return (
              <Card
                key={sub.id}
                className="border border-border/80 shadow-xs hover:border-primary/40 transition-all bg-card overflow-hidden"
              >
                <div
                  onClick={() => toggleExpand(sub.id)}
                  className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 cursor-pointer hover:bg-muted/30 transition-colors"
                >
                  <div className="space-y-1.5 flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-mono font-bold uppercase px-1.5 py-0.5 rounded bg-primary/10 text-primary border border-primary/20">
                        {sub.subjectCode}
                      </span>

                      {sub.types.map((type) => (
                        <Badge
                          key={type}
                          variant="outline"
                          className={`text-[10px] capitalize font-medium py-0 ${
                            type === 'lab'
                              ? 'bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/30'
                              : 'bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/30'
                          }`}
                        >
                          {type}
                        </Badge>
                      ))}

                      <span className="text-xs text-muted-foreground font-mono">
                        {sub.semester} • {sub.academicSession}
                      </span>
                    </div>

                    <h2 className="text-base font-bold text-foreground font-heading truncate">
                      {sub.subject}
                    </h2>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <Building2 className="h-3.5 w-3.5" />
                        {sub.department}
                      </span>
                      <span>•</span>
                      <span className="flex items-center gap-1">
                        <GraduationCap className="h-3.5 w-3.5" />
                        {sub.program}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                    <div className="flex items-center gap-3 text-center text-xs">
                      <div className="bg-muted/40 px-3 py-1.5 rounded-md border border-border/50">
                        <span className="text-[10px] text-muted-foreground block">Sections</span>
                        <span className="font-mono font-bold text-foreground">{sub.totalClasses}</span>
                      </div>

                      <div className="bg-muted/40 px-3 py-1.5 rounded-md border border-border/50">
                        <span className="text-[10px] text-muted-foreground block">Enrolled</span>
                        <span className="font-mono font-bold text-foreground">
                          {sub.totalEnrolled > 0 ? sub.totalEnrolled : '—'}
                        </span>
                      </div>

                      <div className="bg-muted/40 px-3 py-1.5 rounded-md border border-border/50">
                        <span className="text-[10px] text-muted-foreground block">Avg Attd</span>
                        <span className="font-mono font-bold text-foreground">
                          {sub.averageAttendance !== null ? `${sub.averageAttendance}%` : '—'}
                        </span>
                      </div>
                    </div>

                    <div className="p-1 text-muted-foreground hover:text-foreground">
                      {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                    </div>
                  </div>
                </div>

                {/* Expanded Assigned Classes / Sections List */}
                {isExpanded && (
                  <div className="p-4 sm:p-5 bg-muted/15 border-t border-border/60 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-foreground uppercase tracking-wider">
                        Assigned Class Sections ({sub.classes.length})
                      </span>
                      <span className="text-[11px] text-muted-foreground">
                        Click section to view full class overview & student roster
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {sub.classes.map((cls) => (
                        <div
                          key={cls.id}
                          onClick={() => navigate(`/teacher/classes/${cls.id}`)}
                          className="p-3 bg-card rounded-md border border-border/70 hover:border-primary/40 hover:shadow-xs transition-all cursor-pointer flex items-center justify-between group"
                        >
                          <div className="space-y-1 text-xs">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-foreground font-mono group-hover:text-primary transition-colors">
                                Section: {cls.section}
                              </span>
                              <Badge variant="outline" className="text-[10px] capitalize py-0">
                                {cls.type}
                              </Badge>
                            </div>

                            <div className="text-[11px] text-muted-foreground flex items-center gap-3">
                              {cls.room && (
                                <span className="flex items-center gap-1 font-mono">
                                  <MapPin className="h-3 w-3" />
                                  {cls.room}
                                </span>
                              )}
                              {cls.schedule && (
                                <span className="flex items-center gap-1 font-mono">
                                  <Clock className="h-3 w-3" />
                                  {cls.schedule}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-3">
                            <div className="text-right text-xs">
                              <span className="text-[10px] text-muted-foreground block">Students</span>
                              <span className="font-mono font-bold text-foreground">
                                {cls.enrolledStudentsCount > 0 ? cls.enrolledStudentsCount : '—'}
                              </span>
                            </div>
                            <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:text-primary transition-colors" />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default FacultySubjects;
