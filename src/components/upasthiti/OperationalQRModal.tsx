import React, { useState, useEffect, useCallback, useRef } from 'react';
import QRCode from 'react-qr-code';
import {
  X,
  RefreshCw,
  Users,
  Clock,
  ShieldCheck,
  CheckCircle2,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  StopCircle,
  Copy,
  Check,
  KeyRound,
  FileCode2,
  AlertCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { cn } from '@/lib/utils';
import { apiGet, apiPost, getErrorMessage } from '@/lib/api';
import { getLocalYMD } from '@/lib/dateUtils';

interface OperationalQRModalProps {
  isOpen: boolean;
  onClose: () => void;
  sessionData: {
    id?: string;
    sessionId?: string;
    sessionCode?: string;
    subject: string;
    code: string;
    room: string;
    totalEnrolled?: number;
    department?: string;
    section?: string;
    classId?: string;
    radius?: number;
    initialPresentCount?: number;
    autoRotateSeconds?: number;
  };
  onEndSession?: () => void;
}

interface LiveScan {
  id: string;
  studentName: string;
  rollNumber: string;
  timestamp: string;
  verified: boolean;
}

export const OperationalQRModal: React.FC<OperationalQRModalProps> = ({
  isOpen,
  onClose,
  sessionData,
  onEndSession,
}) => {
  const rotateSeconds = sessionData.autoRotateSeconds || 150;
  const effectiveRadius = sessionData.radius || 75;

  const [currentSessionId, setCurrentSessionId] = useState<string>(
    sessionData.id || sessionData.sessionId || ''
  );
  const [sessionCode, setSessionCode] = useState<string>(
    sessionData.sessionCode ||
      (sessionData.id ? `UP-${sessionData.id.slice(0, 6).toUpperCase()}` : '')
  );
  const [rawToken, setRawToken] = useState<string>('');
  const [qrToken, setQrToken] = useState<string>('');
  const [qrError, setQrError] = useState<string>('');
  const [isFetchingQr, setIsFetchingQr] = useState<boolean>(false);
  const [copiedCode, setCopiedCode] = useState<boolean>(false);
  const [copiedToken, setCopiedToken] = useState<boolean>(false);
  const [showTokenDetails, setShowTokenDetails] = useState<boolean>(false);

  const totalEnrolled = sessionData.totalEnrolled ?? 0;
  const [presentCount, setPresentCount] = useState(sessionData.initialPresentCount || 0);
  const [isPaused, setIsPaused] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [timerSeconds, setTimerSeconds] = useState(rotateSeconds);
  const [isEnding, setIsEnding] = useState(false);
  const [recentScans, setRecentScans] = useState<LiveScan[]>([]);

  const isCreatingSessionRef = useRef(false);

  // Sync props when modal opens for a different session
  useEffect(() => {
    if (!isOpen) return;
    setCurrentSessionId(sessionData.id || sessionData.sessionId || '');
    setSessionCode(
      sessionData.sessionCode ||
        (sessionData.id ? `UP-${sessionData.id.slice(0, 6).toUpperCase()}` : '')
    );
    setPresentCount(sessionData.initialPresentCount || 0);
    setTimerSeconds(rotateSeconds);
    setQrError('');
  }, [isOpen, sessionData.id, sessionData.sessionId, sessionData.sessionCode, sessionData.initialPresentCount, rotateSeconds]);

  // Create session on backend only if no sessionId was passed
  useEffect(() => {
    if (!isOpen || currentSessionId || isCreatingSessionRef.current) return;

    const controller = new AbortController();
    isCreatingSessionRef.current = true;

    const ensureSession = async () => {
      try {
        const now = new Date();
        const startTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
        const endDate = new Date(now.getTime() + 60 * 60 * 1000);
        const endTime = `${String(endDate.getHours()).padStart(2, '0')}:${String(endDate.getMinutes()).padStart(2, '0')}`;
        const dateStr = getLocalYMD(now);

        const data = await apiPost<{ session?: { id: string; sessionCode?: string } }>(
          '/sessions',
          {
            classId: sessionData.classId,
            section: sessionData.section,
            department: sessionData.department || 'Computer Science & Engineering',
            subject: sessionData.subject,
            subjectCode: sessionData.code,
            room: sessionData.room,
            startTime,
            endTime,
            startDate: dateStr,
            endDate: dateStr,
          },
          { signal: controller.signal }
        );

        if (data.session) {
          setCurrentSessionId(data.session.id);
          setSessionCode(data.session.sessionCode || `UP-${data.session.id.slice(0, 6).toUpperCase()}`);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setQrError(getErrorMessage(err, 'Failed to initialize live lecture session.'));
      } finally {
        isCreatingSessionRef.current = false;
      }
    };

    void ensureSession();
    return () => {
      controller.abort();
      isCreatingSessionRef.current = false;
    };
  }, [isOpen, currentSessionId, sessionData]);

  // Fetch cryptographic QR token from backend
  const fetchRealQR = useCallback(
    async (signal?: AbortSignal) => {
      const activeId = currentSessionId || sessionData.id || sessionData.sessionId;
      if (!activeId) return;
      setIsFetchingQr(true);
      setQrError('');

      try {
        let lat: number | undefined;
        let lng: number | undefined;

        if (typeof navigator !== 'undefined' && navigator.geolocation) {
          try {
            const pos = await new Promise<GeolocationPosition>((resolve, reject) =>
              navigator.geolocation.getCurrentPosition(resolve, reject, {
                enableHighAccuracy: true,
                timeout: 3000,
              })
            );
            lat = pos.coords.latitude;
            lng = pos.coords.longitude;
          } catch {
            // Optional if faculty denies browser GPS
          }
        }

        const data = await apiPost<{ token: string; sessionCode?: string }>(
          `/sessions/${activeId}/qr`,
          {
            lat,
            lng,
            radius: effectiveRadius,
            ttlSeconds: Math.max(60, rotateSeconds + 60),
          },
          { signal }
        );

        setRawToken(data.token);
        if (data.sessionCode) {
          setSessionCode(data.sessionCode);
        }

        const url = new URL(`${window.location.origin}/qr-scanner`);
        url.searchParams.set('session', activeId);
        url.searchParams.set('token', data.token);
        setQrToken(url.toString());
        setTimerSeconds(rotateSeconds);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setQrError(getErrorMessage(err, 'Could not generate signed session QR token.'));
      } finally {
        setIsFetchingQr(false);
      }
    },
    [currentSessionId, sessionData.id, sessionData.sessionId, effectiveRadius, rotateSeconds]
  );

  // Poll verified attendance records for this session
  const pollAttendance = useCallback(
    async (signal?: AbortSignal) => {
      const activeId = currentSessionId || sessionData.id || sessionData.sessionId;
      if (!activeId) return;
      try {
        const data = await apiGet<{
          presentCount?: number;
          records?: Array<{
            studentId: string;
            name: string;
            rollNumber: string;
            status: string;
            markedTime: string | null;
          }>;
        }>(`/sessions/${activeId}/attendance`, { signal });

        if (typeof data.presentCount === 'number') {
          setPresentCount(data.presentCount);
        }
        if (Array.isArray(data.records)) {
          const present = data.records.filter((r) => r.status === 'present');
          setRecentScans(
            present.map((r) => ({
              id: r.studentId,
              studentName: r.name,
              rollNumber: r.rollNumber,
              timestamp: r.markedTime || 'Verified',
              verified: true,
            }))
          );
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
      }
    },
    [currentSessionId, sessionData.id, sessionData.sessionId]
  );

  useEffect(() => {
    if (!isOpen || !currentSessionId) return;
    const controller = new AbortController();

    void fetchRealQR(controller.signal);
    void pollAttendance(controller.signal);

    const pollInterval = setInterval(() => {
      void pollAttendance(controller.signal);
    }, 3000);

    return () => {
      controller.abort();
      clearInterval(pollInterval);
    };
  }, [isOpen, currentSessionId, fetchRealQR, pollAttendance]);

  // Countdown & real cryptographic rotation on expiration
  useEffect(() => {
    if (!isOpen || isPaused || !currentSessionId) return;
    const interval = setInterval(() => {
      setTimerSeconds((prev) => {
        if (prev <= 1) {
          void fetchRealQR();
          return rotateSeconds;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [isOpen, isPaused, currentSessionId, fetchRealQR, rotateSeconds]);

  if (!isOpen) return null;

  const handleEndSession = async () => {
    const activeId = currentSessionId || sessionData.id || sessionData.sessionId;
    if (!activeId) {
      onEndSession?.();
      onClose();
      return;
    }
    setIsEnding(true);
    try {
      await apiPost(`/sessions/${activeId}/end`);
      onEndSession?.();
      onClose();
    } catch (err) {
      setQrError(getErrorMessage(err, 'Failed to end session.'));
    } finally {
      setIsEnding(false);
    }
  };

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60).toString().padStart(2, '0');
    const s = (secs % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  const presentPercentage =
    totalEnrolled > 0 ? Math.min(100, Math.round((presentCount / totalEnrolled) * 100)) : 0;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
      <div
        className={cn(
          'w-full bg-card text-card-foreground border border-border rounded-xl shadow-modal flex flex-col overflow-hidden transition-all duration-200',
          isFullscreen ? 'h-screen w-screen max-w-none rounded-none' : 'max-w-4xl max-h-[92vh]'
        )}
      >
        <div className="px-5 py-4 border-b border-border flex items-center justify-between bg-muted/40 gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-9 w-9 rounded-md bg-primary text-primary-foreground flex items-center justify-center font-bold font-heading text-sm shadow-xs shrink-0">
              LIVE
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-bold font-heading text-foreground tracking-tight truncate">
                  {sessionData.subject}
                </h2>
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700">
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-600"></span>
                  </span>
                  <span>LIVE SESSION</span>
                </span>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5 truncate">
                {sessionData.code} • {sessionData.room} • {sessionData.department || 'Academic Operations'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant="outline"
              size="icon"
              onClick={() => setIsFullscreen(!isFullscreen)}
              className="h-8 w-8 text-muted-foreground hover:text-foreground"
              aria-label="Toggle fullscreen"
            >
              {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={onClose}
              className="h-8 w-8 text-muted-foreground hover:text-foreground"
              aria-label="Close session view"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <div className="px-5 py-3 border-b border-border bg-card grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
          <div>
            <span className="text-muted-foreground uppercase text-[10px] font-semibold tracking-wider">
              Live Attendance
            </span>
            <div className="text-lg font-bold font-heading text-foreground tabular-nums mt-0.5">
              {presentCount}
              {totalEnrolled > 0 ? (
                <>
                  {' / '}
                  {totalEnrolled}{' '}
                  <span className="text-xs font-normal text-muted-foreground">({presentPercentage}%)</span>
                </>
              ) : (
                <span className="text-xs font-normal text-muted-foreground ml-1">checked in</span>
              )}
            </div>
          </div>

          <div>
            <span className="text-muted-foreground uppercase text-[10px] font-semibold tracking-wider">
              QR Cycle Timer
            </span>
            <div className="text-lg font-bold font-mono text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5 flex items-center gap-1.5">
              <Clock className="h-4 w-4" />
              <span>{formatTime(timerSeconds)}</span>
            </div>
          </div>

          <div>
            <span className="text-muted-foreground uppercase text-[10px] font-semibold tracking-wider">
              Geofence Verification
            </span>
            <div className="text-xs font-semibold text-foreground flex items-center gap-1 mt-1">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
              <span>Active • {effectiveRadius}m radius</span>
            </div>
          </div>

          <div>
            <span className="text-muted-foreground uppercase text-[10px] font-semibold tracking-wider">
              Operational Status
            </span>
            <div className="text-xs font-semibold text-foreground flex items-center gap-1 mt-1">
              <span className={cn('h-2 w-2 rounded-full', isPaused ? 'bg-amber-500' : 'bg-emerald-500')} />
              <span>{isPaused ? 'Paused' : 'Accepting Scans'}</span>
            </div>
          </div>
        </div>

        <Progress value={presentPercentage} className="h-1.5 rounded-none bg-muted [&>div]:bg-emerald-500" />

        <div className="flex-1 overflow-y-auto p-5 sm:p-7 grid grid-cols-1 md:grid-cols-12 gap-6">
          <div className="md:col-span-7 flex flex-col items-center justify-center text-center space-y-4">
            <div className="p-5 sm:p-6 bg-white rounded-xl shadow-soft border-2 border-border/80 flex flex-col items-center justify-center relative min-h-[260px] min-w-[260px]">
              {isPaused && (
                <div className="absolute inset-0 bg-white/90 backdrop-blur-xs rounded-xl flex flex-col items-center justify-center gap-2 z-10">
                  <Pause className="h-8 w-8 text-amber-500" />
                  <span className="text-sm font-bold text-slate-900">Session Paused</span>
                  <span className="text-xs text-slate-600">Scans currently suspended</span>
                </div>
              )}

              {qrError ? (
                <div className="flex flex-col items-center gap-2 text-destructive max-w-[220px] p-4">
                  <AlertCircle className="h-8 w-8" />
                  <p className="text-xs font-semibold">{qrError}</p>
                  <Button size="sm" variant="outline" onClick={() => void fetchRealQR()} className="text-xs h-7">
                    Retry QR Generation
                  </Button>
                </div>
              ) : qrToken ? (
                <QRCode
                  value={qrToken}
                  size={220}
                  style={{ height: 'auto', maxWidth: '100%', width: '100%' }}
                  viewBox="0 0 256 256"
                />
              ) : (
                <div className="flex flex-col items-center gap-2 text-slate-600 p-6">
                  <RefreshCw className="h-7 w-7 animate-spin text-primary" />
                  <span className="text-xs font-medium">Generating cryptographic QR...</span>
                </div>
              )}
            </div>

            <div className="space-y-1">
              <p className="text-sm font-semibold text-foreground">
                Students can scan this code to mark attendance
              </p>
              <p className="text-xs text-muted-foreground">
                QR signature refreshes in{' '}
                <span className="font-mono font-bold text-foreground">{formatTime(timerSeconds)}</span> • Cryptographically signed
              </p>
            </div>

            <div className="w-full max-w-md bg-muted/50 border border-primary/20 rounded-xl p-3 sm:p-4 text-center space-y-2.5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-primary flex items-center gap-1.5">
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>Session Code (Manual Entry)</span>
                </span>
                <span className="text-[10px] text-muted-foreground bg-primary/10 px-2 py-0.5 rounded-full font-medium">
                  Instant Verification
                </span>
              </div>

              <div className="flex items-center justify-center gap-2.5 bg-card py-2 px-3 rounded-lg border border-border">
                <span className="font-mono text-xl sm:text-2xl font-black text-foreground tracking-wider select-all">
                  {sessionCode || 'Generating...'}
                </span>
                {sessionCode && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      void navigator.clipboard.writeText(sessionCode);
                      setCopiedCode(true);
                      setTimeout(() => setCopiedCode(false), 2000);
                    }}
                    className="h-8 text-xs font-semibold gap-1.5 shrink-0"
                  >
                    {copiedCode ? (
                      <Check className="h-3.5 w-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedCode ? 'Copied' : 'Copy'}</span>
                  </Button>
                )}
              </div>

              <p className="text-[11px] text-muted-foreground leading-relaxed">
                If camera scanning is unavailable, students can enter this active session code in the Scanner page.
              </p>

              <div className="pt-1 border-t border-border/60">
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setShowTokenDetails(!showTokenDetails)}
                    className="text-[11px] text-muted-foreground hover:text-foreground flex items-center gap-1 font-medium transition-colors"
                  >
                    <FileCode2 className="h-3 w-3" />
                    <span>{showTokenDetails ? 'Hide Direct QR Token' : 'Show Direct QR Token'}</span>
                  </button>

                  {rawToken && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        void navigator.clipboard.writeText(rawToken);
                        setCopiedToken(true);
                        setTimeout(() => setCopiedToken(false), 2000);
                      }}
                      className="h-6 text-[10px] px-2 gap-1 text-muted-foreground hover:text-foreground"
                    >
                      {copiedToken ? (
                        <Check className="h-3 w-3 text-emerald-500" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      <span>{copiedToken ? 'Token Copied' : 'Copy Raw Token'}</span>
                    </Button>
                  )}
                </div>

                {showTokenDetails && (
                  <div className="mt-2 text-left bg-black/80 text-emerald-400 p-2.5 rounded font-mono text-[10px] break-all border border-border select-all max-h-20 overflow-y-auto">
                    {rawToken || 'Awaiting signed token...'}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1 flex-wrap justify-center">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsPaused(!isPaused)}
                className="gap-1.5 text-xs h-8"
              >
                {isPaused ? (
                  <Play className="h-3.5 w-3.5 text-emerald-500" />
                ) : (
                  <Pause className="h-3.5 w-3.5" />
                )}
                <span>{isPaused ? 'Resume Session' : 'Pause Session'}</span>
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void fetchRealQR()}
                disabled={isFetchingQr || !currentSessionId}
                className="gap-1.5 text-xs h-8"
              >
                <RefreshCw className={cn('h-3.5 w-3.5', isFetchingQr && 'animate-spin')} />
                <span>Rotate QR Code</span>
              </Button>
            </div>
          </div>

          <div className="md:col-span-5 flex flex-col border border-border rounded-lg bg-card overflow-hidden">
            <div className="p-3 border-b border-border bg-muted/30 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-primary" />
                <span className="text-xs font-semibold font-heading text-foreground">Recent Check-ins</span>
              </div>
              <span className="text-[11px] font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                {recentScans.length} verified
              </span>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-border/60 max-h-[300px] md:max-h-[360px]">
              {recentScans.length === 0 ? (
                <div className="p-8 text-center text-xs text-muted-foreground">
                  <p className="font-semibold text-foreground">No students scanned yet.</p>
                  <p className="mt-1 text-[11px]">
                    Live scan events will appear here in real time as students check in.
                  </p>
                </div>
              ) : (
                recentScans.map((scan) => (
                  <div
                    key={scan.id}
                    className="p-3 text-xs flex items-center justify-between gap-2 hover:bg-muted/30 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="h-6 w-6 rounded-full bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400 flex items-center justify-center shrink-0 border border-emerald-200 dark:border-emerald-800">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      </div>
                      <div className="truncate">
                        <p className="font-semibold text-foreground truncate">{scan.studentName}</p>
                        <p className="text-[11px] text-muted-foreground font-mono truncate">
                          {scan.rollNumber}
                        </p>
                      </div>
                    </div>
                    <span className="text-[10px] font-mono text-muted-foreground shrink-0">
                      {scan.timestamp}
                    </span>
                  </div>
                ))
              )}
            </div>

            <div className="p-2.5 border-t border-border bg-muted/20 text-[11px] text-muted-foreground text-center">
              All scans cryptographically verified by server
            </div>
          </div>
        </div>

        <div className="p-4 border-t border-border bg-muted/30 flex items-center justify-between gap-3">
          <Button
            variant="destructive"
            size="sm"
            onClick={() => void handleEndSession()}
            disabled={isEnding}
            className="gap-1.5 h-8 text-xs font-semibold"
          >
            <StopCircle className="h-3.5 w-3.5" />
            <span>{isEnding ? 'Ending Session...' : 'End Attendance Session'}</span>
          </Button>

          <Button onClick={onClose} variant="outline" size="sm" className="gap-2 ml-auto h-8 text-xs font-semibold">
            <span>Close Window</span>
          </Button>
        </div>
      </div>
    </div>
  );
};
