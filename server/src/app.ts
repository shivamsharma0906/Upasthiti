import express from "express";
import cors from "cors";
import zlib from "node:zlib";
import router from "./routes";
import aiRouter from "./aiRoutes";
import { validateSecurityConfig } from "./auth";
import { createRateLimiter } from "./rateLimit";

const DEV_ORIGIN_PATTERNS = [
  /^https?:\/\/localhost(:\d+)?$/,
  /^https?:\/\/127\.0\.0\.1(:\d+)?$/,
  /^https?:\/\/192\.168\.\d+\.\d+(:\d+)?$/,
  /^https:\/\/.*\.devtunnels\.ms(:\d+)?$/,
  /^https:\/\/.*\.github\.dev(:\d+)?$/,
];

function getAllowedOrigins(): string[] {
  const raw = process.env.CORS_ORIGINS || "";
  const configured = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  // Always include default live frontend if not overridden
  if (configured.length === 0 && process.env.NODE_ENV === "production") {
    return ["https://upasthiti-gamma.vercel.app"];
  }
  return configured;
}

export function isOriginAllowed(origin: string | undefined): boolean {
  if (!origin) return true; // Non-browser clients (curl, native mobile, server-to-server)
  const configured = getAllowedOrigins();
  if (configured.includes(origin)) {
    return true;
  }
  if (process.env.NODE_ENV !== "production") {
    return DEV_ORIGIN_PATTERNS.some((pattern) => pattern.test(origin));
  }
  return false;
}

export function createApp() {
  validateSecurityConfig();

  const app = express();
  app.set("trust proxy", 1);

  app.use(
    cors({
      origin: (origin, callback) => {
        if (isOriginAllowed(origin)) {
          return callback(null, true);
        }
        return callback(new Error("CORS policy: origin not allowed"));
      },
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With"],
    })
  );

  app.use(express.json({ limit: "2mb" }));
  app.use(express.urlencoded({ extended: true, limit: "2mb" }));

  // Lightweight gzip response compression for JSON payloads > 4 KB (zero external dependencies)
  app.use((req, res, next) => {
    const acceptEnc = String(req.headers["accept-encoding"] || "");
    if (!acceptEnc.includes("gzip") || req.path.startsWith("/api/ai/chat/stream")) {
      return next();
    }
    const origJson = res.json.bind(res);
    res.json = ((body: unknown) => {
      const jsonStr = JSON.stringify(body);
      if (jsonStr && jsonStr.length > 4096) {
        const compressed = zlib.gzipSync(jsonStr);
        res.setHeader("Content-Encoding", "gzip");
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.setHeader("Vary", "Accept-Encoding");
        return res.send(compressed);
      }
      return origJson(body);
    }) as typeof res.json;
    next();
  });

  // Global API rate limit
  const apiLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    max: 300,
    keyPrefix: "api-global",
    message: "Too many API requests. Please slow down.",
  });

  // Strict rate limit for authentication & OTP endpoints
  const authLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 30,
    keyPrefix: "auth-strict",
    message: "Too many authentication attempts. Please wait before trying again.",
  });

  app.use("/api/auth/login", authLimiter);
  app.use("/api/auth/signup", authLimiter);
  app.use("/api/auth/otp", authLimiter);
  app.use("/api/auth/change-password", authLimiter);
  app.use("/api/ai", aiRouter);
  app.use("/api", apiLimiter);

  app.use("/api", router);

  // Global error handler (avoids leaking stack traces in production)
  app.use(
    (
      err: Error,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      if (err.message?.includes("CORS policy")) {
        return res.status(403).json({ error: err.message });
      }
      if (process.env.NODE_ENV !== "production") {
        console.error("Unhandled server error:", err);
      } else {
        console.error("Unhandled server error:", err.message);
      }
      return res.status(500).json({ error: "Internal server error" });
    }
  );

  return app;
}
