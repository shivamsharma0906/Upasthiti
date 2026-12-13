import dotenv from "dotenv";
import path from "path";

dotenv.config({ path: path.join(process.cwd(), "server", ".env") });

import { createApp } from "./app";
import { readUsers, writeUsers } from "./storage";
import { hashPassword } from "./auth";
import { disconnectPrisma } from "./db";

// Seed demo users ONLY in non-production when explicitly enabled or empty in development
function seedDemoUsersIfAllowed() {
  if (process.env.NODE_ENV === "production") {
    return;
  }
  const allowSeed =
    process.env.ENABLE_DEMO_SEED === "true" ||
    (process.env.NODE_ENV !== "test" && process.env.ENABLE_DEMO_SEED !== "false");

  if (!allowSeed) {
    return;
  }

  try {
    const users = readUsers();
    if (users.length === 0) {
      console.log("Seeding development demo users...");
      const demoUsers = [
        {
          id: "student-demo-id",
          name: "Student Demo",
          email: "student@edu.com",
          role: "student" as const,
          passwordHash: hashPassword("student123"),
        },
        {
          id: "teacher-demo-id",
          name: "Teacher Demo",
          email: "teacher@edu.com",
          role: "teacher" as const,
          passwordHash: hashPassword("teacher123"),
          employeeId: "EMP-CSE-1042",
          department: "Computer Science & Engineering",
          designation: "Associate Professor",
          program: "B.Tech Computer Science & Engineering",
          academicSession: "2024-2025",
          joiningDate: "2021-08-16",
        },
        {
          id: "admin-demo-id",
          name: "Admin Demo",
          email: "admin@edu.com",
          role: "admin" as const,
          passwordHash: hashPassword("admin123"),
        },
      ];
      writeUsers(demoUsers);
      console.log("Development demo users seeded.");
    }
  } catch (error) {
    console.error("Error seeding demo users:", error instanceof Error ? error.message : error);
  }
}

seedDemoUsersIfAllowed();

const app = createApp();
const PORT = Number(process.env.PORT) || 5000;

const server = app.listen(PORT, () => {
  console.log(`Upasthiti API server listening on port ${PORT} (${process.env.NODE_ENV || "development"})`);
});

async function gracefulShutdown(signal: string) {
  console.log(`Received ${signal}, shutting down API server...`);
  server.close(async () => {
    await disconnectPrisma();
    process.exit(0);
  });
}

process.on("SIGINT", () => void gracefulShutdown("SIGINT"));
process.on("SIGTERM", () => void gracefulShutdown("SIGTERM"));
