import { Router, Request, Response } from "express";
import multer from "multer";
import fs from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { Readable } from "node:stream";
import { AuthRequest, requireAuth } from "./auth";
import {
  getStorageIndexes,
  isSyntheticEnvironmentActive,
  makeAcademicGroupKey,
  readAnnouncements,
  readAssignments,
  readExams,
  readLeaveRequests,
  readMaterials,
  readTimetables,
} from "./storage";
import { departmentsMatch, getLocalYMD, matchTimetableForStudent, sectionsMatch, semestersMatch } from "./academic";
import { ContextRequirement, inferContextRequirement } from "./aiIntent";

const aiRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

function getAiServiceUrl(): string {
  return (process.env.AI_SERVICE_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");
}

function readLocalAiEnvSecret(): string {
  try {
    const candidates = [
      path.resolve(process.cwd(), "ai-service", ".env"),
      path.resolve(__dirname, "..", "..", "ai-service", ".env"),
    ];
    for (const p of candidates) {
      if (!fs.existsSync(p)) continue;
      const lines = fs.readFileSync(p, "utf8").split(/\r?\n/);
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#") || !trimmed.startsWith("AI_SERVICE_SECRET=")) continue;
        const val = trimmed.slice("AI_SERVICE_SECRET=".length).trim().replace(/^["']|["']$/g, "");
        if (val) return val;
      }
    }
  } catch {
    // ignore missing local ai-service/.env
  }
  return "";
}

function getAiServiceSecret(): string {
  const fromEnv = (process.env.AI_SERVICE_SECRET || "").trim();
  if (fromEnv) return fromEnv;
  if (process.env.NODE_ENV !== "production") {
    const localSecret = readLocalAiEnvSecret();
    if (localSecret) return localSecret;
  }
  return "upasthiti_local_internal_secret_change_me";
}

function isActorSynthetic(req: AuthRequest): boolean {
  return Boolean(req.user?.isSynthetic || isSyntheticEnvironmentActive());
}

function buildVerifiedActor(req: AuthRequest, isSyntheticDemo: boolean) {
  const u = req.user!;
  const firstName = (u.name || "User").trim().split(/\s+/)[0] || "User";
  return {
    user_id: u.id,
    role: u.role,
    first_name: firstName,
    department: u.department || null,
    program: u.program || null,
    year: u.year || null,
    semester: u.semester || null,
    section: u.section || null,
    academic_session: u.academicSession || null,
    is_synthetic_demo: isSyntheticDemo,
  };
}

function buildLazyAcademicContext(
  req: AuthRequest,
  requirement: ContextRequirement,
  useSyntheticDemo: boolean,
  syntheticStudentId?: string
) {
  const user = req.user!;
  const refDate = getLocalYMD(new Date());
  const nowIso = new Date().toISOString();

  if (useSyntheticDemo) {
    return {
      use_synthetic_demo: true,
      synthetic_student_id: syntheticStudentId || undefined,
      reference_date: refDate,
      last_updated_iso: nowIso,
    };
  }

  // Zero-dataset fast path: greetings, farewells, thanks, math, date/time, quizzes, document RAG, and general chat
  if (requirement === "none") {
    return {
      use_synthetic_demo: false,
      reference_date: refDate,
      last_updated_iso: nowIso,
    };
  }

  const baseCtx: Record<string, unknown> = {
    use_synthetic_demo: false,
    reference_date: refDate,
    last_updated_iso: nowIso,
  };

  if (user.role === "student") {
    if (requirement === "attendance_only" || requirement === "attendance_and_timetable") {
      const indexes = getStorageIndexes();
      const groupKey = makeAcademicGroupKey(user.department, user.semester, user.section);
      const groupSessions = (indexes.sessionsByGroup.get(groupKey) || []).filter(
        (s) => s.status !== "cancelled"
      );
      baseCtx.sessions = groupSessions;
      baseCtx.attendance_logs = indexes.attendanceByStudentId.get(user.id) || [];
    }

    if (
      requirement === "timetable_only" ||
      requirement === "attendance_and_timetable" ||
      requirement === "study_plan"
    ) {
      const matchedTt = matchTimetableForStudent(readTimetables(), user);
      baseCtx.timetables = matchedTt.timetable ? [matchedTt.timetable] : [];
    }

    if (requirement === "assignments_only" || requirement === "study_plan") {
      const indexes = getStorageIndexes();
      baseCtx.assignments = readAssignments().filter((a) => {
        if (a.department && user.department && !departmentsMatch(a.department, user.department)) return false;
        if (a.semester && user.semester && !semestersMatch(a.semester, user.semester)) return false;
        if (a.section && user.section && !sectionsMatch(a.section, user.section)) return false;
        return true;
      });
      baseCtx.submissions = indexes.submissionsByStudentId.get(user.id) || [];
    }

    if (requirement === "exams_only" || requirement === "study_plan") {
      baseCtx.exams = readExams().filter((e) => {
        if (e.department && user.department && !departmentsMatch(e.department, user.department)) return false;
        if (e.semester && user.semester && !semestersMatch(e.semester, user.semester)) return false;
        if (e.section && user.section && !sectionsMatch(e.section, user.section)) return false;
        return true;
      });
    }

    if (requirement === "leaves_and_announcements") {
      baseCtx.announcements = readAnnouncements().filter((a) => {
        if (a.semester && user.semester && !semestersMatch(a.semester, user.semester)) return false;
        if (a.section && user.section && !sectionsMatch(a.section, user.section)) return false;
        return true;
      });
      baseCtx.leave_requests = readLeaveRequests().filter((lr) => lr.studentId === user.id);
    }

    return baseCtx;
  }

  if (user.role === "teacher") {
    const indexes = getStorageIndexes();
    if (requirement === "faculty_analytics" || requirement === "attendance_only" || requirement === "attendance_and_timetable") {
      const teacherClasses = indexes.classesByFacultyId.get(user.id) || [];
      const teacherSessions = indexes.sessionsByTeacherId.get(user.id) || [];
      const teacherLogs = [];
      for (const sess of teacherSessions) {
        const logs = indexes.attendanceBySessionId.get(sess.id);
        if (logs && logs.length > 0) {
          teacherLogs.push(...logs);
        }
      }
      baseCtx.classes = teacherClasses;
      baseCtx.sessions = teacherSessions;
      baseCtx.attendance_logs = teacherLogs;
    }
    if (requirement === "timetable_only" || requirement === "attendance_and_timetable" || requirement === "study_plan") {
      baseCtx.timetables = readTimetables();
    }
    if (requirement === "assignments_only" || requirement === "study_plan") {
      baseCtx.assignments = readAssignments().filter(
        (a) => a.facultyId === user.id || a.faculty.toLowerCase() === user.name.toLowerCase()
      );
    }
    if (requirement === "exams_only" || requirement === "study_plan") {
      baseCtx.exams = readExams().filter(
        (e) => e.facultyId === user.id || !user.department || departmentsMatch(e.department, user.department)
      );
    }
    return baseCtx;
  }

  // Admin: only slice what is strictly needed
  if (requirement === "faculty_analytics" || requirement === "attendance_only") {
    const indexes = getStorageIndexes();
    baseCtx.classes = indexes.classes;
    baseCtx.sessions = indexes.sessions.slice(-500);
  }
  if (requirement === "timetable_only" || requirement === "study_plan") {
    baseCtx.timetables = readTimetables();
  }
  if (requirement === "assignments_only" || requirement === "study_plan") {
    baseCtx.assignments = readAssignments().slice(-200);
  }
  if (requirement === "exams_only" || requirement === "study_plan") {
    baseCtx.exams = readExams().slice(-200);
  }
  return baseCtx;
}

function internalHeaders(req: AuthRequest, extra: Record<string, string> = {}): Record<string, string> {
  const user = req.user!;
  const headers: Record<string, string> = {
    "X-AI-Service-Secret": getAiServiceSecret(),
    "X-Verified-User-Id": user.id,
    "X-Verified-Role": user.role,
    ...extra,
  };
  if (user.department) {
    headers["X-Verified-Department"] = user.department;
  }
  return headers;
}

async function forwardJson(
  req: AuthRequest,
  res: Response,
  path: string,
  options: { method?: string; body?: unknown; timeoutMs?: number } = {}
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 30000);
  try {
    const upstream = await fetch(`${getAiServiceUrl()}${path}`, {
      method: options.method || "GET",
      headers: internalHeaders(
        req,
        options.body !== undefined ? { "Content-Type": "application/json" } : {}
      ),
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });

    const text = await upstream.text();
    let parsed: unknown = text;
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      parsed = { detail: text };
    }
    if (upstream.status === 401) {
      return res.status(502).json({
        error: "Upasthiti AI internal service authentication mismatch.",
        code: "AI_SERVICE_AUTH_MISMATCH",
      });
    }
    if (!upstream.ok && parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const obj = parsed as Record<string, unknown>;
      const detail = obj.detail;
      if (detail && typeof detail === "object" && !Array.isArray(detail)) {
        const dObj = detail as Record<string, unknown>;
        return res.status(upstream.status).json({
          error: typeof dObj.error === "string" ? dObj.error : `AI service failed (${upstream.status}).`,
          code: typeof dObj.code === "string" ? dObj.code : `HTTP_${upstream.status}`,
          ...obj,
        });
      }
      if (typeof detail === "string" && !obj.error) {
        return res.status(upstream.status).json({
          error: detail,
          code: typeof obj.code === "string" ? obj.code : `HTTP_${upstream.status}`,
          ...obj,
        });
      }
    }
    return res.status(upstream.status).json(parsed);
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return res.status(503).json({
      error: isAbort
        ? "Upasthiti AI service timed out. Please try again."
        : "Upasthiti AI service is currently unreachable. Core academic modules remain available.",
      code: "AI_SERVICE_UNAVAILABLE",
    });
  } finally {
    clearTimeout(timer);
  }
}

