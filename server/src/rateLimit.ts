import { Request, Response, NextFunction } from "express";

interface Bucket {
  count: number;
  resetAt: number;
}

export interface RateLimiterOptions {
  windowMs: number;
  max: number;
  message?: string;
  keyPrefix?: string;
}

const stores = new Map<string, Map<string, Bucket>>();

export function resetRateLimiters(): void {
  stores.forEach((store) => store.clear());
}

export function createRateLimiter(options: RateLimiterOptions) {
  const {
    windowMs,
    max,
    message = "Too many requests. Please try again shortly.",
    keyPrefix = "global",
  } = options;

  const store = new Map<string, Bucket>();
  stores.set(keyPrefix, store);

  return (req: Request, res: Response, next: NextFunction) => {
    // Allow test runners to disable throttling only if explicitly opted in via env
    if (process.env.DISABLE_RATE_LIMIT === "true") {
      return next();
    }

    const now = Date.now();
    const clientIp =
      (req.headers["x-forwarded-for"] as string | undefined)?.split(",")[0]?.trim() ||
      req.ip ||
      req.socket?.remoteAddress ||
      "unknown";
    const key = `${keyPrefix}:${clientIp}`;

    // Opportunistic cleanup of expired buckets to prevent unbounded memory growth
    if (store.size > 5000) {
      for (const [k, b] of store.entries()) {
        if (b.resetAt <= now) store.delete(k);
      }
    }

    const existing = store.get(key);
    if (!existing || existing.resetAt <= now) {
      const resetAt = now + windowMs;
      store.set(key, { count: 1, resetAt });
      res.setHeader("X-RateLimit-Limit", String(max));
      res.setHeader("X-RateLimit-Remaining", String(Math.max(0, max - 1)));
      res.setHeader("X-RateLimit-Reset", String(Math.ceil(resetAt / 1000)));
      return next();
    }

    existing.count += 1;
    const remaining = Math.max(0, max - existing.count);
    res.setHeader("X-RateLimit-Limit", String(max));
    res.setHeader("X-RateLimit-Remaining", String(remaining));
    res.setHeader("X-RateLimit-Reset", String(Math.ceil(existing.resetAt / 1000)));

    if (existing.count > max) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader("Retry-After", String(retryAfterSec));
      return res.status(429).json({
        error: message,
        retryAfterSeconds: retryAfterSec,
      });
    }

    return next();
  };
}
