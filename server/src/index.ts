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
          id: "student-aarav-id",
          name: "Aarav Mukherjee",
          email: "aarav.mukherjee24@students.ait.example",
          role: "student" as const,
          passwordHash: hashPassword("student123"),
          rollNumber: "AIT-2024-AIML-001",
          department: "Computer Science and Engineering (AI & ML)",
          program: "B.Tech",
          year: "3rd Year",
          semester: "5th Semester",
          section: "Section A",
          academicSession: "2026-2027",
          isSynthetic: true,
        },
        {
          id: "faculty-ananya-id",
          name: "Dr. Ananya Sen",
          email: "ananya.sen@faculty.ait.example",
          role: "teacher" as const,
          passwordHash: hashPassword("teacher123"),
          employeeId: "AIT-FAC-001",
          department: "Computer Science and Engineering (AI & ML)",
          designation: "Associate Professor",
          qualification: "Ph.D. in Machine Learning",
          specialization: "Machine Learning and Data Science",
          program: "B.Tech",
          academicSession: "2026-2027",
          joiningDate: "2019-07-15",
          isSynthetic: true,
        },
        {
          id: "admin-sayan-id",
          name: "Dr. Sayan Bhattacharya",
          email: "sayan.bhattacharya@admin.ait.example",
          role: "admin" as const,
          passwordHash: hashPassword("admin123"),
          employeeId: "AIT-ADM-001",
          designation: "Academic Administrator",
          isSynthetic: true,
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