// Health check (sanitized)
aiRouter.get("/health", async (_req: Request, res: Response) => {
  try {
    const upstream = await fetch(`${getAiServiceUrl()}/health`, {
      signal: AbortSignal.timeout(4000),
    });
    const data = await upstream.json();
    res.status(upstream.status).json(data);
  } catch {
    res.status(503).json({
      ok: false,
      service: "upasthiti-ai",
      error: "AI service offline",
    });
  }
});

// Chat (non-streaming)
aiRouter.post("/chat", requireAuth(), async (req: AuthRequest, res: Response) => {
  const tStart = performance.now();
  const body = (req.body || {}) as {
    message?: string;
    conversation_id?: string;
    document_ids?: string[];
    language?: string;
    response_style?: string;
    retrieval_mode?: string;
    use_synthetic_demo?: boolean;
    synthetic_student_id?: string;
  };
  const useInternalDemo = body.use_synthetic_demo === true;
  const actorIsSynthetic = isActorSynthetic(req);
  const docIds = Array.isArray(body.document_ids) ? body.document_ids : [];
  const ctxReq = inferContextRequirement(body.message || "", docIds.length > 0);
  const academicContext = buildLazyAcademicContext(req, ctxReq, useInternalDemo, body.synthetic_student_id);
  const contextMs = Math.round((performance.now() - tStart) * 100) / 100;
  res.setHeader("Server-Timing", `context;dur=${contextMs}`);

  const payload = {
    actor: buildVerifiedActor(req, actorIsSynthetic),
    message: body.message || "",
    conversation_id: body.conversation_id || null,
    document_ids: docIds,
    language: body.language || "auto",
    response_style: body.response_style || "simple",
    retrieval_mode: body.retrieval_mode || "hybrid",
    academic_context: academicContext,
    stream: false,
  };
  await forwardJson(req, res, "/chat", { method: "POST", body: payload, timeoutMs: 65000 });
});

