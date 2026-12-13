import React, { useRef, useEffect, useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useNavigate } from "react-router-dom";
import { ShieldAlert, QrCode, ArrowLeft } from "lucide-react";

export default function FaceRecognition() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const navigate = useNavigate();
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let active = true;

    async function startCamera() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError("Camera API is not supported in this browser.");
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 } });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
        setCameraReady(true);
      } catch {
        if (active) {
          setCameraError("Camera permission denied or unavailable.");
        }
      }
    }

    void startCamera();
    return () => {
      active = false;
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
      }
    };
  }, []);

  return (
    <div className="flex flex-col items-center justify-center min-h-[70vh] p-6 space-y-6">
      <div className="text-center space-y-2">
        <h1 className="text-3xl font-bold font-heading text-primary">Biometric Face Verification</h1>
        <p className="text-muted-foreground text-sm">
          Camera preview verified; use signed QR attendance for authoritative check-ins.
        </p>
      </div>

      <Card className="glass-card-premium max-w-md w-full p-6 space-y-5 rounded-2xl border border-border/50 overflow-hidden relative">
        <div className="relative aspect-video rounded-xl overflow-hidden bg-black border border-white/10 shadow-inner flex items-center justify-center">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="w-full h-full object-cover scale-x-[-1]"
          />
          {!cameraReady && (
            <div className="absolute inset-0 flex items-center justify-center p-4 text-center text-xs text-slate-300 bg-slate-950/90">
              {cameraError || "Initializing camera preview..."}
            </div>
          )}
        </div>

        <div className="p-3.5 rounded-lg bg-amber-500/10 border border-amber-500/30 flex items-start gap-2.5 text-xs">
          <ShieldAlert className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
          <p className="text-muted-foreground">
            Server-side biometric face recognition model matching is not yet enabled for production attendance. Please use live QR or verified manual attendance.
          </p>
        </div>

        <div className="flex gap-2">
          <Button variant="outline" onClick={() => navigate(-1)} className="flex-1 gap-1.5">
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </Button>
          <Button onClick={() => navigate("/qr-scanner")} className="flex-1 gap-1.5">
            <QrCode className="w-4 h-4" />
            <span>Open QR Scanner</span>
          </Button>
        </div>
      </Card>
    </div>
  );
}
