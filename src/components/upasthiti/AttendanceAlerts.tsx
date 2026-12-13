import { useState, useEffect, useCallback } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { AlertTriangle, Mail, Phone, AlertCircle, RefreshCw } from 'lucide-react';
import { apiGet, getErrorMessage } from '@/lib/api';
import {
  AuthoritativeAttendanceLog,
  AuthoritativeSession,
  calculateAttendanceSummary,
  INSTITUTIONAL_MIN_ATTENDANCE,
} from '@/lib/attendanceStatus';

interface AlertStudent {
  id: string;
  rollNo: string;
  name: string;
  department: string;
  year: string;
  attendancePercentage: number;
  attended: number;
  total: number;
  contactEmail: string;
  contactPhone: string;
}

export const AttendanceAlerts = () => {
  const [alertStudents, setAlertStudents] = useState<AlertStudent[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);

  const loadAlerts = useCallback(async (signal?: AbortSignal) => {
    setIsLoading(true);
    setApiError(null);
    try {
      const [usersData, sessData, attData] = await Promise.all([
        apiGet<{ users?: Array<{ id: string; name: string; role: string; rollNumber?: string; department?: string; year?: string; email: string; phone?: string }> }>('/users', { signal }),
        apiGet<{ sessions?: AuthoritativeSession[] }>('/sessions', { signal }),
        apiGet<{ attendance?: AuthoritativeAttendanceLog[] }>('/attendance', { signal }),
      ]);

      const sessions = sessData.sessions || [];
      const logs = attData.attendance || [];
      const students = (usersData.users || []).filter((u) => u.role === 'student');

      const flagged: AlertStudent[] = [];
      for (const s of students) {
        const relevantSessions = s.department
          ? sessions.filter((sess) => !sess.department || sess.department === s.department)
          : sessions;
        const summary = calculateAttendanceSummary({
          sessions: relevantSessions,
          logs,
          studentId: s.id,
        });
        if (summary.total > 0 && summary.rate < INSTITUTIONAL_MIN_ATTENDANCE) {
          flagged.push({
            id: s.id,
            rollNo: s.rollNumber || 'N/A',
            name: s.name,
            department: s.department || 'Unassigned',
            year: s.year || 'N/A',
            attendancePercentage: Math.round(summary.rate),
            attended: summary.attended,
            total: summary.total,
            contactEmail: s.email,
            contactPhone: s.phone || '',
          });
        }
      }

      flagged.sort((a, b) => a.attendancePercentage - b.attendancePercentage);
      setAlertStudents(flagged);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setApiError(getErrorMessage(err, 'Failed to load attendance alerts.'));
    } finally {
      if (!signal?.aborted) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadAlerts(controller.signal);
    return () => controller.abort();
  }, [loadAlerts]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <AlertTriangle className="w-6 h-6 text-destructive" />
          <h2 className="text-2xl font-bold text-foreground">Attendance Alerts</h2>
          <Badge variant="destructive" className="ml-2">
            {alertStudents.length} below {INSTITUTIONAL_MIN_ATTENDANCE}%
          </Badge>
        </div>
        <Button size="sm" variant="outline" onClick={() => void loadAlerts()} disabled={isLoading}>
          <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${isLoading ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      <div className="bg-destructive/10 border border-destructive/20 rounded-lg p-4">
        <div className="flex items-center gap-2 mb-1">
          <AlertTriangle className="w-5 h-5 text-destructive" />
          <h3 className="font-semibold text-destructive">Institutional Threshold Alert</h3>
        </div>
        <p className="text-sm text-muted-foreground">
          Students listed below are currently under the mandatory {INSTITUTIONAL_MIN_ATTENDANCE}% institutional attendance requirement based on finalized lecture sessions.
        </p>
      </div>

      {isLoading ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-muted-foreground">
            Evaluating student attendance records...
          </CardContent>
        </Card>
      ) : apiError ? (
        <Card>
          <CardContent className="py-10 text-center space-y-3">
            <AlertCircle className="w-8 h-8 text-destructive mx-auto" />
            <p className="text-sm text-destructive">{apiError}</p>
            <Button size="sm" variant="outline" onClick={() => void loadAlerts()}>
              Retry
            </Button>
          </CardContent>
        </Card>
      ) : alertStudents.length === 0 ? (
        <Card>
          <CardContent className="flex items-center justify-center py-12">
            <div className="text-center">
              <AlertTriangle className="w-12 h-12 text-emerald-500 mx-auto mb-4" />
              <h3 className="text-lg font-medium text-foreground mb-2">No Attendance Alerts</h3>
              <p className="text-muted-foreground">All tracked students meet the attendance threshold.</p>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {alertStudents.map((student) => (
            <Card key={student.id} className="border border-destructive/40">
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between">
                  <div>
                    <CardTitle className="text-lg">{student.name}</CardTitle>
                    <div className="space-y-1 mt-1 text-sm text-muted-foreground">
                      <div>
                        {student.department} • {student.year}
                      </div>
                      <div className="font-mono">Roll No: {student.rollNo}</div>
                    </div>
                  </div>
                  <Badge variant="destructive">
                    {student.attendancePercentage}% ({student.attended}/{student.total})
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                {student.contactEmail && (
                  <Button size="sm" variant="outline" asChild>
                    <a href={`mailto:${student.contactEmail}`}>
                      <Mail className="w-3.5 h-3.5 mr-1.5" />
                      {student.contactEmail}
                    </a>
                  </Button>
                )}
                {student.contactPhone && (
                  <Button size="sm" variant="outline" asChild>
                    <a href={`tel:${student.contactPhone}`}>
                      <Phone className="w-3.5 h-3.5 mr-1.5" />
                      {student.contactPhone}
                    </a>
                  </Button>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
};
