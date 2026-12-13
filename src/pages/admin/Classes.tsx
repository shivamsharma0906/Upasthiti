import { useState, useEffect, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  BookOpen,
  Plus,
  Calendar,
  Users,
  Trash2,
  RefreshCw,
  AlertCircle,
  Edit3,
  Search,
  MapPin,
  UserCheck,
} from 'lucide-react';
import { toast } from '@/hooks/use-toast';
import { apiDelete, apiGet, apiPost, apiPut, getErrorMessage } from '@/lib/api';

interface TeacherOption {
  id: string;
  name: string;
  email: string;
  department?: string;
  designation?: string;
}

interface ClassAssignmentItem {
  id: string;
  facultyId: string;
  facultyName?: string;
  facultyEmail?: string;
  subject: string;
  subjectCode: string;
  department: string;
  program: string;
  year: string;
  semester: string;
  section: string;
  academicSession: string;
  type: 'theory' | 'lab' | 'tutorial';
  room?: string;
  schedule?: string;
}

const DEPARTMENT_OPTIONS = [
  'Computer Science & Engineering',
  'Artificial Intelligence & Machine Learning',
  'Electronics & Communication Engineering',
  'Mechanical Engineering',
  'Civil Engineering',
  'Information Technology',
];

const PROGRAM_OPTIONS = [
  'B.Tech Computer Science & Engineering',
  'B.Tech AI & ML',
  'B.Tech Electronics & Communication Engineering',
  'B.Tech Information Technology',
  'B.Tech',
  'BCA',
  'MCA',
];

const YEAR_OPTIONS = ['1st Year', '2nd Year', '3rd Year', '4th Year'];

const SEMESTER_OPTIONS = [
  '1st Semester',
  '2nd Semester',
  '3rd Semester',
  '4th Semester',
  '5th Semester',
  '6th Semester',
  '7th Semester',
  '8th Semester',
];

const SESSION_OPTIONS = ['2024-2025', '2025-2026', '2026-2027'];

