// @vitest-environment node
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import jwt from 'jsonwebtoken';
import { createApp } from '../../server/src/app';
import { hashPassword } from '../../server/src/auth';
import { clearOtpStoreForTests } from '../../server/src/routes';
import { resetRateLimiters } from '../../server/src/rateLimit';
import { runJsonToPostgresMigration } from '../../scripts/migrate-json-to-pg';

let tempDir = '';
let app: ReturnType<typeof createApp>;

function todayLocalYMD(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function seedIsolatedData(dir: string) {
  const users = [
    {
      id: 'stu-cse-1',
      name: 'CSE Student',
      email: 'cse.student@edu.com',
      passwordHash: hashPassword('password123'),
      role: 'student',
      rollNumber: 'CSE-001',
      department: 'Computer Science & Engineering',
      program: 'B.Tech',
      year: '3rd Year',
      semester: 'Semester 5',
      section: 'Section A',
      academicSession: '2024-2025',
    },
    {
      id: 'stu-aiml-1',
      name: 'AIML Student',
      email: 'aiml.student@edu.com',
      passwordHash: hashPassword('password123'),
      role: 'student',
      rollNumber: 'AIML-001',
      department: 'Artificial Intelligence & Machine Learning',
      program: 'B.Tech AI & ML',
      year: '3rd Year',
      semester: '5th Semester',
      section: 'AIML A',
      academicSession: '2024-2025',
    },
    {
      id: 'teach-1',
      name: 'Prof. Faculty',
      email: 'faculty@edu.com',
      passwordHash: hashPassword('teacher123'),
      role: 'teacher',
      department: 'Computer Science & Engineering',
      employeeId: 'EMP-100',
    },
    {
      id: 'admin-1',
      name: 'Campus Admin',
      email: 'admin@edu.com',
      passwordHash: hashPassword('admin123'),
      role: 'admin',
    },
  ];

  const classes = [
    {
      id: 'cls-cse-algo',
      facultyId: 'teach-1',
      facultyName: 'Prof. Faculty',
      subject: 'Algorithms',
      subjectCode: 'CS501',
      program: 'B.Tech Computer Science & Engineering',
      department: 'Computer Science & Engineering',
      year: '3rd Year',
      semester: '5th Semester',
      section: 'Section A',
      academicSession: '2024-2025',
      type: 'theory',
      room: 'Room 301',
      day: 'Monday',
      startTime: '09:00',
      endTime: '10:00',
      createdAt: Date.now(),
    },
  ];

  const timetables = [
    {
      id: 'tt-aiml-5a',
      program: 'B.Tech AI & ML',
      department: 'Artificial Intelligence & Machine Learning',
      year: '3rd Year',
      semester: '5th Semester',
      section: 'AIML A',
      academicSession: '2024-2025',
      isPublished: true,
      classes: [
        {
          id: 'aiml-p1',
          day: 'Monday',
          startTime: '09:00',
          endTime: '10:40',
          displayTime: '09:00–10:40',
          subject: 'Intro to ML',
          subjectCode: 'AIML501',
          faculty: 'UKS',
          room: '6010',
          type: 'theory',
        },
      ],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    },
  ];

  const assignments = [
    {
      id: 'asgn-cse-1',
      title: 'Graph Algorithms Lab 1',
      subject: 'Algorithms',
      description: 'Implement Dijkstra shortest path.',
      faculty: 'Prof. Faculty',
      program: 'B.Tech',
      semester: 'Semester 5',
      section: 'Section A',
      createdDate: todayLocalYMD(),
      dueDate: '2099-12-31',
      points: 100,
    },
  ];

  fs.writeFileSync(path.join(dir, 'users.json'), JSON.stringify(users, null, 2));
  fs.writeFileSync(path.join(dir, 'classes.json'), JSON.stringify(classes, null, 2));
  fs.writeFileSync(path.join(dir, 'timetables.json'), JSON.stringify(timetables, null, 2));
  fs.writeFileSync(path.join(dir, 'assignments.json'), JSON.stringify(assignments, null, 2));
  fs.writeFileSync(path.join(dir, 'sessions.json'), '[]');
  fs.writeFileSync(path.join(dir, 'attendance.json'), '[]');
  fs.writeFileSync(path.join(dir, 'submissions.json'), '[]');
  fs.writeFileSync(path.join(dir, 'leave_requests.json'), '[]');
  fs.writeFileSync(path.join(dir, 'attendance_corrections.json'), '[]');
  fs.writeFileSync(path.join(dir, 'notifications.json'), '[]');
  fs.writeFileSync(path.join(dir, 'performance.json'), '[]');
  fs.writeFileSync(path.join(dir, 'materials.json'), '[]');
  fs.writeFileSync(path.join(dir, 'announcements.json'), '[]');
  fs.writeFileSync(path.join(dir, 'settings.json'), '[]');
}

beforeAll(() => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'upasthiti-test-'));
  process.env.UPASTHITI_DATA_DIR = tempDir;
  process.env.JWT_SECRET = 'test-suite-super-secret-jwt-key-123456';
  process.env.DISABLE_RATE_LIMIT = 'true';
  seedIsolatedData(tempDir);
  app = createApp();
});

