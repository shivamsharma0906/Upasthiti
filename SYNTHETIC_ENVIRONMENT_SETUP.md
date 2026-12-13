# Synthetic Institutional Environment Setup & Showcase Guide

> **Notice:** This environment simulates **Apex Institute of Technology (Kolkata)** (`2026–2027` academic session) using reproducible synthetic academic data. It does not connect to or modify real college databases.

## 1. Quick Start (Local Development Showcase)

1. Generate & validate the synthetic dataset (one-time setup or after schema updates):
   ```bash
   npm run data:seed
   ```
2. Index core synthetic course materials into Upasthiti AI's local FAISS vector store:
   ```bash
   ai-service\.venv\Scripts\python.exe -c "import sys; sys.path.insert(0, 'ai-service'); from app.services.document_service import seed_sample_academic_documents, seed_college_materials_index; seed_sample_academic_documents(); seed_college_materials_index(25)"
   ```
3. Launch all services (Frontend Vite `:8080`, Express API `:5000`, Python FastAPI AI `:8000`):
   ```bash
   npm run dev:all
   ```
   Wait until `server` and `ai-service` report listening, then open `http://localhost:8080/login`.

## 2. Interconnected Showcase Profiles

All three profiles operate against the same persisted records in `server/data-synthetic/`:

| Role | Name | Institutional Login / ID | Password (Local Showcase Only) | Academic Scope |
| --- | --- | --- | --- | --- |
| **Student** | **Aarav Mukherjee** | `aarav.mukherjee24@students.ait.example` (`AIT-2024-AIML-001`) | `student123` | B.Tech CSE (AI & ML), 3rd Year, Sem 5, Section A (~81.8% attendance, Computer Networks near 75% alert, active ML lab & assignments) |
| **Faculty** | **Dr. Ananya Sen** | `ananya.sen@faculty.ait.example` (`AIT-FAC-001`) | `teacher123` | Associate Professor, Dept. of CSE (AI & ML); assigned `Machine Learning` & `ML Lab` (Sem 5 Sec A & B) + `Data Science` (Sem 7 Sec A) |
| **Administrator** | **Dr. Sayan Bhattacharya** | `sayan.bhattacharya@admin.ait.example` (`AIT-ADM-001`) | `admin123` | Academic Administrator overseeing all 5 departments, 1,000 students, 80 faculty, 40 sections |

## 3. Environment Isolation Switches

- `UPASTHITI_SYNTHETIC_ENV=true` (or default non-production when `server/data-synthetic/dataset-meta.json` exists): routes backend storage cleanly to `server/data-synthetic/`, preserving `server/data/` untouched.
- `UPASTHITI_SYNTHETIC_ENV=false`: forces Express backend to use `server/data/` (or `UPASTHITI_DATA_DIR`).
- Production builds (`NODE_ENV=production`) never auto-seed synthetic/demo users unless explicitly configured.

## 4. Verifying End-to-End Connectivity & AI Features

- Sign in as **Aarav Mukherjee** -> Check **Attendance**, **Timetable**, **Assignments**, **Course Materials** (click **Access** to download Markdown lecture notes), **Performance** (credit-weighted SGPA across Sems 1–4 + Sem 5 CA marks), and **Upasthiti AI** (`/ai`).
- Sign in as **Dr. Ananya Sen** -> Open **My Classes** (`/teacher/classes`) -> Verify enrolled student count (`25`), schedule a live session, generate QR, and inspect **Weekly Timetable**.
- Sign in as **Dr. Sayan Bhattacharya** -> Inspect **Institutional Operations Overview** (`/admin`) -> Navigate to `/admin/classes` to edit or assign faculty.
