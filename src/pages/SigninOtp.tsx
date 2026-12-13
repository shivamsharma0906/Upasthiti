import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { motion } from "framer-motion";
import { Link, Navigate } from "react-router-dom";
import { useAuth, isStudentProfileComplete } from "@/contexts/AuthContext";
import { InputOTP, InputOTPGroup, InputOTPSlot, InputOTPSeparator } from "@/components/ui/input-otp";
import { toast } from "@/hooks/use-toast";
import { ArrowLeft, KeyRound, Loader2, Sparkles, CheckCircle2 } from "lucide-react";

export default function SigninOtp() {
  const [contact, setContact] = useState("");
  const [otp, setOtp] = useState("");
  const [step, setStep] = useState<"contact" | "otp">("contact");
  const [isSending, setIsSending] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [demoCode, setDemoCode] = useState<string | null>(null);

  const { user, sendOtp, verifyOtp } = useAuth();
  const showDemoControls = import.meta.env.DEV || import.meta.env.VITE_ENABLE_DEMO_LOGIN === "true";

  // Redirect if already logged in
  if (user) {
    const redirectPath = user.role === "student"
      ? (isStudentProfileComplete(user) ? "/student" : "/student/complete-profile")
      : (user.role === "teacher" ? "/teacher" : "/admin");
    return <Navigate to={redirectPath} replace />;
  }

  const handleSendOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!contact.trim()) {
      toast({
        title: "Input Required",
        description: "Please enter your mobile number or registered email.",
        variant: "destructive",
      });
      return;
    }

    setIsSending(true);
    try {
      const result = await sendOtp(contact.trim());
      if (result.success) {
        setDemoCode(result.code || null);
        setStep("otp");
        toast({
          title: "OTP Dispatched",
          description: result.code
            ? `Verification code sent to ${contact}. Preview code: ${result.code}.`
            : `A 6-digit verification code has been sent to ${contact}.`,
        });
      } else {
        toast({
          title: "Failed to Send OTP",
          description: result.error || "Could not find an account associated with this contact.",
          variant: "destructive",
        });
      }
    } finally {
      setIsSending(false);
    }
  };

  const handleVerifyOtp = async (e?: React.FormEvent, codeOverride?: string) => {
    if (e) e.preventDefault();
    const targetCode = codeOverride ?? otp;
    if (targetCode.length < 6) {
      toast({
        title: "Incomplete Code",
        description: "Please enter the complete 6-digit OTP.",
        variant: "destructive",
      });
      return;
    }

    setIsVerifying(true);
    try {
      const result = await verifyOtp(contact.trim(), targetCode);
      if (result.success) {
        toast({
          title: "Authenticated with OTP",
          description: "Welcome to Upasthiti Academic Portal.",
        });
      } else {
        toast({
          title: "Verification Failed",
          description: result.error || "The OTP code is invalid or has expired.",
          variant: "destructive",
        });
      }
    } finally {
      setIsVerifying(false);
    }
  };

  const handleQuickContact = (val: string) => {
    setContact(val);
  };

  return (
    <div className="min-h-screen app-canvas-bg flex relative overflow-hidden items-center justify-center p-4">
      {/* Background Ambience */}
      <div className="absolute top-[-20%] left-[-10%] w-[60%] h-[60%] rounded-full bg-primary/15 blur-[120px] pointer-events-none" />
      <div className="absolute bottom-[-20%] right-[-10%] w-[60%] h-[60%] rounded-full bg-indigo-500/15 blur-[120px] pointer-events-none" />

      <div className="w-full max-w-[440px] space-y-6 relative z-10">
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          className="text-center space-y-3"
        >
          <div className="mx-auto w-16 h-16 bg-card/90 backdrop-blur-md rounded-2xl flex items-center justify-center border border-primary/20 shadow-brand-soft">
            <img src="/उpasthiti_SVG.svg" alt="उpasthiti" className="w-10 h-10 object-contain" />
          </div>
          <div>
            <h1 className="text-2xl font-bold font-heading tracking-tight text-foreground">
              Sign In with OTP
            </h1>
            <p className="text-muted-foreground text-xs">
              Passwordless login via one-time verification code
            </p>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.1 }}
        >
          <Card className="border-border/80 bg-card/95 shadow-elevated backdrop-blur-sm rounded-2xl">
            <CardHeader className="space-y-1 pb-4">
              <CardTitle className="text-lg">
                {step === "contact" ? "Enter Mobile or Email" : "Enter Verification Code"}
              </CardTitle>
              <CardDescription className="text-xs">
                {step === "contact"
                  ? "Enter your registered college email or mobile number"
                  : `Verification code sent to ${contact}`}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {step === "contact" ? (
                <form onSubmit={handleSendOtp} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="contact" className="text-xs font-semibold">
                      Mobile / Email / Roll Number
                    </Label>
                    <Input
                      id="contact"
                      type="text"
                      placeholder="e.g. aarav.mukherjee24@students.ait.example or AIT-2024-AIML-001"
                      value={contact}
                      onChange={(e) => setContact(e.target.value)}
                      className="h-10 text-xs"
                      required
                    />
                  </div>

                  {/* Synthetic Showcase Profiles Quick Select (Development Only) */}
                  {showDemoControls && (
                  <div className="space-y-1.5 pt-1">
                    <span className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">
                      Synthetic Profiles Quick Select:
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleQuickContact("aarav.mukherjee24@students.ait.example")}
                        className="text-[11px] px-2 py-0.5 rounded bg-primary/10 text-primary hover:bg-primary/20 transition-colors"
                      >
                        Aarav Mukherjee (Student)
                      </button>
                      <button
                        type="button"
                        onClick={() => handleQuickContact("ananya.sen@faculty.ait.example")}
                        className="text-[11px] px-2 py-0.5 rounded bg-primary/10 text-primary hover:bg-primary/20 transition-colors"
                      >
                        Dr. Ananya Sen (Faculty)
                      </button>
                      <button
                        type="button"
                        onClick={() => handleQuickContact("sayan.bhattacharya@admin.ait.example")}
                        className="text-[11px] px-2 py-0.5 rounded bg-primary/10 text-primary hover:bg-primary/20 transition-colors"
                      >
                        Dr. Sayan Bhattacharya (Admin)
                      </button>
                    </div>
                  </div>
                  )}

                  <Button
                    type="submit"
                    className="w-full h-10 text-xs font-semibold"
                    disabled={isSending}
                  >
                    {isSending ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin mr-2" />
                        Sending Verification Code...
                      </>
                    ) : (
                      "Send OTP Code"
                    )}
                  </Button>
                </form>
              ) : (
                <form onSubmit={handleVerifyOtp} className="space-y-4">
                  {demoCode && (
                    <div className="p-2.5 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-between text-xs">
                      <span className="text-primary font-medium flex items-center gap-1.5">
                        <Sparkles className="h-3.5 w-3.5 text-primary" />
                        Demo Code: <strong className="font-mono">{demoCode}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setOtp(demoCode);
                          void handleVerifyOtp(undefined, demoCode);
                        }}
                        className="text-[11px] underline text-primary font-semibold hover:opacity-80"
                      >
                        Auto-fill & Login
                      </button>
                    </div>
                  )}

                  <div className="flex flex-col items-center justify-center space-y-2 py-2">
                    <Label className="text-xs font-semibold">6-Digit One-Time Password</Label>
                    <InputOTP
                      maxLength={6}
                      value={otp}
                      onChange={(val) => {
                        setOtp(val);
                        if (val.length === 6) {
                          void handleVerifyOtp(undefined, val);
                        }
                      }}
                    >
                      <InputOTPGroup>
                        <InputOTPSlot index={0} />
                        <InputOTPSlot index={1} />
                        <InputOTPSlot index={2} />
                      </InputOTPGroup>
                      <InputOTPSeparator />
                      <InputOTPGroup>
                        <InputOTPSlot index={3} />
                        <InputOTPSlot index={4} />
                        <InputOTPSlot index={5} />
                      </InputOTPGroup>
                    </InputOTP>
                  </div>

                  <Button
                    type="submit"
                    className="w-full h-10 text-xs font-semibold"
                    disabled={isVerifying || otp.length < 6}
                  >
                    {isVerifying ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin mr-2" />
                        Verifying...
                      </>
                    ) : (
                      "Verify & Sign In"
                    )}
                  </Button>

                  <div className="flex justify-between items-center text-xs pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setStep("contact");
                        setOtp("");
                      }}
                      className="text-muted-foreground hover:text-foreground flex items-center gap-1"
                    >
                      <ArrowLeft className="h-3 w-3" />
                      Change Contact
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSendOtp()}
                      className="text-primary hover:underline font-medium"
                      disabled={isSending}
                    >
                      Resend OTP
                    </button>
                  </div>
                </form>
              )}

              <div className="pt-3 border-t border-border text-center text-xs text-muted-foreground">
                Prefer standard password login?{" "}
                <Link to="/login" className="text-primary hover:underline font-semibold ml-1">
                  Sign In with Password
                </Link>
              </div>
            </CardContent>
          </Card>
        </motion.div>
      </div>
    </div>
  );
}