// Chat streaming (NDJSON)
aiRouter.post("/chat/stream", requireAuth(), async (req: AuthRequest, res: Response) => {
  const tStart = performance.now();
  const body = (req.body || {}) as {
    message?: string;
    conversation_id?: string;
    document_ids?: string[];
    language?: string;
    response_style?: string;
    retrieval_mode?: string;
    use_synthetic_demo?: boolean;
    synthetic_student_id?: string;
  };
  const useInternalDemo = body.use_synthetic_demo === true;
  const actorIsSynthetic = isActorSynthetic(req);
  const docIds = Array.isArray(body.document_ids) ? body.document_ids : [];
  const ctxReq = inferContextRequirement(body.message || "", docIds.length > 0);
  const academicContext = buildLazyAcademicContext(req, ctxReq, useInternalDemo, body.synthetic_student_id);
  const contextMs = Math.round((performance.now() - tStart) * 100) / 100;

  const payload = {
    actor: buildVerifiedActor(req, actorIsSynthetic),
    message: body.message || "",
    conversation_id: body.conversation_id || null,
    document_ids: docIds,
    language: body.language || "auto",
    response_style: body.response_style || "simple",
    retrieval_mode: body.retrieval_mode || "hybrid",
    academic_context: academicContext,
    stream: true,
  };

  try {
    const upstream = await fetch(`${getAiServiceUrl()}/chat/stream`, {
      method: "POST",
      headers: internalHeaders(req, { "Content-Type": "application/json" }),
      body: JSON.stringify(payload),
    });

    if (!upstream.ok || !upstream.body) {
      const errText = await upstream.text();
      if (upstream.status === 401) {
        return res.status(502).json({
          error: "Upasthiti AI internal service authentication mismatch.",
          code: "AI_SERVICE_AUTH_MISMATCH",
        });
      }
      return res.status(upstream.status || 503).send(errText);
    }

    res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Server-Timing", `context;dur=${contextMs}`);
    const nodeStream = Readable.fromWeb(upstream.body as unknown as import("stream/web").ReadableStream);
    nodeStream.pipe(res);
  } catch {
    res.status(503).json({
      error: "Upasthiti AI service is currently unreachable.",
      code: "AI_SERVICE_UNAVAILABLE",
    });
  }
});

