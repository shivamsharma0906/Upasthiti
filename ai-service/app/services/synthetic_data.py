"""Reproducible Synthetic Indian Academic Dataset Generator for Upasthiti AI Demo & Evaluation.

Generates 100% synthetic university records (1 university, 5 departments, 500 students,
30 faculty, 15 sections, 30 subjects, 2 completed semesters + 1 current semester) using
Faker, NumPy, and Pandas with configurable random seeds and reference dates.
"""

from __future__ import annotations

import json
from datetime import date, timedelta
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from faker import Faker

from app.core.config import get_settings

DEPARTMENTS = [
    ("CSE", "Computer Science & Engineering", "B.Tech CSE"),
    ("AIML", "Artificial Intelligence & Machine Learning", "B.Tech AI & ML"),
    ("ECE", "Electronics & Communication Engineering", "B.Tech ECE"),
    ("IT", "Information Technology", "B.Tech IT"),
    ("ME", "Mechanical Engineering", "B.Tech ME"),
]

SUBJECT_CATALOG = {
    "CSE": [
        ("CS501", "Operating Systems", "theory"),
        ("CS502", "Database Management Systems", "theory"),
        ("CS503", "Object-Oriented Programming", "theory"),
        ("CS504", "Computer Networks", "theory"),
        ("CS505", "Data Structures & Algorithms", "theory"),
        ("CS506L", "Systems Programming Lab", "lab"),
    ],
    "AIML": [
        ("AI501", "Machine Learning", "theory"),
        ("AI502", "Artificial Intelligence", "theory"),
        ("AI503", "Deep Learning & CNNs", "theory"),
        ("AI504", "Database Management Systems", "theory"),
        ("AI505", "Data Structures & Algorithms", "theory"),
        ("AI506L", "Neural Networks Lab", "lab"),
    ],
    "ECE": [
        ("EC501", "Digital Signal Processing", "theory"),
        ("EC502", "Microcontrollers & Embedded Systems", "theory"),
        ("EC503", "VLSI Design", "theory"),
        ("EC504", "Computer Networks", "theory"),
        ("EC505", "Control Systems", "theory"),
        ("EC506L", "Embedded Systems Lab", "lab"),
    ],
    "IT": [
        ("IT501", "Software Engineering", "theory"),
        ("IT502", "Database Management Systems", "theory"),
        ("IT503", "Cloud Computing", "theory"),
        ("IT504", "Information Security", "theory"),
        ("IT505", "Computer Networks", "theory"),
        ("IT506L", "Web Engineering Lab", "lab"),
    ],
    "ME": [
        ("ME501", "Heat & Mass Transfer", "theory"),
        ("ME502", "Theory of Machines", "theory"),
        ("ME503", "Manufacturing Technology", "theory"),
        ("ME504", "Fluid Mechanics", "theory"),
        ("ME505", "CAD/CAM Systems", "theory"),
        ("ME506L", "Thermal Engineering Lab", "lab"),
    ],
}

HOLIDAY_OFFSETS = {5, 19, 34}


