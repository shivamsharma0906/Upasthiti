import jwt, { SignOptions, JwtPayload } from "jsonwebtoken";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { Request, Response, NextFunction } from "express";
import { Role, UserRecord } from "./types";
import { readUsers } from "./storage";

const DEFAULT_DEV_SECRET = "dev_secret_change_me";

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET?.trim();
  if (process.env.NODE_ENV === "production") {
    if (!secret || secret === DEFAULT_DEV_SECRET || secret.length < 16) {
      throw new Error(
        "FATAL: JWT_SECRET must be configured with a strong secret (>= 16 chars) in production."
      );
    }
    return secret;
  }
  return secret || DEFAULT_DEV_SECRET;
}

export function validateSecurityConfig(): void {
  // Triggers production secret validation at startup
  getJwtSecret();
}

export interface AuthRequest extends Request {
  user?: Omit<UserRecord, "passwordHash">;
}

interface BaseJwtPayload extends JwtPayload {
  id?: string;
  sub?: string;
  tokenVersion?: number;
}

export function signJwt<T extends object>(
  payload: T,
  expiresIn: SignOptions["expiresIn"] = (process.env.JWT_EXPIRES_IN as SignOptions["expiresIn"]) || "7d"
): string {
  try {
    const secret = getJwtSecret();
    const record = payload as Record<string, unknown>;
    const jwtPayload: Record<string, unknown> = {
      ...record,
      iat: Math.floor(Date.now() / 1000),
      ...(typeof record.id === "string" ? { sub: record.id } : {}),
    };

    const options: SignOptions = {
      expiresIn,
      algorithm: "HS256",
      issuer: "upasthiti",
    };

    const token = jwt.sign(jwtPayload, secret, options);
    if (!token) {
      throw new Error("Failed to generate JWT token");
    }
    return token;
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    throw new Error(`Error signing JWT: ${errorMessage}`);
  }
}

/**
 * Cryptographically verifies a JWT signature and expiration.
 * Never falls back to unverified jwt.decode().
 */
export function verifyJwt<T extends object>(token: string): T | null {
  try {
    if (!token || token.trim() === "") {
      return null;
    }

    const secret = getJwtSecret();
    const decoded = jwt.verify(token, secret, {
      algorithms: ["HS256"],
    }) as T;

    return decoded;
  } catch {
    return null;
  }
}

export function hashPassword(password: string): string {
  if (!password || password.trim().length < 1) {
    throw new Error("Invalid password provided");
  }
  const salt = bcrypt.genSaltSync(10);
  return bcrypt.hashSync(password, salt);
}

export function comparePassword(password: string, hash: string): boolean {
  if (!password || !hash) return false;
  try {
    return bcrypt.compareSync(password, hash);
  } catch {
    return false;
  }
}

export function hashOtpCode(code: string): string {
  return crypto.createHash("sha256").update(code.trim()).digest("hex");
}

export function requireAuth(allowedRoles?: Role[]) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const authHeader = req.headers.authorization || "";
      if (!authHeader.startsWith("Bearer ")) {
        return res.status(401).json({ error: "Authentication required" });
      }

      const token = authHeader.slice(7).trim();
      if (!token) {
        return res.status(401).json({ error: "Authentication token missing" });
      }

      const payload = verifyJwt<BaseJwtPayload>(token);
      const userId = payload?.id || payload?.sub;
      if (!payload || !userId) {
        return res.status(401).json({ error: "Invalid or expired session token" });
      }

      const users = readUsers();
      const user = users.find((u) => u.id === userId);
      if (!user) {
        return res.status(401).json({ error: "Authenticated account no longer exists" });
      }

      // Invalidate tokens issued prior to a password change or session revocation
      const currentTokenVersion = user.tokenVersion ?? 0;
      const payloadTokenVersion = typeof payload.tokenVersion === "number" ? payload.tokenVersion : 0;
      if (payloadTokenVersion !== currentTokenVersion) {
        return res.status(401).json({ error: "Session expired after password update. Please sign in again." });
      }
      const passwordChangedAt = user.passwordChangedAt;
      if (passwordChangedAt && typeof payload.iat === "number") {
        if (payload.iat * 1000 < Math.floor(passwordChangedAt / 1000) * 1000) {
          return res.status(401).json({ error: "Session expired after password update. Please sign in again." });
        }
      }

      if (allowedRoles && !allowedRoles.includes(user.role)) {
        return res.status(403).json({ error: "Forbidden: insufficient role permissions" });
      }

      const { passwordHash: _ph, ...safeUser } = user;
      req.user = safeUser;
      next();
    } catch (error) {
      console.error("Authentication middleware error:", error instanceof Error ? error.message : error);
      return res.status(401).json({ error: "Authentication failed" });
    }
  };
}
