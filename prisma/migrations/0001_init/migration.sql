-- Upasthiti 2.0 Initial PostgreSQL Schema Migration
-- Matches prisma/schema.prisma

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('student', 'teacher', 'admin');
CREATE TYPE "ClassType" AS ENUM ('theory', 'lab', 'tutorial');
CREATE TYPE "TimetableDay" AS ENUM ('Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday');
CREATE TYPE "TimetablePeriodType" AS ENUM ('theory', 'lab', 'tutorial', 'recess', 'free');
CREATE TYPE "SessionStatus" AS ENUM ('active', 'completed', 'cancelled');
CREATE TYPE "AttendanceMethod" AS ENUM ('manual', 'qr', 'face');
CREATE TYPE "AttendanceStatus" AS ENUM ('present', 'late', 'excused');
CREATE TYPE "SubmissionStatus" AS ENUM ('submitted', 'graded');
CREATE TYPE "MaterialFileType" AS ENUM ('pdf', 'video', 'zip', 'document', 'link');
CREATE TYPE "AnnouncementPriority" AS ENUM ('urgent', 'important', 'general');
CREATE TYPE "LeaveType" AS ENUM ('Medical', 'Academic', 'Personal', 'Other');
CREATE TYPE "RequestStatus" AS ENUM ('Pending', 'Approved', 'Rejected');
CREATE TYPE "NotificationType" AS ENUM ('info', 'alert', 'success', 'warning');
CREATE TYPE "ThemePreference" AS ENUM ('system', 'light', 'dark');

