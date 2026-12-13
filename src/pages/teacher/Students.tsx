import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { useMemo, useState, useEffect } from 'react';
import { apiGet, getErrorMessage } from '@/lib/api';

type Student = {
  id: string;
  name: string;
  email: string;
  roll: string;
  department: string;
  section: string;
  year: string;
};

export default function Students() {
  const [branch, setBranch] = useState<string>('ALL');
  const [query, setQuery] = useState('');
  const [students, setStudents] = useState<Student[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);

  const loadStudents = async (signal?: AbortSignal) => {
    setIsLoading(true);
    setApiError(null);
    try {
      const data = await apiGet<{
        users?: Array<{
          id: string;
          name: string;
          email: string;
          role: string;
          rollNumber?: string;
          department?: string;
          section?: string;
          year?: string;
        }>;
      }>('/users', { signal });
      const studentUsers: Student[] = (data.users || [])
        .filter((u) => u.role === 'student')
        .map((u) => ({
          id: u.id,
          name: u.name,
          email: u.email,
          roll: u.rollNumber || 'Not assigned yet',
          department: u.department || 'Unassigned',
          section: u.section || '',
          year: u.year || '',
        }));
      setStudents(studentUsers);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setApiError(getErrorMessage(err, 'Failed to load enrolled students.'));
    } finally {
      if (!signal?.aborted) setIsLoading(false);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    void loadStudents(controller.signal);
    return () => controller.abort();
  }, []);

  const departments = useMemo(() => {
    const unique = Array.from(new Set(students.map((s) => s.department).filter(Boolean)));
    return ['ALL', ...unique];
  }, [students]);

  const list = useMemo(() => {
    return students.filter((s) => {
      const matchesBranch = branch === 'ALL' || s.department === branch;
      if (!matchesBranch) return false;
      if (!query.trim()) return true;
      const q = query.toLowerCase();
      return (
        s.name.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        s.roll.toLowerCase().includes(q) ||
        s.section.toLowerCase().includes(q)
      );
    });
  }, [students, branch, query]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h1 className="text-2xl font-bold font-heading text-foreground">Students</h1>
        <div className="flex flex-wrap gap-2">
          <select
            aria-label="Filter by department"
            className="border border-border rounded px-3 py-2 bg-background text-sm text-foreground"
            value={branch}
            onChange={(e) => setBranch(e.target.value)}
          >
            {departments.map((b) => (
              <option key={b} value={b}>
                {b === 'ALL' ? 'All Departments' : b}
              </option>
            ))}
          </select>
          <Input
            placeholder="Search name, roll, or email"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full sm:w-64"
          />
        </div>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle className="text-base">
            {branch === 'ALL' ? 'All Departments' : branch} — {list.length} Enrolled{' '}
            {list.length === 1 ? 'Student' : 'Students'}
          </CardTitle>
          <Button variant="outline" size="sm" onClick={() => void loadStudents()} disabled={isLoading}>
            Refresh
          </Button>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="text-center py-8 text-sm text-muted-foreground">Loading enrolled students...</div>
          ) : apiError ? (
            <div className="text-center py-8 text-sm text-destructive space-y-2">
              <p>{apiError}</p>
              <Button variant="outline" size="sm" onClick={() => void loadStudents()}>
                Retry
              </Button>
            </div>
          ) : list.length === 0 ? (
            <div className="text-center py-8 text-sm text-muted-foreground">
              No enrolled students match your current filter.
            </div>
          ) : (
            <ul className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {list.map((s) => (
                <li
                  key={s.id}
                  className="border border-border rounded-lg px-3.5 py-2.5 text-sm flex items-center justify-between gap-2 bg-card"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-foreground block truncate">{s.name}</span>
                    <span className="text-xs text-muted-foreground block truncate font-mono">
                      Roll: {s.roll} {s.section ? `• ${s.section}` : ''}
                    </span>
                    <span className="text-[11px] text-muted-foreground block truncate">{s.email}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
