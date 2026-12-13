import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Camera,
  CameraOff,
  CheckCircle2,
  AlertTriangle,
  MapPin,
  ShieldCheck,
  RefreshCw,
  ArrowLeft,
  QrCode,
  RotateCw,
  Info,
  Lock,
  KeyRound,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import jsQR from 'jsqr';
import { ApiError, apiPost, getErrorMessage } from '@/lib/api';

type ScanPhase = 'idle' | 'verifying_qr' | 'success' | 'error';
type CameraStatus =
  | 'initializing'
  | 'active'
  | 'permission_denied'
  | 'no_camera'
  | 'insecure_context'
  | 'error';

interface ScanReceipt {
  subject: string;
  code: string;
  room: string;
  time: string;
  date: string;
  method: string;
  locationStatus: string;
  referenceId: string;
}

interface ScanApiResponse {
  ok: boolean;
  alreadyMarked?: boolean;
  entry?: {
    id: string;
    sessionId: string;
    studentId: string;
    method: string;
    timestamp: number;
  };
  receipt?: ScanReceipt;
}

export const QrScanner: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [phase, setPhase] = useState<ScanPhase>('idle');
  const [errorMessage, setErrorMessage] = useState('');
  const [manualToken, setManualToken] = useState('');
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [locationStatus, setLocationStatus] = useState<'pending' | 'active' | 'denied'>('pending');

  const [cameraStatus, setCameraStatus] = useState<CameraStatus>('initializing');
  const [cameraErrorDetail, setCameraErrorDetail] = useState('');
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [receipt, setReceipt] = useState<ScanReceipt | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const isScanningRef = useRef<boolean>(true);
  const isSubmittingRef = useRef<boolean>(false);
  const userLocationRef = useRef<{ lat: number; lng: number } | null>(null);
  const activeRequestAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    userLocationRef.current = userLocation;
  }, [userLocation]);

  // 1. Acquire geolocation on mount and keep latest coordinates in ref for scan callbacks
  useEffect(() => {
    let active = true;
    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (!active) return;
          const coords = {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
          };
          userLocationRef.current = coords;
          setUserLocation(coords);
          setLocationStatus('active');
        },
        () => {
          if (!active) return;
          setLocationStatus('denied');
        },
        { enableHighAccuracy: true, timeout: 6000 }
      );
    } else {
      setLocationStatus('denied');
    }
    return () => {
      active = false;
    };
  }, []);

  // 2. Stop camera stream cleanly
  const stopCameraStream = useCallback(() => {
    isScanningRef.current = false;
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        track.stop();
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  // 3. Submit decoded QR token or session code to authoritative backend endpoint
  const handleVerify = useCallback(
    async (rawTokenString: string) => {
      if (isSubmittingRef.current) return;
      const trimmed = rawTokenString.trim();
      if (!trimmed) return;

      isSubmittingRef.current = true;
      isScanningRef.current = false;
      setPhase('verifying_qr');
      setErrorMessage('');

      let token = trimmed;
      try {
        if (token.startsWith('http://') || token.startsWith('https://')) {
          const parsedUrl = new URL(token);
          const queryToken = parsedUrl.searchParams.get('token');
          const querySession = parsedUrl.searchParams.get('session');
          if (queryToken) token = queryToken;
          else if (querySession) token = querySession;
        } else if (token.startsWith('{')) {
          const parsedObj = JSON.parse(token) as { token?: string; sessionId?: string };
          if (parsedObj.token) token = parsedObj.token;
        }
      } catch {
        // Use raw token when not URL or JSON
      }

      activeRequestAbortRef.current?.abort();
      const controller = new AbortController();
      activeRequestAbortRef.current = controller;

      const latestCoords = userLocationRef.current;

      try {
        const data = await apiPost<ScanApiResponse>(
          '/attendance/scan',
          {
            token,
            currentLat: latestCoords?.lat,
            currentLng: latestCoords?.lng,
          },
          { signal: controller.signal }
        );

        if (!data.ok || !data.entry || !data.receipt) {
          throw new Error('Server did not return a confirmed attendance receipt.');
        }

        setReceipt(data.receipt);
        setPhase('success');
        stopCameraStream();
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;

        setPhase('error');
        if (err instanceof ApiError) {
          if (err.isUnauthorized) {
            setErrorMessage('Authentication required. Please log in as a student to record attendance.');
          } else if (err.status === 409) {
            setErrorMessage(err.message || 'Attendance has already been recorded for this session.');
          } else {
            setErrorMessage(err.message);
          }
        } else {
          setErrorMessage(getErrorMessage(err, 'Unable to connect to attendance server.'));
        }
      } finally {
        isSubmittingRef.current = false;
      }
    },
    [stopCameraStream]
  );

  // 4. Scan frame loop with jsQR (reads latest handleVerify via ref so closure is never stale)
  const handleVerifyRef = useRef(handleVerify);
  useEffect(() => {
    handleVerifyRef.current = handleVerify;
  }, [handleVerify]);

  const scanVideoFrame = useCallback(() => {
    if (!isScanningRef.current) return;

    const video = videoRef.current;
    if (video && video.readyState >= video.HAVE_ENOUGH_DATA) {
      const canvas = canvasRef.current || document.createElement('canvas');
      const width = video.videoWidth || 640;
      const height = video.videoHeight || 480;

      canvas.width = width;
      canvas.height = height;

      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        ctx.drawImage(video, 0, 0, width, height);
        const imageData = ctx.getImageData(0, 0, width, height);

        const code = jsQR(imageData.data, width, height, {
          inversionAttempts: 'attemptBoth',
        });

        if (code && code.data && code.data.trim()) {
          isScanningRef.current = false;
          void handleVerifyRef.current(code.data.trim());
          return;
        }
      }
    }

    animFrameRef.current = requestAnimationFrame(scanVideoFrame);
  }, []);

  // 5. Start Camera
  const startCamera = useCallback(
    async (deviceIdOverride?: string) => {
      stopCameraStream();

      const isLocalhost =
        window.location.hostname === 'localhost' ||
        window.location.hostname === '127.0.0.1' ||
        window.location.hostname === '[::1]';

      if (!window.isSecureContext && !isLocalhost) {
        setCameraStatus('insecure_context');
        setCameraErrorDetail('Camera access requires a supported secure browser context such as HTTPS or localhost.');
        return;
      }

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraStatus('no_camera');
        setCameraErrorDetail('No camera was detected on this device or camera API is unsupported.');
        return;
      }

      setCameraStatus('initializing');
      setCameraErrorDetail('');

      try {
        const deviceIdToUse = deviceIdOverride !== undefined ? deviceIdOverride : selectedDeviceId;

        const videoConstraints: MediaTrackConstraints = deviceIdToUse
          ? { deviceId: { exact: deviceIdToUse } }
          : {
              facingMode: { ideal: facingMode },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            };

        const stream = await navigator.mediaDevices.getUserMedia({
          video: videoConstraints,
          audio: false,
        });

        streamRef.current = stream;

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          try {
            await videoRef.current.play();
          } catch (playErr) {
            console.warn('Video play interrupted:', playErr);
          }
        }

        setCameraStatus('active');

        try {
          const devices = await navigator.mediaDevices.enumerateDevices();
          const vDevices = devices.filter((d) => d.kind === 'videoinput');
          setVideoDevices(vDevices);

          const videoTrack = stream.getVideoTracks()[0];
          if (videoTrack) {
            const settings = videoTrack.getSettings();
            if (settings.deviceId) {
              setSelectedDeviceId(settings.deviceId);
            }
          }
        } catch (enumErr) {
          console.warn('Camera enumeration error:', enumErr);
        }

        isScanningRef.current = true;
        animFrameRef.current = requestAnimationFrame(scanVideoFrame);
      } catch (err: unknown) {
        const errorName = err instanceof Error ? err.name : '';
        const errorMsg = err instanceof Error ? err.message : '';

        if (errorName === 'NotAllowedError' || errorName === 'PermissionDeniedError') {
          setCameraStatus('permission_denied');
          setCameraErrorDetail('Camera permission is required to scan attendance QR.');
        } else if (errorName === 'NotFoundError' || errorName === 'DevicesNotFoundError') {
          setCameraStatus('no_camera');
          setCameraErrorDetail('No camera was detected on this device.');
        } else if (errorName === 'NotReadableError' || errorName === 'TrackStartError') {
          setCameraStatus('error');
          setCameraErrorDetail('Camera is currently in use by another application or unavailable.');
        } else if (errorName === 'OverconstrainedError' && deviceIdOverride) {
          setSelectedDeviceId('');
          void startCamera('');
        } else {
          setCameraStatus('error');
          setCameraErrorDetail(errorMsg || 'Unable to initialize device camera.');
        }
      }
    },
    [selectedDeviceId, facingMode, stopCameraStream, scanVideoFrame]
  );

  useEffect(() => {
    const queryToken = searchParams.get('token');
    if (!queryToken) {
      void startCamera();
    }
    return () => {
      activeRequestAbortRef.current?.abort();
      stopCameraStream();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Wait for geolocation lookup to settle before submitting deep-linked ?token= scans
  useEffect(() => {
    const queryToken = searchParams.get('token');
    if (!queryToken) return;
    if (locationStatus === 'pending') return;

    void handleVerify(queryToken);
  }, [searchParams, locationStatus, handleVerify]);

  const handleSwitchCamera = () => {
    if (videoDevices.length > 1) {
      const currentIndex = videoDevices.findIndex((d) => d.deviceId === selectedDeviceId);
      const nextIndex = (currentIndex + 1) % videoDevices.length;
      const nextDevice = videoDevices[nextIndex];
      setSelectedDeviceId(nextDevice.deviceId);
      void startCamera(nextDevice.deviceId);
    } else {
      const nextFacing = facingMode === 'environment' ? 'user' : 'environment';
      setFacingMode(nextFacing);
      void startCamera();
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualToken.trim() || isSubmittingRef.current) return;
    void handleVerify(manualToken.trim());
  };

  const handleReset = () => {
    setPhase('idle');
    setErrorMessage('');
    setReceipt(null);
    setManualToken('');
    isSubmittingRef.current = false;
    isScanningRef.current = true;
    void startCamera();
  };

  return (
    <div className="max-w-xl mx-auto px-3 sm:px-0 py-4 sm:py-8 space-y-6">
      <div className="flex items-center justify-between gap-2">
        <button
          onClick={() => {
            stopCameraStream();
            navigate(-1);
          }}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors py-1"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Dashboard</span>
        </button>

        <div className="flex items-center gap-1.5 text-xs text-muted-foreground font-mono">
          <MapPin
            className={`h-3.5 w-3.5 ${
              locationStatus === 'active'
                ? 'text-emerald-500'
                : locationStatus === 'denied'
                  ? 'text-amber-500'
                  : 'text-muted-foreground animate-pulse'
            }`}
          />
          <span>
            {locationStatus === 'active'
              ? 'GPS Active'
              : locationStatus === 'denied'
                ? 'GPS Inactive'
                : 'Acquiring GPS...'}
          </span>
        </div>
      </div>

      <div className="bg-card border border-border rounded-xl shadow-soft overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-border flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-bold font-heading text-foreground tracking-tight">
              Scan Attendance QR
            </h1>
            <p className="text-xs text-muted-foreground">
              Align the faculty attendance QR code inside the target frame
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {cameraStatus === 'active' &&
              (videoDevices.length > 1 || /Android|iPhone/i.test(navigator.userAgent)) && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleSwitchCamera}
                  title="Switch Camera"
                  className="h-8 px-2.5 text-xs gap-1.5"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Flip Camera</span>
                </Button>
              )}
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                cameraStatus === 'active'
                  ? 'bg-emerald-500 animate-pulse'
                  : cameraStatus === 'initializing'
                    ? 'bg-amber-500 animate-spin'
                    : 'bg-destructive'
              }`}
            />
          </div>
        </div>

        {phase === 'success' && receipt ? (
          <div className="p-6 sm:p-8 space-y-6 text-center animate-in fade-in-50 duration-300">
            <div className="mx-auto h-16 w-16 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shadow-sm">
              <CheckCircle2 className="h-8 w-8 stroke-[2.5]" />
            </div>

            <div>
              <span className="text-xs uppercase font-mono font-bold tracking-wider text-emerald-600 dark:text-emerald-400">
                Attendance Confirmed
              </span>
              <h2 className="text-2xl font-bold font-heading text-foreground mt-1 tracking-tight">
                {receipt.subject}
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5 font-mono">
                Course Code: {receipt.code} • Room: {receipt.room}
              </p>
            </div>

            <div className="border border-border/80 bg-muted/30 rounded-lg p-4 text-xs space-y-2.5 text-left">
              <div className="flex justify-between items-center gap-2 py-1 border-b border-border/50">
                <span className="text-muted-foreground">Recorded Time</span>
                <span className="font-semibold font-mono text-foreground text-right">
                  {receipt.date} • {receipt.time}
                </span>
              </div>
              <div className="flex justify-between items-center gap-2 py-1 border-b border-border/50">
                <span className="text-muted-foreground">Verification Method</span>
                <span className="font-semibold text-foreground flex items-center gap-1.5">
                  <QrCode className="h-3.5 w-3.5 text-primary" />
                  <span className="uppercase">{receipt.method}</span>
                </span>
              </div>
              <div className="flex justify-between items-center gap-2 py-1 border-b border-border/50">
                <span className="text-muted-foreground">Location Verification</span>
                <span className="font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>{receipt.locationStatus}</span>
                </span>
              </div>
              <div className="flex justify-between items-center gap-2 py-1">
                <span className="text-muted-foreground">Audit ID</span>
                <span className="font-mono text-muted-foreground select-all truncate max-w-[180px]">
                  {receipt.referenceId}
                </span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <Button
                onClick={() => navigate('/student/attendance')}
                className="flex-1 gap-2 h-10 font-semibold text-xs"
              >
                <span>View Attendance Statement</span>
              </Button>
              <Button
                variant="outline"
                onClick={handleReset}
                className="flex-1 gap-2 h-10 font-semibold text-xs"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Scan Another Code</span>
              </Button>
            </div>
          </div>
        ) : (
          <div className="p-4 sm:p-6 space-y-5">
            <div className="relative aspect-square max-h-[340px] w-full mx-auto rounded-lg overflow-hidden bg-slate-950 flex items-center justify-center border border-border">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-300 ${
                  cameraStatus === 'active' ? 'opacity-100' : 'opacity-0'
                }`}
              />

              <canvas ref={canvasRef} className="hidden" />

              {cameraStatus === 'permission_denied' && (
                <div className="absolute inset-0 bg-slate-950/90 z-20 flex flex-col items-center justify-center p-6 text-center space-y-3">
                  <div className="h-12 w-12 rounded-full bg-destructive/10 text-destructive flex items-center justify-center">
                    <CameraOff className="h-6 w-6" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white">Camera Access Required</h3>
                    <p className="text-xs text-slate-300 mt-1 max-w-xs">
                      Camera permission is required to scan attendance QR. You may also enter the session code below.
                    </p>
                  </div>
                  <Button
                    onClick={() => void startCamera()}
                    size="sm"
                    className="gap-1.5 text-xs font-semibold"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Try Again</span>
                  </Button>
                </div>
              )}

              {cameraStatus === 'no_camera' && (
                <div className="absolute inset-0 bg-slate-950/90 z-20 flex flex-col items-center justify-center p-6 text-center space-y-3">
                  <div className="h-12 w-12 rounded-full bg-amber-500/10 text-amber-500 flex items-center justify-center">
                    <CameraOff className="h-6 w-6" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white">No Camera Detected</h3>
                    <p className="text-xs text-slate-300 mt-1 max-w-xs">
                      {cameraErrorDetail || 'No camera was detected on this device.'}
                    </p>
                  </div>
                  <Button
                    onClick={() => void startCamera()}
                    size="sm"
                    variant="outline"
                    className="gap-1.5 text-xs font-semibold text-white border-white/20 hover:bg-white/10"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Try Again</span>
                  </Button>
                </div>
              )}

              {cameraStatus === 'insecure_context' && (
                <div className="absolute inset-0 bg-slate-950/90 z-20 flex flex-col items-center justify-center p-6 text-center space-y-3">
                  <div className="h-12 w-12 rounded-full bg-amber-500/10 text-amber-500 flex items-center justify-center">
                    <Lock className="h-6 w-6" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white">Secure Context Required</h3>
                    <p className="text-xs text-slate-300 mt-1 max-w-xs">
                      Camera access requires HTTPS or localhost.
                    </p>
                  </div>
                </div>
              )}

              {cameraStatus === 'error' && (
                <div className="absolute inset-0 bg-slate-950/90 z-20 flex flex-col items-center justify-center p-6 text-center space-y-3">
                  <div className="h-12 w-12 rounded-full bg-destructive/10 text-destructive flex items-center justify-center">
                    <AlertTriangle className="h-6 w-6" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-white">Camera Initialization Failed</h3>
                    <p className="text-xs text-slate-300 mt-1 max-w-xs">
                      {cameraErrorDetail || 'An unexpected error occurred while starting the camera.'}
                    </p>
                  </div>
                  <Button
                    onClick={() => void startCamera()}
                    size="sm"
                    className="gap-1.5 text-xs font-semibold"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Try Again</span>
                  </Button>
                </div>
              )}

              {cameraStatus === 'initializing' && (
                <div className="absolute inset-0 bg-slate-950 z-20 flex flex-col items-center justify-center p-6 text-center space-y-3">
                  <RefreshCw className="h-8 w-8 text-primary animate-spin" />
                  <p className="text-xs text-slate-300 font-medium">Opening camera preview...</p>
                </div>
              )}

              {cameraStatus === 'active' && (
                <div className="relative z-10 w-52 h-52 sm:w-64 sm:h-64 border-2 border-white/25 rounded-xl flex items-center justify-center pointer-events-none">
                  <div className="absolute top-0 left-0 w-6 h-6 border-t-4 border-l-4 border-primary rounded-tl-lg" />
                  <div className="absolute top-0 right-0 w-6 h-6 border-t-4 border-r-4 border-primary rounded-tr-lg" />
                  <div className="absolute bottom-0 left-0 w-6 h-6 border-b-4 border-l-4 border-primary rounded-bl-lg" />
                  <div className="absolute bottom-0 right-0 w-6 h-6 border-b-4 border-r-4 border-primary rounded-br-lg" />

                  {phase === 'verifying_qr' ? (
                    <div className="absolute inset-x-0 h-1 bg-gradient-to-r from-transparent via-emerald-400 to-transparent shadow-[0_0_16px_rgba(16,185,129,0.9)] animate-pulse" />
                  ) : (
                    <div className="absolute inset-x-0 h-0.5 bg-gradient-to-r from-transparent via-primary to-transparent shadow-[0_0_16px_rgba(59,130,246,0.85)] animate-bounce" />
                  )}
                </div>
              )}

              <div className="absolute bottom-4 inset-x-4 z-10 flex justify-center pointer-events-none">
                <div className="bg-black/80 backdrop-blur-md text-white px-3.5 py-1.5 rounded-full text-xs font-mono font-medium flex items-center gap-2 border border-white/10 shadow-md">
                  {phase === 'idle' && cameraStatus === 'active' && (
                    <>
                      <Camera className="h-3.5 w-3.5 text-primary" />
                      <span>Ready • Align QR code in box</span>
                    </>
                  )}
                  {phase === 'idle' && cameraStatus === 'initializing' && (
                    <>
                      <RefreshCw className="h-3.5 w-3.5 text-amber-400 animate-spin" />
                      <span>Initializing camera...</span>
                    </>
                  )}
                  {phase === 'verifying_qr' && (
                    <>
                      <ShieldCheck className="h-3.5 w-3.5 text-primary animate-spin" />
                      <span>Verifying lecture session...</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {phase === 'error' && (
              <div className="p-4 bg-destructive/10 border border-destructive/20 rounded-lg flex flex-col sm:flex-row sm:items-start justify-between gap-3 animate-in fade-in-50">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
                  <div>
                    <h4 className="text-xs font-bold text-destructive">Verification Failed</h4>
                    <p className="text-xs text-foreground/80 mt-0.5 font-medium">
                      {errorMessage || 'Attendance could not be recorded.'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {(errorMessage.includes('Authentication') || errorMessage.includes('log in')) && (
                    <Button
                      size="sm"
                      onClick={() => navigate('/login?redirect=/qr-scanner')}
                      className="h-8 text-xs font-semibold"
                    >
                      <span>Log In</span>
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleReset}
                    className="h-8 text-xs font-semibold gap-1.5"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Try Again</span>
                  </Button>
                </div>
              </div>
            )}

            <div className="space-y-3 pt-2">
              <div className="p-3.5 bg-muted/40 rounded-xl border border-border/80 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="manual-session-token"
                    className="text-[11px] font-bold text-foreground flex items-center gap-1.5 uppercase tracking-wider"
                  >
                    <KeyRound className="h-3.5 w-3.5 text-primary" />
                    <span>Enter Session Code or Token</span>
                  </label>
                  <span className="text-[10px] text-muted-foreground font-medium">
                    Alternative to scanning
                  </span>
                </div>

                <form onSubmit={handleManualSubmit} className="flex flex-col sm:flex-row gap-2">
                  <Input
                    id="manual-session-token"
                    value={manualToken}
                    onChange={(e) => setManualToken(e.target.value)}
                    placeholder="Enter code (e.g. UP-AB12CD) or paste token..."
                    className="h-10 text-xs font-mono bg-background"
                    disabled={phase === 'verifying_qr'}
                  />
                  <Button
                    type="submit"
                    variant="default"
                    size="sm"
                    className="h-10 px-4 text-xs shrink-0 font-semibold gap-1.5"
                    disabled={phase === 'verifying_qr' || !manualToken.trim()}
                  >
                    {phase === 'verifying_qr' ? (
                      <>
                        <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                        <span>Verifying...</span>
                      </>
                    ) : (
                      'Verify Code'
                    )}
                  </Button>
                </form>
              </div>

              <div className="text-[11px] text-muted-foreground flex items-center gap-1.5 justify-center text-center">
                <Info className="h-3.5 w-3.5 text-muted-foreground/70 shrink-0" />
                <span>Ensure you are in the classroom proximity while submitting attendance.</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default QrScanner;