-- CreateTable
CREATE TABLE "Institution" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    "minAttendance" INTEGER NOT NULL DEFAULT 75,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Institution_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Department" (
    "id" TEXT NOT NULL,
    "institutionId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Department_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AcademicSession" (
    "id" TEXT NOT NULL,
    "institutionId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "isCurrent" BOOLEAN NOT NULL DEFAULT false,
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AcademicSession_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Program" (
    "id" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "durationYears" INTEGER NOT NULL DEFAULT 4,
    CONSTRAINT "Program_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Semester" (
    "id" TEXT NOT NULL,
    "programId" TEXT NOT NULL,
    "academicSessionId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "yearLabel" TEXT NOT NULL,
    "orderIndex" INTEGER NOT NULL,
    CONSTRAINT "Semester_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Section" (
    "id" TEXT NOT NULL,
    "programId" TEXT NOT NULL,
    "semesterId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    CONSTRAINT "Section_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Subject" (
    "id" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "credits" INTEGER NOT NULL DEFAULT 4,
    "type" "ClassType" NOT NULL DEFAULT 'theory',
    CONSTRAINT "Subject_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "institutionId" TEXT,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'student',
    "avatar" TEXT,
    "personalEmail" TEXT,
    "phone" TEXT,
    "rollNumber" TEXT,
    "department" TEXT,
    "program" TEXT,
    "year" TEXT,
    "semester" TEXT,
    "section" TEXT,
    "academicSession" TEXT,
    "employeeId" TEXT,
    "designation" TEXT,
    "joiningDate" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "StudentProfile" (
    "userId" TEXT NOT NULL,
    "rollNumber" TEXT,
    "departmentId" TEXT,
    "programId" TEXT,
    "academicSessionId" TEXT,
    "semesterId" TEXT,
    "sectionId" TEXT,
    CONSTRAINT "StudentProfile_pkey" PRIMARY KEY ("userId")
);

CREATE TABLE "FacultyProfile" (
    "userId" TEXT NOT NULL,
    "employeeId" TEXT,
    "designation" TEXT,
    "joiningDate" TEXT,
    "departmentId" TEXT,
    CONSTRAINT "FacultyProfile_pkey" PRIMARY KEY ("userId")
);

CREATE TABLE "AdminProfile" (
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL DEFAULT 'System Administrator',
    "permissions" JSONB,
    CONSTRAINT "AdminProfile_pkey" PRIMARY KEY ("userId")
);

CREATE TABLE "CourseClass" (
    "id" TEXT NOT NULL,
    "facultyId" TEXT NOT NULL,
    "facultyName" TEXT,
    "subject" TEXT NOT NULL,
    "subjectCode" TEXT NOT NULL,
    "program" TEXT NOT NULL,
    "department" TEXT NOT NULL,
    "year" TEXT NOT NULL,
    "semester" TEXT NOT NULL,
    "section" TEXT NOT NULL,
    "academicSession" TEXT NOT NULL,
    "type" "ClassType" NOT NULL DEFAULT 'theory',
    "room" TEXT,
    "schedule" TEXT,
    "day" TEXT,
    "startTime" TEXT,
    "endTime" TEXT,
    "slots" JSONB,
    "departmentId" TEXT,
    "programId" TEXT,
    "sectionId" TEXT,
    "academicSessionId" TEXT,
    "subjectId" TEXT,
    "createdAt" BIGINT NOT NULL,
    CONSTRAINT "CourseClass_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Enrollment" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "enrolledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Enrollment_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Timetable" (
    "id" TEXT NOT NULL,
    "program" TEXT NOT NULL,
    "department" TEXT NOT NULL,
    "year" TEXT NOT NULL,
    "semester" TEXT NOT NULL,
    "section" TEXT NOT NULL,
    "academicSession" TEXT NOT NULL,
    "isPublished" BOOLEAN NOT NULL DEFAULT true,
    "departmentId" TEXT,
    "programId" TEXT,
    "semesterId" TEXT,
    "sectionId" TEXT,
    "academicSessionId" TEXT,
    "createdAt" BIGINT NOT NULL,
    "updatedAt" BIGINT NOT NULL,
    CONSTRAINT "Timetable_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TimetablePeriod" (
    "id" TEXT NOT NULL,
    "timetableId" TEXT NOT NULL,
    "day" "TimetableDay" NOT NULL,
    "startTime" TEXT NOT NULL,
    "endTime" TEXT NOT NULL,
    "displayTime" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "subjectCode" TEXT,
    "faculty" TEXT NOT NULL,
    "room" TEXT NOT NULL,
    "type" "TimetablePeriodType" NOT NULL,
    "label" TEXT,
    CONSTRAINT "TimetablePeriod_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "LectureSession" (
    "id" TEXT NOT NULL,
    "sessionCode" TEXT,
    "teacherId" TEXT NOT NULL,
    "department" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "subjectCode" TEXT,
    "section" TEXT,
    "room" TEXT,
    "classId" TEXT,
    "subjectId" TEXT,
    "status" "SessionStatus" NOT NULL DEFAULT 'active',
    "startTime" TEXT NOT NULL,
    "endTime" TEXT NOT NULL,
    "startDate" TEXT NOT NULL,
    "endDate" TEXT NOT NULL,
    "createdAt" BIGINT NOT NULL,
    CONSTRAINT "LectureSession_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AttendanceRecord" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "method" "AttendanceMethod" NOT NULL DEFAULT 'qr',
    "status" "AttendanceStatus" NOT NULL DEFAULT 'present',
    "timestamp" BIGINT NOT NULL,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    CONSTRAINT "AttendanceRecord_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Assignment" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "faculty" TEXT NOT NULL,
    "program" TEXT NOT NULL,
    "semester" TEXT NOT NULL,
    "section" TEXT NOT NULL,
    "createdDate" TEXT NOT NULL,
    "dueDate" TEXT NOT NULL,
    "points" INTEGER NOT NULL,
    CONSTRAINT "Assignment_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Submission" (
    "id" TEXT NOT NULL,
    "assignmentId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "studentName" TEXT NOT NULL,
    "notes" TEXT NOT NULL,
    "fileUrl" TEXT,
    "submittedAt" BIGINT NOT NULL,
    "status" "SubmissionStatus" NOT NULL DEFAULT 'submitted',
    "grade" TEXT,
    CONSTRAINT "Submission_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CourseMaterial" (
    "id" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "fileUrl" TEXT NOT NULL,
    "fileType" "MaterialFileType" NOT NULL,
    "fileSize" TEXT,
    "faculty" TEXT NOT NULL,
    "publicationDate" TEXT NOT NULL,
    "program" TEXT NOT NULL,
    "semester" TEXT NOT NULL,
    "section" TEXT NOT NULL,
    CONSTRAINT "CourseMaterial_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Announcement" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "publishedDate" TEXT NOT NULL,
    "author" TEXT NOT NULL,
    "authorRole" TEXT NOT NULL,
    "priority" "AnnouncementPriority" NOT NULL DEFAULT 'general',
    "category" TEXT NOT NULL,
    "program" TEXT,
    "semester" TEXT,
    "section" TEXT,
    CONSTRAINT "Announcement_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "LeaveRequest" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "studentName" TEXT NOT NULL,
    "rollNumber" TEXT,
    "startDate" TEXT NOT NULL,
    "endDate" TEXT NOT NULL,
    "daysCount" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "type" "LeaveType" NOT NULL DEFAULT 'Personal',
    "attachmentUrl" TEXT,
    "status" "RequestStatus" NOT NULL DEFAULT 'Pending',
    "submittedAt" BIGINT NOT NULL,
    "reviewedAt" BIGINT,
    "reviewedById" TEXT,
    "comments" TEXT,
    CONSTRAINT "LeaveRequest_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AttendanceCorrection" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "studentName" TEXT NOT NULL,
    "rollNumber" TEXT,
    "sessionId" TEXT,
    "subject" TEXT NOT NULL,
    "sessionDate" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "requestedStatus" TEXT NOT NULL DEFAULT 'Present',
    "status" "RequestStatus" NOT NULL DEFAULT 'Pending',
    "submittedAt" BIGINT NOT NULL,
    "reviewedAt" BIGINT,
    "reviewedById" TEXT,
    "reviewerComments" TEXT,
    CONSTRAINT "AttendanceCorrection_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "type" "NotificationType" NOT NULL DEFAULT 'info',
    "timestamp" BIGINT NOT NULL,
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "link" TEXT,
    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PerformanceRecord" (
    "id" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "semester" TEXT NOT NULL,
    "academicSession" TEXT NOT NULL,
    "academicSessionId" TEXT,
    "cgpa" DOUBLE PRECISION,
    "sgpa" DOUBLE PRECISION,
    "updatedAt" BIGINT NOT NULL,
    CONSTRAINT "PerformanceRecord_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SubjectMark" (
    "id" TEXT NOT NULL,
    "performanceRecordId" TEXT NOT NULL,
    "subjectCode" TEXT NOT NULL,
    "subjectName" TEXT NOT NULL,
    "internalMarks" DOUBLE PRECISION,
    "assignmentMarks" DOUBLE PRECISION,
    "examMarks" DOUBLE PRECISION,
    "totalMarks" DOUBLE PRECISION,
    "maxMarks" DOUBLE PRECISION,
    "grade" TEXT,
    CONSTRAINT "SubjectMark_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "UserSettings" (
    "userId" TEXT NOT NULL,
    "emailNotifications" BOOLEAN NOT NULL DEFAULT true,
    "attendanceAlerts" BOOLEAN NOT NULL DEFAULT true,
    "assignmentReminders" BOOLEAN NOT NULL DEFAULT true,
    "announcementAlerts" BOOLEAN NOT NULL DEFAULT true,
    "theme" "ThemePreference" NOT NULL DEFAULT 'system',
    "updatedAt" BIGINT NOT NULL,
    CONSTRAINT "UserSettings_pkey" PRIMARY KEY ("userId")
);

CREATE TABLE "OtpChallenge" (
    "contact" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "expiresAt" BIGINT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "OtpChallenge_pkey" PRIMARY KEY ("contact")
);

-- Indexes & Unique Constraints
CREATE UNIQUE INDEX "Institution_code_key" ON "Institution"("code");
CREATE UNIQUE INDEX "Department_institutionId_code_key" ON "Department"("institutionId", "code");
CREATE INDEX "Department_institutionId_name_idx" ON "Department"("institutionId", "name");
CREATE UNIQUE INDEX "AcademicSession_institutionId_label_key" ON "AcademicSession"("institutionId", "label");
CREATE UNIQUE INDEX "Program_departmentId_code_key" ON "Program"("departmentId", "code");
CREATE UNIQUE INDEX "Semester_programId_academicSessionId_label_key" ON "Semester"("programId", "academicSessionId", "label");
CREATE UNIQUE INDEX "Section_programId_semesterId_name_key" ON "Section"("programId", "semesterId", "name");
CREATE UNIQUE INDEX "Subject_departmentId_code_key" ON "Subject"("departmentId", "code");
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
CREATE INDEX "User_role_idx" ON "User"("role");
CREATE INDEX "User_rollNumber_idx" ON "User"("rollNumber");
CREATE INDEX "User_phone_idx" ON "User"("phone");
CREATE INDEX "User_department_program_semester_section_idx" ON "User"("department", "program", "semester", "section");
CREATE UNIQUE INDEX "StudentProfile_rollNumber_key" ON "StudentProfile"("rollNumber");
CREATE UNIQUE INDEX "FacultyProfile_employeeId_key" ON "FacultyProfile"("employeeId");
CREATE INDEX "CourseClass_facultyId_idx" ON "CourseClass"("facultyId");
CREATE INDEX "CourseClass_department_program_semester_section_idx" ON "CourseClass"("department", "program", "semester", "section");
CREATE UNIQUE INDEX "Enrollment_studentId_classId_key" ON "Enrollment"("studentId", "classId");
CREATE INDEX "Enrollment_classId_idx" ON "Enrollment"("classId");
CREATE UNIQUE INDEX "Timetable_program_department_year_semester_section_academicSession_key" ON "Timetable"("program", "department", "year", "semester", "section", "academicSession");
CREATE INDEX "Timetable_department_program_semester_section_idx" ON "Timetable"("department", "program", "semester", "section");
CREATE INDEX "TimetablePeriod_timetableId_day_idx" ON "TimetablePeriod"("timetableId", "day");
CREATE UNIQUE INDEX "LectureSession_sessionCode_key" ON "LectureSession"("sessionCode");
CREATE INDEX "LectureSession_teacherId_status_idx" ON "LectureSession"("teacherId", "status");
CREATE INDEX "LectureSession_classId_idx" ON "LectureSession"("classId");
CREATE INDEX "LectureSession_startDate_endDate_idx" ON "LectureSession"("startDate", "endDate");
CREATE UNIQUE INDEX "AttendanceRecord_sessionId_studentId_key" ON "AttendanceRecord"("sessionId", "studentId");
CREATE INDEX "AttendanceRecord_studentId_timestamp_idx" ON "AttendanceRecord"("studentId", "timestamp");
CREATE INDEX "AttendanceRecord_sessionId_idx" ON "AttendanceRecord"("sessionId");
CREATE INDEX "Assignment_program_semester_section_idx" ON "Assignment"("program", "semester", "section");
CREATE UNIQUE INDEX "Submission_assignmentId_studentId_key" ON "Submission"("assignmentId", "studentId");
CREATE INDEX "Submission_studentId_idx" ON "Submission"("studentId");
CREATE INDEX "CourseMaterial_program_semester_section_idx" ON "CourseMaterial"("program", "semester", "section");
CREATE INDEX "Announcement_publishedDate_idx" ON "Announcement"("publishedDate");
CREATE INDEX "LeaveRequest_studentId_status_idx" ON "LeaveRequest"("studentId", "status");
CREATE INDEX "AttendanceCorrection_studentId_status_idx" ON "AttendanceCorrection"("studentId", "status");
CREATE INDEX "AttendanceCorrection_sessionId_idx" ON "AttendanceCorrection"("sessionId");
CREATE INDEX "Notification_userId_isRead_idx" ON "Notification"("userId", "isRead");
CREATE UNIQUE INDEX "PerformanceRecord_studentId_semester_academicSession_key" ON "PerformanceRecord"("studentId", "semester", "academicSession");
CREATE UNIQUE INDEX "SubjectMark_performanceRecordId_subjectCode_key" ON "SubjectMark"("performanceRecordId", "subjectCode");

-- Foreign Keys
ALTER TABLE "Department" ADD CONSTRAINT "Department_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "Institution"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AcademicSession" ADD CONSTRAINT "AcademicSession_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "Institution"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Program" ADD CONSTRAINT "Program_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Semester" ADD CONSTRAINT "Semester_programId_fkey" FOREIGN KEY ("programId") REFERENCES "Program"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Semester" ADD CONSTRAINT "Semester_academicSessionId_fkey" FOREIGN KEY ("academicSessionId") REFERENCES "AcademicSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Section" ADD CONSTRAINT "Section_programId_fkey" FOREIGN KEY ("programId") REFERENCES "Program"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Section" ADD CONSTRAINT "Section_semesterId_fkey" FOREIGN KEY ("semesterId") REFERENCES "Semester"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Subject" ADD CONSTRAINT "Subject_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "User" ADD CONSTRAINT "User_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "Institution"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "StudentProfile" ADD CONSTRAINT "StudentProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StudentProfile" ADD CONSTRAINT "StudentProfile_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "StudentProfile" ADD CONSTRAINT "StudentProfile_programId_fkey" FOREIGN KEY ("programId") REFERENCES "Program"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "StudentProfile" ADD CONSTRAINT "StudentProfile_academicSessionId_fkey" FOREIGN KEY ("academicSessionId") REFERENCES "AcademicSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "StudentProfile" ADD CONSTRAINT "StudentProfile_semesterId_fkey" FOREIGN KEY ("semesterId") REFERENCES "Semester"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "StudentProfile" ADD CONSTRAINT "StudentProfile_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "Section"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "FacultyProfile" ADD CONSTRAINT "FacultyProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FacultyProfile" ADD CONSTRAINT "FacultyProfile_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AdminProfile" ADD CONSTRAINT "AdminProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CourseClass" ADD CONSTRAINT "CourseClass_facultyId_fkey" FOREIGN KEY ("facultyId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CourseClass" ADD CONSTRAINT "CourseClass_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CourseClass" ADD CONSTRAINT "CourseClass_programId_fkey" FOREIGN KEY ("programId") REFERENCES "Program"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CourseClass" ADD CONSTRAINT "CourseClass_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "Section"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CourseClass" ADD CONSTRAINT "CourseClass_academicSessionId_fkey" FOREIGN KEY ("academicSessionId") REFERENCES "AcademicSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CourseClass" ADD CONSTRAINT "CourseClass_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Enrollment" ADD CONSTRAINT "Enrollment_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Enrollment" ADD CONSTRAINT "Enrollment_classId_fkey" FOREIGN KEY ("classId") REFERENCES "CourseClass"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Timetable" ADD CONSTRAINT "Timetable_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Timetable" ADD CONSTRAINT "Timetable_programId_fkey" FOREIGN KEY ("programId") REFERENCES "Program"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Timetable" ADD CONSTRAINT "Timetable_semesterId_fkey" FOREIGN KEY ("semesterId") REFERENCES "Semester"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Timetable" ADD CONSTRAINT "Timetable_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "Section"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Timetable" ADD CONSTRAINT "Timetable_academicSessionId_fkey" FOREIGN KEY ("academicSessionId") REFERENCES "AcademicSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "TimetablePeriod" ADD CONSTRAINT "TimetablePeriod_timetableId_fkey" FOREIGN KEY ("timetableId") REFERENCES "Timetable"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LectureSession" ADD CONSTRAINT "LectureSession_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LectureSession" ADD CONSTRAINT "LectureSession_classId_fkey" FOREIGN KEY ("classId") REFERENCES "CourseClass"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "LectureSession" ADD CONSTRAINT "LectureSession_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AttendanceRecord" ADD CONSTRAINT "AttendanceRecord_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "LectureSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AttendanceRecord" ADD CONSTRAINT "AttendanceRecord_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Submission" ADD CONSTRAINT "Submission_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "Assignment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Submission" ADD CONSTRAINT "Submission_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LeaveRequest" ADD CONSTRAINT "LeaveRequest_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LeaveRequest" ADD CONSTRAINT "LeaveRequest_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AttendanceCorrection" ADD CONSTRAINT "AttendanceCorrection_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AttendanceCorrection" ADD CONSTRAINT "AttendanceCorrection_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "LectureSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AttendanceCorrection" ADD CONSTRAINT "AttendanceCorrection_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PerformanceRecord" ADD CONSTRAINT "PerformanceRecord_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PerformanceRecord" ADD CONSTRAINT "PerformanceRecord_academicSessionId_fkey" FOREIGN KEY ("academicSessionId") REFERENCES "AcademicSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "SubjectMark" ADD CONSTRAINT "SubjectMark_performanceRecordId_fkey" FOREIGN KEY ("performanceRecordId") REFERENCES "PerformanceRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "UserSettings" ADD CONSTRAINT "UserSettings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
