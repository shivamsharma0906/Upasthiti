import React, { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { toast } from '@/hooks/use-toast';
import { apiGet, apiPost, getErrorMessage } from '@/lib/api';

interface SessionOption {
  id: string;
  subject: string;
  section?: string;
  startDate: string;
  startTime: string;
  status?: string;
}

export default function ManualEntry() {
  const [sessions, setSessions] = useState<SessionOption[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [status, setStatus] = useState<'present' | 'absent'>('present');
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    apiGet<{ sessions?: SessionOption[] }>('/sessions', { signal: controller.signal })
      .then((data) => {
        const list = data.sessions || [];
        setSessions(list);
        if (list.length > 0) setSelectedSessionId(list[0].id);
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        toast({
          title: 'Failed to Load Sessions',
          description: getErrorMessage(err, 'Unable to load lecture sessions.'),
          variant: 'destructive',
        });
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });

    return () => controller.abort();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSessionId || !identifier.trim()) return;

    setIsSubmitting(true);
    try {
      const q = identifier.trim();
      const body = q.includes('@')
        ? { email: q, status }
        : { rollNumber: q, status };

      const res = await apiPost<{ student?: { name: string }; removed?: boolean }>(
        `/sessions/${selectedSessionId}/manual-attendance`,
        body
      );

      toast({
        title: res.removed ? 'Attendance Removed' : 'Attendance Recorded',
        description: res.removed
          ? `Student (${q}) marked absent for this session.`
          : `Marked ${res.student?.name || q} as present.`,
      });
      setIdentifier('');
    } catch (err) {
      toast({
        title: 'Manual Entry Failed',
        description: getErrorMessage(err, 'Could not update attendance.'),
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-xl mx-auto p-4 sm:p-6">
      <Card>
        <CardHeader>
          <CardTitle>Manual Attendance Entry</CardTitle>
          <CardDescription>
            Record or update attendance for a verified student in an active or recent lecture session.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="manual-session">Lecture Session</Label>
              <select
                id="manual-session"
                className="w-full h-10 px-3 rounded-md border border-border bg-background text-sm text-foreground"
                value={selectedSessionId}
                onChange={(e) => setSelectedSessionId(e.target.value)}
                disabled={isLoading || sessions.length === 0}
                required
              >
                {sessions.length === 0 ? (
                  <option value="">No sessions available</option>
                ) : (
                  sessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.subject} ({s.startDate} {s.startTime})
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="manual-student-id">Student Roll Number or Institutional Email</Label>
              <Input
                id="manual-student-id"
                type="text"
                placeholder="e.g. AIT-2024-AIML-001 or aarav.mukherjee24@students.ait.example"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="manual-status">Status</Label>
              <select
                id="manual-status"
                className="w-full h-10 px-3 rounded-md border border-border bg-background text-sm text-foreground"
                value={status}
                onChange={(e) => setStatus(e.target.value as 'present' | 'absent')}
              >
                <option value="present">Present</option>
                <option value="absent">Absent (Remove check-in)</option>
              </select>
            </div>

            <Button type="submit" disabled={isSubmitting || !selectedSessionId} className="w-full">
              {isSubmitting ? 'Saving...' : 'Submit Attendance'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
