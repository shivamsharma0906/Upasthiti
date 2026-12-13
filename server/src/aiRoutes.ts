import { Router, Request, Response } from "express";
import multer from "multer";
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { AuthRequest, requireAuth } from "./auth";
import {
  readAnnouncements,
  readAssignments,
  readAttendance,
  readClasses,
  readLeaveRequests,
  readMaterials,
  readSessions,
  readSubmissions,
  readTimetables,
} from "./storage";
import { departmentsMatch, getLocalYMD, matchTimetableForStudent, sectionsMatch } from "./academic";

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

function buildScopedAcademicContext(req: AuthRequest, useSyntheticDemo: boolean, syntheticStudentId?: string) {
  const user = req.user!;
  if (useSyntheticDemo) {
    return {
      use_synthetic_demo: true,
      synthetic_student_id: syntheticStudentId || undefined,
      reference_date: "2026-10-15",
      last_updated_iso: new Date().toISOString(),
    };
  }

  const allSessions = readSessions();
  const allAttendance = readAttendance();
  const allTimetables = readTimetables();
  const allAssignments = readAssignments();
  const allSubmissions = readSubmissions();
  const allMaterials = readMaterials();
  const allAnnouncements = readAnnouncements();
  const allLeaves = readLeaveRequests();
  const allClasses = readClasses();

  if (user.role === "student") {
    const matchedTt = matchTimetableForStudent(allTimetables, user);
    const scopedSessions = allSessions.filter((s) => {
      if (s.status === "cancelled") return false;
      if (s.department && user.department && !departmentsMatch(s.department, user.department)) return false;
      if (s.section && user.section && !sectionsMatch(s.section, user.section)) return false;
      return true;
    });
    return {
      use_synthetic_demo: false,
      sessions: scopedSessions,
      attendance_logs: allAttendance.filter((a) => a.studentId === user.id),
      timetables: matchedTt ? [matchedTt] : [],
      assignments: allAssignments,
      submissions: allSubmissions.filter((sub) => sub.studentId === user.id),
      materials: allMaterials,
      announcements: allAnnouncements,
      leave_requests: allLeaves.filter((lr) => lr.studentId === user.id),
      reference_date: getLocalYMD(new Date()),
      last_updated_iso: new Date().toISOString(),
    };
  }

  if (user.role === "teacher") {
    return {
      use_synthetic_demo: false,
      classes: allClasses.filter((c) => c.facultyId === user.id),
      sessions: allSessions.filter((s) => s.teacherId === user.id),
      attendance_logs: allAttendance,
      timetables: allTimetables,
      assignments: allAssignments,
      materials: allMaterials,
      announcements: allAnnouncements,
      reference_date: getLocalYMD(new Date()),
      last_updated_iso: new Date().toISOString(),
    };
  }

  return {
    use_synthetic_demo: false,
    classes: allClasses,
    sessions: allSessions,
    attendance_logs: allAttendance,
    timetables: allTimetables,
    assignments: allAssignments,
    materials: allMaterials,
    announcements: allAnnouncements,
    reference_date: getLocalYMD(new Date()),
    last_updated_iso: new Date().toISOString(),
  };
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
  const useDemo = body.use_synthetic_demo !== false;
  const payload = {
    actor: buildVerifiedActor(req, useDemo),
    message: body.message || "",
    conversation_id: body.conversation_id || null,
    document_ids: Array.isArray(body.document_ids) ? body.document_ids : [],
    language: body.language || "auto",
    response_style: body.response_style || "simple",
    retrieval_mode: body.retrieval_mode || "hybrid",
    academic_context: buildScopedAcademicContext(req, useDemo, body.synthetic_student_id),
    stream: false,
  };
  await forwardJson(req, res, "/chat", { method: "POST", body: payload, timeoutMs: 65000 });
});

// Chat streaming (NDJSON)
aiRouter.post("/chat/stream", requireAuth(), async (req: AuthRequest, res: Response) => {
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
  const useDemo = body.use_synthetic_demo !== false;
  const payload = {
    actor: buildVerifiedActor(req, useDemo),
    message: body.message || "",
    conversation_id: body.conversation_id || null,
    document_ids: Array.isArray(body.document_ids) ? body.document_ids : [],
    language: body.language || "auto",
    response_style: body.response_style || "simple",
    retrieval_mode: body.retrieval_mode || "hybrid",
    academic_context: buildScopedAcademicContext(req, useDemo, body.synthetic_student_id),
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
      actor: buildVerifiedActor(req, true),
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
      actor: buildVerifiedActor(req, true),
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
    const actor = buildVerifiedActor(req, true);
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
      actor: buildVerifiedActor(req, true),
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
    body: { actor: buildVerifiedActor(req, true) },
  });
});

// Quizzes
aiRouter.post("/quizzes/generate", requireAuth(), async (req: AuthRequest, res: Response) => {
  await forwardJson(req, res, "/quizzes/generate", {
    method: "POST",
    body: {
      ...(req.body || {}),
      actor: buildVerifiedActor(req, true),
    },
    timeoutMs: 65000,
  });
});

aiRouter.post("/quizzes/submit", requireAuth(), async (req: AuthRequest, res: Response) => {
  await forwardJson(req, res, "/quizzes/submit", {
    method: "POST",
    body: {
      ...(req.body || {}),
      actor: buildVerifiedActor(req, true),
    },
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
      actor: buildVerifiedActor(req, true),
    },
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
        actor: buildVerifiedActor(req, true),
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
      actor: buildVerifiedActor(req, true),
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
  await forwardJson(req, res, "/analytics/demo-summary");
});

aiRouter.post("/analytics/demo-seed", requireAuth(["admin", "teacher"]), async (req: AuthRequest, res: Response) => {
  await forwardJson(req, res, "/analytics/demo-seed", { method: "POST", timeoutMs: 30000 });
});

export default aiRouter;
