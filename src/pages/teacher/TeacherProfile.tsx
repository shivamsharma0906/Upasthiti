import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  User, 
  Mail, 
  Phone, 
  Building2, 
  Briefcase, 
  GraduationCap, 
  Calendar, 
  Clock, 
  ShieldCheck, 
  Lock, 
  Edit3, 
  Save, 
  X, 
  Camera, 
  AlertCircle, 
  CheckCircle2, 
  RefreshCw,
  ArrowLeft,
  KeyRound,
  IdCard,
  AlertTriangle
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from '@/hooks/use-toast';

export const TeacherProfile: React.FC = () => {
  const { user, updateFacultyProfile, refreshFacultyProfile } = useAuth();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [isLoadingProfile, setIsLoadingProfile] = useState<boolean>(true);
  const [profileFetchError, setProfileFetchError] = useState<string | null>(null);

  const [isEditing, setIsEditing] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [successMessage, setSuccessMessage] = useState<string>('');
  const [showUnsavedPrompt, setShowUnsavedPrompt] = useState<boolean>(false);

  // Editable Form State
  const [name, setName] = useState<string>('');
  const [personalEmail, setPersonalEmail] = useState<string>('');
  const [phone, setPhone] = useState<string>('');
  const [avatar, setAvatar] = useState<string>('');

  // Initial load from authoritative backend API
  const loadProfile = useCallback(async () => {
    setIsLoadingProfile(true);
    setProfileFetchError(null);
    try {
      const refreshed = await refreshFacultyProfile();
      if (refreshed) {
        setName(refreshed.name || '');
        setPersonalEmail(refreshed.personalEmail || '');
        setPhone(refreshed.phone || '');
        setAvatar(refreshed.avatar || '');
      } else if (user) {
        setName(user.name || '');
        setPersonalEmail(user.personalEmail || '');
        setPhone(user.phone || '');
        setAvatar(user.avatar || '');
      }
    } catch (err: unknown) {
      console.error('Error fetching authoritative profile:', err);
      setProfileFetchError(err instanceof Error ? err.message : 'Could not synchronize profile with institutional records.');
    } finally {
      setIsLoadingProfile(false);
    }
  }, [refreshFacultyProfile, user]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  // Sync state whenever user context updates
  useEffect(() => {
    if (user && !isEditing) {
      setName(user.name || '');
      setPersonalEmail(user.personalEmail || '');
      setPhone(user.phone || '');
      setAvatar(user.avatar || '');
    }
  }, [user, isEditing]);

  // Compute initials for deterministic avatar fallback
  const facultyInitials = useMemo(() => {
    if (!user?.name?.trim()) return 'FC';
    const parts = user.name.trim().split(/\s+/);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }, [user?.name]);

  // Detect dirty unsaved form changes
  const isDirty = useMemo(() => {
    const origName = user?.name || '';
    const origPersonalEmail = user?.personalEmail || '';
    const origPhone = user?.phone || '';
    const origAvatar = user?.avatar || '';

    return (
      name.trim() !== origName.trim() ||
      personalEmail.trim() !== origPersonalEmail.trim() ||
      phone.trim() !== origPhone.trim() ||
      avatar !== origAvatar
    );
  }, [name, personalEmail, phone, avatar, user]);

  const handleAvatarFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 5 * 1024 * 1024) {
        toast({
          title: 'File Too Large',
          description: 'Profile photo must be less than 5MB.',
          variant: 'destructive'
        });
        return;
      }
      const reader = new FileReader();
      reader.onload = (event) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          const MAX_DIM = 256;
          let width = img.width;
          let height = img.height;
          if (width > height) {
            if (width > MAX_DIM) {
              height *= MAX_DIM / width;
              width = MAX_DIM;
            }
          } else {
            if (height > MAX_DIM) {
              width *= MAX_DIM / height;
              height = MAX_DIM;
            }
          }
          canvas.width = Math.round(width);
          canvas.height = Math.round(height);
          const ctx = canvas.getContext('2d');
          ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
          setAvatar(dataUrl);
        };
        img.src = event.target?.result as string;
      };
      reader.readAsDataURL(file);
    }
  };

  const handleCancelEdit = () => {
    if (isDirty) {
      setShowUnsavedPrompt(true);
      return;
    }
    resetForm();
  };

  const resetForm = () => {
    setName(user?.name || '');
    setPersonalEmail(user?.personalEmail || '');
    setPhone(user?.phone || '');
    setAvatar(user?.avatar || '');
    setErrorMessage('');
    setIsEditing(false);
    setShowUnsavedPrompt(false);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    setSuccessMessage('');

    if (!name.trim()) {
      setErrorMessage('Faculty full name cannot be blank.');
      return;
    }

    if (personalEmail.trim()) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(personalEmail.trim())) {
        setErrorMessage('Please enter a valid personal email address or leave blank.');
        return;
      }
    }

    if (phone.trim()) {
      const phoneDigits = phone.replace(/\D/g, '');
      if (phoneDigits.length < 10) {
        setErrorMessage('Please provide a valid contact number (at least 10 digits).');
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const result = await updateFacultyProfile({
        name: name.trim(),
        personalEmail: personalEmail.trim() || undefined,
        phone: phone.trim() || undefined,
        avatar: avatar || undefined
      });

      if (result.success) {
        setSuccessMessage('Faculty profile updated and synchronized with institutional records.');
        setIsEditing(false);
        toast({
          title: 'Profile Updated',
          description: 'Your changes have been saved to the institutional backend.'
        });
        // Clear success message after 4s
        setTimeout(() => setSuccessMessage(''), 4000);
      } else {
        setErrorMessage(result.error || 'Failed to update profile. Please verify your connection.');
        toast({
          title: 'Update Failed',
          description: result.error || 'Unable to update faculty profile.',
          variant: 'destructive'
        });
      }
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : 'Unexpected network error.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoadingProfile && !user) {
    return (
      <div className="p-6 max-w-5xl mx-auto space-y-6">
        <div className="flex items-center gap-3">
          <Skeleton className="h-9 w-24" />
          <Skeleton className="h-6 w-48" />
        </div>
        <Card className="border border-border">
          <CardHeader className="p-6">
            <div className="flex items-center gap-4">
              <Skeleton className="h-20 w-20 rounded-full" />
              <div className="space-y-2">
                <Skeleton className="h-6 w-48" />
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-4 w-64" />
              </div>
            </div>
          </CardHeader>
        </Card>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Skeleton className="h-64 w-full rounded-lg" />
          <Skeleton className="h-64 w-full rounded-lg" />
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-5xl mx-auto space-y-6">
      {/* Top Breadcrumb & Action Header */}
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
              Faculty Profile
            </h1>
            <p className="text-xs text-muted-foreground">
              Official institutional record and self-service faculty details
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <Button
            variant="outline"
            size="sm"
            onClick={loadProfile}
            disabled={isLoadingProfile}
            className="h-8 gap-1.5 text-xs text-muted-foreground hover:text-foreground border-border"
            title="Reload profile from server"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isLoadingProfile ? 'animate-spin' : ''}`} />
            Sync
          </Button>
          {!isEditing ? (
            <Button
              size="sm"
              onClick={() => setIsEditing(true)}
              className="h-8 gap-1.5 text-xs font-semibold shadow-xs"
            >
              <Edit3 className="h-3.5 w-3.5" />
              Edit Profile
            </Button>
          ) : (
            <Button
              variant="outline"
              size="sm"
              onClick={handleCancelEdit}
              disabled={isSubmitting}
              className="h-8 gap-1.5 text-xs text-muted-foreground hover:text-foreground border-border"
            >
              <X className="h-3.5 w-3.5" />
              Cancel
            </Button>
          )}
        </div>
      </div>

      {/* Profile Sync Error Banner */}
      {profileFetchError && (
        <Alert variant="destructive" className="py-2.5">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle className="text-xs font-semibold">Synchronization Warning</AlertTitle>
          <AlertDescription className="text-xs flex items-center justify-between">
            <span>{profileFetchError}</span>
            <Button
              variant="outline"
              size="sm"
              onClick={loadProfile}
              className="h-6 text-[11px] ml-2 px-2 border-destructive/40 text-destructive hover:bg-destructive/10"
            >
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {/* Success Notification */}
      {successMessage && (
        <Alert className="border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 py-2.5">
          <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          <AlertTitle className="text-xs font-semibold">Changes Synchronized</AlertTitle>
          <AlertDescription className="text-xs">{successMessage}</AlertDescription>
        </Alert>
      )}

      {/* Unsaved Changes Confirmation Modal / Warning */}
      {showUnsavedPrompt && (
        <Alert className="border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200 py-3">
          <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          <AlertTitle className="text-xs font-semibold">Unsaved Changes Detected</AlertTitle>
          <AlertDescription className="text-xs mt-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <span>You have modified profile fields that have not been saved to the institution database.</span>
            <div className="flex items-center gap-2 shrink-0">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowUnsavedPrompt(false)}
                className="h-7 text-xs border-amber-500/30 text-amber-900 dark:text-amber-200 hover:bg-amber-500/20"
              >
                Keep Editing
              </Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={resetForm}
                className="h-7 text-xs"
              >
                Discard Changes
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      )}

      {/* Faculty Identity Card (Header Banner) */}
      <Card className="border border-border shadow-xs overflow-hidden bg-card">
        <div className="h-24 bg-gradient-to-r from-primary/15 via-primary/5 to-muted border-b border-border/50 relative" />
        <CardContent className="px-6 pb-6 pt-0 relative">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 -mt-12">
            <div className="flex flex-col sm:flex-row items-center sm:items-end gap-4 text-center sm:text-left">
              {/* Profile Photo / Deterministic Initials */}
              <div className="relative group">
                <div className="h-24 w-24 rounded-full border-4 border-card shadow-md bg-muted flex items-center justify-center overflow-hidden font-mono text-xl font-bold text-primary">
                  {avatar || user?.avatar ? (
                    <img 
                      src={avatar || user?.avatar} 
                      alt={user?.name || 'Faculty'} 
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span>{facultyInitials}</span>
                  )}
                </div>

                {isEditing && (
                  <>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleAvatarFile}
                      className="hidden"
                      id="faculty-avatar-upload"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="absolute bottom-0 right-0 p-1.5 rounded-full bg-primary text-primary-foreground shadow-md hover:bg-primary/90 transition-colors"
                      title="Upload new profile picture"
                    >
                      <Camera className="h-3.5 w-3.5" />
                    </button>
                  </>
                )}
              </div>

              <div className="space-y-1">
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                  <h2 className="text-xl font-bold text-foreground">
                    {user?.name || 'Authenticated Faculty'}
                  </h2>
                  <Badge variant="outline" className="bg-primary/10 text-primary border-primary/20 text-[11px] font-medium py-0.5">
                    <ShieldCheck className="h-3 w-3 mr-1" />
                    Verified Faculty
                  </Badge>
                </div>

                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-3 text-xs text-muted-foreground font-mono">
                  {user?.employeeId ? (
                    <span className="flex items-center gap-1 text-foreground/80">
                      <IdCard className="h-3.5 w-3.5 text-muted-foreground" />
                      ID: <span className="font-semibold text-foreground">{user.employeeId}</span>
                    </span>
                  ) : (
                    <span className="text-muted-foreground/70">ID: Not provided</span>
                  )}
                  <span>•</span>
                  <span>{user?.department || 'Department not assigned'}</span>
                  {user?.designation && (
                    <>
                      <span>•</span>
                      <span className="text-foreground/90 font-medium">{user.designation}</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-center sm:justify-end gap-2 text-xs">
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate('/teacher/settings')}
                className="h-8 text-xs gap-1.5 border-border text-muted-foreground hover:text-foreground"
              >
                <KeyRound className="h-3.5 w-3.5" />
                Account Settings
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Main Profile Grid */}
      <form onSubmit={handleSaveProfile}>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Column: Personal Information (Self-Service Editable) */}
          <div className="lg:col-span-6 space-y-6">
            <Card className="border border-border shadow-xs bg-card">
              <CardHeader className="pb-3 border-b border-border/60">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <User className="h-4 w-4 text-primary" />
                    <CardTitle className="text-sm font-semibold font-heading">
                      Personal Information
                    </CardTitle>
                  </div>
                  {isEditing ? (
                    <Badge variant="outline" className="text-[10px] text-amber-600 dark:text-amber-400 border-amber-500/30 bg-amber-500/10">
                      Editing Permitted Fields
                    </Badge>
                  ) : (
                    <Badge variant="secondary" className="text-[10px] font-normal">
                      Self-Service
                    </Badge>
                  )}
                </div>
                <CardDescription className="text-xs">
                  Basic contact details and identification permitted for instructor modification.
                </CardDescription>
              </CardHeader>

              <CardContent className="p-5 space-y-4">
                {errorMessage && (
                  <Alert variant="destructive" className="py-2 text-xs">
                    <AlertCircle className="h-3.5 w-3.5" />
                    <AlertDescription>{errorMessage}</AlertDescription>
                  </Alert>
                )}

                {/* Full Name */}
                <div className="space-y-1.5">
                  <Label htmlFor="faculty-name" className="text-xs font-medium text-foreground">
                    Full Name <span className="text-destructive">*</span>
                  </Label>
                  {isEditing ? (
                    <Input
                      id="faculty-name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Dr. Jane Doe"
                      className="h-9 text-xs"
                      required
                    />
                  ) : (
                    <div className="text-xs font-medium text-foreground py-2 px-3 bg-muted/40 rounded-md border border-border/50">
                      {user?.name || 'Not provided'}
                    </div>
                  )}
                </div>

                {/* College / Institution Email (Read-Only) */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="inst-email" className="text-xs font-medium text-foreground flex items-center gap-1">
                      Institutional Email
                      <span title="Institution-controlled" className="inline-flex items-center">
                        <Lock className="h-3 w-3 text-muted-foreground" />
                      </span>
                    </Label>
                    <span className="text-[10px] font-mono text-muted-foreground uppercase">Read-Only</span>
                  </div>
                  <div className="text-xs font-mono text-foreground/90 py-2 px-3 bg-muted/70 rounded-md border border-border/80 flex items-center justify-between select-all">
                    <span>{user?.email || 'Not provided'}</span>
                    <Badge variant="outline" className="text-[9px] font-mono bg-background text-muted-foreground border-border py-0">
                      Primary Auth
                    </Badge>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Institutional email cannot be edited self-service. Contact your campus IT Admin to update.
                  </p>
                </div>

                {/* Personal Alternate Email */}
                <div className="space-y-1.5">
                  <Label htmlFor="personal-email" className="text-xs font-medium text-foreground">
                    Personal / Alternate Email
                  </Label>
                  {isEditing ? (
                    <Input
                      id="personal-email"
                      type="email"
                      value={personalEmail}
                      onChange={(e) => setPersonalEmail(e.target.value)}
                      placeholder="e.g. personal.name@gmail.com"
                      className="h-9 text-xs font-mono"
                    />
                  ) : (
                    <div className="text-xs font-mono py-2 px-3 bg-muted/40 rounded-md border border-border/50">
                      {user?.personalEmail ? (
                        <span className="text-foreground">{user.personalEmail}</span>
                      ) : (
                        <span className="text-muted-foreground italic">Not provided</span>
                      )}
                    </div>
                  )}
                  <p className="text-[11px] text-muted-foreground">
                    Used for emergency OTP recovery and critical institutional notices.
                  </p>
                </div>

                {/* Phone Number */}
                <div className="space-y-1.5">
                  <Label htmlFor="phone-number" className="text-xs font-medium text-foreground">
                    Contact Phone Number
                  </Label>
                  {isEditing ? (
                    <Input
                      id="phone-number"
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="e.g. +91 98765 43210"
                      className="h-9 text-xs font-mono"
                    />
                  ) : (
                    <div className="text-xs font-mono py-2 px-3 bg-muted/40 rounded-md border border-border/50">
                      {user?.phone ? (
                        <span className="text-foreground">{user.phone}</span>
                      ) : (
                        <span className="text-muted-foreground italic">Not provided</span>
                      )}
                    </div>
                  )}
                </div>

                {/* Faculty Internal ID */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-medium text-foreground flex items-center gap-1">
                      System User ID
                      <Lock className="h-3 w-3 text-muted-foreground" />
                    </Label>
                    <span className="text-[10px] font-mono text-muted-foreground">Internal UUID</span>
                  </div>
                  <div className="text-xs font-mono text-muted-foreground py-2 px-3 bg-muted/60 rounded-md border border-border/60 truncate select-all">
                    {user?.id || 'Not provided'}
                  </div>
                </div>
              </CardContent>

              {isEditing && (
                <CardFooter className="p-4 border-t border-border/60 bg-muted/20 flex items-center justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleCancelEdit}
                    disabled={isSubmitting}
                    className="h-8 text-xs"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={isSubmitting || !isDirty}
                    className="h-8 text-xs gap-1.5 font-semibold"
                  >
                    {isSubmitting ? (
                      <>
                        <RefreshCw className="h-3 w-3 animate-spin" />
                        Saving...
                      </>
                    ) : (
                      <>
                        <Save className="h-3 w-3" />
                        Save Changes
                      </>
                    )}
                  </Button>
                </CardFooter>
              )}
            </Card>
          </div>

          {/* Right Column: Academic & Institutional Information (Read-Only) */}
          <div className="lg:col-span-6 space-y-6">
            <Card className="border border-border shadow-xs bg-card">
              <CardHeader className="pb-3 border-b border-border/60">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Building2 className="h-4 w-4 text-primary" />
                    <CardTitle className="text-sm font-semibold font-heading">
                      Academic & Institutional
                    </CardTitle>
                  </div>
                  <Badge variant="outline" className="text-[10px] font-mono bg-muted/60 text-muted-foreground border-border/80 flex items-center gap-1">
                    <Lock className="h-2.5 w-2.5" />
                    Registrar Controlled
                  </Badge>
                </div>
                <CardDescription className="text-xs">
                  Official department designation, academic tenure, and institutional assignment.
                </CardDescription>
              </CardHeader>

              <CardContent className="p-5 space-y-4">
                {/* Employee ID */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-medium text-foreground flex items-center gap-1">
                      Faculty / Employee ID
                      <Lock className="h-3 w-3 text-muted-foreground" />
                    </Label>
                    <span className="text-[10px] font-mono text-muted-foreground">Immutable</span>
                  </div>
                  <div className="text-xs font-mono font-semibold py-2 px-3 bg-muted/50 rounded-md border border-border/70 flex items-center justify-between">
                    {user?.employeeId ? (
                      <span className="text-foreground">{user.employeeId}</span>
                    ) : (
                      <span className="text-muted-foreground font-normal italic">Not provided</span>
                    )}
                    <span className="text-[10px] text-muted-foreground font-sans">Official Record</span>
                  </div>
                </div>

                {/* Department */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-medium text-foreground flex items-center gap-1">
                      Department
                      <Lock className="h-3 w-3 text-muted-foreground" />
                    </Label>
                    <span className="text-[10px] font-mono text-muted-foreground">Admin Assigned</span>
                  </div>
                  <div className="text-xs py-2 px-3 bg-muted/50 rounded-md border border-border/70">
                    {user?.department ? (
                      <span className="font-medium text-foreground">{user.department}</span>
                    ) : (
                      <span className="text-muted-foreground italic">Not provided</span>
                    )}
                  </div>
                </div>

                {/* Designation */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-medium text-foreground flex items-center gap-1">
                      Designation / Cadre
                      <Lock className="h-3 w-3 text-muted-foreground" />
                    </Label>
                    <span className="text-[10px] font-mono text-muted-foreground">Official Title</span>
                  </div>
                  <div className="text-xs py-2 px-3 bg-muted/50 rounded-md border border-border/70">
                    {user?.designation ? (
                      <span className="font-medium text-foreground">{user.designation}</span>
                    ) : (
                      <span className="text-muted-foreground italic">Not provided</span>
                    )}
                  </div>
                </div>

                {/* Program / Course Responsibility */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-medium text-foreground flex items-center gap-1">
                      Program / Faculty Stream
                      <Lock className="h-3 w-3 text-muted-foreground" />
                    </Label>
                    <span className="text-[10px] font-mono text-muted-foreground">Curriculum</span>
                  </div>
                  <div className="text-xs py-2 px-3 bg-muted/50 rounded-md border border-border/70">
                    {user?.program ? (
                      <span className="font-medium text-foreground">{user.program}</span>
                    ) : (
                      <span className="text-muted-foreground italic">Not provided</span>
                    )}
                  </div>
                </div>

                {/* Academic Session */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-medium text-foreground flex items-center gap-1">
                      Active Academic Session
                      <Lock className="h-3 w-3 text-muted-foreground" />
                    </Label>
                    <span className="text-[10px] font-mono text-muted-foreground">Current Term</span>
                  </div>
                  <div className="text-xs font-mono py-2 px-3 bg-muted/50 rounded-md border border-border/70 flex items-center justify-between">
                    {user?.academicSession ? (
                      <span className="font-semibold text-foreground">{user.academicSession}</span>
                    ) : (
                      <span className="text-muted-foreground font-normal italic">Not provided</span>
                    )}
                    <span className="text-[10px] text-muted-foreground font-sans">Institutional Cycle</span>
                  </div>
                </div>

                {/* Joining Date */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-medium text-foreground flex items-center gap-1">
                      Joining Date
                      <Lock className="h-3 w-3 text-muted-foreground" />
                    </Label>
                    <span className="text-[10px] font-mono text-muted-foreground">Service Record</span>
                  </div>
                  <div className="text-xs font-mono py-2 px-3 bg-muted/50 rounded-md border border-border/70">
                    {user?.joiningDate ? (
                      <span className="text-foreground">{user.joiningDate}</span>
                    ) : (
                      <span className="text-muted-foreground italic">Not provided</span>
                    )}
                  </div>
                </div>
              </CardContent>

              <CardFooter className="p-4 border-t border-border/60 bg-muted/15 flex items-center gap-2 text-xs text-muted-foreground">
                <Lock className="h-3.5 w-3.5 text-muted-foreground/80 shrink-0" />
                <span>
                  Academic affiliations and employee designations are managed by the Dean's Office / HR. To submit a correction, please consult institutional records.
                </span>
              </CardFooter>
            </Card>

            {/* Account & Security Governance Card */}
            <Card className="border border-border shadow-xs bg-card">
              <CardHeader className="pb-3 border-b border-border/60">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-primary" />
                  <CardTitle className="text-sm font-semibold font-heading">
                    Account & Access Governance
                  </CardTitle>
                </div>
                <CardDescription className="text-xs">
                  Institutional authentication scope and security privileges.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-5 space-y-3">
                <div className="flex items-center justify-between p-3 rounded-md bg-muted/30 border border-border/60">
                  <div className="flex flex-col">
                    <span className="text-xs font-semibold text-foreground">Access Role</span>
                    <span className="text-[11px] text-muted-foreground">Academic Portal Authorization</span>
                  </div>
                  <Badge variant="outline" className="font-mono text-xs uppercase px-2 py-0.5 bg-primary/10 text-primary border-primary/20">
                    {user?.role || 'teacher'}
                  </Badge>
                </div>

                <div className="flex items-center justify-between p-3 rounded-md bg-muted/30 border border-border/60">
                  <div className="flex flex-col">
                    <span className="text-xs font-semibold text-foreground">Credential Security</span>
                    <span className="text-[11px] text-muted-foreground">Password & authenticated sessions</span>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => navigate('/teacher/settings')}
                    className="h-7 text-xs border-border gap-1"
                  >
                    Manage
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </form>
    </div>
  );
};

export default TeacherProfile;
