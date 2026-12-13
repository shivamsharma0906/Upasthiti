import { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Badge } from '@/components/ui/badge';
import { Users, Search, AlertCircle, RefreshCw } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { apiGet, getErrorMessage } from '@/lib/api';
import {
  AuthoritativeAttendanceLog,
  AuthoritativeSession,
  calculateAttendanceSummary,
} from '@/lib/attendanceStatus';

interface Student {
  id: string;
  rollNo: string;
  name: string;
  department: string;
  year: string;
  attendancePercentage: number | null;
}

export const StudentList = () => {
  const [students, setStudents] = useState<Student[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedDepartment, setSelectedDepartment] = useState('all');
  const [isLoading, setIsLoading] = useState(true);
  const [apiError, setApiError] = useState<string | null>(null);

  const fetchRealStudents = async (signal?: AbortSignal) => {
    setIsLoading(true);
    setApiError(null);
    try {
      const [usersData, sessData, attData] = await Promise.all([
        apiGet<{
          users?: Array<{
            id: string;
            name: string;
            role: string;
            rollNumber?: string;
            department?: string;
            year?: string;
          }>;
        }>('/users', { signal }),
        apiGet<{ sessions?: AuthoritativeSession[] }>('/sessions', { signal }),
        apiGet<{ attendance?: AuthoritativeAttendanceLog[] }>('/attendance', { signal }),
      ]);

      const sessions = sessData.sessions || [];
      const logs = attData.attendance || [];

      const studentList: Student[] = (usersData.users || [])
        .filter((u) => u.role === 'student')
        .map((u) => {
          const deptSessions = u.department
            ? sessions.filter((s) => !s.department || s.department === u.department)
            : sessions;
          const summary = calculateAttendanceSummary({
            sessions: deptSessions,
            logs,
            studentId: u.id,
          });
          return {
            id: u.id,
            rollNo: u.rollNumber || 'Not assigned yet',
            name: u.name,
            department: u.department || 'Unassigned',
            year: u.year || 'Not assigned yet',
            attendancePercentage: summary.total > 0 ? Math.round(summary.rate) : null,
          };
        });
      setStudents(studentList);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setApiError(getErrorMessage(err, 'Failed to fetch student directory.'));
    } finally {
      if (!signal?.aborted) setIsLoading(false);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    void fetchRealStudents(controller.signal);
    return () => controller.abort();
  }, []);

  const departments = ['all', ...Array.from(new Set(students.map((s) => s.department)))];

  const filteredStudents = students.filter((student) => {
    const matchesSearch =
      student.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      student.rollNo.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesDepartment =
      selectedDepartment === 'all' || student.department === selectedDepartment;
    return matchesSearch && matchesDepartment;
  });

  const groupedStudents = filteredStudents.reduce(
    (acc, student) => {
      if (!acc[student.department]) {
        acc[student.department] = [];
      }
      acc[student.department].push(student);
      return acc;
    },
    {} as Record<string, Student[]>
  );

  const getAttendanceColor = (percentage: number | null) => {
    if (percentage === null) return 'text-muted-foreground';
    if (percentage >= 75) return 'text-emerald-600 dark:text-emerald-400';
    if (percentage >= 65) return 'text-amber-600 dark:text-amber-400';
    return 'text-destructive';
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <Users className="w-6 h-6 text-primary" />
        <h2 className="text-2xl font-bold text-foreground">Student List</h2>
        <Badge variant="secondary" className="ml-2">
          {filteredStudents.length} {filteredStudents.length === 1 ? 'student' : 'students'}
        </Badge>
      </div>

      <div className="flex flex-col sm:flex-row gap-4">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-3 w-4 h-4 text-muted-foreground" />
          <Input
            placeholder="Search by name or roll number..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-10"
          />
        </div>
        <Select value={selectedDepartment} onValueChange={setSelectedDepartment}>
          <SelectTrigger className="w-full sm:w-56">
            <SelectValue placeholder="Filter by department" />
          </SelectTrigger>
          <SelectContent>
            {departments.map((dept) => (
              <SelectItem key={dept} value={dept}>
                {dept === 'all' ? 'All Departments' : dept}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {isLoading ? (
        <Card>
          <CardContent className="flex items-center justify-center py-12 gap-2 text-sm text-muted-foreground">
            <RefreshCw className="w-4 h-4 animate-spin" />
            <span>Loading students...</span>
          </CardContent>
        </Card>
      ) : apiError ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-10 gap-3 text-center">
            <AlertCircle className="w-8 h-8 text-destructive" />
            <p className="text-sm text-destructive">{apiError}</p>
            <Button size="sm" variant="outline" onClick={() => void fetchRealStudents()}>
              Retry
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-6">
          {Object.entries(groupedStudents).map(([department, departmentStudents]) => (
            <Card key={department}>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  {department}
                  <Badge variant="outline">{departmentStudents.length} students</Badge>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead>
                      <tr className="border-b">
                        <th className="text-left p-2 font-medium text-muted-foreground">Roll No</th>
                        <th className="text-left p-2 font-medium text-muted-foreground">Name</th>
                        <th className="text-left p-2 font-medium text-muted-foreground">Year</th>
                        <th className="text-left p-2 font-medium text-muted-foreground">Attendance %</th>
                      </tr>
                    </thead>
                    <tbody>
                      {departmentStudents.map((student) => (
                        <tr key={student.id} className="border-b hover:bg-muted/50">
                          <td className="p-2 font-mono text-sm">{student.rollNo}</td>
                          <td className="p-2 font-medium">{student.name}</td>
                          <td className="p-2 text-muted-foreground">{student.year}</td>
                          <td className="p-2">
                            {student.attendancePercentage === null ? (
                              <span className="text-xs text-muted-foreground font-mono">No sessions yet</span>
                            ) : (
                              <div className="flex items-center gap-3">
                                <div className="flex-1 max-w-24">
                                  <Progress value={student.attendancePercentage} className="h-2" />
                                </div>
                                <span className={`text-sm font-medium ${getAttendanceColor(student.attendancePercentage)}`}>
                                  {student.attendancePercentage}%
                                </span>
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {!isLoading && !apiError && filteredStudents.length === 0 && (
        <Card>
          <CardContent className="flex items-center justify-center py-12">
            <div className="text-center">
              <Users className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
              <h3 className="text-lg font-medium text-foreground mb-2">No Students Found</h3>
              <p className="text-muted-foreground">
                {searchTerm || selectedDepartment !== 'all'
                  ? 'Try adjusting your search or filter criteria.'
                  : 'No registered students in the system.'}
              </p>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
};
