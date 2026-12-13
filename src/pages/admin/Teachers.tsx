import { useState, useEffect, useCallback } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Users, Mail, BookOpen, RefreshCw, AlertCircle, UserPlus, Trash2 } from 'lucide-react';
import { toast } from '@/hooks/use-toast';
import { apiDelete, apiGet, apiPost, getErrorMessage } from '@/lib/api';

interface Teacher {
  id: string;
  name: string;
  email: string;
  department?: string;
  designation?: string;
  employeeId?: string;
}

export const Teachers = () => {
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('teacher123');
  const [department, setDepartment] = useState('Computer Science & Engineering');
  const [designation, setDesignation] = useState('Assistant Professor');

  const fetchTeachers = useCallback(async (signal?: AbortSignal) => {
    setIsLoading(true);
    setApiError(null);
    try {
      const data = await apiGet<{
        users?: Array<{
          id: string;
          name: string;
          email: string;
          role: string;
          department?: string;
          designation?: string;
          employeeId?: string;
        }>;
      }>('/users', { signal });
      const list: Teacher[] = (data.users || [])
        .filter((u) => u.role === 'teacher')
        .map((u) => ({
          id: u.id,
          name: u.name,
          email: u.email,
          department: u.department || 'General Faculty',
          designation: u.designation || 'Faculty Member',
          employeeId: u.employeeId,
        }));
      setTeachers(list);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setApiError(getErrorMessage(err, 'Failed to load faculty directory.'));
    } finally {
      if (!signal?.aborted) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void fetchTeachers(controller.signal);
    return () => controller.abort();
  }, [fetchTeachers]);

  const handleProvisionFaculty = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim() || !password.trim()) return;
    setIsSubmitting(true);
    try {
      const res = await apiPost<{ user: Teacher }>('/admin/users', {
        name: name.trim(),
        email: email.trim().toLowerCase(),
        password,
        role: 'teacher',
        department: department.trim(),
        designation: designation.trim(),
      });
      setTeachers((prev) => [...prev, res.user]);
      setName('');
      setEmail('');
      toast({
        title: 'Faculty Account Provisioned',
        description: `${res.user.name} added to the institutional directory.`,
      });
    } catch (err) {
      toast({
        title: 'Provisioning Failed',
        description: getErrorMessage(err, 'Could not provision faculty account.'),
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string, facultyName: string) => {
    try {
      await apiDelete(`/admin/users/${id}`);
      setTeachers((prev) => prev.filter((t) => t.id !== id));
      toast({
        title: 'Faculty Removed',
        description: `${facultyName} removed from directory.`,
      });
    } catch (err) {
      toast({
        title: 'Delete Failed',
        description: getErrorMessage(err, 'Could not remove faculty member.'),
        variant: 'destructive',
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold font-heading text-foreground tracking-tight">
            Faculty Directory & Provisioning
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Provision institutional faculty accounts and inspect active instructors.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void fetchTeachers()} disabled={isLoading}>
          <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${isLoading ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Users className="h-5 w-5 text-primary" /> Active Faculty Directory ({teachers.length})
            </CardTitle>
            <CardDescription>Official catalog of registered instructors</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {isLoading ? (
              <p className="text-xs text-muted-foreground text-center py-8">Loading faculty directory...</p>
            ) : apiError ? (
              <div className="text-center py-8 space-y-2">
                <AlertCircle className="h-6 w-6 text-destructive mx-auto" />
                <p className="text-xs text-destructive">{apiError}</p>
                <Button size="sm" variant="outline" onClick={() => void fetchTeachers()}>
                  Retry
                </Button>
              </div>
            ) : teachers.length === 0 ? (
              <p className="text-xs text-muted-foreground text-center py-8">No faculty accounts registered.</p>
            ) : (
              teachers.map((teacher) => (
                <div
                  key={teacher.id}
                  className="flex items-center justify-between p-4 border border-border rounded-xl gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="font-semibold text-foreground">{teacher.name}</h4>
                      {teacher.employeeId && (
                        <Badge variant="outline" className="text-[10px] font-mono">
                          {teacher.employeeId}
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground flex items-center gap-1 truncate">
                      <Mail className="h-3.5 w-3.5 shrink-0" /> {teacher.email}
                    </p>
                    <p className="text-xs text-muted-foreground flex items-center gap-1 truncate">
                      <BookOpen className="h-3.5 w-3.5 shrink-0" /> {teacher.department} • {teacher.designation}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Badge className="bg-emerald-600 text-white border-0 text-xs">Active</Badge>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => void handleDelete(teacher.id, teacher.name)}
                      className="text-destructive hover:bg-destructive/10"
                      aria-label={`Remove ${teacher.name}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <UserPlus className="h-5 w-5 text-primary" /> Provision Faculty
            </CardTitle>
            <CardDescription>Only administrators can register faculty accounts</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleProvisionFaculty} className="space-y-3.5">
              <div className="space-y-1">
                <label htmlFor="fac-name" className="text-xs font-semibold text-foreground">
                  Full Name
                </label>
                <Input
                  id="fac-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Dr. Rajesh Kumar"
                  required
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="fac-email" className="text-xs font-semibold text-foreground">
                  Institutional Email
                </label>
                <Input
                  id="fac-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="faculty@college.edu"
                  required
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="fac-dept" className="text-xs font-semibold text-foreground">
                  Department
                </label>
                <Input
                  id="fac-dept"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="fac-desig" className="text-xs font-semibold text-foreground">
                  Designation
                </label>
                <Input
                  id="fac-desig"
                  value={designation}
                  onChange={(e) => setDesignation(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="fac-pass" className="text-xs font-semibold text-foreground">
                  Initial Password
                </label>
                <Input
                  id="fac-pass"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  minLength={6}
                  required
                />
              </div>
              <Button type="submit" disabled={isSubmitting} className="w-full">
                {isSubmitting ? 'Provisioning...' : 'Add Faculty Account'}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};
