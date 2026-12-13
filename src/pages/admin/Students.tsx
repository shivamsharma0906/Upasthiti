import { useState, useEffect, useCallback } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  GraduationCap,
  Search,
  UserPlus,
  Trash2,
  Mail,
  BookOpen,
  Plus,
  RefreshCw,
  AlertCircle,
} from 'lucide-react';
import { toast } from '@/hooks/use-toast';
import { apiDelete, apiGet, apiPost, getErrorMessage } from '@/lib/api';

interface Student {
  id: string;
  name: string;
  email: string;
  department: string;
  program: string;
  section: string;
  rollNumber: string;
}

export const Students = () => {
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [totalStudents, setTotalStudents] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [students, setStudents] = useState<Student[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('student123');
  const [newDepartment, setNewDepartment] = useState('Computer Science and Engineering');
  const [newRollNumber, setNewRollNumber] = useState('');

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 250);
    return () => clearTimeout(t);
  }, [search]);

  const fetchUsers = useCallback(async (signal?: AbortSignal) => {
    setIsLoading(true);
    setApiError(null);
    try {
      const qs = new URLSearchParams({
        role: 'student',
        page: String(page),
        limit: '25',
      });
      if (debouncedSearch.trim()) qs.set('search', debouncedSearch.trim());

      const data = await apiGet<{
        users?: Array<{
          id: string;
          name: string;
          email: string;
          role: string;
          department?: string;
          program?: string;
          section?: string;
          rollNumber?: string;
        }>;
        total?: number;
        pagination?: { total?: number; totalPages?: number };
      }>(`/users?${qs.toString()}`, { signal });
      const studentList: Student[] = (data.users || [])
        .filter((u) => u.role === 'student')
        .map((u) => ({
          id: u.id,
          name: u.name,
          email: u.email,
          department: u.department || 'Not assigned yet',
          program: u.program || '',
          section: u.section || '',
          rollNumber: u.rollNumber || 'Not assigned yet',
        }));
      setStudents(studentList);
      const count = data.pagination?.total ?? data.total ?? studentList.length;
      setTotalStudents(count);
      setTotalPages(data.pagination?.totalPages ?? Math.max(1, Math.ceil(count / 25)));
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setApiError(getErrorMessage(err, 'Failed to load student records.'));
    } finally {
      if (!signal?.aborted) setIsLoading(false);
    }
  }, [page, debouncedSearch]);

  useEffect(() => {
    const controller = new AbortController();
    void fetchUsers(controller.signal);
    return () => controller.abort();
  }, [fetchUsers]);

  const handleAddStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newEmail.trim() || !newPassword.trim()) {
      toast({
        title: 'Validation Error',
        description: 'Please enter student name, email, and initial password.',
        variant: 'destructive',
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await apiPost<{
        user: {
          id: string;
          name: string;
          email: string;
          department?: string;
          program?: string;
          section?: string;
          rollNumber?: string;
        };
      }>('/admin/users', {
        name: newName.trim(),
        email: newEmail.trim().toLowerCase(),
        password: newPassword,
        role: 'student',
        department: newDepartment.trim(),
        rollNumber: newRollNumber.trim() || undefined,
      });

      setStudents((prev) => [
        ...prev,
        {
          id: res.user.id,
          name: res.user.name,
          email: res.user.email,
          department: res.user.department || 'Not assigned yet',
          program: res.user.program || '',
          section: res.user.section || '',
          rollNumber: res.user.rollNumber || 'Not assigned yet',
        },
      ]);
      setNewName('');
      setNewEmail('');
      setNewRollNumber('');
      toast({
        title: 'Student Provisioned',
        description: `Successfully created institutional account for ${res.user.name}.`,
      });
    } catch (err) {
      toast({
        title: 'Provisioning Failed',
        description: getErrorMessage(err, 'Could not create student record.'),
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string, name: string) => {
    try {
      await apiDelete(`/admin/users/${id}`);
      setStudents((prev) => prev.filter((s) => s.id !== id));
      toast({
        title: 'Student Removed',
        description: `Successfully deleted ${name} from institutional records.`,
      });
    } catch (err) {
      toast({
        title: 'Removal Failed',
        description: getErrorMessage(err, 'Could not delete student account.'),
        variant: 'destructive',
      });
    }
  };

  const filteredStudents = students;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold font-heading text-foreground tracking-tight">
            Student Enrollment & Directory
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Administer institutional student registrations, academic allocations, and roll assignments.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void fetchUsers()} disabled={isLoading}>
          <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${isLoading ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-4">
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search students by name, email, roll number, or department..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>

          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <CardTitle className="text-base">
                  Registered Students ({totalStudents || filteredStudents.length})
                </CardTitle>
                {totalPages > 1 && (
                  <div className="flex items-center gap-2 text-xs">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 px-2.5 text-xs"
                      disabled={page <= 1 || isLoading}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      Prev
                    </Button>
                    <span className="font-mono text-muted-foreground">
                      Page {page} / {totalPages}
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 px-2.5 text-xs"
                      disabled={page >= totalPages || isLoading}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    >
                      Next
                    </Button>
                  </div>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {isLoading ? (
                <p className="text-xs text-muted-foreground py-6 text-center">Loading student directory...</p>
              ) : apiError ? (
                <div className="text-center py-6 space-y-2">
                  <AlertCircle className="h-6 w-6 text-destructive mx-auto" />
                  <p className="text-xs text-destructive">{apiError}</p>
                  <Button size="sm" variant="outline" onClick={() => void fetchUsers()}>
                    Retry
                  </Button>
                </div>
              ) : filteredStudents.length === 0 ? (
                <div className="text-center py-8 text-xs text-muted-foreground">
                  <GraduationCap className="h-8 w-8 mx-auto mb-2 opacity-40" />
                  No students match your search query.
                </div>
              ) : (
                filteredStudents.map((student) => (
                  <div
                    key={student.id}
                    className="flex items-center justify-between p-3.5 border border-border rounded-lg gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-sm text-foreground">{student.name}</span>
                        <Badge variant="outline" className="text-[10px] font-mono">
                          {student.rollNumber}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground flex items-center gap-1.5 truncate">
                        <Mail className="h-3 w-3 shrink-0" />
                        {student.email}
                      </p>
                      <p className="text-xs text-muted-foreground flex items-center gap-1.5 truncate">
                        <BookOpen className="h-3 w-3 shrink-0" />
                        {student.department}
                        {student.section ? ` • ${student.section}` : ''}
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => void handleDelete(student.id, student.name)}
                      className="text-destructive hover:bg-destructive/10 shrink-0"
                      aria-label={`Delete ${student.name}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>

        <div>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <UserPlus className="h-5 w-5 text-primary" />
                Provision Student
              </CardTitle>
              <CardDescription>Create a persistent student record</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleAddStudent} className="space-y-3.5">
                <div className="space-y-1">
                  <label htmlFor="admin-stu-name" className="text-xs font-semibold text-foreground">
                    Full Name
                  </label>
                  <Input
                    id="admin-stu-name"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="e.g. Ananya Roy"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="admin-stu-email" className="text-xs font-semibold text-foreground">
                    Institutional Email
                  </label>
                  <Input
                    id="admin-stu-email"
                    type="email"
                    value={newEmail}
                    onChange={(e) => setNewEmail(e.target.value)}
                    placeholder="student@college.edu"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="admin-stu-roll" className="text-xs font-semibold text-foreground">
                    Roll Number
                  </label>
                  <Input
                    id="admin-stu-roll"
                    value={newRollNumber}
                    onChange={(e) => setNewRollNumber(e.target.value)}
                    placeholder="e.g. 13030824099"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="admin-stu-dept" className="text-xs font-semibold text-foreground">
                    Department
                  </label>
                  <Input
                    id="admin-stu-dept"
                    value={newDepartment}
                    onChange={(e) => setNewDepartment(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="admin-stu-pass" className="text-xs font-semibold text-foreground">
                    Initial Password
                  </label>
                  <Input
                    id="admin-stu-pass"
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    minLength={6}
                    required
                  />
                </div>
                <Button type="submit" disabled={isSubmitting} className="w-full gap-1.5">
                  <Plus className="h-4 w-4" />
                  {isSubmitting ? 'Creating...' : 'Create Student'}
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
};
