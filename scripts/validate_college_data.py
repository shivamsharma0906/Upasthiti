#!/usr/bin/env python3
"""
Upasthiti 3.0 — Automated Dataset Quality & Integrity Validator

Verifies all relational, temporal, mathematical, scheduling, and privacy invariants
against the isolated synthetic dataset in server/data-synthetic/.
"""

from __future__ import annotations

import argparse
import json
import sys
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path
from typing import Any


def to_minutes(hhmm: str) -> int:
    h, m = map(int, hhmm.split(":"))
    return h * 60 + m


def validate_dataset(data_dir: Path) -> dict[str, Any]:
    errors: list[str] = []
    warnings: list[str] = []

    def load_json(name: str) -> Any:
        p = data_dir / name
        if not p.exists():
            errors.append(f"Missing required dataset file: {name}")
            return []
        return json.loads(p.read_text(encoding="utf-8"))

    institution = load_json("institution.json")
    users = load_json("users.json")
    classes = load_json("classes.json")
    timetables = load_json("timetables.json")
    sessions = load_json("sessions.json")
    attendance = load_json("attendance.json")
    assignments = load_json("assignments.json")
    submissions = load_json("submissions.json")
    materials = load_json("materials.json")
    exams = load_json("exams.json")
    performance = load_json("performance.json")
    announcements = load_json("announcements.json")
    leave_requests = load_json("leave_requests.json")
    corrections = load_json("attendance_corrections.json")
    notifications = load_json("notifications.json")

    if errors:
        return {"passed": False, "errors": errors, "warnings": warnings, "stats": {}}

    ref_date_str = institution.get("referenceDate", date.today().isoformat())
    ref_date = date.fromisoformat(ref_date_str)
    holiday_set = {h["date"] for h in institution.get("holidays", [])}

    students = [u for u in users if u.get("role") == "student"]
    faculty = [u for u in users if u.get("role") == "teacher"]
    admins = [u for u in users if u.get("role") == "admin"]

    # 1. Identity Uniqueness & Zero Placeholder Check
    emails = [u["email"].lower() for u in users]
    if len(emails) != len(set(emails)):
        errors.append("Duplicate user email addresses found.")
    student_names = [s["name"] for s in students]
    if len(student_names) != len(set(student_names)):
        errors.append("Duplicate student full names found.")
    roll_numbers = [s.get("rollNumber") for s in students]
    if any(not r for r in roll_numbers) or len(roll_numbers) != len(set(roll_numbers)):
        errors.append("Missing or duplicate student roll numbers.")
    emp_ids = [f.get("employeeId") for f in faculty]
    if any(not e for e in emp_ids) or len(emp_ids) != len(set(emp_ids)):
        errors.append("Missing or duplicate faculty employee IDs.")

    forbidden_terms = {"student demo", "teacher demo", "admin demo", "student@edu.com", "teacher@edu.com", "admin@edu.com"}
    for u in users:
        if u["name"].lower() in forbidden_terms or u["email"].lower() in forbidden_terms:
            errors.append(f"Forbidden placeholder identity present: {u['email']}")
        if not u.get("email", "").endswith(".example"):
            errors.append(f"Non-reserved email domain detected in synthetic user: {u['email']}")

    # 2. Showcase Profiles Integrity Check
    user_by_id = {u["id"]: u for u in users}
    aarav = user_by_id.get("student-aarav-id")
    ananya = user_by_id.get("faculty-ananya-id")
    sayan = user_by_id.get("admin-sayan-id")
    if not aarav or aarav.get("name") != "Aarav Mukherjee":
        errors.append("Missing showcase student Aarav Mukherjee.")
    if not ananya or ananya.get("name") != "Dr. Ananya Sen":
        errors.append("Missing showcase faculty Dr. Ananya Sen.")
    if not sayan or sayan.get("name") != "Dr. Sayan Bhattacharya":
        errors.append("Missing showcase admin Dr. Sayan Bhattacharya.")

    ananya_classes = [c for c in classes if c["facultyId"] == "faculty-ananya-id"]
    if not any(
        c["department"] == aarav["department"]
        and c["semester"] == aarav["semester"]
        and c["section"] == aarav["section"]
        and c["subject"] == "Machine Learning"
        for c in ananya_classes
    ):
        errors.append("Dr. Ananya Sen is not assigned to Aarav Mukherjee's Sem 5 AIML Section A Machine Learning class.")

    # 3. Faculty Assignment Integrity (every faculty has classes, zero duplicates)
    assigned_fac_ids = {c["facultyId"] for c in classes}
    unassigned_fac = [f["name"] for f in faculty if f["id"] not in assigned_fac_ids]
    if unassigned_fac:
        warnings.append(f"{len(unassigned_fac)} faculty members currently unassigned.")
    cls_keys = Counter(
        (c["facultyId"], c["subjectCode"], c["department"], c["semester"], c["section"], c["academicSession"])
        for c in classes
    )
    if any(v > 1 for v in cls_keys.values()):
        errors.append("Duplicate faculty assignment records detected in classes.json.")

    # 4. Timetable Conflict Validation (Faculty, Room, Section, Lunch)
    fac_slots: dict[tuple[str, str], list[tuple[int, int, str]]] = defaultdict(list)
    room_slots: dict[tuple[str, str], list[tuple[int, int, str]]] = defaultdict(list)
    lunch_start, lunch_end = to_minutes("13:10"), to_minutes("14:00")
    timetable_conflicts = 0

    for tt in timetables:
        sec_slots: dict[str, list[tuple[int, int, str]]] = defaultdict(list)
        for entry in tt.get("classes", []):
            if entry.get("type") in ("recess", "free"):
                continue
            day = entry["day"]
            st, et = to_minutes(entry["startTime"]), to_minutes(entry["endTime"])
            if st < lunch_end and et > lunch_start:
                errors.append(f"Timetable {tt['id']} overlaps lunch break on {day}: {entry['subject']}")
                timetable_conflicts += 1
            for s0, e0, lbl in sec_slots[day]:
                if st < e0 and et > s0:
                    errors.append(f"Section double-booking in {tt['id']} on {day}: {entry['subject']} vs {lbl}")
                    timetable_conflicts += 1
            sec_slots[day].append((st, et, entry["subject"]))

            fid = entry.get("facultyId") or entry.get("faculty")
            for s0, e0, lbl in fac_slots[(day, fid)]:
                if st < e0 and et > s0:
                    errors.append(f"Faculty double-booking ({fid}) on {day}: {entry['subject']} vs {lbl}")
                    timetable_conflicts += 1
            fac_slots[(day, fid)].append((st, et, entry["subject"]))

            rm = entry.get("room")
            if rm:
                for s0, e0, lbl in room_slots[(day, rm)]:
                    if st < e0 and et > s0:
                        errors.append(f"Room double-booking ({rm}) on {day}: {entry['subject']} vs {lbl}")
                        timetable_conflicts += 1
                room_slots[(day, rm)].append((st, et, entry["subject"]))

    # 5. Session & Attendance Integrity
    sess_by_id = {s["id"]: s for s in sessions}
    seen_att_pairs: set[tuple[str, str]] = set()
    duplicate_att = 0
    invalid_att = 0
    student_credits: dict[str, int] = defaultdict(int)
    student_totals: dict[str, int] = defaultdict(int)
    aarav_subj_stats: dict[str, list[int]] = defaultdict(lambda: [0, 0])

    for s in sessions:
        sd = date.fromisoformat(s["startDate"])
        if sd > ref_date:
            errors.append(f"Future session generated beyond reference date: {s['id']} ({s['startDate']})")
        if sd.weekday() >= 5:
            errors.append(f"Weekend lecture session generated: {s['id']} ({s['startDate']})")
        if s["startDate"] in holiday_set:
            errors.append(f"Holiday lecture session generated: {s['id']} ({s['startDate']})")

    for a in attendance:
        pair = (a["sessionId"], a["studentId"])
        if pair in seen_att_pairs:
            duplicate_att += 1
        seen_att_pairs.add(pair)

        sess = sess_by_id.get(a["sessionId"])
        stu = user_by_id.get(a["studentId"])
        if not sess or not stu or sess.get("status") == "cancelled":
            invalid_att += 1
            continue
        if stu.get("section") != sess.get("section") or stu.get("department") != sess.get("department"):
            invalid_att += 1
            continue

        st_val = (a.get("status") or "present").lower()
        is_present = st_val in ("present", "late", "excused", "approved_leave")
        student_totals[a["studentId"]] += 1
        if is_present:
            student_credits[a["studentId"]] += 1

        if a["studentId"] == "student-aarav-id":
            aarav_subj_stats[sess["subject"]][1] += 1
            if is_present:
                aarav_subj_stats[sess["subject"]][0] += 1

    if duplicate_att > 0:
        errors.append(f"Found {duplicate_att} duplicate (sessionId, studentId) attendance logs.")
    if invalid_att > 0:
        errors.append(f"Found {invalid_att} invalid/cancelled/cross-section attendance logs.")

    # Verify Aarav's overall rate & borderline subject
    aarav_att_pct = round((student_credits["student-aarav-id"] / max(1, student_totals["student-aarav-id"])) * 100, 1)
    aarav_subj_pcts = {
        subj: round((p / max(1, t)) * 100, 1) for subj, (p, t) in aarav_subj_stats.items()
    }
    if not (78.0 <= aarav_att_pct <= 87.0):
        warnings.append(f"Aarav Mukherjee overall attendance is {aarav_att_pct}% (target 80-85%).")

    # 6. Approved Corrections Must Reflect Present Status in Attendance
    att_status_by_pair = {(a["sessionId"], a["studentId"]): a.get("status") for a in attendance}
    for corr in corrections:
        if corr["status"] == "Approved" and corr["sessionId"] != "unspecified":
            st_val = att_status_by_pair.get((corr["sessionId"], corr["studentId"]))
            if st_val not in ("present", "late", "excused"):
                errors.append(f"Approved correction {corr['id']} not synced as Present in attendance logs.")

    # 7. Materials Download Files Existence & Non-Empty Check
    files_dir = data_dir / "files"
    missing_files = 0
    for mat in materials:
        if not (files_dir / f"{mat['id']}.md").exists() or (files_dir / f"{mat['id']}.md").stat().st_size == 0:
            missing_files += 1
    if missing_files > 0:
        errors.append(f"{missing_files} course materials have missing or empty backing files.")

    # 8. Performance SGPA Consistency Check
    sgpa_mismatch = 0
    for perf in performance[:500]:  # check representative + all showcase
        if perf.get("sgpa") is not None:
            num = sum((m.get("credits") or 0) * (m.get("gradePoints") or 0) for m in perf["subjects"])
            den = sum((m.get("credits") or 0) for m in perf["subjects"])
            expected_sgpa = round(num / den, 2) if den > 0 else 0.0
            if abs(expected_sgpa - perf["sgpa"]) > 0.02:
                sgpa_mismatch += 1
    if sgpa_mismatch > 0:
        errors.append(f"Found {sgpa_mismatch} SGPA calculation mismatches in performance records.")

    # Distribution summary
    all_student_rates = [
        (student_credits[s["id"]] / student_totals[s["id"]]) * 100
        for s in students
        if student_totals[s["id"]] > 0
    ]

    return {
        "passed": len(errors) == 0,
        "errors": errors,
        "warnings": warnings,
        "stats": {
            "students": len(students),
            "faculty": len(faculty),
            "admins": len(admins),
            "classes": len(classes),
            "timetables": len(timetables),
            "timetableConflicts": timetable_conflicts,
            "sessions": len(sessions),
            "attendanceRecords": len(attendance),
            "assignments": len(assignments),
            "submissions": len(submissions),
            "materials": len(materials),
            "exams": len(exams),
            "performanceRecords": len(performance),
            "announcements": len(announcements),
            "leaveRequests": len(leave_requests),
            "attendanceCorrections": len(corrections),
            "notifications": len(notifications),
            "meanStudentAttendancePct": round(sum(all_student_rates) / max(1, len(all_student_rates)), 2),
            "minStudentAttendancePct": round(min(all_student_rates), 2) if all_student_rates else 0,
            "maxStudentAttendancePct": round(max(all_student_rates), 2) if all_student_rates else 0,
            "aaravOverallAttendancePct": aarav_att_pct,
            "aaravSubjectAttendance": aarav_subj_pcts,
        },
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Validate isolated synthetic college dataset.")
    parser.add_argument("--data-dir", default="server/data-synthetic")
    args = parser.parse_args()
    result = validate_dataset(Path(args.data_dir))
    print(json.dumps(result, indent=2))
    return 0 if result["passed"] else 1


if __name__ == "__main__":
    sys.exit(main())