beforeEach(() => {
  resetRateLimiters();
  clearOtpStoreForTests();
});

afterAll(() => {
  delete process.env.UPASTHITI_DATA_DIR;
  delete process.env.DISABLE_RATE_LIMIT;
  if (tempDir && fs.existsSync(tempDir)) {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

describe('Upasthiti 2.0 Backend Integration & Security Suite', () => {
  it('1. Health endpoint reports healthy JSON storage status', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.storage).toBe('json');
  });

  it('2. Successful login & invalid login rejection', async () => {
    const okRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'cse.student@edu.com', password: 'password123' });
    expect(okRes.status).toBe(200);
    expect(okRes.body.token).toBeTruthy();
    expect(okRes.body.user.role).toBe('student');
    expect(okRes.body.user.passwordHash).toBeUndefined();

    const badRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'cse.student@edu.com', password: 'wrong-password' });
    expect(badRes.status).toBe(401);
  });

  it('3. Rejects unauthenticated calls, tampered JWTs, and expired JWTs', async () => {
    const unauth = await request(app).get('/api/attendance');
    expect(unauth.status).toBe(401);

    const unsignedToken = jwt.sign({ id: 'admin-1' }, 'wrong-secret', { algorithm: 'HS256' });
    const tamperedRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${unsignedToken}`);
    expect(tamperedRes.status).toBe(401);

    const expiredToken = jwt.sign({ id: 'stu-cse-1' }, process.env.JWT_SECRET!, {
      expiresIn: -10,
      algorithm: 'HS256',
    });
    const expiredRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${expiredToken}`);
    expect(expiredRes.status).toBe(401);
  });

  it('4. Blocks self-assigned teacher/admin role escalation on signup & rejects master OTP 123456', async () => {
    const escRes = await request(app)
      .post('/api/auth/signup')
      .send({
        name: 'Attacker',
        email: 'attacker@edu.com',
        password: 'password123',
        role: 'admin',
      });
    expect(escRes.status).toBe(403);

    const otpBypass = await request(app)
      .post('/api/auth/otp/verify')
      .send({ contact: 'admin@edu.com', code: '123456' });
    expect(otpBypass.status).toBe(400);
  });

  it('5. Profile completion persists academic fields and enforces isolation on timetable matching', async () => {
    const signup = await request(app)
      .post('/api/auth/signup')
      .send({
        name: 'New CSE Student',
        email: 'new.cse@edu.com',
        password: 'password123',
        role: 'student',
      });
    expect(signup.status).toBe(201);
    const token = signup.body.token;

    const incomplete = await request(app)
      .put('/api/auth/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({ rollNumber: 'CSE-999' });
    expect(incomplete.status).toBe(400);

    const completed = await request(app)
      .put('/api/auth/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({
        rollNumber: 'CSE-999',
        department: 'Computer Science & Engineering',
        program: 'B.Tech',
        year: '3rd Year',
        semester: 'Semester 5',
        section: 'Section A',
        academicSession: '2024-2025',
      });
    expect(completed.status).toBe(200);
    expect(completed.body.user.rollNumber).toBe('CSE-999');

    // CSE student MUST NOT get AIML timetable
    const cseMatch = await request(app)
      .get('/api/timetables/match')
      .set('Authorization', `Bearer ${token}`);
    expect(cseMatch.status).toBe(200);
    expect(cseMatch.body.isMatched).toBe(false);
    expect(cseMatch.body.timetable).toBeNull();

    // AIML student gets AIML timetable
    const aimlLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'aiml.student@edu.com', password: 'password123' });
    const aimlMatch = await request(app)
      .get('/api/timetables/match')
      .set('Authorization', `Bearer ${aimlLogin.body.token}`);
    expect(aimlMatch.status).toBe(200);
    expect(aimlMatch.body.isMatched).toBe(true);
    expect(aimlMatch.body.timetable.id).toBe('tt-aiml-5a');
  });

  it('6. QR Attendance end-to-end: valid scan, geofence checks, duplicate prevention, concurrency, group isolation, expired & closed session rejection', async () => {
    const teacherLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'faculty@edu.com', password: 'teacher123' });
    const teacherToken = teacherLogin.body.token;

    const cseLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'cse.student@edu.com', password: 'password123' });
    const cseToken = cseLogin.body.token;

    const aimlLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'aiml.student@edu.com', password: 'password123' });
    const aimlToken = aimlLogin.body.token;

    const today = todayLocalYMD();
    const sessRes = await request(app)
      .post('/api/sessions')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        classId: 'cls-cse-algo',
        subject: 'Algorithms',
        department: 'Computer Science & Engineering',
        section: 'Section A',
        room: 'Room 301',
        startTime: '00:00',
        endTime: '23:59',
        startDate: today,
        endDate: today,
      });
    expect(sessRes.status).toBe(201);
    const sessionId = sessRes.body.session.id;

    // Generate geofenced QR
    const qrRes = await request(app)
      .post(`/api/sessions/${sessionId}/qr`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ lat: 22.5726, lng: 88.3639, radius: 50 });
    expect(qrRes.status).toBe(200);
    const qrToken = qrRes.body.token;

    // Reject missing GPS coordinates for geofenced session
    const missingGps = await request(app)
      .post('/api/attendance/scan')
      .set('Authorization', `Bearer ${cseToken}`)
      .send({ token: qrToken });
    expect(missingGps.status).toBe(400);

    // Reject out-of-range GPS coordinates
    const outOfRange = await request(app)
      .post('/api/attendance/scan')
      .set('Authorization', `Bearer ${cseToken}`)
      .send({ token: qrToken, currentLat: 22.6000, currentLng: 88.4000 });
    expect(outOfRange.status).toBe(403);

    // Reject student from different academic group (AIML student scanning CSE session)
    const crossGroup = await request(app)
      .post('/api/attendance/scan')
      .set('Authorization', `Bearer ${aimlToken}`)
      .send({ token: qrToken, currentLat: 22.5726, currentLng: 88.3639 });
    expect(crossGroup.status).toBe(403);

    // Reject expired QR token
    const expiredQr = jwt.sign({ sessionId }, process.env.JWT_SECRET!, {
      expiresIn: -30,
      algorithm: 'HS256',
    });
    const expiredScan = await request(app)
      .post('/api/attendance/scan')
      .set('Authorization', `Bearer ${cseToken}`)
      .send({ token: expiredQr, currentLat: 22.5726, currentLng: 88.3639 });
    expect(expiredScan.status).toBe(400);

    // Reject simulated static string
    const fakeScan = await request(app)
      .post('/api/attendance/scan')
      .set('Authorization', `Bearer ${cseToken}`)
      .send({ token: 'upasthiti-live-123456', currentLat: 22.5726, currentLng: 88.3639 });
    expect(fakeScan.status).toBe(400);

    // Concurrent attendance submissions -> exactly one 201, one 409
    const [r1, r2] = await Promise.all([
      request(app)
        .post('/api/attendance/scan')
        .set('Authorization', `Bearer ${cseToken}`)
        .send({ token: qrToken, currentLat: 22.5726, currentLng: 88.3639 }),
      request(app)
        .post('/api/attendance/scan')
        .set('Authorization', `Bearer ${cseToken}`)
        .send({ token: qrToken, currentLat: 22.5726, currentLng: 88.3639 }),
    ]);
    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([201, 409]);

    // Verify persistence
    const attList = await request(app)
      .get('/api/attendance')
      .set('Authorization', `Bearer ${cseToken}`);
    expect(attList.status).toBe(200);
    expect(attList.body.attendance.filter((a: { sessionId: string }) => a.sessionId === sessionId)).toHaveLength(1);

    // End session and reject scans after closing
    const endRes = await request(app)
      .post(`/api/sessions/${sessionId}/end`)
      .set('Authorization', `Bearer ${teacherToken}`);
    expect(endRes.status).toBe(200);

    const closedScan = await request(app)
      .post('/api/attendance/scan')
      .set('Authorization', `Bearer ${cseToken}`)
      .send({ token: qrToken, currentLat: 22.5726, currentLng: 88.3639 });
    expect(closedScan.status).toBe(400);
  });

  it('7. Leave request, attendance correction approval, and assignment submission workflows persist cleanly', async () => {
    const teacherLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'faculty@edu.com', password: 'teacher123' });
    const teacherToken = teacherLogin.body.token;

    const aimlLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'aiml.student@edu.com', password: 'password123' });
    const aimlToken = aimlLogin.body.token;

    const cseLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'cse.student@edu.com', password: 'password123' });
    const cseToken = cseLogin.body.token;

    // Leave request create & approve
    const leaveCreate = await request(app)
      .post('/api/leave-requests')
      .set('Authorization', `Bearer ${aimlToken}`)
      .send({
        startDate: '2026-10-10',
        endDate: '2026-10-12',
        type: 'Medical',
        reason: 'Fever and rest',
      });
    expect(leaveCreate.status).toBe(201);
    expect(leaveCreate.body.request.daysCount).toBe(3);

    const leaveApprove = await request(app)
      .patch(`/api/leave-requests/${leaveCreate.body.request.id}`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ status: 'Approved', comments: 'Approved with certificate' });
    expect(leaveApprove.status).toBe(200);
    expect(leaveApprove.body.request.status).toBe('Approved');

    // Attendance correction create & approve records real attendance
    const today = todayLocalYMD();
    const sessRes = await request(app)
      .post('/api/sessions')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        classId: 'cls-cse-algo',
        subject: 'Algorithms',
        startTime: '11:00',
        endTime: '12:00',
        startDate: today,
        endDate: today,
      });
    const newSessionId = sessRes.body.session.id;

    const corrCreate = await request(app)
      .post('/api/attendance-corrections')
      .set('Authorization', `Bearer ${aimlToken}`)
      .send({
        sessionId: newSessionId,
        subject: 'Algorithms',
        sessionDate: today,
        reason: 'Phone battery died during QR scan',
      });
    expect(corrCreate.status).toBe(201);

    const corrApprove = await request(app)
      .patch(`/api/attendance-corrections/${corrCreate.body.correction.id}`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({ status: 'Approved' });
    expect(corrApprove.status).toBe(200);

    const aimlAtt = await request(app)
      .get('/api/attendance')
      .set('Authorization', `Bearer ${aimlToken}`);
    expect(aimlAtt.body.attendance.some((a: { sessionId: string }) => a.sessionId === newSessionId)).toBe(true);

    // Assignment submission
    const subRes = await request(app)
      .post('/api/assignments/asgn-cse-1/submit')
      .set('Authorization', `Bearer ${cseToken}`)
      .send({ notes: 'Completed using priority queue.' });
    expect(subRes.status).toBe(200);
    expect(subRes.body.submission.status).toBe('submitted');
  });

  it('8. Password change invalidates older JWTs and JSON-to-PostgreSQL dry-run validates isolated data', async () => {
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'cse.student@edu.com', password: 'password123' });
    const oldToken = loginRes.body.token;

    const changeRes = await request(app)
      .put('/api/auth/change-password')
      .set('Authorization', `Bearer ${oldToken}`)
      .send({ currentPassword: 'password123', newPassword: 'newpassword123' });
    expect(changeRes.status).toBe(200);

    const oldTokenCheck = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${oldToken}`);
    expect(oldTokenCheck.status).toBe(401);

    const dryRun = await runJsonToPostgresMigration({ dryRun: true, dataDir: tempDir });
    expect(dryRun.dryRun).toBe(true);
    expect(dryRun.counts.users).toBeGreaterThanOrEqual(4);
    expect(dryRun.counts.attendance).toBeGreaterThanOrEqual(1);
  });

  it('9. Faculty assignment CRUD, teacher scoping, persistence, session scheduling authorization, and QR generation', async () => {
    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@edu.com', password: 'admin123' });
    expect(adminLogin.status).toBe(200);
    const adminToken = adminLogin.body.token;

    // Create two teachers so we can test assigned vs unassigned isolation
    const t2Res = await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Prof. Rakesh',
        email: 'rakesh.test@edu.com',
        password: 'password123',
        role: 'teacher',
        department: 'Computer Science & Engineering',
      });
    expect(t2Res.status).toBe(201);
    const rakeshId = t2Res.body.user.id;

    const t3Res = await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Prof. Unassigned',
        email: 'unassigned.test@edu.com',
        password: 'password123',
        role: 'teacher',
        department: 'Electronics & Communication Engineering',
      });
    expect(t3Res.status).toBe(201);
    const unassignedId = t3Res.body.user.id;

    // Reject creating a class without valid teacher ID (no silent fallback)
    const missingTeacher = await request(app)
      .post('/api/classes')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        subject: 'Discrete Mathematics',
        subjectCode: 'PCCC203',
        department: 'Computer Science & Engineering',
        program: 'B.Tech Computer Science & Engineering',
        year: '2nd Year',
        semester: '3rd Semester',
        section: 'Section A',
        academicSession: '2024-2025',
      });
    expect(missingTeacher.status).toBe(400);

    // Assign multiple subjects/sections to Prof. Rakesh
    const assign1 = await request(app)
      .post('/api/classes')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        facultyId: rakeshId,
        subject: 'Discrete Structures',
        subjectCode: 'PCCC203',
        department: 'Computer Science & Engineering',
        program: 'B.Tech Computer Science & Engineering',
        year: '2nd Year',
        semester: '3rd Semester',
        section: 'Section A',
        academicSession: '2024-2025',
        room: 'Room 402',
      });
    expect(assign1.status).toBe(201);
    expect(assign1.body.class.facultyId).toBe(rakeshId);
    const classId1 = assign1.body.class.id;

    const assign2 = await request(app)
      .post('/api/classes')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        facultyId: rakeshId,
        subject: 'Computer Networks',
        subjectCode: 'CS504',
        department: 'Computer Science & Engineering',
        program: 'B.Tech Computer Science & Engineering',
        year: '3rd Year',
        semester: '5th Semester',
        section: 'Section B',
        academicSession: '2024-2025',
      });
    expect(assign2.status).toBe(201);

    // Prevent duplicate assignment for same teacher + subject + section + semester + session
    const dupAssign = await request(app)
      .post('/api/classes')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        facultyId: rakeshId,
        subject: 'Discrete Structures',
        subjectCode: 'PCCC203',
        department: 'Computer Science & Engineering',
        program: 'B.Tech Computer Science & Engineering',
        year: '2nd Year',
        semester: '3rd Semester',
        section: 'Section A',
        academicSession: '2024-2025',
      });
    expect(dupAssign.status).toBe(409);

    // Log in as assigned vs unassigned teacher
    const rakeshLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'rakesh.test@edu.com', password: 'password123' });
    const rakeshToken = rakeshLogin.body.token;

    const unassignedLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'unassigned.test@edu.com', password: 'password123' });
    const unassignedToken = unassignedLogin.body.token;

    // Assigned teacher sees both assigned classes and subjects
    const rakeshClasses = await request(app)
      .get('/api/faculty/classes')
      .set('Authorization', `Bearer ${rakeshToken}`);
    expect(rakeshClasses.status).toBe(200);
    expect(rakeshClasses.body.classes).toHaveLength(2);

    const rakeshSubjects = await request(app)
      .get('/api/faculty/subjects')
      .set('Authorization', `Bearer ${rakeshToken}`);
    expect(rakeshSubjects.status).toBe(200);
    expect(rakeshSubjects.body.subjects).toHaveLength(2);

    // Unassigned teacher sees 0 classes
    const unassignedClasses = await request(app)
      .get('/api/faculty/classes')
      .set('Authorization', `Bearer ${unassignedToken}`);
    expect(unassignedClasses.status).toBe(200);
    expect(unassignedClasses.body.classes).toHaveLength(0);

    // Assigned teacher can schedule a session and generate QR
    const today = todayLocalYMD();
    const schedOk = await request(app)
      .post('/api/sessions')
      .set('Authorization', `Bearer ${rakeshToken}`)
      .send({
        classId: classId1,
        subject: 'Discrete Structures',
        subjectCode: 'PCCC203',
        department: 'Computer Science & Engineering',
        semester: '3rd Semester',
        section: 'Section A',
        room: 'Room 402',
        startTime: '09:00',
        endTime: '10:30',
        startDate: today,
        endDate: today,
      });
    expect(schedOk.status).toBe(201);
    const createdSessionId = schedOk.body.session.id;

    const qrOk = await request(app)
      .post(`/api/sessions/${createdSessionId}/qr`)
      .set('Authorization', `Bearer ${rakeshToken}`)
      .send({});
    expect(qrOk.status).toBe(200);
    expect(qrOk.body.token).toBeTruthy();

    // Unassigned teacher CANNOT schedule a session for someone else's class or random subject
    const schedDeniedByClassId = await request(app)
      .post('/api/sessions')
      .set('Authorization', `Bearer ${unassignedToken}`)
      .send({
        classId: classId1,
        subject: 'Discrete Structures',
        department: 'Computer Science & Engineering',
        section: 'Section A',
        startTime: '09:00',
        endTime: '10:30',
        startDate: today,
        endDate: today,
      });
    expect(schedDeniedByClassId.status).toBe(403);
    expect(schedDeniedByClassId.body.error).toContain('Unauthorized: You are not assigned');

    const schedDeniedManual = await request(app)
      .post('/api/sessions')
      .set('Authorization', `Bearer ${unassignedToken}`)
      .send({
        subject: 'Nonexistent Subject',
        department: 'Computer Science',
        startTime: '09:00',
        endTime: '10:30',
        startDate: today,
        endDate: today,
      });
    expect(schedDeniedManual.status).toBe(403);

    // Edit & Reassign assignment to the second teacher
    const reassignRes = await request(app)
      .put(`/api/classes/${classId1}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ facultyId: unassignedId, room: 'Room 505' });
    expect(reassignRes.status).toBe(200);
    expect(reassignRes.body.class.facultyId).toBe(unassignedId);

    // Persistence verification: re-instantiate express app and query /faculty/classes
    const reloadedApp = createApp();
    const persistedClasses = await request(reloadedApp)
      .get('/api/faculty/classes')
      .set('Authorization', `Bearer ${unassignedToken}`);
    expect(persistedClasses.status).toBe(200);
    expect(persistedClasses.body.classes.some((c: { id: string }) => c.id === classId1)).toBe(true);

    // Admin can delete assignment
    const delRes = await request(reloadedApp)
      .delete(`/api/classes/${classId1}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(delRes.status).toBe(200);
  });

  it('15. Upasthiti AI proxy enforces authentication, forbids role spoofing, and degrades cleanly when AI service is down', async () => {
    const unauth = await request(app).post('/api/ai/chat').send({ message: 'Show my attendance' });
    expect(unauth.status).toBe(401);

    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@edu.com', password: 'admin123' });
    expect(adminLogin.status).toBe(200);

    await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${adminLogin.body.token}`)
      .send({
        name: 'AI Test Student',
        email: 'ai.test.student@edu.com',
        password: 'password123',
        role: 'student',
        department: 'Computer Science & Engineering',
      });

    const studentLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'ai.test.student@edu.com', password: 'password123' });
    expect(studentLogin.status).toBe(200);
    const token = studentLogin.body.token as string;

    // Student cannot invoke benchmark evaluation endpoint (faculty/admin only)
    const forbiddenEval = await request(app)
      .post('/api/ai/analytics/evaluation?top_k=5')
      .set('Authorization', `Bearer ${token}`);
    expect(forbiddenEval.status).toBe(403);

    // Health check degrades cleanly instead of crashing when local AI service is unreachable
    const healthRes = await request(app)
      .get('/api/ai/health')
      .set('Authorization', `Bearer ${token}`);
    expect([200, 503]).toContain(healthRes.status);
    expect(healthRes.body).toHaveProperty('ok');
  });

  it('16. Lightweight AI pre-router skips academic datasets for greetings & math while scoping attendance/timetable', async () => {
    const { inferContextRequirement } = await import('../../server/src/aiIntent');
    expect(inferContextRequirement('Hi', false)).toBe('none');
    expect(inferContextRequirement('What is 2*2?', false)).toBe('none');
    expect(inferContextRequirement('Calculate 15% of 1000.', false)).toBe('none');
    expect(inferContextRequirement('Hi, what is my attendance?', false)).toBe('attendance_only');
    expect(inferContextRequirement('Can I miss tomorrow?', false)).toBe('attendance_and_timetable');
    expect(inferContextRequirement('What is my next class?', false)).toBe('timetable_only');
    expect(inferContextRequirement('Summarize my Operating Systems notes.', false)).toBe('none');
    expect(inferContextRequirement('Hello', true)).toBe('none');
  });
});