// Conversations CRUD
aiRouter.get("/conversations", requireAuth(), async (req: AuthRequest, res: Response) => {
  const search = typeof req.query.search === "string" ? encodeURIComponent(req.query.search) : "";
  await forwardJson(req, res, `/conversations?search=${search}`);
});

aiRouter.get("/conversations/:id", requireAuth(), async (req: AuthRequest, res: Response) => {
  await forwardJson(req, res, `/conversations/${encodeURIComponent(req.params.id)}`);
});

aiRouter.patch("/conversations/:id", requireAuth(), async (req: AuthRequest, res: Response) => {
  const body = (req.body || {}) as { title?: string; pinned?: boolean };
  await forwardJson(req, res, `/conversations/${encodeURIComponent(req.params.id)}`, {
    method: "PATCH",
    body: {
      actor: buildVerifiedActor(req, isActorSynthetic(req)),
      title: body.title,
      pinned: body.pinned,
    },
  });
});

aiRouter.delete("/conversations/:id", requireAuth(), async (req: AuthRequest, res: Response) => {
  await forwardJson(req, res, `/conversations/${encodeURIComponent(req.params.id)}`, {
    method: "DELETE",
  });
});

aiRouter.delete("/conversations", requireAuth(), async (req: AuthRequest, res: Response) => {
  await forwardJson(req, res, "/conversations", { method: "DELETE" });
});

aiRouter.post("/feedback", requireAuth(), async (req: AuthRequest, res: Response) => {
  const body = (req.body || {}) as { conversation_id?: string; message_id?: string; rating?: string; comment?: string };
  await forwardJson(req, res, "/feedback", {
    method: "POST",
    body: {
      actor: buildVerifiedActor(req, isActorSynthetic(req)),
      conversation_id: body.conversation_id,
      message_id: body.message_id,
      rating: body.rating,
      comment: body.comment,
    },
  });
});

