import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Calendar,
  QrCode,
  UserCheck,
  Camera,
  Plus,
  Pencil,
  AlertCircle,
  BookOpen,
} from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { apiGet, apiPatch, apiPost, getErrorMessage } from "@/lib/api";
import { getLocalYMD, parseLocalDate } from "@/lib/dateUtils";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import QRCode from "react-qr-code";

interface AssignedClassItem {
  id: string;
  facultyId: string;
  subject: string;
  subjectCode: string;
  program: string;
  department: string;
  year: string;
  semester: string;
  section: string;
  academicSession: string;
  type: "theory" | "lab" | "tutorial";
  room?: string;
  enrolledStudentsCount?: number;
}

interface ScheduledSession {
  id: string;
  classId?: string;
  startTime: string; // HH:MM
  endTime: string;   // HH:MM
  department: string;
  semester?: string;
  section?: string;
  subject: string;
  subjectCode?: string;
  room?: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
}

export const Schedule = () => {
  const [sessions, setSessions] = useState<ScheduledSession[]>([]);
  const [assignedClasses, setAssignedClasses] = useState<AssignedClassItem[]>([]);
  const [isLoadingAssignments, setIsLoadingAssignments] = useState(true);
  const [assignmentsError, setAssignmentsError] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [selectedSession, setSelectedSession] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"menu" | "qr" | "manual" | "face">("menu");

  // Dependent assignment dropdown states
  const [selectedDept, setSelectedDept] = useState("");
  const [selectedSemester, setSelectedSemester] = useState("");
  const [selectedSection, setSelectedSection] = useState("");
  const [selectedClassId, setSelectedClassId] = useState("");

  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [roomOverride, setRoomOverride] = useState("");
  const [startDate, setStartDate] = useState(() => getLocalYMD(new Date()));
  const [durationMonths, setDurationMonths] = useState(6);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [editSessionId, setEditSessionId] = useState<string | null>(null);
  const [editTimes, setEditTimes] = useState<{ startTime: string; endTime: string }>({ startTime: "", endTime: "" });
  const [manualStudentId, setManualStudentId] = useState("");
  const [isSubmittingManual, setIsSubmittingManual] = useState(false);

  const [qrValue, setQrValue] = useState("");
  const [expiryTime, setExpiryTime] = useState<Date | null>(null);
  const [timeLeft, setTimeLeft] = useState(0);
  const [locationPermissionError, setLocationPermissionError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    let stream: MediaStream | null = null;
    async function startCamera() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 } });
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      } catch (err) {
        console.error("Camera access error:", err);
      }
    }
    if (viewMode === "face" && selectedSession) {
      void startCamera();
    }
    return () => {
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
      }
    };
  }, [viewMode, selectedSession]);

  const loadScheduleData = useCallback(async (signal?: AbortSignal) => {
    setIsLoadingAssignments(true);
    setAssignmentsError(null);
    try {
      const [sessData, classesData] = await Promise.all([
        apiGet<{ sessions?: ScheduledSession[] }>("/sessions", { signal }),
        apiGet<{ classes?: AssignedClassItem[] }>("/faculty/classes", { signal }),
      ]);
      setSessions(sessData.sessions || []);
      setAssignedClasses(classesData.classes || []);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      const msg = getErrorMessage(err, "Could not fetch scheduled sessions and assignments.");
      setAssignmentsError(msg);
      toast({
        title: "Failed to Load Sessions",
        description: msg,
        variant: "destructive",
      });
    } finally {
      if (!signal?.aborted) setIsLoadingAssignments(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadScheduleData(controller.signal);
    return () => controller.abort();
  }, [loadScheduleData]);

  // Dependent option lists derived from assigned classes
  const departmentOptions = useMemo(() => {
    return Array.from(new Set(assignedClasses.map((c) => c.department).filter(Boolean)));
  }, [assignedClasses]);

  const semesterOptions = useMemo(() => {
    return Array.from(
      new Set(
        assignedClasses
          .filter((c) => !selectedDept || c.department === selectedDept)
          .map((c) => c.semester)
          .filter(Boolean)
      )
    );
  }, [assignedClasses, selectedDept]);

  const sectionOptions = useMemo(() => {
    return Array.from(
      new Set(
        assignedClasses
          .filter(
            (c) =>
              (!selectedDept || c.department === selectedDept) &&
              (!selectedSemester || c.semester === selectedSemester)
          )
          .map((c) => c.section)
          .filter(Boolean)
      )
    );
  }, [assignedClasses, selectedDept, selectedSemester]);

  const subjectClassOptions = useMemo(() => {
    return assignedClasses.filter(
      (c) =>
        (!selectedDept || c.department === selectedDept) &&
        (!selectedSemester || c.semester === selectedSemester) &&
        (!selectedSection || c.section === selectedSection)
    );
  }, [assignedClasses, selectedDept, selectedSemester, selectedSection]);

  const selectedAssignment = useMemo(() => {
    return (
      subjectClassOptions.find((c) => c.id === selectedClassId) ||
      subjectClassOptions[0] ||
      null
    );
  }, [subjectClassOptions, selectedClassId]);

  // Keep dependent selections valid whenever upstream selection or assignments change
  useEffect(() => {
    if (departmentOptions.length === 0) {
      setSelectedDept("");
      return;
    }
    if (!departmentOptions.includes(selectedDept)) {
      setSelectedDept(departmentOptions[0]);
    }
  }, [departmentOptions, selectedDept]);

  useEffect(() => {
    if (semesterOptions.length === 0) {
      setSelectedSemester("");
      return;
    }
    if (!semesterOptions.includes(selectedSemester)) {
      setSelectedSemester(semesterOptions[0]);
    }
  }, [semesterOptions, selectedSemester]);

  useEffect(() => {
    if (sectionOptions.length === 0) {
      setSelectedSection("");
      return;
    }
    if (!sectionOptions.includes(selectedSection)) {
      setSelectedSection(sectionOptions[0]);
    }
  }, [sectionOptions, selectedSection]);

  useEffect(() => {
    if (subjectClassOptions.length === 0) {
      setSelectedClassId("");
      return;
    }
    const current = subjectClassOptions.find((c) => c.id === selectedClassId) || subjectClassOptions[0];
    if (current && current.id !== selectedClassId) {
      setSelectedClassId(current.id);
      setRoomOverride(current.room || "");
    }
  }, [subjectClassOptions, selectedClassId]);

  const addMonths = (dateStr: string, months: number) => {
    const d = parseLocalDate(dateStr);
    const day = d.getDate();
    d.setMonth(d.getMonth() + months);
    if (d.getDate() !== day) d.setDate(0);
    return getLocalYMD(d);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAssignment) {
      toast({
        title: "Assignment Required",
        description: "No classes have been assigned to your account. Please contact your academic coordinator.",
        variant: "destructive",
      });
      return;
    }

    setIsSubmitting(true);
    try {
      const body = {
        classId: selectedAssignment.id,
        department: selectedAssignment.department,
        program: selectedAssignment.program,
        year: selectedAssignment.year,
        semester: selectedAssignment.semester,
        section: selectedAssignment.section,
        academicSession: selectedAssignment.academicSession,
        subject: selectedAssignment.subject,
        subjectCode: selectedAssignment.subjectCode,
        room: roomOverride.trim() || selectedAssignment.room || "Room 101",
        startTime,
        endTime,
        startDate,
        endDate: addMonths(startDate, durationMonths),
      };
      const data = await apiPost<{ session: ScheduledSession }>("/sessions", body);
      setSessions((prev) => [...prev, data.session]);
      setStartTime("");
      setEndTime("");
      setShowForm(false);
      toast({
        title: "Session Scheduled",
        description: `Scheduled ${selectedAssignment.subject} (${selectedAssignment.section}).`,
      });
    } catch (err) {
      toast({
        title: "Error",
        description: getErrorMessage(err, "Could not create session."),
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const canEditToday = (session: ScheduledSession) => {
    const today = getLocalYMD();
    return session.startDate <= today && today <= session.endDate;
  };

  const startEdit = (session: ScheduledSession) => {
    if (!canEditToday(session)) return;
    setEditSessionId(session.id);
    setEditTimes({ startTime: session.startTime, endTime: session.endTime });
  };

  const saveEdit = async (id: string) => {
    try {
      const res = await apiPatch<{ session?: ScheduledSession }>(`/sessions/${id}`, {
        startTime: editTimes.startTime,
        endTime: editTimes.endTime,
      });
      const updated = res.session;
      setSessions((prev) =>
        prev.map((s) =>
          s.id === id
            ? {
                ...s,
                startTime: updated?.startTime || editTimes.startTime,
                endTime: updated?.endTime || editTimes.endTime,
              }
            : s
        )
      );
      setEditSessionId(null);
      toast({ title: "Updated", description: "Session schedule updated." });
    } catch (err) {
      toast({
        title: "Update Failed",
        description: getErrorMessage(err, "Could not update session time."),
        variant: "destructive",
      });
    }
  };

  const generateQR = async (sessionId: string) => {
    setLocationPermissionError(null);
    let lat: number | undefined;
    let lng: number | undefined;
    if (navigator.geolocation) {
      try {
        const pos = await new Promise<GeolocationPosition>((resolve, reject) =>
          navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 5000 })
        );
        lat = pos.coords.latitude;
        lng = pos.coords.longitude;
      } catch {
        setLocationPermissionError("Location denied. QR will work without proximity.");
      }
    }
    try {
      const data = await apiPost<{ token: string }>(`/sessions/${sessionId}/qr`, {
        lat,
        lng,
        radius: typeof lat === "number" && typeof lng === "number" ? 75 : undefined,
      });
      const token = data.token;
      const url = new URL(`${window.location.origin}/qr-scanner`);
      url.searchParams.set("session", sessionId);
      url.searchParams.set("token", token);
      setQrValue(url.toString());
      const expiry = new Date(Date.now() + 5 * 60 * 1000);
      setExpiryTime(expiry);
    } catch (err) {
      toast({
        title: "Error",
        description: getErrorMessage(err, "Failed to generate QR token."),
        variant: "destructive",
      });
    }
  };

  useEffect(() => {
    if (!expiryTime) return;
    const interval = setInterval(() => {
      const diff = expiryTime.getTime() - Date.now();
      if (diff <= 0) {
        setTimeLeft(0);
        setQrValue("");
        clearInterval(interval);
      } else {
        setTimeLeft(Math.floor(diff / 1000));
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [expiryTime]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Calendar className="w-6 h-6 text-primary" />
          <h2 className="text-2xl font-bold text-foreground">Schedule</h2>
        </div>
        <Button onClick={() => setShowForm(true)} className="gap-2">
          <Plus className="w-4 h-4" />
          Add Session
        </Button>
      </div>

      {showForm && (
        <Card className="glass-card mb-6">
          <CardHeader className="border-b border-border/50 pb-4">
            <CardTitle className="font-heading text-primary">Schedule New Session</CardTitle>
          </CardHeader>
          <CardContent className="pt-4">
            {isLoadingAssignments ? (
              <p className="text-xs text-muted-foreground py-4">Loading your assigned classes...</p>
            ) : assignmentsError ? (
              <div className="p-4 border border-destructive/30 bg-destructive/10 rounded-lg text-xs text-destructive flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{assignmentsError}</span>
              </div>
            ) : assignedClasses.length === 0 ? (
              <div className="p-6 text-center border border-dashed border-border rounded-lg space-y-2">
                <BookOpen className="h-7 w-7 text-muted-foreground mx-auto" />
                <p className="text-xs font-medium text-foreground">
                  No classes have been assigned to your account. Please contact your academic coordinator.
                </p>
                <Button type="button" variant="outline" size="sm" onClick={() => setShowForm(false)}>
                  Close
                </Button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="sched-department">Department</Label>
                    <Select value={selectedDept} onValueChange={setSelectedDept}>
                      <SelectTrigger id="sched-department">
                        <SelectValue placeholder="Select department" />
                      </SelectTrigger>
                      <SelectContent>
                        {departmentOptions.map((dept) => (
                          <SelectItem key={dept} value={dept}>
                            {dept}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="sched-semester">Semester</Label>
                    <Select value={selectedSemester} onValueChange={setSelectedSemester}>
                      <SelectTrigger id="sched-semester">
                        <SelectValue placeholder="Select semester" />
                      </SelectTrigger>
                      <SelectContent>
                        {semesterOptions.map((sem) => (
                          <SelectItem key={sem} value={sem}>
                            {sem}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="sched-section">Section</Label>
                    <Select value={selectedSection} onValueChange={setSelectedSection}>
                      <SelectTrigger id="sched-section">
                        <SelectValue placeholder="Select section" />
                      </SelectTrigger>
                      <SelectContent>
                        {sectionOptions.map((sec) => (
                          <SelectItem key={sec} value={sec}>
                            {sec}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="sched-subject">Subject</Label>
                    <Select
                      value={selectedAssignment?.id || ""}
                      onValueChange={(val) => {
                        setSelectedClassId(val);
                        const found = assignedClasses.find((c) => c.id === val);
                        if (found?.room) setRoomOverride(found.room);
                      }}
                    >
                      <SelectTrigger id="sched-subject">
                        <SelectValue placeholder="Select assigned subject" />
                      </SelectTrigger>
                      <SelectContent>
                        {subjectClassOptions.map((cls) => (
                          <SelectItem key={cls.id} value={cls.id}>
                            {cls.subject} ({cls.subjectCode})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {selectedAssignment && (
                  <div className="p-3 rounded-lg bg-muted/40 border border-border/80 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <Badge variant="secondary" className="font-mono">
                      {selectedAssignment.subjectCode}
                    </Badge>
                    <span>{selectedAssignment.program}</span>
                    <span>•</span>
                    <span>{selectedAssignment.year}</span>
                    <span>•</span>
                    <span>Session {selectedAssignment.academicSession}</span>
                    <span>•</span>
                    <span className="capitalize">{selectedAssignment.type}</span>
                    {typeof selectedAssignment.enrolledStudentsCount === "number" && (
                      <>
                        <span>•</span>
                        <span>{selectedAssignment.enrolledStudentsCount} Enrolled</span>
                      </>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="startTime">Start Time</Label>
                    <Input
                      id="startTime"
                      type="time"
                      value={startTime}
                      onChange={(e) => setStartTime(e.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="endTime">End Time</Label>
                    <Input
                      id="endTime"
                      type="time"
                      value={endTime}
                      onChange={(e) => setEndTime(e.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="sched-room">Room</Label>
                    <Input
                      id="sched-room"
                      value={roomOverride}
                      onChange={(e) => setRoomOverride(e.target.value)}
                      placeholder={selectedAssignment?.room || "Room 101"}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-2">
                  <div className="space-y-2">
                    <Label htmlFor="startDate">Start Date</Label>
                    <Input
                      id="startDate"
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="sched-duration">Duration</Label>
                    <Select value={String(durationMonths)} onValueChange={(v) => setDurationMonths(Number(v))}>
                      <SelectTrigger id="sched-duration">
                        <SelectValue placeholder="Select duration" />
                      </SelectTrigger>
                      <SelectContent>
                        {[1, 3, 5, 6, 9, 12].map((m) => (
                          <SelectItem key={m} value={String(m)}>
                            {m} months
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="sched-end-date">End Date</Label>
                    <Input
                      id="sched-end-date"
                      readOnly
                      value={startDate ? addMonths(startDate, durationMonths) : ""}
                      placeholder="Auto-calculated"
                    />
                  </div>
                </div>

                <div className="flex gap-2 mt-4">
                  <Button type="submit" disabled={isSubmitting || !selectedAssignment}>
                    {isSubmitting ? "Scheduling..." : "Schedule Session"}
                  </Button>
                  <Button type="button" variant="outline" onClick={() => setShowForm(false)}>
                    Cancel
                  </Button>
                </div>
              </form>
            )}
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {sessions.map((session) => (
          <Card
            key={session.id}
            className="glass-card cursor-pointer hover:-translate-y-1 transition-all duration-300 border border-border/50 hover:border-primary/50 hover:shadow-primary/10 hover:shadow-xl group"
            onClick={() => setSelectedSession(session.id)}
          >
            <CardContent className="p-5">
              <div className="space-y-3">
                <div className="flex items-center justify-between border-b border-border/50 pb-3">
                  <span className="text-lg font-bold font-heading text-primary">
                    {session.startTime} - {session.endTime}
                  </span>
                  <div className="flex items-center gap-2 opacity-50 group-hover:opacity-100 transition-opacity">
                    <button
                      type="button"
                      className="p-1.5 rounded-md hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (canEditToday(session)) {
                          startEdit(session);
                        }
                      }}
                      title={canEditToday(session) ? "Edit today's time" : "Editable only during active period"}
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <Calendar className="w-4 h-4 text-muted-foreground" />
                  </div>
                </div>
                <h3 className="font-medium text-foreground">{session.subject}</h3>
                <p className="text-sm text-muted-foreground">
                  {session.department}
                  {session.section ? ` • ${session.section}` : ""}
                </p>
                <p className="text-xs text-muted-foreground">
                  {session.startDate} → {session.endDate}
                </p>
                {editSessionId === session.id && (
                  <div className="mt-2 p-3 border rounded">
                    <div className="grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <Label htmlFor={`edit-start-${session.id}`}>Start</Label>
                        <Input
                          id={`edit-start-${session.id}`}
                          type="time"
                          value={editTimes.startTime}
                          onChange={(e) => setEditTimes({ ...editTimes, startTime: e.target.value })}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor={`edit-end-${session.id}`}>End</Label>
                        <Input
                          id={`edit-end-${session.id}`}
                          type="time"
                          value={editTimes.endTime}
                          onChange={(e) => setEditTimes({ ...editTimes, endTime: e.target.value })}
                        />
                      </div>
                    </div>
                    <div className="flex gap-2 mt-2">
                      <Button
                        size="sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          void saveEdit(session.id);
                        }}
                      >
                        Save
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditSessionId(null);
                        }}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Dialog open={!!selectedSession} onOpenChange={() => setSelectedSession(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Take Attendance</DialogTitle>
          </DialogHeader>

          {viewMode === "menu" && (
            <div className="grid grid-cols-2 gap-4">
              <Button
                onClick={() => {
                  setViewMode("qr");
                  void generateQR(selectedSession!);
                }}
                className="h-20 flex-col gap-2"
                variant="outline"
              >
                <QrCode className="w-6 h-6" />
                Generate QR
              </Button>
              <Button onClick={() => setViewMode("manual")} className="h-20 flex-col gap-2" variant="outline">
                <UserCheck className="w-6 h-6" />
                Manual Entry
              </Button>
              <Button onClick={() => setViewMode("face")} className="h-20 flex-col gap-2" variant="outline">
                <Camera className="w-6 h-6" />
                Face Recognition
              </Button>
            </div>
          )}

          {viewMode === "qr" && (
            <div className="flex flex-col items-center justify-center gap-4">
              {qrValue ? (
                <>
                  <QRCode value={qrValue} size={200} />
                  <p className="text-sm text-muted-foreground">
                    Expires in: <span className="font-bold">{timeLeft}</span> sec
                  </p>
                  {locationPermissionError && <p className="text-xs text-red-500">{locationPermissionError}</p>}
                </>
              ) : (
                <p className="text-red-500 font-semibold">QR Expired</p>
              )}
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => void generateQR(selectedSession!)}>
                  Regenerate QR
                </Button>
                <Button variant="outline" onClick={() => setViewMode("menu")}>
                  Back
                </Button>
              </div>
            </div>
          )}

          {viewMode === "manual" && (
            <div className="space-y-4">
              <form
                className="space-y-3"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!selectedSession || !manualStudentId.trim()) return;
                  setIsSubmittingManual(true);
                  try {
                    const q = manualStudentId.trim();
                    const payload = q.includes("@") ? { email: q } : { rollNumber: q };
                    const res = await apiPost<{ student?: { name: string } }>(
                      `/sessions/${selectedSession}/manual-attendance`,
                      payload
                    );
                    toast({
                      title: "Attendance Recorded",
                      description: `Marked ${res.student?.name || q} as present.`,
                    });
                    setManualStudentId("");
                  } catch (err) {
                    toast({
                      title: "Manual Entry Failed",
                      description: getErrorMessage(err, "Could not mark student attendance."),
                      variant: "destructive",
                    });
                  } finally {
                    setIsSubmittingManual(false);
                  }
                }}
              >
                <div className="space-y-2">
                  <Label htmlFor="studentId">Student Roll Number or Email</Label>
                  <Input
                    id="studentId"
                    placeholder="e.g. AIT-2024-AIML-001 or aarav.mukherjee24@students.ait.example"
                    value={manualStudentId}
                    onChange={(e) => setManualStudentId(e.target.value)}
                    required
                  />
                </div>
                <div className="flex gap-2">
                  <Button type="submit" disabled={isSubmittingManual}>
                    {isSubmittingManual ? "Saving..." : "Submit"}
                  </Button>
                  <Button type="button" variant="outline" onClick={() => setViewMode("menu")}>
                    Back
                  </Button>
                </div>
              </form>
            </div>
          )}

          {viewMode === "face" && (
            <div className="space-y-4">
              <div className="relative aspect-video rounded-xl overflow-hidden bg-black border border-white/10 shadow-inner flex items-center justify-center">
                <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover scale-x-[-1]" />
                <div className="absolute inset-0 border border-primary/20 pointer-events-none rounded-xl animate-pulse" />
                <div className="absolute top-4 left-4 bg-primary/80 backdrop-blur text-white text-xs px-2.5 py-1 rounded-full flex items-center gap-1.5 font-medium">
                  <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-ping" />
                  Live Camera Feed
                </div>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" onClick={() => setViewMode("menu")} className="w-full h-11 rounded-xl">
                  Back
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};
