# Faculty Assignment & Session Scheduling Guide (Upasthiti 3.0)

## Root Cause Analysis of Previous Authorization Error

Previously, scheduling a lecture session could fail with:
> `"Unauthorized: You are not assigned to this class, subject, or section."`

This occurred when a teacher's account had missing or mismatched `FacultyAssignment` entries in `classes.json`, or when manual subject text input did not match the teacher's authorized department, semester, section, and subject code.

## How Upasthiti Enforces & Resolves Assignments

1. **Single Authoritative Store (`classes.json` / `CourseClass`):** Admin assignment CRUD (`/api/classes`, `POST`, `PUT`/`PATCH`, `DELETE`) and Faculty Session Creation (`POST /api/sessions`) both query the same persistent `ClassRecord` assignment records using database `classId` and faculty `id`.
2. **Department Normalization:** [`server/src/academic.ts`](server/src/academic.ts) normalizes `&` vs `and` department spellings (`normalizeDepartmentCode`) while preserving strict boundaries between `CSE` (`Computer Science and Engineering`) and `AIML` (`Computer Science and Engineering (AI & ML)`).
3. **Server-Side RBAC Preserved:** Teachers can never schedule or view attendance for unassigned classes; authorization checks remain strictly enforced server-side.

## Step-by-Step Admin Workflow: Assign a Faculty Member

1. Sign in as Academic Administrator (**Dr. Sayan Bhattacharya**, `sayan.bhattacharya@admin.ait.example`).
2. In the left sidebar under **GOVERNANCE**, navigate to **Class Allotment & Faculty** (`/admin/classes`). You can also click the **Assign Faculty & Classes** button at the top-right of the **Admin Overview** (`/admin`).
3. Inside the **Assign Faculty to Class & Subject** panel:
   - Select **Teacher** (e.g., `Dr. Ananya Sen`)
   - Select **Department** (e.g., `Computer Science and Engineering (AI & ML)`)
   - Select **Program** (`B.Tech`), **Academic Year** (`3rd Year`), **Semester** (`5th Semester`), and **Section** (`Section A`)
   - Select **Academic Session** (`2026-2027`)
   - Enter **Subject Name**, **Subject Code**, **Type** (`Theory` / `Lab` / `Tutorial`), **Room**, and **Schedule**
   - Click **Assign Faculty**
4. Use the filter bar below to filter by teacher, department, or search keyword, edit/reassign any row in-place via **Reassign / Edit**, or remove an assignment via **Remove**.

## Faculty Scheduling & QR Workflow

1. Sign in as Faculty (**Dr. Ananya Sen**, `ananya.sen@faculty.ait.example`).
2. Open **My Classes** (`/teacher/classes`), **My Subjects** (`/teacher/subjects`), or **Schedule Session** inside **Attendance** (`/teacher/attendance` or dashboard **Create New Session**).
3. Use the dependent dropdowns (**Department -> Semester -> Section -> Subject**). Classroom and curriculum metadata auto-fill directly from the faculty member's persisted assignments.
4. If no classes have been assigned yet, Upasthiti displays:
   `"No classes have been assigned to your account. Please contact your academic coordinator."`
5. Once created, click **Generate QR** to produce a signed expiring QR token verified via `POST /api/attendance/scan`.