// Documents & RAG
aiRouter.get("/documents", requireAuth(), async (req: AuthRequest, res: Response) => {
  await forwardJson(req, res, "/documents");
});

aiRouter.post("/documents/upload", requireAuth(), upload.single("file"), async (req: AuthRequest, res: Response) => {
  if (!req.file) {
    return res.status(400).json({ error: "Document file is required." });
  }
  try {
    const formData = new FormData();
    const actor = buildVerifiedActor(req, isActorSynthetic(req));
    formData.append("actor_json", JSON.stringify(actor));
    if (typeof req.body?.subject === "string" && req.body.subject.trim()) {
      formData.append("subject", req.body.subject.trim());
    }
    formData.append("is_sensitive", String(req.body?.is_sensitive === "true"));
    formData.append("is_shared_academic", String(req.body?.is_shared_academic === "true"));
    const blob = new Blob([new Uint8Array(req.file.buffer)], {
      type: req.file.mimetype || "application/octet-stream",
    });
    formData.append("file", blob, req.file.originalname);

    const upstream = await fetch(`${getAiServiceUrl()}/documents/upload`, {
      method: "POST",
      headers: internalHeaders(req),
      body: formData,
    });
    const text = await upstream.text();
    let parsed: unknown = text;
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      parsed = { detail: text };
    }
    if (upstream.status === 401) {
      return res.status(502).json({
        error: "Upasthiti AI internal service authentication mismatch.",
        code: "AI_SERVICE_AUTH_MISMATCH",
      });
    }
    res.status(upstream.status).json(parsed);
  } catch {
    res.status(503).json({ error: "Document upload failed: AI service unavailable." });
  }
});

aiRouter.post("/documents/search", requireAuth(), async (req: AuthRequest, res: Response) => {
  const body = (req.body || {}) as {
    query?: string;
    document_ids?: string[];
    mode?: string;
    top_k?: number;
    compare_modes?: boolean;
  };
  await forwardJson(req, res, "/documents/search", {
    method: "POST",
    body: {
      actor: buildVerifiedActor(req, isActorSynthetic(req)),
      query: body.query || "",
      document_ids: body.document_ids || [],
      mode: body.mode || "hybrid",
      top_k: body.top_k || 5,
      compare_modes: Boolean(body.compare_modes && req.user!.role !== "student"),
    },
  });
});

aiRouter.post("/documents/seed-demo", requireAuth(), async (req: AuthRequest, res: Response) => {
  await forwardJson(req, res, "/documents/seed-demo", { method: "POST" });
});

aiRouter.delete("/documents/:id", requireAuth(), async (req: AuthRequest, res: Response) => {
  await forwardJson(req, res, `/documents/${encodeURIComponent(req.params.id)}`, {
    method: "DELETE",
    body: { actor: buildVerifiedActor(req, isActorSynthetic(req)) },
  });
});

// Quizzes
aiRouter.post("/quizzes/generate", requireAuth(), async (req: AuthRequest, res: Response) => {
  await forwardJson(req, res, "/quizzes/generate", {
    method: "POST",
    body: {
      ...(req.body || {}),
      actor: buildVerifiedActor(req, isActorSynthetic(req)),
    },
    timeoutMs: 70000,
  });
});

aiRouter.post("/quizzes/submit", requireAuth(), async (req: AuthRequest, res: Response) => {
  await forwardJson(req, res, "/quizzes/submit", {
    method: "POST",
    body: {
      ...(req.body || {}),
      actor: buildVerifiedActor(req, isActorSynthetic(req)),
    },
    timeoutMs: 30000,
  });
});

aiRouter.get("/quizzes/history", requireAuth(), async (req: AuthRequest, res: Response) => {
  await forwardJson(req, res, "/quizzes/history");
});

// Study Plans
aiRouter.post("/study-plans/generate", requireAuth(), async (req: AuthRequest, res: Response) => {
  await forwardJson(req, res, "/study-plans/generate", {
    method: "POST",
    body: {
      ...(req.body || {}),
      actor: buildVerifiedActor(req, isActorSynthetic(req)),
    },
    timeoutMs: 40000,
  });
});

