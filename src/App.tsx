import React, { Suspense, lazy } from "react";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate, Outlet, useParams } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { AuthProvider } from "./contexts/AuthContext";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { RouteErrorBoundary } from "./components/ErrorBoundary";
import { DashboardLayout } from "./components/layout/DashboardLayout";
import { Login } from "./pages/Login";
import { CreateAccount } from "./pages/CreateAccount";
import SigninOtp from "./pages/SigninOtp";
import NotFound from "./pages/NotFound";

// Route-level code splitting for portal pages
const ManualEntry = lazy(() => import("./pages/ManualEntry"));
const FaceRecognition = lazy(() => import("./pages/FaceRecognition"));
const QrScanner = lazy(() => import("./pages/qr-scanner"));

const StudentDashboard = lazy(() =>
  import("./pages/student/StudentDashboard").then((m) => ({ default: m.StudentDashboard }))
);
const Assignments = lazy(() =>
  import("./pages/student/Assignments").then((m) => ({ default: m.Assignments }))
);
const Attendance = lazy(() =>
  import("./pages/student/Attendance").then((m) => ({ default: m.Attendance }))
);
const Materials = lazy(() =>
  import("./pages/student/Materials").then((m) => ({ default: m.Materials }))
);
const CompleteProfile = lazy(() => import("./pages/student/CompleteProfile"));
const StudentProfile = lazy(() =>
  import("./pages/student/StudentProfile").then((m) => ({ default: m.StudentProfile }))
);
const Timetable = lazy(() =>
  import("./pages/student/Timetable").then((m) => ({ default: m.Timetable }))
);
const Subjects = lazy(() =>
  import("./pages/student/Subjects").then((m) => ({ default: m.Subjects }))
);
const Performance = lazy(() =>
  import("./pages/student/Performance").then((m) => ({ default: m.Performance }))
);
const Notifications = lazy(() =>
  import("./pages/student/Notifications").then((m) => ({ default: m.Notifications }))
);
const Announcements = lazy(() =>
  import("./pages/student/Announcements").then((m) => ({ default: m.Announcements }))
);
const LeaveRequests = lazy(() =>
  import("./pages/student/LeaveRequests").then((m) => ({ default: m.LeaveRequests }))
);
const AttendanceCorrection = lazy(() =>
  import("./pages/student/AttendanceCorrection").then((m) => ({ default: m.AttendanceCorrection }))
);
const StudentSettings = lazy(() =>
  import("./pages/student/Settings").then((m) => ({ default: m.Settings }))
);

const TeacherDashboard = lazy(() =>
  import("./pages/teacher/TeacherDashboard").then((m) => ({ default: m.TeacherDashboard }))
);
const UpasthitiDashboard = lazy(() =>
  import("./pages/teacher/UpasthitiDashboard").then((m) => ({ default: m.UpasthitiDashboard }))
);
const Students = lazy(() => import("./pages/teacher/Students"));
const TeacherProfile = lazy(() => import("./pages/teacher/TeacherProfile"));
const TeacherSettings = lazy(() => import("./pages/teacher/TeacherSettings"));
const FacultyClasses = lazy(() => import("./pages/teacher/FacultyClasses"));
const FacultyClassDetails = lazy(() => import("./pages/teacher/FacultyClassDetails"));
const FacultySubjects = lazy(() => import("./pages/teacher/FacultySubjects"));
const FacultyTimetable = lazy(() => import("./pages/teacher/FacultyTimetable"));
const FacultyAttendance = lazy(() => import("./pages/teacher/FacultyAttendance"));

