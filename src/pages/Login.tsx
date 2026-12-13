import React, { useState } from "react";
import { Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth, isStudentProfileComplete } from "@/contexts/AuthContext";
import { useTheme } from "@/hooks/useTheme";
import { 
  Eye, 
  EyeOff, 
  ShieldCheck, 
  GraduationCap, 
  Users, 
  Loader2, 
  HelpCircle,
  QrCode,
  CalendarDays,
  BarChart3,
  Moon,
  Sun,
} from "lucide-react";
import { toast } from "@/hooks/use-toast";

export const Login: React.FC = () => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [quickLoadingRole, setQuickLoadingRole] = useState<string | null>(null);
  const [showDemoInfo, setShowDemoInfo] = useState(false);

  const { user, login, isLoading } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const showDemoControls = import.meta.env.DEV || import.meta.env.VITE_ENABLE_DEMO_LOGIN === "true";

  // Safely calculate target redirection path upon authentication
  if (user) {
    let targetPath = user.role === "student"
      ? (isStudentProfileComplete(user) ? "/student" : "/student/complete-profile")
      : (user.role === "teacher" ? "/teacher" : "/admin");

    const fromState = (location.state as { from?: string | { pathname?: string; search?: string } } | null)?.from;
    const queryRedirect = searchParams.get("redirect");
    const candidate =
      queryRedirect ||
      (typeof fromState === "string"
        ? fromState
        : fromState?.pathname
          ? `${fromState.pathname}${fromState.search || ""}`
          : null);

    if (
      candidate &&
      candidate !== "/login" &&
      candidate !== "/" &&
      !candidate.startsWith("/login") &&
      candidate !== "/NaN"
    ) {
      if (user.role === "student") {
        if (!isStudentProfileComplete(user)) {
          targetPath = "/student/complete-profile";
        } else if (candidate.startsWith("/student") || candidate.startsWith("/qr-scanner")) {
          targetPath = candidate;
        }
      } else if (user.role === "teacher") {
        if (
          candidate.startsWith("/teacher") ||
          candidate.startsWith("/manual-entry") ||
          candidate.startsWith("/qr-scanner") ||
          candidate.startsWith("/face-recognition")
        ) {
          targetPath = candidate;
        }
      } else if (user.role === "admin" && candidate.startsWith("/admin")) {
        targetPath = candidate;
      }
    }
    return <Navigate to={targetPath} replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      toast({
        title: "Required Fields Missing",
        description: "Please enter your email, roll number, or phone and password.",
        variant: "destructive",
      });
      return;
    }

    const result = await login(email, password);

    if (result.success) {
      toast({
        title: "Authenticated Successfully",
        description: result.isOfflineFallback 
          ? "Signed in via Offline Demo Mode." 
          : "Welcome back to Upasthiti Academic Portal.",
      });
    } else {
      toast({
        title: "Authentication Failed",
        description: result.error || "Invalid credentials. Please verify your credentials or use the demo accounts below.",
        variant: "destructive",
      });
    }
  };

  const handleQuickLogin = async (demoEmail: string, demoPass: string, roleTitle: string) => {
    setEmail(demoEmail);
    setPassword(demoPass);
    setQuickLoadingRole(roleTitle);

    try {
      const result = await login(demoEmail, demoPass);
      if (result.success) {
        toast({
          title: "Demo Authenticated",
          description: result.isOfflineFallback
            ? `Signed in as ${roleTitle} (${demoEmail}) via Offline Demo Mode.`
            : `Welcome back! Signed in as ${roleTitle}.`,
        });
      } else {
        toast({
          title: "Quick Login Failed",
          description: result.error || `Could not sign in with demo credentials for ${roleTitle}.`,
          variant: "destructive",
        });
      }
    } finally {
      setQuickLoadingRole(null);
    }
  };

  return (
    <div className="min-h-screen app-canvas-bg text-foreground flex flex-col lg:grid lg:grid-cols-12 relative overflow-hidden">
      {/* Theme Toggle Button */}
      <div className="absolute top-4 right-4 z-30">
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={toggleTheme}
          aria-label="Toggle color theme"
          className="h-9 w-9 rounded-lg bg-card/85 backdrop-blur-sm border-border/80"
        >
          {theme === "dark" ? (
            <Sun className="h-4 w-4 text-amber-400" />
          ) : (
            <Moon className="h-4 w-4" />
          )}
        </Button>
      </div>

      {/* Left Showcase Panel (Desktop) */}
      <div className="hidden lg:flex lg:col-span-6 xl:col-span-7 relative bg-gradient-to-br from-[#130b4a] via-[#1d1273] to-[#0f172a] text-white p-12 xl:p-16 flex-col justify-between overflow-hidden">
        <div className="absolute inset-0 auth-grid-bg pointer-events-none" />
        <div className="absolute -top-24 -left-24 w-96 h-96 rounded-full bg-indigo-500/25 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -right-24 w-96 h-96 rounded-full bg-cyan-400/15 blur-3xl pointer-events-none" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="h-11 w-11 rounded-xl bg-white/10 backdrop-blur-md border border-white/20 flex items-center justify-center p-1.5 shadow-lg">
            <img src="/उpasthiti_SVG.svg" alt="Upasthiti Logo" className="h-full w-full object-contain" />
          </div>
          <div>
            <div className="font-heading font-bold text-base tracking-tight flex items-center gap-2">
              UPASTHITI
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/15 border border-white/20">
                2.0
              </span>
            </div>
            <p className="text-xs text-indigo-200/80">Apex Institute Academic Operations</p>
          </div>
        </div>

        <div className="relative z-10 space-y-6 max-w-xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-xs font-medium text-indigo-100 backdrop-blur-sm">
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
            Unified Student, Faculty &amp; Governance Portal
          </div>
          <h2 className="text-4xl xl:text-5xl font-bold font-heading tracking-tight text-white leading-[1.12]">
            Precision Attendance. <br />
            <span className="text-indigo-300">Effortless Academics.</span>
          </h2>
          <p className="text-sm text-indigo-100/80 leading-relaxed max-w-lg">
            Cryptographically rotating QR sessions, strict institutional timetable matching, real-time analytics,
            and faculty-authorized leave &amp; attendance workflows in one cohesive workspace.
          </p>

          <div className="grid grid-cols-3 gap-3.5 pt-2">
            <div className="p-3.5 rounded-xl bg-white/[0.07] border border-white/10 backdrop-blur-sm space-y-1.5">
              <QrCode className="h-4 w-4 text-emerald-300" />
              <div className="text-xs font-semibold text-white">Live QR Verification</div>
              <p className="text-[11px] text-indigo-200/75 leading-snug">
                Rotating tokens with geofence &amp; duplicate locks
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-white/[0.07] border border-white/10 backdrop-blur-sm space-y-1.5">
              <CalendarDays className="h-4 w-4 text-sky-300" />
              <div className="text-xs font-semibold text-white">Section-Exact Routines</div>
              <p className="text-[11px] text-indigo-200/75 leading-snug">
                Scoped by department, semester, and batch
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-white/[0.07] border border-white/10 backdrop-blur-sm space-y-1.5">
              <BarChart3 className="h-4 w-4 text-amber-300" />
              <div className="text-xs font-semibold text-white">Live Compliance</div>
              <p className="text-[11px] text-indigo-200/75 leading-snug">
                Authoritative threshold &amp; roster insights
              </p>
            </div>
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between text-xs text-indigo-200/65 border-t border-white/10 pt-5">
          <span>Upasthiti 2.0 Campus Suite</span>
          <span className="font-mono">JWT + RBAC Secured</span>
        </div>
      </div>

      {/* Right Authentication Area */}
      <div className="flex-1 lg:col-span-6 xl:col-span-5 flex flex-col justify-center items-center p-4 sm:p-8 relative z-10">
        <div className="w-full max-w-[420px] space-y-6">
          {/* Brand & Institution Header */}
          <div className="text-center space-y-3">
            <div className="mx-auto h-16 w-16 lg:h-14 lg:w-14 relative flex items-center justify-center p-2 rounded-2xl bg-card border border-primary/20 shadow-brand-soft">
              <img
                src="/उpasthiti_SVG.svg"
                alt="Upasthiti Logo"
                className="h-12 w-12 lg:h-10 lg:w-10 object-contain drop-shadow-sm"
              />
            </div>
            <div className="space-y-1">
              <h1 className="text-2xl font-bold font-heading tracking-tight text-foreground flex items-center justify-center gap-2">
                Sign In to Upasthiti
                <span className="text-[10px] uppercase font-mono font-bold px-1.5 py-0.5 rounded bg-primary/10 text-primary border border-primary/20">
                  2.0
                </span>
              </h1>
              <p className="text-xs text-muted-foreground">
                Institutional Academic Attendance &amp; Operations Platform
              </p>
            </div>
          </div>

          {/* Main Authentication Card */}
          <div className="bg-card/95 backdrop-blur-sm border border-border/80 rounded-2xl p-6 sm:p-7 shadow-elevated space-y-5">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="email" className="text-xs font-semibold">
                Institutional Email / Roll Number / Mobile
              </Label>
              <Input
                id="email"
                type="text"
                placeholder="student@edu.com or 13030824051"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="h-10 text-xs"
                required
                disabled={isLoading}
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between items-center">
                <Label htmlFor="password" className="text-xs font-semibold">
                  Password
                </Label>
                <button
                  type="button"
                  onClick={() => navigate("/signin-otp")}
                  className="text-[11px] text-primary hover:underline font-medium"
                >
                  Use OTP Instead
                </button>
              </div>
              <div className="relative">
                <Input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="h-10 text-xs pr-10"
                  required
                  disabled={isLoading}
                />
                <button
                  type="button"
                  tabIndex={-1}
                  className="absolute right-0 top-0 h-full px-3 text-muted-foreground hover:text-foreground transition-colors"
                  onClick={() => setShowPassword(!showPassword)}
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <Button
              type="submit"
              className="w-full h-10 text-xs font-semibold shadow-xs"
              disabled={isLoading}
            >
              {isLoading && !quickLoadingRole ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin mr-2" />
                  Authenticating...
                </>
              ) : (
                "Sign In to Workspace"
              )}
            </Button>
          </form>

          {/* Institutional Fast Login Demo Credentials (Development Only) */}
          {showDemoControls && (
          <div className="pt-4 border-t border-border space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] uppercase tracking-wider font-semibold text-muted-foreground">
                One-Click Quick Login
              </span>
              <button
                type="button"
                onClick={() => setShowDemoInfo(!showDemoInfo)}
                className="text-[10px] text-muted-foreground hover:text-primary flex items-center gap-1 transition-colors"
                title="View demo credentials details"
              >
                <HelpCircle className="h-3 w-3" />
                {showDemoInfo ? "Hide Details" : "View Passwords"}
              </button>
            </div>

            {showDemoInfo && (
              <div className="p-2.5 bg-muted/50 border border-border/80 rounded-md text-[11px] space-y-1.5 text-muted-foreground">
                <div className="flex justify-between">
                  <span className="font-semibold text-foreground">Student:</span>
                  <code className="bg-background px-1 py-0.5 rounded border border-border font-mono text-[10px]">
                    student@edu.com / student123
                  </code>
                </div>
                <div className="flex justify-between">
                  <span className="font-semibold text-foreground">Faculty:</span>
                  <code className="bg-background px-1 py-0.5 rounded border border-border font-mono text-[10px]">
                    teacher@edu.com / teacher123
                  </code>
                </div>
                <div className="flex justify-between">
                  <span className="font-semibold text-foreground">Admin:</span>
                  <code className="bg-background px-1 py-0.5 rounded border border-border font-mono text-[10px]">
                    admin@edu.com / admin123
                  </code>
                </div>
              </div>
            )}

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                disabled={isLoading}
                onClick={() => handleQuickLogin("student@edu.com", "student123", "Student")}
                className="p-2.5 border border-border rounded-md hover:bg-primary/5 hover:border-primary/40 text-center transition-all group flex flex-col items-center gap-1.5 disabled:opacity-50"
              >
                {quickLoadingRole === "Student" ? (
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                ) : (
                  <GraduationCap className="h-4 w-4 text-primary group-hover:scale-110 transition-transform" />
                )}
                <span className="text-[11px] font-semibold text-foreground group-hover:text-primary">
                  Student
                </span>
              </button>

              <button
                type="button"
                disabled={isLoading}
                onClick={() => handleQuickLogin("teacher@edu.com", "teacher123", "Faculty")}
                className="p-2.5 border border-border rounded-md hover:bg-primary/5 hover:border-primary/40 text-center transition-all group flex flex-col items-center gap-1.5 disabled:opacity-50"
              >
                {quickLoadingRole === "Faculty" ? (
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                ) : (
                  <Users className="h-4 w-4 text-primary group-hover:scale-110 transition-transform" />
                )}
                <span className="text-[11px] font-semibold text-foreground group-hover:text-primary">
                  Faculty
                </span>
              </button>

              <button
                type="button"
                disabled={isLoading}
                onClick={() => handleQuickLogin("admin@edu.com", "admin123", "Admin")}
                className="p-2.5 border border-border rounded-md hover:bg-primary/5 hover:border-primary/40 text-center transition-all group flex flex-col items-center gap-1.5 disabled:opacity-50"
              >
                {quickLoadingRole === "Admin" ? (
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                ) : (
                  <ShieldCheck className="h-4 w-4 text-primary group-hover:scale-110 transition-transform" />
                )}
                <span className="text-[11px] font-semibold text-foreground group-hover:text-primary">
                  Admin
                </span>
              </button>
            </div>
          </div>
          )}
        </div>

        {/* Footer */}
        <div className="text-center text-xs text-muted-foreground space-y-1">
          <p>
            Don't have an institutional profile?{" "}
            <button
              type="button"
              className="text-primary hover:underline font-semibold"
              onClick={() => navigate("/create-account")}
            >
              Register Student / Faculty Account
            </button>
          </p>
        </div>
        </div>
      </div>
    </div>
  );
};
export default Login;