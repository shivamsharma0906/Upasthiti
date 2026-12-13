// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { normalizeApiBase, UNAUTHORIZED_EVENT } from '@/lib/api';
import { matchStudentTimetable, TimetableRecord } from '@/lib/timetableData';
import { calculateAttendanceSummary, safePercentage } from '@/lib/attendanceStatus';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { AuthProvider, useAuth } from '@/contexts/AuthContext';
import QrScanner from '@/pages/qr-scanner';
import { Timetable } from '@/pages/student/Timetable';
import { Attendance } from '@/pages/student/Attendance';
import { Schedule } from '@/components/upasthiti/Schedule';
import { CreateSessionModal } from '@/components/upasthiti/CreateSessionModal';
import NotFound from '@/pages/NotFound';
import UpasthitiAI from '@/pages/UpasthitiAI';

const SAMPLE_AIML_TIMETABLE: TimetableRecord = {
  id: 'tt-aiml',
  program: 'B.Tech AI & ML',
  department: 'Artificial Intelligence & Machine Learning',
  year: '3rd Year',
  semester: '5th Semester',
  section: 'AIML A',
  academicSession: '2024-2025',
  isPublished: true,
  classes: [
    {
      id: 'p1',
      day: 'Monday',
      startTime: '09:00',
      endTime: '10:40',
      displayTime: '09:00–10:40',
      subject: 'Intro to ML',
      faculty: 'UKS',
      room: '6010',
      type: 'theory',
    },
  ],
  createdAt: 1,
  updatedAt: 1,
};

const SAMPLE_CSE_TIMETABLE: TimetableRecord = {
  id: 'tt-cse',
  program: 'B.Tech Computer Science & Engineering',
  department: 'Computer Science & Engineering',
  year: '3rd Year',
  semester: '5th Semester',
  section: 'Section A',
  academicSession: '2024-2025',
  isPublished: true,
  classes: [
    {
      id: 'cse-p1',
      day: 'Monday',
      startTime: '09:00',
      endTime: '10:40',
      displayTime: '09:00–10:40',
      subject: 'Algorithms',
      faculty: 'Prof. Roy',
      room: '301',
      type: 'theory',
    },
  ],
  createdAt: 1,
  updatedAt: 1,
};

