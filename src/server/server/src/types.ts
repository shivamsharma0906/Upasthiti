// C:\Users\SHIVAM\Desktop\Upasthiti-1\Upasthiti\src\server\server\src\types.ts
export type Role = 'student' | 'teacher' | 'admin';

export interface UserRecord {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: Role;
  avatar?: string;
  personalEmail?: string;
  phone?: string;
  rollNumber?: string;
  department?: string;
  program?: string;
  year?: string;
  semester?: string;
  section?: string;
  academicSession?: string;
  employeeId?: string;
  designation?: string;
  joiningDate?: string;
}

export interface ClassRecord {
  id: string;
  facultyId: string;
  facultyName?: string;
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
  schedule?: string;
  day?: string;
  startTime?: string;
  endTime?: string;
  slots?: Array<{
    day: 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday';
    startTime: string;
    endTime: string;
    room?: string;
  }>;
  createdAt: number;
}

export interface FacultyTimetablePeriod {
  id: string;
  classId?: string;
  day: 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday';
  startTime: string; // HH:mm
  endTime: string;   // HH:mm
  displayTime: string; // "14:00–15:40"
  subject: string;
  subjectCode: string;
  section: string;
  program: string;
  department: string;
  year?: string;
  semester: string;
  academicSession: string;
  room: string;
  type: 'theory' | 'lab' | 'tutorial';
  facultyName?: string;
  conflict?: boolean;
  conflictWith?: string[];
}

export interface SessionRecord {
  id: string;
  teacherId: string;
  department: string;
  subject: string;
  subjectCode?: string;
  section?: string;
  room?: string;
  classId?: string;
  status?: 'active' | 'completed' | 'cancelled';
  startTime: string; // HH:mm
  endTime: string;   // HH:mm
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  createdAt: number;
}

export interface AttendanceLogRecord {
  id: string;
  sessionId: string;
  studentId: string;
  method: 'manual' | 'qr' | 'face';
  timestamp: number;
}

export interface QrTokenPayload {
  sessionId: string;
  lat?: number;
  lng?: number;
  radius?: number; // meters
  exp: number; // epoch seconds
}