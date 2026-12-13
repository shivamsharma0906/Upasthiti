import { PrismaClient } from "@prisma/client";

declare global {
  var __upasthitiPrisma: PrismaClient | undefined;
}

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0);
}

export function getPrismaClient(): PrismaClient {
  if (!isDatabaseConfigured()) {
    throw new Error("DATABASE_URL is not configured.");
  }

  if (!global.__upasthitiPrisma) {
    global.__upasthitiPrisma = new PrismaClient({
      log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
    });
  }

  return global.__upasthitiPrisma;
}

export async function checkDatabaseConnection(): Promise<{ connected: boolean; error?: string }> {
  if (!isDatabaseConfigured()) {
    return { connected: false, error: "DATABASE_URL not set (running in JSON storage mode)" };
  }
  try {
    const prisma = getPrismaClient();
    await prisma.$queryRaw`SELECT 1`;
    return { connected: true };
  } catch (err) {
    return {
      connected: false,
      error: err instanceof Error ? err.message : "Database connection failed",
    };
  }
}

export async function disconnectPrisma(): Promise<void> {
  if (global.__upasthitiPrisma) {
    await global.__upasthitiPrisma.$disconnect();
    global.__upasthitiPrisma = undefined;
  }
}