const AdminDashboard = lazy(() =>
  import("./pages/admin/AdminDashboard").then((m) => ({ default: m.AdminDashboard }))
);
const AdminStudents = lazy(() =>
  import("./pages/admin/Students").then((m) => ({ default: m.Students }))
);
const AdminTeachers = lazy(() =>
  import("./pages/admin/Teachers").then((m) => ({ default: m.Teachers }))
);
const AdminClasses = lazy(() =>
  import("./pages/admin/Classes").then((m) => ({ default: m.Classes }))
);
const AdminTimetables = lazy(() =>
  import("./pages/admin/Timetables").then((m) => ({ default: m.Timetables }))
);
const AdminSystem = lazy(() =>
  import("./pages/admin/System").then((m) => ({ default: m.System }))
);
const UpasthitiAI = lazy(() => import("./pages/UpasthitiAI"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60 * 1000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

const RouteLoadingFallback = () => (
  <div className="min-h-[50vh] flex flex-col items-center justify-center gap-2 text-muted-foreground">
    <Loader2 className="h-6 w-6 animate-spin text-primary" />
    <span className="text-xs font-medium">Loading workspace...</span>
  </div>
);

const FacultyClassRedirect = () => {
  const { id } = useParams<{ id: string }>();
  return <Navigate to={id ? `/teacher/classes/${id}` : "/teacher/classes"} replace />;
};

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <AuthProvider>
        <Toaster />
        <BrowserRouter>
          <Suspense fallback={<RouteLoadingFallback />}>
            <Routes>
              {/* Public Routes */}
              <Route path="/" element={<Navigate to="/login" replace />} />
              <Route path="/login" element={<Login />} />
              <Route path="/create-account" element={<CreateAccount />} />
              <Route path="/signin-otp" element={<SigninOtp />} />
              <Route path="/signup" element={<CreateAccount />} />

              {/* Student Complete Profile Route */}
              <Route
                path="/student/complete-profile"
                element={
                  <ProtectedRoute roles={["student"]} allowIncompleteProfile>
                    <CompleteProfile />
                  </ProtectedRoute>
                }
              />

              {/* Student Routes */}
              <Route
                path="/student"
                element={
                  <ProtectedRoute roles={["student"]}>
                    <DashboardLayout>
                      <Outlet />
                    </DashboardLayout>
                  </ProtectedRoute>
                }
              >
                <Route index element={<StudentDashboard />} />
                <Route path="profile" element={<StudentProfile />} />
                <Route path="timetable" element={<Timetable />} />
                <Route path="assignments" element={<Assignments />} />
                <Route path="attendance" element={<Attendance />} />
                <Route path="subjects" element={<Subjects />} />
                <Route path="materials" element={<Materials />} />
                <Route path="performance" element={<Performance />} />
                <Route path="notifications" element={<Notifications />} />
                <Route path="announcements" element={<Announcements />} />
                <Route path="leave-requests" element={<LeaveRequests />} />
                <Route path="attendance-correction" element={<AttendanceCorrection />} />
                <Route path="settings" element={<StudentSettings />} />
              </Route>

              {/* Teacher Routes */}
              <Route
                path="/teacher"
                element={
                  <ProtectedRoute roles={["teacher"]}>
                    <DashboardLayout>
                      <Outlet />
                    </DashboardLayout>
                  </ProtectedRoute>
                }
              >
                <Route index element={<TeacherDashboard />} />
                <Route path="students" element={<Students />} />
                <Route path="classes" element={<FacultyClasses />} />
                <Route path="classes/:id" element={<FacultyClassDetails />} />
                <Route path="subjects" element={<FacultySubjects />} />
                <Route path="timetable" element={<FacultyTimetable />} />
                <Route path="attendance" element={<FacultyAttendance />} />
                <Route path="profile" element={<TeacherProfile />} />
                <Route path="settings" element={<TeacherSettings />} />
              </Route>

              {/* Direct /faculty URL aliases */}
              <Route path="/faculty/classes" element={<Navigate to="/teacher/classes" replace />} />
              <Route path="/faculty/classes/:id" element={<FacultyClassRedirect />} />
              <Route path="/faculty/subjects" element={<Navigate to="/teacher/subjects" replace />} />
              <Route path="/faculty/timetable" element={<Navigate to="/teacher/timetable" replace />} />
              <Route path="/faculty/attendance" element={<Navigate to="/teacher/attendance" replace />} />
              <Route path="/faculty/profile" element={<Navigate to="/teacher/profile" replace />} />
              <Route path="/faculty" element={<Navigate to="/teacher" replace />} />
              <Route
                path="/teacher/upasthiti"
                element={
                  <ProtectedRoute roles={["teacher"]}>
                    <UpasthitiDashboard />
                  </ProtectedRoute>
                }
              />

              {/* Attendance Flows */}
              <Route
                path="/manual-entry"
                element={
                  <ProtectedRoute roles={["teacher"]}>
                    <ManualEntry />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/face-recognition"
                element={
                  <ProtectedRoute roles={["teacher"]}>
                    <FaceRecognition />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/qr-scanner"
                element={
                  <ProtectedRoute roles={["teacher", "student"]}>
                    <QrScanner />
                  </ProtectedRoute>
                }
              />

              {/* Admin Routes */}
              <Route
                path="/admin"
                element={
                  <ProtectedRoute roles={["admin"]}>
                    <DashboardLayout>
                      <Outlet />
                    </DashboardLayout>
                  </ProtectedRoute>
                }
              >
                <Route index element={<AdminDashboard />} />
                <Route path="students" element={<AdminStudents />} />
                <Route path="teachers" element={<AdminTeachers />} />
                <Route path="classes" element={<AdminClasses />} />
                <Route path="timetables" element={<AdminTimetables />} />
                <Route path="system" element={<AdminSystem />} />
              </Route>

              <Route
                path="/ai"
                element={
                  <ProtectedRoute roles={["student", "teacher", "admin"]}>
                    <DashboardLayout>
                      <RouteErrorBoundary
                        fallbackTitle="Upasthiti AI is temporarily unavailable"
                        fallbackDescription="Please retry in a moment. Other academic portal pages continue to work normally."
                      >
                        <UpasthitiAI />
                      </RouteErrorBoundary>
                    </DashboardLayout>
                  </ProtectedRoute>
                }
              />
              <Route path="/student/ai" element={<Navigate to="/ai" replace />} />
              <Route path="/teacher/ai" element={<Navigate to="/ai" replace />} />
              <Route path="/admin/ai" element={<Navigate to="/ai" replace />} />

              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </AuthProvider>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