export const Classes = () => {
  const [classes, setClasses] = useState<ClassAssignmentItem[]>([]);
  const [teachers, setTeachers] = useState<TeacherOption[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [filterTeacherId, setFilterTeacherId] = useState('all');

  // Create Assignment Form
  const [facultyId, setFacultyId] = useState('');
  const [department, setDepartment] = useState('Computer Science & Engineering');
  const [program, setProgram] = useState('B.Tech Computer Science & Engineering');
  const [year, setYear] = useState('3rd Year');
  const [semester, setSemester] = useState('5th Semester');
  const [section, setSection] = useState('Section A');
  const [academicSession, setAcademicSession] = useState('2024-2025');
  const [subject, setSubject] = useState('');
  const [subjectCode, setSubjectCode] = useState('');
  const [classType, setClassType] = useState<'theory' | 'lab' | 'tutorial'>('theory');
  const [room, setRoom] = useState('Room 301');
  const [schedule, setSchedule] = useState('');

  // Edit / Reassign Modal
  const [editingItem, setEditingItem] = useState<ClassAssignmentItem | null>(null);
  const [editFacultyId, setEditFacultyId] = useState('');
  const [editDepartment, setEditDepartment] = useState('');
  const [editProgram, setEditProgram] = useState('');
  const [editYear, setEditYear] = useState('');
  const [editSemester, setEditSemester] = useState('');
  const [editSection, setEditSection] = useState('');
  const [editAcademicSession, setEditAcademicSession] = useState('');
  const [editSubject, setEditSubject] = useState('');
  const [editSubjectCode, setEditSubjectCode] = useState('');
  const [editType, setEditType] = useState<'theory' | 'lab' | 'tutorial'>('theory');
  const [editRoom, setEditRoom] = useState('');
  const [editSchedule, setEditSchedule] = useState('');
  const [isUpdating, setIsUpdating] = useState(false);

  const fetchData = useCallback(async (signal?: AbortSignal) => {
    setIsLoading(true);
    setApiError(null);
    try {
      const [classesRes, usersRes] = await Promise.all([
        apiGet<{ classes?: ClassAssignmentItem[] }>('/classes', { signal }),
        apiGet<{ users?: Array<TeacherOption & { role: string }> }>('/users', { signal }),
      ]);

      const teacherList = (usersRes.users || [])
        .filter((u) => u.role === 'teacher')
        .map((u) => ({
          id: u.id,
          name: u.name,
          email: u.email,
          department: u.department,
          designation: u.designation,
        }));

      setClasses(classesRes.classes || []);
      setTeachers(teacherList);
      setFacultyId((prev) => {
        if (prev && teacherList.some((t) => t.id === prev)) return prev;
        return teacherList[0]?.id || '';
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setApiError(getErrorMessage(err, 'Failed to load faculty assignments and teachers.'));
    } finally {
      if (!signal?.aborted) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void fetchData(controller.signal);
    return () => controller.abort();
  }, [fetchData]);

  const handleAssignClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!facultyId.trim()) {
      toast({
        title: 'Teacher Required',
        description: 'Please select a registered faculty member to assign.',
        variant: 'destructive',
      });
      return;
    }

    if (!subject.trim() || !subjectCode.trim() || !department.trim() || !program.trim() || !section.trim()) {
      toast({
        title: 'Missing Fields',
        description: 'Please fill in subject name, code, department, program, and section.',
        variant: 'destructive',
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await apiPost<{ class: ClassAssignmentItem }>('/classes', {
        facultyId: facultyId.trim(),
        department: department.trim(),
        program: program.trim(),
        year: year.trim(),
        semester: semester.trim(),
        section: section.trim(),
        academicSession: academicSession.trim(),
        subject: subject.trim(),
        subjectCode: subjectCode.trim().toUpperCase(),
        type: classType,
        room: room.trim() || 'Room 101',
        schedule: schedule.trim() || undefined,
      });

      setClasses((prev) => [...prev, res.class]);
      setSubject('');
      setSubjectCode('');
      setSchedule('');

      const teacherName = teachers.find((t) => t.id === facultyId)?.name || res.class.facultyName || 'Faculty';
      toast({
        title: 'Faculty Assignment Created',
        description: `Assigned "${res.class.subject}" (${res.class.section}) to ${teacherName}.`,
      });
    } catch (err) {
      toast({
        title: 'Assignment Failed',
        description: getErrorMessage(err, 'Could not create faculty assignment.'),
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const openEditModal = (cls: ClassAssignmentItem) => {
    setEditingItem(cls);
    setEditFacultyId(cls.facultyId);
    setEditDepartment(cls.department);
    setEditProgram(cls.program);
    setEditYear(cls.year || '3rd Year');
    setEditSemester(cls.semester);
    setEditSection(cls.section);
    setEditAcademicSession(cls.academicSession || '2024-2025');
    setEditSubject(cls.subject);
    setEditSubjectCode(cls.subjectCode);
    setEditType(cls.type || 'theory');
    setEditRoom(cls.room || 'Room 101');
    setEditSchedule(cls.schedule || '');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    if (!editFacultyId.trim() || !editSubject.trim() || !editSubjectCode.trim()) {
      toast({
        title: 'Validation Error',
        description: 'Teacher, subject name, and subject code are required.',
        variant: 'destructive',
      });
      return;
    }

    setIsUpdating(true);
    try {
      const res = await apiPut<{ class: ClassAssignmentItem }>(`/classes/${editingItem.id}`, {
        facultyId: editFacultyId.trim(),
        department: editDepartment.trim(),
        program: editProgram.trim(),
        year: editYear.trim(),
        semester: editSemester.trim(),
        section: editSection.trim(),
        academicSession: editAcademicSession.trim(),
        subject: editSubject.trim(),
        subjectCode: editSubjectCode.trim().toUpperCase(),
        type: editType,
        room: editRoom.trim() || 'Room 101',
        schedule: editSchedule.trim() || undefined,
      });

      setClasses((prev) => prev.map((c) => (c.id === editingItem.id ? res.class : c)));
      setEditingItem(null);
      toast({
        title: 'Assignment Updated',
        description: `Updated "${res.class.subject}" (${res.class.section}) for ${res.class.facultyName || 'teacher'}.`,
      });
    } catch (err) {
      toast({
        title: 'Update Failed',
        description: getErrorMessage(err, 'Could not update faculty assignment.'),
        variant: 'destructive',
      });
    } finally {
      setIsUpdating(false);
    }
  };

  const handleDelete = async (id: string, name: string) => {
    try {
      await apiDelete(`/classes/${id}`);
      setClasses((prev) => prev.filter((c) => c.id !== id));
      toast({
        title: 'Assignment Removed',
        description: `Removed "${name}" from faculty assignments.`,
      });
    } catch (err) {
      toast({
        title: 'Delete Failed',
        description: getErrorMessage(err, 'Could not delete faculty assignment.'),
        variant: 'destructive',
      });
    }
  };

  const filteredClasses = useMemo(() => {
    return classes.filter((cls) => {
      if (filterTeacherId !== 'all' && cls.facultyId !== filterTeacherId) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        return (
          cls.subject.toLowerCase().includes(q) ||
          cls.subjectCode.toLowerCase().includes(q) ||
          cls.department.toLowerCase().includes(q) ||
          cls.section.toLowerCase().includes(q) ||
          (cls.facultyName || '').toLowerCase().includes(q) ||
          (cls.facultyEmail || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [classes, filterTeacherId, searchQuery]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold font-heading text-foreground tracking-tight">
            Faculty Assignments &amp; Course Offerings
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Assign teachers to departments, programs, semesters, sections, and subjects so they can conduct sessions.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void fetchData()} disabled={isLoading}>
          <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${isLoading ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      {/* Filter Bar */}
      <div className="bg-card border border-border rounded-xl p-3.5 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter by teacher, subject, code, department, or section..."
            className="pl-8 h-9 text-xs"
          />
        </div>
        <div className="flex items-center gap-2 min-w-[220px]">
          <Label htmlFor="filter-teacher" className="text-xs font-medium text-muted-foreground shrink-0">
            Teacher:
          </Label>
          <Select value={filterTeacherId} onValueChange={setFilterTeacherId}>
            <SelectTrigger id="filter-teacher" className="h-9 text-xs">
              <SelectValue placeholder="All Faculty" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all" className="text-xs">All Faculty ({classes.length})</SelectItem>
              {teachers.map((t) => (
                <SelectItem key={t.id} value={t.id} className="text-xs">
                  {t.name} ({t.email})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-4">
          {isLoading ? (
            <Card>
              <CardContent className="py-10 text-center text-xs text-muted-foreground">
                Loading faculty assignments...
              </CardContent>
            </Card>
          ) : apiError ? (
            <Card>
              <CardContent className="py-10 text-center space-y-2">
                <AlertCircle className="h-7 w-7 text-destructive mx-auto" />
                <p className="text-xs text-destructive">{apiError}</p>
                <Button size="sm" variant="outline" onClick={() => void fetchData()}>
                  Retry
                </Button>
              </CardContent>
            </Card>
          ) : filteredClasses.length === 0 ? (
            <Card>
              <CardContent className="py-10 text-center text-xs text-muted-foreground">
                No matching faculty assignments found. Use the assignment panel to assign a teacher.
              </CardContent>
            </Card>
          ) : (
            filteredClasses.map((cls) => {
              const matchedTeacher = teachers.find((t) => t.id === cls.facultyId);
              const isValidTeacher = Boolean(matchedTeacher);
              return (
                <Card key={cls.id} className="hover:shadow-sm transition-shadow">
                  <CardContent className="p-5 flex items-start sm:items-center justify-between flex-col sm:flex-row gap-4">
                    <div className="space-y-2 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-bold text-base text-foreground">{cls.subject}</h3>
                        <Badge variant="secondary" className="text-xs font-mono">
                          {cls.subjectCode}
                        </Badge>
                        <Badge variant="outline" className="text-xs capitalize">
                          {cls.type}
                        </Badge>
                        <Badge variant="outline" className="text-xs">
                          {cls.department}
                        </Badge>
                      </div>
                      <div className="space-y-1 text-xs text-muted-foreground font-medium">
                        <p className="flex flex-wrap items-center gap-1.5 text-foreground/90">
                          <UserCheck className="h-3.5 w-3.5 text-primary shrink-0" />
                          <span>Assigned Teacher:</span>
                          <span className="font-semibold">
                            {matchedTeacher ? `${matchedTeacher.name} (${matchedTeacher.email})` : cls.facultyName || cls.facultyId}
                          </span>
                          {!isValidTeacher && (
                            <Badge variant="destructive" className="text-[10px]">
                              Unlinked ID — Reassign Recommended
                            </Badge>
                          )}
                        </p>
                        <p className="flex flex-wrap items-center gap-1.5">
                          <Users className="h-3.5 w-3.5 shrink-0" />
                          <span>
                            {cls.program} • {cls.year} • {cls.semester} • Section {cls.section} • Session {cls.academicSession}
                          </span>
                        </p>
                        <p className="flex flex-wrap items-center gap-1.5">
                          <MapPin className="h-3.5 w-3.5 shrink-0" />
                          <span>{cls.room || 'Room 101'}</span>
                          {cls.schedule && (
                            <>
                              <span>•</span>
                              <Calendar className="h-3.5 w-3.5 shrink-0" />
                              <span>{cls.schedule}</span>
                            </>
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 self-end sm:self-center shrink-0">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => openEditModal(cls)}
                        className="h-8 px-2.5 text-xs gap-1"
                        aria-label={`Edit assignment ${cls.subject}`}
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        <span>Edit / Reassign</span>
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => void handleDelete(cls.id, cls.subject)}
                        className="text-destructive hover:bg-destructive/10 h-8 w-8"
                        aria-label={`Delete ${cls.subject}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })
          )}
        </div>

        <div>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <BookOpen className="h-5 w-5 text-primary" /> Assign Teacher to Class
              </CardTitle>
              <CardDescription>
                Map a registered faculty account to an institutional subject &amp; section
              </CardDescription>
            </CardHeader>
            <CardContent>
              {teachers.length === 0 && !isLoading ? (
                <div className="p-4 border border-dashed border-border rounded-lg text-center space-y-2 text-xs text-muted-foreground">
                  <p>No faculty accounts found in directory.</p>
                  <Button asChild size="sm" variant="outline" className="text-xs">
                    <Link to="/admin/teachers">Add Faculty in Teachers Directory</Link>
                  </Button>
                </div>
              ) : (
                <form onSubmit={handleAssignClass} className="space-y-3">
                  <div className="space-y-1">
                    <Label htmlFor="assign-teacher" className="text-xs font-semibold text-foreground">
                      Teacher *
                    </Label>
                    <Select value={facultyId} onValueChange={setFacultyId}>
                      <SelectTrigger id="assign-teacher" className="h-9 text-xs">
                        <SelectValue placeholder="Select faculty member" />
                      </SelectTrigger>
                      <SelectContent>
                        {teachers.map((t) => (
                          <SelectItem key={t.id} value={t.id} className="text-xs">
                            {t.name} — {t.email}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="assign-dept" className="text-xs font-semibold text-foreground">
                      Department *
                    </Label>
                    <Input
                      id="assign-dept"
                      list="dept-options"
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      required
                      className="h-9 text-xs"
                    />
                    <datalist id="dept-options">
                      {DEPARTMENT_OPTIONS.map((d) => (
                        <option key={d} value={d} />
                      ))}
                    </datalist>
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="assign-prog" className="text-xs font-semibold text-foreground">
                      Program *
                    </Label>
                    <Input
                      id="assign-prog"
                      list="program-options"
                      value={program}
                      onChange={(e) => setProgram(e.target.value)}
                      required
                      className="h-9 text-xs"
                    />
                    <datalist id="program-options">
                      {PROGRAM_OPTIONS.map((p) => (
                        <option key={p} value={p} />
                      ))}
                    </datalist>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label htmlFor="assign-year" className="text-xs font-semibold text-foreground">
                        Academic Year *
                      </Label>
                      <Select value={year} onValueChange={setYear}>
                        <SelectTrigger id="assign-year" className="h-9 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {YEAR_OPTIONS.map((y) => (
                            <SelectItem key={y} value={y} className="text-xs">
                              {y}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="assign-sem" className="text-xs font-semibold text-foreground">
                        Semester *
                      </Label>
                      <Select value={semester} onValueChange={setSemester}>
                        <SelectTrigger id="assign-sem" className="h-9 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {SEMESTER_OPTIONS.map((sem) => (
                            <SelectItem key={sem} value={sem} className="text-xs">
                              {sem}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label htmlFor="assign-sec" className="text-xs font-semibold text-foreground">
                        Section *
                      </Label>
                      <Input
                        id="assign-sec"
                        placeholder="e.g. Section A"
                        value={section}
                        onChange={(e) => setSection(e.target.value)}
                        required
                        className="h-9 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="assign-session" className="text-xs font-semibold text-foreground">
                        Academic Session *
                      </Label>
                      <Select value={academicSession} onValueChange={setAcademicSession}>
                        <SelectTrigger id="assign-session" className="h-9 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {SESSION_OPTIONS.map((sess) => (
                            <SelectItem key={sess} value={sess} className="text-xs">
                              {sess}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label htmlFor="assign-subject" className="text-xs font-semibold text-foreground">
                        Subject Name *
                      </Label>
                      <Input
                        id="assign-subject"
                        placeholder="e.g. Data Structures"
                        value={subject}
                        onChange={(e) => setSubject(e.target.value)}
                        required
                        className="h-9 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="assign-code" className="text-xs font-semibold text-foreground">
                        Subject Code *
                      </Label>
                      <Input
                        id="assign-code"
                        placeholder="e.g. CS302"
                        value={subjectCode}
                        onChange={(e) => setSubjectCode(e.target.value)}
                        required
                        className="h-9 text-xs font-mono"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label htmlFor="assign-type" className="text-xs font-semibold text-foreground">
                        Class Type
                      </Label>
                      <Select
                        value={classType}
                        onValueChange={(v) => setClassType(v as 'theory' | 'lab' | 'tutorial')}
                      >
                        <SelectTrigger id="assign-type" className="h-9 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="theory" className="text-xs">Theory</SelectItem>
                          <SelectItem value="lab" className="text-xs">Lab</SelectItem>
                          <SelectItem value="tutorial" className="text-xs">Tutorial</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="assign-room" className="text-xs font-semibold text-foreground">
                        Room
                      </Label>
                      <Input
                        id="assign-room"
                        placeholder="Room 301"
                        value={room}
                        onChange={(e) => setRoom(e.target.value)}
                        className="h-9 text-xs"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="assign-sched" className="text-xs font-semibold text-foreground">
                      Schedule Note (Optional)
                    </Label>
                    <Input
                      id="assign-sched"
                      placeholder="e.g. Mon, Wed 09:00 - 10:30"
                      value={schedule}
                      onChange={(e) => setSchedule(e.target.value)}
                      className="h-9 text-xs"
                    />
                  </div>

                  <Button type="submit" disabled={isSubmitting} className="w-full mt-2 gap-2">
                    <Plus className="h-4 w-4" />
                    {isSubmitting ? 'Assigning...' : 'Assign Faculty to Class'}
                  </Button>
                </form>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Edit / Reassign Modal */}
      <Dialog open={Boolean(editingItem)} onOpenChange={(open) => !open && setEditingItem(null)}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Edit / Reassign Faculty Class</DialogTitle>
            <DialogDescription className="text-xs">
              Update the assigned teacher, academic group, or subject details for this course assignment.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveEdit} className="space-y-3 py-2 text-xs">
            <div className="space-y-1">
              <Label htmlFor="edit-teacher" className="text-xs font-semibold">
                Assigned Teacher *
              </Label>
              <Select value={editFacultyId} onValueChange={setEditFacultyId}>
                <SelectTrigger id="edit-teacher" className="h-9 text-xs">
                  <SelectValue placeholder="Select faculty member" />
                </SelectTrigger>
                <SelectContent>
                  {teachers.map((t) => (
                    <SelectItem key={t.id} value={t.id} className="text-xs">
                      {t.name} — {t.email}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label htmlFor="edit-dept" className="text-xs font-semibold">
                  Department *
                </Label>
                <Input
                  id="edit-dept"
                  value={editDepartment}
                  onChange={(e) => setEditDepartment(e.target.value)}
                  required
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-prog" className="text-xs font-semibold">
                  Program *
                </Label>
                <Input
                  id="edit-prog"
                  value={editProgram}
                  onChange={(e) => setEditProgram(e.target.value)}
                  required
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label htmlFor="edit-year" className="text-xs font-semibold">
                  Academic Year
                </Label>
                <Select value={editYear} onValueChange={setEditYear}>
                  <SelectTrigger id="edit-year" className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {YEAR_OPTIONS.map((y) => (
                      <SelectItem key={y} value={y} className="text-xs">
                        {y}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-sem" className="text-xs font-semibold">
                  Semester
                </Label>
                <Select value={editSemester} onValueChange={setEditSemester}>
                  <SelectTrigger id="edit-sem" className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SEMESTER_OPTIONS.map((sem) => (
                      <SelectItem key={sem} value={sem} className="text-xs">
                        {sem}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label htmlFor="edit-sec" className="text-xs font-semibold">
                  Section *
                </Label>
                <Input
                  id="edit-sec"
                  value={editSection}
                  onChange={(e) => setEditSection(e.target.value)}
                  required
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-session" className="text-xs font-semibold">
                  Academic Session
                </Label>
                <Select value={editAcademicSession} onValueChange={setEditAcademicSession}>
                  <SelectTrigger id="edit-session" className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SESSION_OPTIONS.map((sess) => (
                      <SelectItem key={sess} value={sess} className="text-xs">
                        {sess}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label htmlFor="edit-subject" className="text-xs font-semibold">
                  Subject *
                </Label>
                <Input
                  id="edit-subject"
                  value={editSubject}
                  onChange={(e) => setEditSubject(e.target.value)}
                  required
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-code" className="text-xs font-semibold">
                  Subject Code *
                </Label>
                <Input
                  id="edit-code"
                  value={editSubjectCode}
                  onChange={(e) => setEditSubjectCode(e.target.value)}
                  required
                  className="h-9 text-xs font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <Label htmlFor="edit-type" className="text-xs font-semibold">
                  Type
                </Label>
                <Select
                  value={editType}
                  onValueChange={(v) => setEditType(v as 'theory' | 'lab' | 'tutorial')}
                >
                  <SelectTrigger id="edit-type" className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="theory" className="text-xs">Theory</SelectItem>
                    <SelectItem value="lab" className="text-xs">Lab</SelectItem>
                    <SelectItem value="tutorial" className="text-xs">Tutorial</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-room" className="text-xs font-semibold">
                  Room
                </Label>
                <Input
                  id="edit-room"
                  value={editRoom}
                  onChange={(e) => setEditRoom(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="edit-sched" className="text-xs font-semibold">
                  Schedule
                </Label>
                <Input
                  id="edit-sched"
                  value={editSchedule}
                  onChange={(e) => setEditSchedule(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setEditingItem(null)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={isUpdating}>
                {isUpdating ? 'Saving...' : 'Save Changes'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
};
