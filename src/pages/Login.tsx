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
  Sparkles,
  AlertCircle,
  Moon,
  Sun,
  ChevronRight,
} from "lucide-react";
import { toast } from "@/hooks/use-toast";

export const Login: React.FC = () => {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [quickLoadingRole, setQuickLoadingRole] = useState<string | null>(null);
  const [showDemoInfo, setShowDemoInfo] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const { user, login, isLoading } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const showDemoControls = import.meta.env.DEV || import.meta.env.VITE_ENABLE_DEMO_LOGIN === "true";

  // Safely calculate target redirection path upon authentication
  if (user) {
    let targetPath =
      user.role === "student"
        ? isStudentProfileComplete(user)
          ? "/student"
          : "/student/complete-profile"
        : user.role === "teacher"
          ? "/teacher"
          : "/admin";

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
        } else if (
          candidate.startsWith("/student") ||
          candidate.startsWith("/qr-scanner") ||
          candidate.startsWith("/ai")
        ) {
          targetPath = candidate;
        }
      } else if (user.role === "teacher") {
        if (
          candidate.startsWith("/teacher") ||
          candidate.startsWith("/manual-entry") ||
          candidate.startsWith("/qr-scanner") ||
          candidate.startsWith("/face-recognition") ||
          candidate.startsWith("/ai")
        ) {
          targetPath = candidate;
        }
      } else if (
        user.role === "admin" &&
        (candidate.startsWith("/admin") || candidate.startsWith("/ai"))
      ) {
        targetPath = candidate;
      }
    }
    return <Navigate to={targetPath} replace />;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (!email.trim() || !password) {
      const msg = "Please enter your institutional email or roll number along with your password.";
      setAuthError(msg);
      toast({
        title: "Required Fields Missing",
        description: msg,
        variant: "destructive",
      });
      return;
    }

    const result = await login(email, password);

    if (result.success) {
      toast({
        title: "Authenticated Successfully",
        description: result.isOfflineFallback
          ? "Signed in via local offline development fallback."
          : "Welcome back to Upasthiti Academic Portal.",
      });
    } else {
      const errMsg = result.error || "Invalid credentials. Please verify your email or roll number and password.";
      setAuthError(errMsg);
      toast({
        title: "Authentication Failed",
        description: errMsg,
        variant: "destructive",
      });
    }
  };

  const handleQuickLogin = async (profileEmail: string, profilePass: string, displayLabel: string) => {
    setAuthError(null);
    setEmail(profileEmail);
    setPassword(profilePass);
    setQuickLoadingRole(displayLabel);

    try {
      const result = await login(profileEmail, profilePass);
      if (result.success) {
        toast({
          title: "Signed In",
          description: result.isOfflineFallback
            ? `Signed in as ${displayLabel} (${profileEmail}) in offline fallback mode.`
            : `Welcome back, ${displayLabel}.`,
        });
      } else {
        const errMsg = result.error || `Could not sign in as ${displayLabel}.`;
        setAuthError(errMsg);
        toast({
          title: "Quick Login Failed",
          description: errMsg,
          variant: "destructive",
        });
      }
    } finally {
      setQuickLoadingRole(null);
    }
  };

  return (
    <div className="min-h-[100dvh] app-canvas-bg text-foreground flex flex-col lg:grid lg:grid-cols-12 relative overflow-x-hidden">
      {/* Desktop Theme Toggle Button */}
      <div className="hidden lg:block absolute top-5 right-5 z-30">
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={toggleTheme}
          aria-label="Toggle color theme"
          className="h-9 w-9 rounded-xl bg-card/85 backdrop-blur-sm border-border/80 shadow-xs"
        >
          {theme === "dark" ? (
            <Sun className="h-4 w-4 text-amber-400" />
          ) : (
            <Moon className="h-4 w-4" />
          )}
        </Button>
      </div>

      {/* Mobile Compact Header Bar (< lg) */}
      <header className="lg:hidden sticky top-0 z-30 w-full bg-card/80 backdrop-blur-md border-b border-border/70 px-4 py-2.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-9 w-9 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center p-1.5 shrink-0">
            <img
              src="/%E0%A4%89pasthiti_SVG.svg"
              alt="Upasthiti Logo"
              className="h-full w-full object-contain"
            />
          </div>
          <div className="min-w-0">
            <div className="font-heading font-bold text-sm tracking-tight flex items-center gap-1.5">
              <span>UPASTHITI</span>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-primary/10 text-primary border border-primary/20">
                3.0
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground truncate">
              Apex Institute of Technology
            </p>
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={toggleTheme}
          aria-label="Toggle color theme"
          className="h-10 w-10 rounded-xl bg-background/80 border-border/80 shrink-0"
        >
          {theme === "dark" ? (
            <Sun className="h-4 w-4 text-amber-400" />
          ) : (
            <Moon className="h-4 w-4" />
          )}
        </Button>
      </header>

      {/* Left Showcase Panel (Desktop lg+) */}
      <div className="hidden lg:flex lg:col-span-6 xl:col-span-7 relative bg-gradient-to-br from-[#130b4a] via-[#1d1273] to-[#0f172a] text-white p-10 xl:p-14 flex-col justify-between overflow-hidden">
        <div className="absolute inset-0 auth-grid-bg pointer-events-none" />
        <div className="absolute -top-24 -left-24 w-96 h-96 rounded-full bg-indigo-500/25 blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -right-24 w-96 h-96 rounded-full bg-cyan-400/15 blur-3xl pointer-events-none" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="h-11 w-11 rounded-xl bg-white/10 backdrop-blur-md border border-white/20 flex items-center justify-center p-1.5 shadow-lg">
            <img src="/%E0%A4%89pasthiti_SVG.svg" alt="Upasthiti Logo" className="h-full w-full object-contain" />
          </div>
          <div>
            <div className="font-heading font-bold text-base tracking-tight flex items-center gap-2">
              UPASTHITI
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/15 border border-white/20">
                3.0
              </span>
            </div>
            <p className="text-xs text-indigo-200/80">Apex Institute of Technology • Kolkata</p>
          </div>
        </div>

        <div className="relative z-10 space-y-5 max-w-xl my-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-xs font-medium text-indigo-100 backdrop-blur-sm">
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
            Unified Student, Faculty &amp; Academic AI Platform
          </div>
          <h2 className="text-4xl xl:text-5xl font-bold font-heading tracking-tight text-white leading-[1.12]">
            Precision Attendance. <br />
            <span className="text-indigo-300">Intelligent Academics.</span>
          </h2>
          <p className="text-sm text-indigo-100/80 leading-relaxed max-w-lg">
            Cryptographically rotating QR sessions, strict department-exact routines, deterministic compliance analytics,
            and Upasthiti AI grounded in your coursework.
          </p>

          <div className="grid grid-cols-3 gap-3.5 pt-1">
            <div className="p-3.5 rounded-xl bg-white/[0.07] border border-white/10 backdrop-blur-sm space-y-1.5">
              <QrCode className="h-4 w-4 text-emerald-300" />
              <div className="text-xs font-semibold text-white">Live QR Verification</div>
              <p className="text-[11px] text-indigo-200/75 leading-snug">
                Expiring JWT tokens with geofence &amp; duplicate locks
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-white/[0.07] border border-white/10 backdrop-blur-sm space-y-1.5">
              <CalendarDays className="h-4 w-4 text-sky-300" />
              <div className="text-xs font-semibold text-white">Conflict-Free Routines</div>
              <p className="text-[11px] text-indigo-200/75 leading-snug">
                Scoped by department, semester, and academic section
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-white/[0.07] border border-white/10 backdrop-blur-sm space-y-1.5">
              <Sparkles className="h-4 w-4 text-amber-300" />
              <div className="text-xs font-semibold text-white">Upasthiti AI</div>
              <p className="text-[11px] text-indigo-200/75 leading-snug">
                Hybrid RAG document Q&amp;A, quizzes &amp; study planning
              </p>
            </div>
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between text-xs text-indigo-200/65 border-t border-white/10 pt-4">
          <span>Upasthiti 3.0 Academic Suite</span>
          <span className="font-mono">JWT + RBAC Secured</span>
        </div>
      </div>

      {/* Right Authentication Area */}
      <div className="flex-1 lg:col-span-6 xl:col-span-5 flex flex-col justify-center items-center px-4 py-6 sm:p-8 lg:p-10 relative z-10">
        <div className="w-full max-w-[440px] space-y-5">
          {/* Desktop Brand Header & Mobile Compact Welcome */}
          <div className="text-center space-y-2.5">
            <div className="hidden lg:flex mx-auto h-14 w-14 relative items-center justify-center p-2 rounded-2xl bg-card border border-primary/20 shadow-brand-soft">
              <img
                src="/%E0%A4%89pasthiti_SVG.svg"
                alt="Upasthiti Logo"
                className="h-10 w-10 object-contain drop-shadow-sm"
              />
            </div>
            <div className="space-y-1">
              <h1 className="text-xl sm:text-2xl font-bold font-heading tracking-tight text-foreground flex items-center justify-center gap-2">
                <span>Sign In to Portal</span>
                <span className="hidden lg:inline-block text-[10px] uppercase font-mono font-bold px-1.5 py-0.5 rounded bg-primary/10 text-primary border border-primary/20">
                  3.0
                </span>
              </h1>
              <p className="text-xs text-muted-foreground max-w-xs mx-auto leading-relaxed">
                Access your attendance, class timetable, assignments, and academic copilot.
              </p>
            </div>
          </div>

          {/* Main Authentication Card */}
          <div className="bg-card/95 backdrop-blur-sm border border-border/80 rounded-2xl p-5 sm:p-7 shadow-elevated space-y-5">
            {authError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 p-3 rounded-xl border border-destructive/35 bg-destructive/10 text-destructive text-xs leading-relaxed"
              >
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{authError}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="email" className="text-xs font-semibold">
                  Institutional Email or Roll Number
                </Label>
                <Input
                  id="email"
                  type="text"
                  autoComplete="username"
                  placeholder="Email or Roll Number (e.g. AIT-2024-AIML-001)"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (authError) setAuthError(null);
                  }}
                  className="h-11 text-base sm:text-sm"
                  required
                  disabled={isLoading}
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between items-center gap-2">
                  <Label htmlFor="password" className="text-xs font-semibold">
                    Password
                  </Label>
                  <button
                    type="button"
                    onClick={() => navigate("/signin-otp")}
                    className="text-xs text-primary hover:underline font-medium py-1"
                  >
                    Use OTP Instead
                  </button>
                </div>
                <div className="relative">
                  <Input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (authError) setAuthError(null);
                    }}
                    className="h-11 text-base sm:text-sm pr-11"
                    required
                    disabled={isLoading}
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-0 top-0 h-11 w-11 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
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
                className="w-full h-11 text-sm font-semibold shadow-xs"
                disabled={isLoading}
              >
                {isLoading && !quickLoadingRole ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                    Authenticating...
                  </>
                ) : (
                  "Sign In to Workspace"
                )}
              </Button>
            </form>

            {/* Institutional Quick Access Profiles (Development / Sandbox Showcase) */}
            {showDemoControls && (
              <div className="pt-4 border-t border-border space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[11px] uppercase tracking-wider font-semibold text-muted-foreground">
                    Quick Portal Access
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowDemoInfo(!showDemoInfo)}
                    className="text-xs text-muted-foreground hover:text-primary flex items-center gap-1 transition-colors py-0.5"
                    title="View synthetic profile credentials"
                  >
                    <HelpCircle className="h-3.5 w-3.5" />
                    {showDemoInfo ? "Hide Credentials" : "View Credentials"}
                  </button>
                </div>

                {showDemoInfo && (
                  <div className="p-3 bg-muted/50 border border-border/80 rounded-xl text-[11px] space-y-2 text-muted-foreground">
                    <p className="text-[10px] font-semibold text-primary pb-1.5 border-b border-border/60">
                      Synthetic Institutional Sandbox — Apex Institute of Technology (Kolkata)
                    </p>
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                      <span className="font-semibold text-foreground">Aarav Mukherjee (Student)</span>
                      <code className="bg-background px-1.5 py-0.5 rounded border border-border font-mono text-[10px] break-all">
                        aarav.mukherjee24@students.ait.example / student123
                      </code>
                    </div>
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                      <span className="font-semibold text-foreground">Dr. Ananya Sen (Faculty)</span>
                      <code className="bg-background px-1.5 py-0.5 rounded border border-border font-mono text-[10px] break-all">
                        ananya.sen@faculty.ait.example / teacher123
                      </code>
                    </div>
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                      <span className="font-semibold text-foreground">Dr. Sayan Bhattacharya (Admin)</span>
                      <code className="bg-background px-1.5 py-0.5 rounded border border-border font-mono text-[10px] break-all">
                        sayan.bhattacharya@admin.ait.example / admin123
                      </code>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={() =>
                      handleQuickLogin("aarav.mukherjee24@students.ait.example", "student123", "Aarav Mukherjee")
                    }
                    className="min-h-[48px] px-3 py-2.5 border border-border rounded-xl hover:bg-primary/5 hover:border-primary/40 transition-all group flex sm:flex-col items-center justify-between sm:justify-center gap-2 sm:gap-1 text-left sm:text-center disabled:opacity-50"
                  >
                    <div className="flex sm:flex-col items-center gap-2.5 sm:gap-1 min-w-0">
                      {quickLoadingRole === "Aarav Mukherjee" ? (
                        <Loader2 className="h-4 w-4 animate-spin text-primary shrink-0" />
                      ) : (
                        <GraduationCap className="h-4 w-4 text-primary group-hover:scale-110 transition-transform shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="text-xs sm:text-[11px] font-semibold text-foreground group-hover:text-primary leading-tight">
                          Aarav Mukherjee
                        </div>
                        <div className="text-[10px] sm:text-[9px] text-muted-foreground">
                          Student • Sem 5
                        </div>
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 text-muted-foreground sm:hidden shrink-0" />
                  </button>

                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={() =>
                      handleQuickLogin("ananya.sen@faculty.ait.example", "teacher123", "Dr. Ananya Sen")
                    }
                    className="min-h-[48px] px-3 py-2.5 border border-border rounded-xl hover:bg-primary/5 hover:border-primary/40 transition-all group flex sm:flex-col items-center justify-between sm:justify-center gap-2 sm:gap-1 text-left sm:text-center disabled:opacity-50"
                  >
                    <div className="flex sm:flex-col items-center gap-2.5 sm:gap-1 min-w-0">
                      {quickLoadingRole === "Dr. Ananya Sen" ? (
                        <Loader2 className="h-4 w-4 animate-spin text-primary shrink-0" />
                      ) : (
                        <Users className="h-4 w-4 text-primary group-hover:scale-110 transition-transform shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="text-xs sm:text-[11px] font-semibold text-foreground group-hover:text-primary leading-tight">
                          Dr. Ananya Sen
                        </div>
                        <div className="text-[10px] sm:text-[9px] text-muted-foreground">
                          Faculty • AI &amp; ML
                        </div>
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 text-muted-foreground sm:hidden shrink-0" />
                  </button>

                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={() =>
                      handleQuickLogin(
                        "sayan.bhattacharya@admin.ait.example",
                        "admin123",
                        "Dr. Sayan Bhattacharya"
                      )
                    }
                    className="min-h-[48px] px-3 py-2.5 border border-border rounded-xl hover:bg-primary/5 hover:border-primary/40 transition-all group flex sm:flex-col items-center justify-between sm:justify-center gap-2 sm:gap-1 text-left sm:text-center disabled:opacity-50"
                  >
                    <div className="flex sm:flex-col items-center gap-2.5 sm:gap-1 min-w-0">
                      {quickLoadingRole === "Dr. Sayan Bhattacharya" ? (
                        <Loader2 className="h-4 w-4 animate-spin text-primary shrink-0" />
                      ) : (
                        <ShieldCheck className="h-4 w-4 text-primary group-hover:scale-110 transition-transform shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="text-xs sm:text-[11px] font-semibold text-foreground group-hover:text-primary leading-tight">
                          Dr. S. Bhattacharya
                        </div>
                        <div className="text-[10px] sm:text-[9px] text-muted-foreground">
                          Administrator
                        </div>
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 text-muted-foreground sm:hidden shrink-0" />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Mobile Feature Highlights Footer Strip */}
          <div className="lg:hidden grid grid-cols-3 gap-2 text-center">
            <div className="p-2.5 rounded-xl bg-card/60 border border-border/60 space-y-1">
              <QrCode className="h-3.5 w-3.5 text-primary mx-auto" />
              <div className="text-[10px] font-medium text-muted-foreground">Live QR Check-In</div>
            </div>
            <div className="p-2.5 rounded-xl bg-card/60 border border-border/60 space-y-1">
              <CalendarDays className="h-3.5 w-3.5 text-primary mx-auto" />
              <div className="text-[10px] font-medium text-muted-foreground">Smart Timetable</div>
            </div>
            <div className="p-2.5 rounded-xl bg-card/60 border border-border/60 space-y-1">
              <Sparkles className="h-3.5 w-3.5 text-primary mx-auto" />
              <div className="text-[10px] font-medium text-muted-foreground">Upasthiti AI</div>
            </div>
          </div>

          {/* Footer */}
          <div className="text-center text-xs text-muted-foreground pb-2">
            <p>
              Need an institutional profile?{" "}
              <button
                type="button"
                className="text-primary hover:underline font-semibold py-1"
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