aiRouter.get("/study-plans", requireAuth(), async (req: AuthRequest, res: Response) => {
  await forwardJson(req, res, "/study-plans");
});

aiRouter.patch("/study-plans/:planId/tasks/:taskId", requireAuth(), async (req: AuthRequest, res: Response) => {
  await forwardJson(
    req,
    res,
    `/study-plans/${encodeURIComponent(req.params.planId)}/tasks/${encodeURIComponent(req.params.taskId)}`,
    {
      method: "PATCH",
      body: {
        actor: buildVerifiedActor(req, isActorSynthetic(req)),
        completed: Boolean((req.body as { completed?: boolean })?.completed),
      },
    }
  );
});

// Analytics & Evaluation Showcase
aiRouter.post("/analytics/attendance-math", requireAuth(), async (req: AuthRequest, res: Response) => {
  await forwardJson(req, res, "/analytics/attendance-math", {
    method: "POST",
    body: {
      ...(req.body || {}),
      actor: buildVerifiedActor(req, isActorSynthetic(req)),
    },
  });
});

aiRouter.post("/analytics/evaluation", requireAuth(["teacher", "admin"]), async (req: AuthRequest, res: Response) => {
  const topK = Number(req.query.top_k) || 5;
  await forwardJson(
    req,
    res,
    `/analytics/evaluation?top_k=${topK}&x_verified_role=${encodeURIComponent(req.user!.role)}`,
    { method: "POST", timeoutMs: 60000 }
  );
});

aiRouter.get("/analytics/demo-summary", requireAuth(), async (req: AuthRequest, res: Response) => {
  const indexes = getStorageIndexes();
  const studentCount = (indexes.usersByRole.get("student") || []).length;
  const facultyCount = (indexes.usersByRole.get("teacher") || []).length;
  const timetables = readTimetables();
  const assignments = readAssignments();
  const exams = readExams();
  const materials = readMaterials();
  const sectionsCount = new Set(
    (indexes.usersByRole.get("student") || [])
      .map((u) => `${u.department || ""}|${u.semester || ""}|${u.section || ""}`)
      .filter((k) => k !== "||")
  ).size;

  const activeCounts = {
    departments: new Set(indexes.classes.map((c) => c.department)).size || 5,
    sections: sectionsCount || timetables.length,
    subjects: new Set(indexes.classes.map((c) => c.subjectCode || c.subject)).size,
    faculty: facultyCount,
    students: studentCount,
    sessions: indexes.sessions.length,
    attendance_records: indexes.attendance.length,
    assignments: assignments.length,
    exams: exams.length,
    materials: materials.length,
  };

  try {
    const upstream = await fetch(`${getAiServiceUrl()}/analytics/demo-summary`, {
      headers: internalHeaders(req),
      signal: AbortSignal.timeout(4000),
    });
    if (upstream.ok) {
      const data = (await upstream.json()) as Record<string, unknown>;
      return res.json({
        ...data,
        active_dataset: isSyntheticEnvironmentActive() ? "synthetic_college" : "live_academic",
        reference_date: getLocalYMD(new Date()),
        counts: activeCounts.students > 0 ? activeCounts : data.counts,
      });
    }
  } catch {
    // Fall back gracefully to live storage counts when FastAPI summary is unreachable
  }

  return res.json({
    university: { name: "Apex Institute of Technology", location: "Kolkata, West Bengal, India" },
    active_dataset: isSyntheticEnvironmentActive() ? "synthetic_college" : "live_academic",
    reference_date: getLocalYMD(new Date()),
    counts: activeCounts,
  });
});

aiRouter.post("/analytics/demo-seed", requireAuth(["admin", "teacher"]), async (req: AuthRequest, res: Response) => {
  await forwardJson(req, res, "/analytics/demo-seed", { method: "POST", timeoutMs: 30000 });
});

export default aiRouter;
