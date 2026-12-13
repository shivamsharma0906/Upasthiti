import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  ShieldCheck, 
  KeyRound, 
  LogOut, 
  User, 
  Mail, 
  CheckCircle2, 
  AlertCircle, 
  Lock, 
  Eye, 
  EyeOff, 
  ArrowLeft,
  Building,
  AlertTriangle,
  RefreshCw,
  ExternalLink
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Separator } from '@/components/ui/separator';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from '@/hooks/use-toast';

export const TeacherSettings: React.FC = () => {
  const { user, changePassword, logout } = useAuth();
  const navigate = useNavigate();

  // Password Change Form State
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [showCurrentPass, setShowCurrentPass] = useState(false);
  const [showNewPass, setShowNewPass] = useState(false);
  const [showConfirmPass, setShowConfirmPass] = useState(false);

  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState('');

  // Handle Password Change
  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError('');
    setPasswordSuccess('');

    if (!currentPassword) {
      setPasswordError('Please provide your current password.');
      return;
    }

    if (!newPassword || newPassword.length < 6) {
      setPasswordError('New password must contain at least 6 characters.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError('New password and confirmation do not match.');
      return;
    }

    if (currentPassword === newPassword) {
      setPasswordError('New password cannot be the same as your current password.');
      return;
    }

    setIsUpdatingPassword(true);
    try {
      const res = await changePassword(currentPassword, newPassword);
      if (res.success) {
        setPasswordSuccess('Password updated successfully. Institutional credentials synchronized.');
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
        toast({
          title: 'Password Changed',
          description: 'Your account credentials have been updated securely.',
        });
        setTimeout(() => setPasswordSuccess(''), 5000);
      } else {
        setPasswordError(res.error || 'Failed to update password. Please verify current password.');
        toast({
          title: 'Update Failed',
          description: res.error || 'Password update rejected by authentication service.',
          variant: 'destructive',
        });
      }
    } catch (err: unknown) {
      setPasswordError(err instanceof Error ? err.message : 'Network error updating password.');
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
    toast({
      title: 'Signed Out',
      description: 'You have been safely disconnected from Upasthiti 2.0.',
    });
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-4xl mx-auto space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate('/teacher')}
            className="h-8 gap-1.5 text-xs text-muted-foreground hover:text-foreground border-border"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Dashboard
          </Button>
          <div className="flex flex-col">
            <h1 className="text-xl font-bold tracking-tight text-foreground font-heading">
              Account & Security Settings
            </h1>
            <p className="text-xs text-muted-foreground">
              Manage your credentials, institutional access privileges, and active session
            </p>
          </div>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => navigate('/teacher/profile')}
          className="h-8 gap-1.5 text-xs border-border"
        >
          <User className="h-3.5 w-3.5 text-primary" />
          View Profile
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
        {/* Left Column: Account Details & Session Control */}
        <div className="md:col-span-5 space-y-6">
          {/* Account Overview Card */}
          <Card className="border border-border shadow-xs bg-card">
            <CardHeader className="pb-3 border-b border-border/60">
              <div className="flex items-center gap-2">
                <Building className="h-4 w-4 text-primary" />
                <CardTitle className="text-sm font-semibold font-heading">
                  Account Status
                </CardTitle>
              </div>
              <CardDescription className="text-xs">
                Authentication profile & access privileges.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-5 space-y-4">
              <div className="space-y-1">
                <span className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
                  Current Institutional Email
                </span>
                <div className="text-xs font-mono font-medium text-foreground bg-muted/40 p-2.5 rounded-md border border-border/50 truncate">
                  {user?.email || 'Not provided'}
                </div>
              </div>

              <div className="flex items-center justify-between py-2 border-b border-border/40">
                <div className="flex flex-col">
                  <span className="text-xs font-semibold text-foreground">Account Status</span>
                  <span className="text-[11px] text-muted-foreground">Institutional directory sync</span>
                </div>
                <Badge variant="outline" className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20 text-xs py-0.5">
                  <CheckCircle2 className="h-3 w-3 mr-1" />
                  Active
                </Badge>
              </div>

              <div className="flex items-center justify-between py-2 border-b border-border/40">
                <div className="flex flex-col">
                  <span className="text-xs font-semibold text-foreground">System Role</span>
                  <span className="text-[11px] text-muted-foreground">Authority Level</span>
                </div>
                <Badge variant="outline" className="font-mono text-xs uppercase bg-primary/10 text-primary border-primary/20">
                  {user?.role || 'teacher'}
                </Badge>
              </div>

              {user?.employeeId && (
                <div className="flex items-center justify-between py-2 border-b border-border/40">
                  <div className="flex flex-col">
                    <span className="text-xs font-semibold text-foreground">Employee ID</span>
                    <span className="text-[11px] text-muted-foreground">Campus Identification</span>
                  </div>
                  <span className="text-xs font-mono font-bold text-foreground">
                    {user.employeeId}
                  </span>
                </div>
              )}

              <div className="pt-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => navigate('/teacher/profile')}
                  className="w-full text-xs justify-between h-9 border-border hover:bg-muted"
                >
                  <span className="flex items-center gap-2">
                    <User className="h-3.5 w-3.5 text-primary" />
                    Manage Faculty Profile
                  </span>
                  <ExternalLink className="h-3 w-3 text-muted-foreground" />
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* Session Termination Card */}
          <Card className="border border-rose-500/20 shadow-xs bg-card">
            <CardHeader className="pb-3 border-b border-rose-500/10 bg-rose-500/5">
              <div className="flex items-center gap-2">
                <LogOut className="h-4 w-4 text-rose-600 dark:text-rose-400" />
                <CardTitle className="text-sm font-semibold font-heading text-rose-900 dark:text-rose-200">
                  Authenticated Session
                </CardTitle>
              </div>
              <CardDescription className="text-xs text-rose-700/80 dark:text-rose-300/80">
                Safely disconnect and clear active credentials on this device.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-5 space-y-3">
              <p className="text-xs text-muted-foreground leading-relaxed">
                Ending your session will remove your authentication tokens from local storage and require you to sign in again to access academic operations.
              </p>
              <Button
                variant="destructive"
                onClick={handleLogout}
                className="w-full text-xs h-9 gap-2 font-medium"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out of All Sessions
              </Button>
            </CardContent>
          </Card>
        </div>

        {/* Right Column: Security & Password Management */}
        <div className="md:col-span-7 space-y-6">
          <Card className="border border-border shadow-xs bg-card">
            <CardHeader className="pb-3 border-b border-border/60">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-primary" />
                <CardTitle className="text-sm font-semibold font-heading">
                  Security & Password
                </CardTitle>
              </div>
              <CardDescription className="text-xs">
                Update your login password. Required to protect student attendance and grading records.
              </CardDescription>
            </CardHeader>

            <form onSubmit={handleChangePassword}>
              <CardContent className="p-5 space-y-4">
                {passwordError && (
                  <Alert variant="destructive" className="py-2.5 text-xs">
                    <AlertCircle className="h-3.5 w-3.5" />
                    <AlertTitle className="text-xs font-semibold">Security Error</AlertTitle>
                    <AlertDescription>{passwordError}</AlertDescription>
                  </Alert>
                )}

                {passwordSuccess && (
                  <Alert className="border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 py-2.5">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    <AlertTitle className="text-xs font-semibold">Credentials Updated</AlertTitle>
                    <AlertDescription className="text-xs">{passwordSuccess}</AlertDescription>
                  </Alert>
                )}

                {/* Current Password */}
                <div className="space-y-1.5">
                  <Label htmlFor="current-pass" className="text-xs font-medium text-foreground">
                    Current Password <span className="text-destructive">*</span>
                  </Label>
                  <div className="relative">
                    <Input
                      id="current-pass"
                      type={showCurrentPass ? 'text' : 'password'}
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Enter current password"
                      className="h-9 text-xs pr-9 font-mono"
                      autoComplete="current-password"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrentPass(!showCurrentPass)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      title={showCurrentPass ? 'Hide password' : 'Show password'}
                    >
                      {showCurrentPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <Separator className="my-2" />

                {/* New Password */}
                <div className="space-y-1.5">
                  <Label htmlFor="new-pass" className="text-xs font-medium text-foreground">
                    New Password <span className="text-destructive">*</span>
                  </Label>
                  <div className="relative">
                    <Input
                      id="new-pass"
                      type={showNewPass ? 'text' : 'password'}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="At least 6 characters"
                      className="h-9 text-xs pr-9 font-mono"
                      autoComplete="new-password"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPass(!showNewPass)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      title={showNewPass ? 'Hide password' : 'Show password'}
                    >
                      {showNewPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Must be at least 6 characters long and distinct from previous credentials.
                  </p>
                </div>

                {/* Confirm New Password */}
                <div className="space-y-1.5">
                  <Label htmlFor="confirm-pass" className="text-xs font-medium text-foreground">
                    Confirm New Password <span className="text-destructive">*</span>
                  </Label>
                  <div className="relative">
                    <Input
                      id="confirm-pass"
                      type={showConfirmPass ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter new password"
                      className="h-9 text-xs pr-9 font-mono"
                      autoComplete="new-password"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPass(!showConfirmPass)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      title={showConfirmPass ? 'Hide password' : 'Show password'}
                    >
                      {showConfirmPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                {/* Security Advisory Notice */}
                <div className="p-3 bg-muted/40 rounded-md border border-border/60 text-xs text-muted-foreground flex items-start gap-2.5">
                  <Lock className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <span className="font-semibold text-foreground">Institutional Security Standard</span>
                    <p className="text-[11px] leading-relaxed">
                      Password updates take effect immediately across all institutional services, mobile OTP handshakes, and attendance portals.
                    </p>
                  </div>
                </div>
              </CardContent>

              <CardFooter className="p-4 border-t border-border/60 bg-muted/20 flex items-center justify-between">
                <span className="text-[11px] text-muted-foreground">
                  Saved directly to institutional database
                </span>
                <Button
                  type="submit"
                  size="sm"
                  disabled={isUpdatingPassword || !currentPassword || !newPassword || !confirmPassword}
                  className="h-8 text-xs gap-1.5 font-semibold"
                >
                  {isUpdatingPassword ? (
                    <>
                      <RefreshCw className="h-3 w-3 animate-spin" />
                      Updating...
                    </>
                  ) : (
                    <>
                      <KeyRound className="h-3.5 w-3.5" />
                      Update Password
                    </>
                  )}
                </Button>
              </CardFooter>
            </form>
          </Card>
        </div>
      </div>
    </div>
  );
};

export default TeacherSettings;
