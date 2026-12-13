import React, { useState, useEffect, useMemo } from 'react';
import { X, Play, ShieldCheck, BookOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { apiGet } from '@/lib/api';
import { getLocalYMD } from '@/lib/dateUtils';

interface ClassOption {
  id: string;
  subject: string;
  subjectCode?: string;
  program?: string;
  year?: string;
  semester?: string;
  section?: string;
  academicSession?: string;
  type?: string;
  room?: string;
  department?: string;
  enrolledStudentsCount?: number;
}

interface CreateSessionModalProps {
  isOpen: boolean;
  onClose: () => void;
  classes?: ClassOption[];
  onSessionCreated: (session: {
    subject: string;
    code: string;
    room: string;
    totalEnrolled: number;
    department: string;
    program?: string;
    year?: string;
    semester?: string;
    academicSession?: string;
    radius: number;
    autoRotateSeconds: number;
    classId?: string;
    section?: string;
    startTime?: string;
    endTime?: string;
    startDate?: string;
    endDate?: string;
  }) => void;
}

export const CreateSessionModal: React.FC<CreateSessionModalProps> = ({
  isOpen,
  onClose,
  classes,
  onSessionCreated,
}) => {
  const [fetchedClasses, setFetchedClasses] = useState<ClassOption[]>([]);
  const [isLoadingClasses, setIsLoadingClasses] = useState(false);

  // Dependent dropdown states
  const [selectedDepartment, setSelectedDepartment] = useState<string>('');
  const [selectedSemester, setSelectedSemester] = useState<string>('');
  const [selectedSection, setSelectedSection] = useState<string>('');
  const [selectedClassId, setSelectedClassId] = useState<string>('');

  const [room, setRoom] = useState('Room 101');
  const [duration, setDuration] = useState('60');
  const [geofenceRadius, setGeofenceRadius] = useState('50');
  const [autoRotateSeconds, setAutoRotateSeconds] = useState('150');
  const [step, setStep] = useState<1 | 2>(1);

  useEffect(() => {
    if (!isOpen) {
      setStep(1);
      return;
    }

    if (classes && classes.length > 0) {
      return;
    }

    const controller = new AbortController();
    setIsLoadingClasses(true);
    apiGet<{ classes?: ClassOption[] }>('/faculty/classes', { signal: controller.signal })
      .then((res) => {
        setFetchedClasses(res.classes || []);
      })
      .catch(() => {
        // Handled cleanly by empty state
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoadingClasses(false);
      });

    return () => controller.abort();
  }, [isOpen, classes]);

  const availableClasses = useMemo(() => {
    const source = classes && classes.length > 0 ? classes : fetchedClasses;
    return source.map((c) => ({
      id: c.id,
      code: c.subjectCode || c.subject.slice(0, 6).toUpperCase(),
      name: c.subject,
      program: c.program || 'B.Tech',
      year: c.year || '',
      semester: c.semester || 'All Semesters',
      section: c.section || 'General',
      academicSession: c.academicSession || '',
      type: c.type || 'theory',
      department: c.department || 'General',
      defaultRoom: c.room || 'Room 101',
      enrolled: c.enrolledStudentsCount ?? 0,
    }));
  }, [classes, fetchedClasses]);

  const departmentOptions = useMemo(() => {
    return Array.from(new Set(availableClasses.map((c) => c.department)));
  }, [availableClasses]);

  const semesterOptions = useMemo(() => {
    return Array.from(
      new Set(
        availableClasses
          .filter((c) => !selectedDepartment || c.department === selectedDepartment)
          .map((c) => c.semester)
      )
    );
  }, [availableClasses, selectedDepartment]);

  const sectionOptions = useMemo(() => {
    return Array.from(
      new Set(
        availableClasses
          .filter(
            (c) =>
              (!selectedDepartment || c.department === selectedDepartment) &&
              (!selectedSemester || c.semester === selectedSemester)
          )
          .map((c) => c.section)
      )
    );
  }, [availableClasses, selectedDepartment, selectedSemester]);

  const subjectOptions = useMemo(() => {
    return availableClasses.filter(
      (c) =>
        (!selectedDepartment || c.department === selectedDepartment) &&
        (!selectedSemester || c.semester === selectedSemester) &&
        (!selectedSection || c.section === selectedSection)
    );
  }, [availableClasses, selectedDepartment, selectedSemester, selectedSection]);

  const currentClassObj = useMemo(() => {
    return subjectOptions.find((c) => c.id === selectedClassId) || subjectOptions[0] || null;
  }, [subjectOptions, selectedClassId]);

  useEffect(() => {
    if (departmentOptions.length === 0) {
      setSelectedDepartment('');
      return;
    }
    if (!departmentOptions.includes(selectedDepartment)) {
      setSelectedDepartment(departmentOptions[0]);
    }
  }, [departmentOptions, selectedDepartment]);

  useEffect(() => {
    if (semesterOptions.length === 0) {
      setSelectedSemester('');
      return;
    }
    if (!semesterOptions.includes(selectedSemester)) {
      setSelectedSemester(semesterOptions[0]);
    }
  }, [semesterOptions, selectedSemester]);

  useEffect(() => {
    if (sectionOptions.length === 0) {
      setSelectedSection('');
      return;
    }
    if (!sectionOptions.includes(selectedSection)) {
      setSelectedSection(sectionOptions[0]);
    }
  }, [sectionOptions, selectedSection]);

  useEffect(() => {
    if (currentClassObj) {
      setSelectedClassId(currentClassObj.id);
      setRoom(currentClassObj.defaultRoom);
    }
  }, [currentClassObj]);

  if (!isOpen) return null;

  const handleLaunch = () => {
    if (!currentClassObj) return;
    const now = new Date();
    const startTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const end = new Date(now.getTime() + (parseInt(duration, 10) || 60) * 60 * 1000);
    const endTime = `${String(end.getHours()).padStart(2, '0')}:${String(end.getMinutes()).padStart(2, '0')}`;
    const today = getLocalYMD(now);

    onSessionCreated({
      classId: currentClassObj.id,
      subject: currentClassObj.name,
      code: currentClassObj.code,
      section: currentClassObj.section || undefined,
      program: currentClassObj.program,
      year: currentClassObj.year || undefined,
      semester: currentClassObj.semester,
      academicSession: currentClassObj.academicSession || undefined,
      room: room.trim() || currentClassObj.defaultRoom,
      totalEnrolled: currentClassObj.enrolled,
      department: currentClassObj.department,
      radius: Number(geofenceRadius) || 50,
      autoRotateSeconds: Number(autoRotateSeconds) || 150,
      startTime,
      endTime,
      startDate: today,
      endDate: today,
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-card text-card-foreground border border-border rounded-xl shadow-modal overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-border flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold font-heading text-foreground tracking-tight">
              Schedule Attendance Session
            </h2>
            <p className="text-xs text-muted-foreground">
              Step {step} of 2: {step === 1 ? 'Select Assigned Course & Section' : 'Configure Geofence & Timer'}
            </p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={onClose}
            className="h-8 w-8 text-muted-foreground"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="grid grid-cols-2 text-center text-xs font-medium border-b border-border">
          <div
            className={cn(
              'py-2.5 border-b-2 transition-colors',
              step === 1 ? 'border-primary text-primary font-semibold' : 'border-transparent text-muted-foreground'
            )}
          >
            1. Assigned Course
          </div>
          <div
            className={cn(
              'py-2.5 border-b-2 transition-colors',
              step === 2 ? 'border-primary text-primary font-semibold' : 'border-transparent text-muted-foreground'
            )}
          >
            2. Configure Session
          </div>
        </div>

        {step === 1 && (
          <div className="p-5 space-y-4">
            {isLoadingClasses ? (
              <div className="p-6 text-center text-xs text-muted-foreground">
                Loading your assigned classes...
              </div>
            ) : availableClasses.length === 0 ? (
              <div className="p-6 text-center border border-dashed border-border rounded-lg space-y-2">
                <BookOpen className="h-7 w-7 text-muted-foreground mx-auto" />
                <p className="text-xs font-medium text-foreground">
                  No classes have been assigned to your account. Please contact your academic coordinator.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="modal-dept" className="text-xs font-semibold">
                      Department
                    </Label>
                    <Select value={selectedDepartment} onValueChange={setSelectedDepartment}>
                      <SelectTrigger id="modal-dept" className="h-9 text-xs">
                        <SelectValue placeholder="Select department" />
                      </SelectTrigger>
                      <SelectContent>
                        {departmentOptions.map((dept) => (
                          <SelectItem key={dept} value={dept} className="text-xs">
                            {dept}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="modal-sem" className="text-xs font-semibold">
                      Semester
                    </Label>
                    <Select value={selectedSemester} onValueChange={setSelectedSemester}>
                      <SelectTrigger id="modal-sem" className="h-9 text-xs">
                        <SelectValue placeholder="Select semester" />
                      </SelectTrigger>
                      <SelectContent>
                        {semesterOptions.map((sem) => (
                          <SelectItem key={sem} value={sem} className="text-xs">
                            {sem}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="modal-sec" className="text-xs font-semibold">
                      Section
                    </Label>
                    <Select value={selectedSection} onValueChange={setSelectedSection}>
                      <SelectTrigger id="modal-sec" className="h-9 text-xs">
                        <SelectValue placeholder="Select section" />
                      </SelectTrigger>
                      <SelectContent>
                        {sectionOptions.map((sec) => (
                          <SelectItem key={sec} value={sec} className="text-xs">
                            {sec}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="modal-subject" className="text-xs font-semibold">
                      Subject
                    </Label>
                    <Select
                      value={currentClassObj?.id || ''}
                      onValueChange={(val) => {
                        setSelectedClassId(val);
                        const found = subjectOptions.find((c) => c.id === val);
                        if (found) setRoom(found.defaultRoom);
                      }}
                    >
                      <SelectTrigger id="modal-subject" className="h-9 text-xs">
                        <SelectValue placeholder="Select subject" />
                      </SelectTrigger>
                      <SelectContent>
                        {subjectOptions.map((cls) => (
                          <SelectItem key={cls.id} value={cls.id} className="text-xs">
                            {cls.name} ({cls.code})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {currentClassObj && (
                  <div className="p-3.5 rounded-lg border border-primary/25 bg-primary/5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-xs text-foreground">{currentClassObj.name}</span>
                        <Badge variant="secondary" className="text-[10px] font-mono">
                          {currentClassObj.code}
                        </Badge>
                        <Badge variant="outline" className="text-[10px] capitalize">
                          {currentClassObj.type}
                        </Badge>
                      </div>
                      <span className="text-[11px] font-mono text-muted-foreground font-semibold">
                        {currentClassObj.enrolled} Enrolled
                      </span>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      {currentClassObj.program}
                      {currentClassObj.year ? ` • ${currentClassObj.year}` : ''}
                      {currentClassObj.academicSession ? ` • Session ${currentClassObj.academicSession}` : ''}
                      {` • Default Room: ${currentClassObj.defaultRoom}`}
                    </p>
                  </div>
                )}
              </div>
            )}

            <div className="pt-2 flex justify-end">
              <Button
                onClick={() => setStep(2)}
                disabled={!currentClassObj}
                className="h-9 px-4 text-xs font-semibold"
              >
                <span>Continue to Configuration</span>
              </Button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="session-room" className="text-xs font-semibold">
                  Classroom / Room
                </Label>
                <Input
                  id="session-room"
                  value={room}
                  onChange={(e) => setRoom(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="session-duration" className="text-xs font-semibold">
                  Session Duration
                </Label>
                <select
                  id="session-duration"
                  value={duration}
                  onChange={(e) => setDuration(e.target.value)}
                  className="w-full h-9 px-3 text-xs bg-background border border-border rounded-md text-foreground"
                >
                  <option value="45">45 Minutes</option>
                  <option value="60">60 Minutes</option>
                  <option value="90">90 Minutes</option>
                  <option value="120">2 Hours</option>
                </select>
              </div>
            </div>

            <div className="border border-border rounded-lg p-3.5 space-y-3 bg-muted/20">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-emerald-500" />
                <span className="text-xs font-semibold text-foreground">
                  Location Verification (Geofencing)
                </span>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Prevents remote proxy attendance by enforcing GPS distance checks.
              </p>
              <div className="flex items-center justify-between text-xs">
                <Label htmlFor="geofence-radius" className="text-muted-foreground">
                  Allowed Radius
                </Label>
                <select
                  id="geofence-radius"
                  value={geofenceRadius}
                  onChange={(e) => setGeofenceRadius(e.target.value)}
                  className="h-8 px-2 text-xs bg-background border border-border rounded-md font-mono"
                >
                  <option value="30">30 meters (Strict Classroom)</option>
                  <option value="50">50 meters (Standard Hall)</option>
                  <option value="100">100 meters (Department Wing)</option>
                </select>
              </div>
            </div>

            <div className="border border-border rounded-lg p-3.5 space-y-2 bg-muted/20">
              <div className="flex items-center justify-between text-xs">
                <Label htmlFor="qr-rotate-interval" className="font-semibold text-foreground">
                  QR Dynamic Rotation
                </Label>
                <select
                  id="qr-rotate-interval"
                  value={autoRotateSeconds}
                  onChange={(e) => setAutoRotateSeconds(e.target.value)}
                  className="h-8 px-2 text-xs bg-background border border-border rounded-md font-mono text-primary font-bold"
                >
                  <option value="60">Every 1 minute</option>
                  <option value="150">Every 2.5 minutes</option>
                  <option value="300">Every 5 minutes</option>
                </select>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Automatically rotates cryptographic token to prevent students sharing screenshots.
              </p>
            </div>

            <div className="pt-2 flex items-center justify-between">
              <Button variant="outline" size="sm" onClick={() => setStep(1)} className="h-9 text-xs">
                Back
              </Button>
              <Button
                onClick={handleLaunch}
                size="sm"
                className="gap-2 h-9 px-4 text-xs font-semibold shadow-xs"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                <span>Launch Live QR Session</span>
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