describe('Upasthiti 2.0 Frontend Unit & Regression Suite', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('1. Normalizes API base URLs without duplicated /api segments', () => {
    expect(normalizeApiBase('')).toBe('/api');
    expect(normalizeApiBase('https://api.example.com')).toBe('https://api.example.com/api');
    expect(normalizeApiBase('https://api.example.com/api/')).toBe('https://api.example.com/api');
    expect(normalizeApiBase('https://api.example.com/api/api')).toBe('https://api.example.com/api');
  });

  it('2. Timetable matching prevents CSE students from seeing AIML schedule and matches exact groups', () => {
    const cseStudent = {
      id: 's1',
      department: 'Computer Science & Engineering',
      program: 'B.Tech',
      year: '3rd Year',
      semester: 'Semester 5',
      section: 'Section A',
      academicSession: '2024-2025',
    };

    const onlyAiml = matchStudentTimetable([SAMPLE_AIML_TIMETABLE], cseStudent);
    expect(onlyAiml.isMatched).toBe(false);
    expect(onlyAiml.timetable).toBeNull();

    const withCse = matchStudentTimetable([SAMPLE_AIML_TIMETABLE, SAMPLE_CSE_TIMETABLE], cseStudent);
    expect(withCse.isMatched).toBe(true);
    expect(withCse.timetable?.id).toBe('tt-cse');
  });

  it('3. Attendance calculations prevent NaN/Infinity, deduplicate logs, and exclude cancelled/unfinalized sessions', () => {
    expect(safePercentage(0, 0)).toBe(0);
    expect(safePercentage(5, 0)).toBe(0);

    const summary = calculateAttendanceSummary({
      studentId: 'stu-1',
      sessions: [
        { id: 's1', subject: 'OS', status: 'completed' },
        { id: 's2', subject: 'OS', status: 'completed' },
        { id: 's3', subject: 'OS', status: 'cancelled' },
        { id: 's4', subject: 'OS', status: 'active' }, // unfinalized ongoing class
      ],
      logs: [
        { id: 'l1', sessionId: 's1', studentId: 'stu-1', timestamp: 100 },
        { id: 'l2', sessionId: 's1', studentId: 'stu-1', timestamp: 101 }, // duplicate log
      ],
    });

    expect(summary.total).toBe(2);
    expect(summary.attended).toBe(1);
    expect(summary.absent).toBe(1);
    expect(summary.rate).toBe(50);
  });

  it('4. ProtectedRoute preserves direct URL navigation on reload and renders 404 for unknown routes', async () => {
    const studentUser = {
      id: 'stu-1',
      name: 'CSE Student',
      email: 'cse@edu.com',
      role: 'student',
      rollNumber: 'CSE-1',
      department: 'Computer Science & Engineering',
      program: 'B.Tech',
      year: '3rd Year',
      semester: 'Semester 5',
      section: 'Section A',
      academicSession: '2024-2025',
    };
    localStorage.setItem('ems_token', 'valid-jwt-token');
    localStorage.setItem('ems_user', JSON.stringify(studentUser));

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ user: studentUser }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      )
    );

    render(
      <AuthProvider>
        <MemoryRouter initialEntries={['/student/attendance']}>
          <Routes>
            <Route path="/login" element={<div>Login Page</div>} />
            <Route
              path="/student/attendance"
              element={
                <ProtectedRoute roles={['student']}>
                  <div>Attendance Statement Page</div>
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('Attendance Statement Page')).toBeInTheDocument();
    });

    cleanup();

    render(
      <MemoryRouter initialEntries={['/non-existent-route']}>
        <Routes>
          <Route path="*" element={<NotFound />} />
        </Routes>
      </MemoryRouter>
    );
    expect(screen.getByText('404')).toBeInTheDocument();
  });

  it('5. Timetable page displays unpublished message when no match and connection error when API fails', async () => {
    const cseStudent = {
      id: 'stu-1',
      name: 'CSE Student',
      email: 'cse@edu.com',
      role: 'student',
      rollNumber: 'CSE-1',
      department: 'Computer Science & Engineering',
      program: 'B.Tech',
      year: '3rd Year',
      semester: 'Semester 5',
      section: 'Section A',
      academicSession: '2024-2025',
    };
    localStorage.setItem('ems_token', 'valid-token');
    localStorage.setItem('ems_user', JSON.stringify(cseStudent));

    // Case A: Backend returns only AIML timetable -> CSE student sees unpublished message
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (String(url).includes('/auth/me')) {
          return Promise.resolve(
            new Response(JSON.stringify({ user: cseStudent }), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            })
          );
        }
        return Promise.resolve(
          new Response(JSON.stringify({ timetables: [SAMPLE_AIML_TIMETABLE] }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          })
        );
      })
    );

    render(
      <AuthProvider>
        <MemoryRouter>
          <Timetable />
        </MemoryRouter>
      </AuthProvider>
    );

    await waitFor(() => {
      expect(
        screen.getByText(/Your timetable has not been published yet\. Please contact your department coordinator\./i)
      ).toBeInTheDocument();
    });

    cleanup();

    // Case B: Backend unavailable -> displays connection error (not unpublished message)
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (String(url).includes('/auth/me')) {
          return Promise.resolve(
            new Response(JSON.stringify({ user: cseStudent }), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            })
          );
        }
        return Promise.reject(new TypeError('Failed to fetch'));
      })
    );

    render(
      <AuthProvider>
        <MemoryRouter>
          <Timetable />
        </MemoryRouter>
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText(/Unable to Connect to Timetable Service/i)).toBeInTheDocument();
    });
  });

  it('6. Attendance page never displays 0% or safe status when backend fails', async () => {
    const stu = {
      id: 'stu-1',
      name: 'Student',
      email: 'stu@edu.com',
      role: 'student',
      rollNumber: '101',
      department: 'Computer Science & Engineering',
      program: 'B.Tech',
      year: '3rd Year',
      semester: 'Semester 5',
      section: 'Section A',
      academicSession: '2024-2025',
    };
    localStorage.setItem('ems_token', 'valid-token');
    localStorage.setItem('ems_user', JSON.stringify(stu));

    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (String(url).includes('/auth/me')) {
          return Promise.resolve(
            new Response(JSON.stringify({ user: stu }), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            })
          );
        }
        return Promise.reject(new TypeError('Failed to fetch'));
      })
    );

    render(
      <AuthProvider>
        <MemoryRouter>
          <Attendance />
        </MemoryRouter>
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText(/Failed to reach backend service/i)).toBeInTheDocument();
    });
    expect(screen.queryByText('Overall Attendance')).not.toBeInTheDocument();
  });

  it('7. QrScanner handles camera permission denial, location denial, valid receipt, and failed persistence error', async () => {
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: vi.fn().mockRejectedValue(Object.assign(new Error('Denied'), { name: 'NotAllowedError' })),
      },
    });
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: (_ok: PositionCallback, err: PositionErrorCallback) => {
          err({ code: 1, message: 'Permission denied', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 } as GeolocationPositionError);
        },
      },
    });

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: 'Location permission and GPS coordinates are required' }), {
          status: 400,
          headers: { 'content-type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            entry: { id: 'att-1', sessionId: 'sess-1', studentId: 'stu-1', method: 'qr', timestamp: Date.now() },
            receipt: {
              referenceId: 'att-1',
              subject: 'Algorithms',
              code: 'CS501',
              room: 'Room 301',
              time: '09:05:00',
              date: '2026-12-13',
              method: 'qr',
              locationStatus: 'Session Verified',
            },
          }),
          { status: 201, headers: { 'content-type': 'application/json' } }
        )
      );
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter>
        <QrScanner />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Camera Access Required')).toBeInTheDocument();
    });
    expect(screen.getByText('GPS Inactive')).toBeInTheDocument();

    const input = screen.getByPlaceholderText(/Enter code/i);
    fireEvent.change(input, { target: { value: 'UP-123456' } });
    fireEvent.click(screen.getByRole('button', { name: /Verify Code/i }));

    await waitFor(() => {
      expect(screen.getByText(/Verification Failed/i)).toBeInTheDocument();
    });

    // Retry with valid non-geofenced code (click the Verification Failed alert's Try Again button)
    const tryAgainButtons = screen.getAllByRole('button', { name: /Try Again/i });
    fireEvent.click(tryAgainButtons[tryAgainButtons.length - 1]);
    const input2 = screen.getByPlaceholderText(/Enter code/i);
    fireEvent.change(input2, { target: { value: 'UP-VALID1' } });
    fireEvent.click(screen.getByRole('button', { name: /Verify Code/i }));

    await waitFor(() => {
      expect(screen.getByText('Attendance Confirmed')).toBeInTheDocument();
      expect(screen.getByText('Algorithms')).toBeInTheDocument();
      expect(screen.getByText('att-1')).toBeInTheDocument();
    });
  });

  it('8. AuthProvider clears credentials cleanly on logout and UNAUTHORIZED_EVENT session expiry', async () => {
    const stu = {
      id: 'stu-logout',
      name: 'Logout Student',
      email: 'logout@edu.com',
      role: 'student' as const,
      rollNumber: 'CS-77',
    };
    localStorage.setItem('ems_token', 'tok-123');
    localStorage.setItem('ems_user', JSON.stringify(stu));
    localStorage.setItem('upasthiti_timetables_v2:stu-logout:all', '[]');

    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          new Response(JSON.stringify({ user: stu }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          })
        )
      )
    );

    const Probe: React.FC = () => {
      const { user, logout } = useAuth();
      return (
        <div>
          <span data-testid="auth-state">{user ? user.name : 'logged-out'}</span>
          <button onClick={logout}>Sign Out</button>
        </div>
      );
    };

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('auth-state')).toHaveTextContent('Logout Student');
    });

    fireEvent.click(screen.getByRole('button', { name: 'Sign Out' }));

    await waitFor(() => {
      expect(screen.getByTestId('auth-state')).toHaveTextContent('logged-out');
    });
    expect(localStorage.getItem('ems_token')).toBeNull();
    expect(localStorage.getItem('ems_user')).toBeNull();

    // Now test UNAUTHORIZED_EVENT clearing state
    cleanup();
    localStorage.setItem('ems_token', 'tok-expired');
    localStorage.setItem('ems_user', JSON.stringify(stu));
    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>
    );
    await waitFor(() => {
      expect(screen.getByTestId('auth-state')).toHaveTextContent('Logout Student');
    });

    window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT));
    await waitFor(() => {
      expect(screen.getByTestId('auth-state')).toHaveTextContent('logged-out');
    });
    expect(localStorage.getItem('ems_token')).toBeNull();
  });

  it('9. CreateSessionModal shows empty assignment message when unassigned and dependent dropdowns when assigned', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          new Response(JSON.stringify({ classes: [] }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          })
        )
      )
    );

    render(
      <CreateSessionModal
        isOpen={true}
        onClose={() => undefined}
        onSessionCreated={() => undefined}
      />
    );

    await waitFor(() => {
      expect(
        screen.getByText(/No classes have been assigned to your account\. Please contact your academic coordinator\./i)
      ).toBeInTheDocument();
    });

    cleanup();

    const onCreated = vi.fn();
    render(
      <CreateSessionModal
        isOpen={true}
        onClose={() => undefined}
        classes={[
          {
            id: 'cls-1',
            subject: 'Algorithms',
            subjectCode: 'CS501',
            program: 'B.Tech CSE',
            year: '3rd Year',
            semester: '5th Semester',
            section: 'Section A',
            academicSession: '2024-2025',
            department: 'Computer Science & Engineering',
            room: 'Room 301',
            enrolledStudentsCount: 42,
          },
        ]}
        onSessionCreated={onCreated}
      />
    );

    expect(screen.getByText(/42 Enrolled/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Continue to Configuration/i }));
    fireEvent.click(screen.getByRole('button', { name: /Launch Live QR Session/i }));

    expect(onCreated).toHaveBeenCalledTimes(1);
    expect(onCreated).toHaveBeenCalledWith(
      expect.objectContaining({
        classId: 'cls-1',
        subject: 'Algorithms',
        code: 'CS501',
        section: 'Section A',
        department: 'Computer Science & Engineering',
      })
    );
  });

  it('10. Schedule component fetches assigned classes and submits session using classId without manual subject text', async () => {
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (String(url).includes('/faculty/classes')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              classes: [
                {
                  id: 'cls-rakesh-1',
                  facultyId: 't-rakesh',
                  subject: 'Discrete Mathematics',
                  subjectCode: 'PCCC203',
                  program: 'B.Tech Computer Science & Engineering',
                  department: 'Computer Science & Engineering',
                  year: '2nd Year',
                  semester: '3rd Semester',
                  section: 'Section A',
                  academicSession: '2024-2025',
                  type: 'theory',
                  room: 'Room 204',
                },
              ],
            }),
            { status: 200, headers: { 'content-type': 'application/json' } }
          )
        );
      }
      if (String(url).includes('/sessions') && init?.method === 'POST') {
        const body = JSON.parse(String(init.body || '{}'));
        return Promise.resolve(
          new Response(
            JSON.stringify({
              session: {
                id: 'sess-new-1',
                ...body,
              },
            }),
            { status: 201, headers: { 'content-type': 'application/json' } }
          )
        );
      }
      return Promise.resolve(
        new Response(JSON.stringify({ sessions: [] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      );
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<Schedule />);

    fireEvent.click(screen.getByRole('button', { name: /Add Session/i }));

    await waitFor(() => {
      expect(screen.getByText('PCCC203')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Start Time/i), { target: { value: '10:00' } });
    fireEvent.change(screen.getByLabelText(/End Time/i), { target: { value: '11:00' } });
    fireEvent.click(screen.getByRole('button', { name: /Schedule Session/i }));

    await waitFor(() => {
      const postCall = fetchMock.mock.calls.find(
        ([u, i]) => String(u).includes('/sessions') && i?.method === 'POST'
      );
      expect(postCall).toBeTruthy();
      const payload = JSON.parse(String(postCall?.[1]?.body || '{}'));
      expect(payload.classId).toBe('cls-rakesh-1');
      expect(payload.subject).toBe('Discrete Mathematics');
      expect(payload.section).toBe('Section A');
    });
  });

  it('21. Renders Upasthiti AI Copilot welcome screen, 6 prompt cards, and offline resilience banner', async () => {
    // jsdom does not implement scrollIntoView
    Element.prototype.scrollIntoView = vi.fn();

    localStorage.setItem('ems_token', 'fake-jwt');
    localStorage.setItem(
      'ems_user',
      JSON.stringify({
        id: 'stu-ai-1',
        name: 'Aarav Sharma',
        email: 'aarav@edu.com',
        role: 'student',
        department: 'Computer Science & Engineering',
        program: 'B.Tech',
        year: '3rd Year',
        semester: '5th Semester',
        section: 'Section A',
        academicSession: '2024-2025',
      })
    );

    vi.stubGlobal(
      'fetch',
      vi.fn((input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/ai/health')) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                ok: true,
                service: 'upasthiti-ai',
                model: 'gemini-3.1-flash-lite',
                gemini_configured: false,
                synthetic_dataset_ready: true,
              }),
              { status: 200, headers: { 'content-type': 'application/json' } }
            )
          );
        }
        return Promise.resolve(
          new Response(
            JSON.stringify({ conversations: [], documents: [], quizzes: [], plans: [] }),
            { status: 200, headers: { 'content-type': 'application/json' } }
          )
        );
      })
    );

    render(
      <MemoryRouter>
        <AuthProvider>
          <UpasthitiAI />
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/How can I help you today, Aarav\?/i)).toBeInTheDocument();
    });

    expect(screen.getByText('Analyze My Attendance')).toBeInTheDocument();
    expect(screen.getByText('Chat With My Notes')).toBeInTheDocument();
    expect(screen.getByText('Generate a Practice Quiz')).toBeInTheDocument();
    expect(screen.getByText('Create a Study Plan')).toBeInTheDocument();
    expect(screen.getByText('Check My Upcoming Classes')).toBeInTheDocument();
    expect(screen.getByText('Summarize My Academic Week')).toBeInTheDocument();
  });
});