def generate_synthetic_dataset(
    *,
    seed: int = 2026,
    reference_date_str: str = "2026-10-15",
    output_dir: Path | None = None,
) -> dict[str, Any]:
    """Generate and persist an isolated synthetic academic dataset."""
    settings = get_settings()
    target_dir = output_dir or settings.resolved_synthetic_dir
    target_dir.mkdir(parents=True, exist_ok=True)

    fake = Faker("en_IN")
    Faker.seed(seed)
    rng = np.random.default_rng(seed)
    ref_date = date.fromisoformat(reference_date_str)
    semester_start = ref_date - timedelta(days=56)

    university = {
        "id": "univ-synthetic-01",
        "name": "Nalanda Synthetic Institute of Technology",
        "code": "NSIT-DEMO",
        "timezone": settings.institutional_timezone,
        "min_attendance_pct": 75.0,
        "is_synthetic_demo": True,
        "reference_date": ref_date.isoformat(),
        "seed": seed,
    }

    departments: list[dict[str, Any]] = []
    sections: list[dict[str, Any]] = []
    subjects: list[dict[str, Any]] = []
    faculty: list[dict[str, Any]] = []
    students: list[dict[str, Any]] = []
    faculty_assignments: list[dict[str, Any]] = []
    timetables: list[dict[str, Any]] = []
    sessions: list[dict[str, Any]] = []
    attendance_records: list[dict[str, Any]] = []
    assignments: list[dict[str, Any]] = []
    exams: list[dict[str, Any]] = []
    leave_requests: list[dict[str, Any]] = []
    announcements: list[dict[str, Any]] = []
    materials: list[dict[str, Any]] = []

    # Create 5 departments, 3 sections each (15), 6 subjects each (30), 6 faculty each (30)
    fac_idx = 1
    for dept_code, dept_name, prog_name in DEPARTMENTS:
        departments.append({"id": f"dept-{dept_code.lower()}", "code": dept_code, "name": dept_name, "program": prog_name})
        for sec_label in ("Section A", "Section B", "Section C"):
            sec_slug = sec_label.replace(" ", "-").lower()
            sections.append(
                {
                    "id": f"sec-{dept_code.lower()}-{sec_slug}",
                    "department": dept_name,
                    "program": prog_name,
                    "year": "3rd Year",
                    "semester": "5th Semester",
                    "section": sec_label,
                    "academicSession": "2026-2027",
                }
            )

        for code, subj_name, stype in SUBJECT_CATALOG[dept_code]:
            subjects.append(
                {
                    "id": f"subj-{code.lower()}",
                    "code": code,
                    "name": subj_name,
                    "department": dept_name,
                    "program": prog_name,
                    "semester": "5th Semester",
                    "type": stype,
                }
            )

        for _ in range(6):
            faculty.append(
                {
                    "id": f"syn-fac-{fac_idx:03d}",
                    "name": f"Prof. {fake.first_name()} {fake.last_name()}",
                    "email": f"faculty{fac_idx}@demo.synthetic.invalid",
                    "role": "teacher",
                    "department": dept_name,
                    "designation": "Assistant Professor" if fac_idx % 2 == 0 else "Associate Professor",
                    "is_synthetic_demo": True,
                }
            )
            fac_idx += 1

    # 500 students distributed across 15 sections (~33-34 per section) with realistic attendance profiles
    profile_choices = ["consistent", "regular", "threshold", "declining", "improving"]
    profile_probs = [0.22, 0.35, 0.20, 0.12, 0.11]

    for i in range(1, 501):
        sec = sections[(i - 1) % len(sections)]
        profile = str(rng.choice(profile_choices, p=profile_probs))
        # Assign well-known showcase demo students at index 1 (CSE Sec A) and 2 (AIML Sec A)
        if i == 1:
            sec = sections[0]
            profile = "threshold"
        elif i == 2:
            sec = sections[3]
            profile = "consistent"

        students.append(
            {
                "id": f"syn-stu-{i:04d}",
                "name": fake.name(),
                "email": f"student{i}@demo.synthetic.invalid",
                "rollNumber": f"SYN24{i:04d}",
                "role": "student",
                "department": sec["department"],
                "program": sec["program"],
                "year": sec["year"],
                "semester": sec["semester"],
                "section": sec["section"],
                "academicSession": sec["academicSession"],
                "attendance_profile": profile,
                "completed_semesters": ["3rd Semester", "4th Semester"],
                "is_synthetic_demo": True,
            }
        )

    students_df = pd.DataFrame(students)

    # Map faculty assignments, weekly timetables, and course materials per section
    weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]
    time_slots = [
        ("09:00", "10:00"),
        ("10:15", "11:15"),
        ("11:30", "12:30"),
        ("14:00", "15:00"),
        ("15:15", "16:15"),
        ("16:15", "17:30"),
    ]

    for sec in sections:
        dept_subjs = [s for s in subjects if s["department"] == sec["department"]]
        dept_fac = [f for f in faculty if f["department"] == sec["department"]]
        tt_classes: list[dict[str, Any]] = []

        for s_idx, subj in enumerate(dept_subjs):
            teacher = dept_fac[s_idx % len(dept_fac)]
            assign_id = f"assign-{sec['id']}-{subj['code'].lower()}"
            faculty_assignments.append(
                {
                    "id": assign_id,
                    "facultyId": teacher["id"],
                    "facultyName": teacher["name"],
                    "subject": subj["name"],
                    "subjectCode": subj["code"],
                    "department": sec["department"],
                    "program": sec["program"],
                    "year": sec["year"],
                    "semester": sec["semester"],
                    "section": sec["section"],
                    "academicSession": sec["academicSession"],
                    "type": subj["type"],
                    "room": f"Block-{(s_idx % 3) + 1} R-{301 + s_idx}",
                }
            )

            day_a = weekdays[s_idx % len(weekdays)]
            day_b = weekdays[(s_idx + 2) % len(weekdays)]
            st, et = time_slots[s_idx % len(time_slots)]
            for day_name in (day_a, day_b):
                tt_classes.append(
                    {
                        "id": f"tt-{sec['id']}-{subj['code'].lower()}-{day_name[:3].lower()}",
                        "day": day_name,
                        "startTime": st,
                        "endTime": et,
                        "displayTime": f"{st}–{et}",
                        "subject": subj["name"],
                        "subjectCode": subj["code"],
                        "faculty": teacher["name"],
                        "room": f"Block-{(s_idx % 3) + 1} R-{301 + s_idx}",
                        "type": subj["type"],
                    }
                )

            materials.append(
                {
                    "id": f"mat-{sec['id']}-{subj['code'].lower()}",
                    "subject": subj["name"],
                    "subjectCode": subj["code"],
                    "title": f"{subj['name']} Unit Notes & Lab Manual",
                    "department": sec["department"],
                    "program": sec["program"],
                    "semester": sec["semester"],
                    "section": sec["section"],
                    "faculty": teacher["name"],
                    "is_synthetic_demo": True,
                }
            )

        timetables.append(
            {
                "id": f"tt-{sec['id']}",
                "department": sec["department"],
                "program": sec["program"],
                "year": sec["year"],
                "semester": sec["semester"],
                "section": sec["section"],
                "academicSession": sec["academicSession"],
                "isPublished": True,
                "classes": tt_classes,
            }
        )

    # Generate completed lecture sessions up to ref_date (strictly NO future attendance!)
    base_prob_by_profile = {
        "consistent": 0.94,
        "regular": 0.83,
        "threshold": 0.75,
        "declining": 0.88,
        "improving": 0.62,
    }
    subject_difficulty_bias = {"lab": 0.06, "theory": 0.0}

    sess_counter = 1
    att_counter = 1
    approved_leaves_by_stu: set[tuple[str, str]] = set()

    # Deterministic approved leave records for a subset of students
    for stu in students[:60]:
        leave_day = ref_date - timedelta(days=int(rng.integers(3, 25)))
        leave_str = leave_day.isoformat()
        approved_leaves_by_stu.add((stu["id"], leave_str))
        leave_requests.append(
            {
                "id": f"syn-lr-{stu['id']}",
                "studentId": stu["id"],
                "studentName": stu["name"],
                "rollNumber": stu["rollNumber"],
                "startDate": leave_str,
                "endDate": leave_str,
                "daysCount": 1,
                "type": "Medical" if len(leave_requests) % 2 == 0 else "Academic",
                "reason": "Synthetic demo approved medical/academic duty leave.",
                "status": "Approved",
            }
        )

    # Pre-group students by section for fast O(1) lookup
    grouped_students: dict[tuple[str, str], list[dict[str, Any]]] = {}
    for row in students_df.to_dict(orient="records"):
        grouped_students.setdefault((row["department"], row["section"]), []).append(row)

    total_days = (ref_date - semester_start).days
    for day_offset in range(total_days + 1):
        curr_day = semester_start + timedelta(days=day_offset)
        if curr_day.weekday() >= 5 or day_offset in HOLIDAY_OFFSETS:
            continue
        day_name = weekdays[curr_day.weekday()]
        day_iso = curr_day.isoformat()
        progress = day_offset / max(1, total_days)

        for tt in timetables:
            todays_periods = [c for c in tt["classes"] if c["day"] == day_name]
            sec_students = grouped_students.get((tt["department"], tt["section"]), [])
            for period in todays_periods:
                is_cancelled = int(rng.integers(0, 40)) == 0
                sess_id = f"syn-sess-{sess_counter:05d}"
                sess_counter += 1
                status = "cancelled" if is_cancelled else "completed"

                matching_assign = next(
                    (
                        fa
                        for fa in faculty_assignments
                        if fa["department"] == tt["department"]
                        and fa["section"] == tt["section"]
                        and fa["subjectCode"] == period["subjectCode"]
                    ),
                    None,
                )

                sessions.append(
                    {
                        "id": sess_id,
                        "teacherId": matching_assign["facultyId"] if matching_assign else "syn-fac-001",
                        "classId": matching_assign["id"] if matching_assign else None,
                        "department": tt["department"],
                        "program": tt["program"],
                        "semester": tt["semester"],
                        "section": tt["section"],
                        "subject": period["subject"],
                        "subjectCode": period["subjectCode"],
                        "room": period["room"],
                        "status": status,
                        "startTime": period["startTime"],
                        "endTime": period["endTime"],
                        "startDate": day_iso,
                        "endDate": day_iso,
                        "is_synthetic_demo": True,
                    }
                )

                if status == "cancelled":
                    continue

                bias = subject_difficulty_bias.get(period["type"], 0.0)
                for stu in sec_students:
                    if (stu["id"], day_iso) in approved_leaves_by_stu:
                        attendance_records.append(
                            {
                                "id": f"syn-att-{att_counter:06d}",
                                "sessionId": sess_id,
                                "studentId": stu["id"],
                                "method": "manual",
                                "status": "excused",
                                "date": day_iso,
                            }
                        )
                        att_counter += 1
                        continue

                    prof = stu["attendance_profile"]
                    p = base_prob_by_profile[prof] + bias
                    if prof == "declining":
                        p -= 0.28 * progress
                    elif prof == "improving":
                        p += 0.30 * progress
                    p = float(np.clip(p, 0.35, 0.99))

                    if rng.random() < p:
                        att_status = "late" if rng.random() < 0.07 else "present"
                        attendance_records.append(
                            {
                                "id": f"syn-att-{att_counter:06d}",
                                "sessionId": sess_id,
                                "studentId": stu["id"],
                                "method": "qr" if rng.random() < 0.92 else "manual",
                                "status": att_status,
                                "date": day_iso,
                            }
                        )
                        att_counter += 1

    # Assignments & Exam Schedules
    for sec in sections:
        dept_subjs = [s for s in subjects if s["department"] == sec["department"]][:4]
        for idx, subj in enumerate(dept_subjs):
            due = (ref_date + timedelta(days=3 + idx * 4)).isoformat()
            assignments.append(
                {
                    "id": f"syn-asgn-{sec['id']}-{subj['code'].lower()}",
                    "title": f"{subj['name']} Problem Set {idx + 1}",
                    "subject": subj["name"],
                    "subjectCode": subj["code"],
                    "department": sec["department"],
                    "program": sec["program"],
                    "semester": sec["semester"],
                    "section": sec["section"],
                    "dueDate": due,
                    "points": 20,
                    "status": "pending",
                    "is_synthetic_demo": True,
                }
            )
            exam_day = (ref_date + timedelta(days=14 + idx * 3)).isoformat()
            exams.append(
                {
                    "id": f"syn-exam-{sec['id']}-{subj['code'].lower()}",
                    "subject": subj["name"],
                    "subjectCode": subj["code"],
                    "examType": "Mid-Semester Examination" if idx < 2 else "End-Semester Practical/Theory",
                    "department": sec["department"],
                    "semester": sec["semester"],
                    "section": sec["section"],
                    "date": exam_day,
                    "startTime": "10:00",
                    "endTime": "13:00",
                    "room": f"Exam Hall {(idx % 3) + 1}",
                    "is_synthetic_demo": True,
                }
            )

    announcements.extend(
        [
            {
                "id": "syn-ann-1",
                "title": "Mid-Semester Attendance Threshold Audit Notice (75% Policy)",
                "content": "All B.Tech 5th Semester students are reminded to maintain at least 75% lecture attendance across theory and lab courses prior to exam admit card generation.",
                "publishedDate": (ref_date - timedelta(days=2)).isoformat(),
                "priority": "important",
                "category": "Academic Policy",
                "is_synthetic_demo": True,
            },
            {
                "id": "syn-ann-2",
                "title": "Upcoming Mid-Semester Examination Schedule Published",
                "content": "Departmental Mid-Semester schedules are now live under Examination Schedules for CSE, AI & ML, ECE, IT, and ME.",
                "publishedDate": ref_date.isoformat(),
                "priority": "urgent",
                "category": "Examinations",
                "is_synthetic_demo": True,
            },
        ]
    )

    dataset = {
        "university": university,
        "departments": departments,
        "sections": sections,
        "subjects": subjects,
        "faculty": faculty,
        "students": students,
        "faculty_assignments": faculty_assignments,
        "timetables": timetables,
        "sessions": sessions,
        "attendance_records": attendance_records,
        "assignments": assignments,
        "exams": exams,
        "materials": materials,
        "announcements": announcements,
        "leave_requests": leave_requests,
    }

    (target_dir / "dataset.json").write_text(json.dumps(dataset, indent=2), encoding="utf-8")

    summary = {
        "university": university["name"],
        "reference_date": ref_date.isoformat(),
        "seed": seed,
        "counts": {
            "departments": len(departments),
            "sections": len(sections),
            "subjects": len(subjects),
            "faculty": len(faculty),
            "students": len(students),
            "faculty_assignments": len(faculty_assignments),
            "timetables": len(timetables),
            "sessions": len(sessions),
            "attendance_records": len(attendance_records),
            "assignments": len(assignments),
            "exams": len(exams),
            "leave_requests": len(leave_requests),
        },
        "is_synthetic_demo": True,
    }
    (target_dir / "summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    return summary


_SYN_CACHE: Optional[tuple[str, float, int, dict[str, Any], dict[str, Any]]] = None


def _norm_key(val: str | None) -> str:
    return "".join(ch for ch in (val or "").lower() if ch.isalnum())


def _build_dataset_indexes(dataset: dict[str, Any]) -> dict[str, Any]:
    students_by_id = {s["id"]: s for s in dataset.get("students", []) if "id" in s}
    attendance_by_student: dict[str, list[dict[str, Any]]] = {}
    for rec in dataset.get("attendance_records", []):
        sid = rec.get("studentId")
        if sid:
            attendance_by_student.setdefault(str(sid), []).append(rec)
    sessions_by_group: dict[tuple[str, str, str], list[dict[str, Any]]] = {}
    for sess in dataset.get("sessions", []):
        gk = (_norm_key(sess.get("department")), _norm_key(sess.get("section")), _norm_key(sess.get("semester")))
        sessions_by_group.setdefault(gk, []).append(sess)
    timetables_by_group: dict[tuple[str, str, str], list[dict[str, Any]]] = {}
    for tt in dataset.get("timetables", []):
        gk = (_norm_key(tt.get("department")), _norm_key(tt.get("section")), _norm_key(tt.get("semester")))
        timetables_by_group.setdefault(gk, []).append(tt)
    return {
        "students_by_id": students_by_id,
        "attendance_by_student": attendance_by_student,
        "sessions_by_group": sessions_by_group,
        "timetables_by_group": timetables_by_group,
    }


def load_synthetic_dataset() -> dict[str, Any]:
    global _SYN_CACHE
    settings = get_settings()
    path = settings.resolved_synthetic_dir / "dataset.json"
    if not path.exists():
        generate_synthetic_dataset()
    stat = path.stat()
    key = str(path)
    if _SYN_CACHE and _SYN_CACHE[0] == key and _SYN_CACHE[1] == stat.st_mtime and _SYN_CACHE[2] == stat.st_size:
        return _SYN_CACHE[3]
    dataset = json.loads(path.read_text(encoding="utf-8"))
    indexes = _build_dataset_indexes(dataset)
    _SYN_CACHE = (key, stat.st_mtime, stat.st_size, dataset, indexes)
    return dataset


def get_synthetic_indexes() -> dict[str, Any]:
    load_synthetic_dataset()
    assert _SYN_CACHE is not None
    return _SYN_CACHE[4]


if __name__ == "__main__":
    print(json.dumps(generate_synthetic_dataset(), indent=2))
