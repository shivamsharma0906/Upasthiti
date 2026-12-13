# Upasthiti 3.0 — Data Quality & Validation Report

**Validation Run:** `npm run data:validate`  
**Status:** PASSED (`0` errors, `0` warnings)  
**Institution:** Apex Institute of Technology (Kolkata, West Bengal, India)  
**Academic Session:** `2026-2027` | **Timezone:** `Asia/Kolkata` | **Seed:** `2026` | **Reference Date:** `2026-12-11`  
**Dataset Environment:** Isolated inside `server/data-synthetic/` (`server/data/` preserved completely untouched)

## 1. Record Totals vs. Target Scale (`medium`)

| Entity | Generated Total | Notes |
| --- | ---: | --- |
| Academic Departments | 5 | `CSE`, `AIML`, `IT`, `ECE`, `ME` |
| Active Academic Sections | 40 | `Section A` & `Section B` across 4 years × 5 departments |
| Classrooms / Laboratories | 40 / 12 | 40 lecture halls + 12 department laboratories |
| Students | 1,000 | Unique names, roll numbers (`AIT-YYYY-DEPT-###`), `.example` emails |
| Faculty Members | 80 | Unique employee IDs (`AIT-FAC-###`), designations, specializations |
| Academic Administrators | 3 | Includes **Dr. Sayan Bhattacharya** (`AIT-ADM-001`) |
| Distinct Curriculum Subjects | 153 | Full 8-semester engineering catalog across 5 departments |
| Faculty Class Assignments (`classes.json`) | 242 | Balanced workload across all 80 faculty members |
| Weekly Section Timetables | 40 | Published Mon–Fri schedules (`09:00–17:20`, Lunch `13:10–14:00`) |
| Lecture Sessions | 8,567 | 8,566 completed/cancelled historical + 1 live showcase session |
| Attendance Records | 210,575 | Explicit `present`, `late`, `excused`, `absent`, `pending_review` |
| Assignments | 484 | Topic-specific coursework matched to subject & section |
| Assignment Submissions | 7,984 | Topic-specific notes, late/submitted/graded statuses & feedback |
| Course Materials (`.md` verified on disk) | 231 | Real readable unit notes & viva questions (`100%` file availability) |
| Examinations | 160 | End-Semester theory & practical schedules |
| Semester Performance Cards | 4,000 | Credit-weighted SGPA/CGPA across completed semesters & ongoing CA scores |
| Announcements | 105 | Institutional, departmental, semester, and section circulars |
| Leave Applications | 152 | Approved/Pending/Rejected synchronized with excused attendance logs |
| Attendance Corrections | 111 | Approved/Pending/Rejected synced atomically with attendance logs |
| Notifications | 3,080 | Directed notifications linking to live portal pages |

## 2. Automated Validation Invariants Verified (`validate_college_data.py`)

- **Uniqueness & Zero Placeholders:** `0` duplicate user emails, `0` duplicate student names, `0` duplicate roll/employee IDs, `0` legacy demo labels (`Student Demo`, `Teacher Demo`, `Admin Demo`, `@edu.com`), all synthetic accounts on `.example`.
- **Constraint-Based Timetables:** `0` faculty double-bookings, `0` classroom/lab double-bookings, `0` section double-bookings, and `0` lunch-break (`13:10–14:00`) overlaps across all 40 section timetables.
- **Temporal & Session Integrity:** `0` future lecture sessions (`startDate > referenceDate`), `0` weekend/holiday attendance logs, `0` attendance records for cancelled classes, `0` duplicate `(sessionId, studentId)` entries.
- **Calibrated Attendance Variance:** Mean student attendance `79.49%` (`min: 51.91%`, `max: 98.48%`).
- **Showcase Profile Metrics (Aarav Mukherjee):**
  - Overall Attendance: **`81.3%`**
  - Operating Systems: `84.0%` | Machine Learning: `86.3%` | DBMS: `79.2%` | Object-Oriented Programming: `84.8%` | Industrial Management: `84.4%` | **Computer Networks: `64.7%` (Alert Threshold)** | Machine Learning Laboratory: `85.7%`
- **Academic Math & File Integrity:** `0` SGPA credit-weighted calculation mismatches; `0` missing or empty backing files in `server/data-synthetic/files/`.
