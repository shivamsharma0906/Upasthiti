from __future__ import annotations

import math
from typing import Any, Optional

from app.core.security import VerifiedActor
from app.schemas.chat import AcademicContextPayload
from app.services.synthetic_data import load_synthetic_dataset
from app.utils.date_utils import get_reference_date, tomorrow_date, weekday_name_for_date


def _norm(val: Optional[str]) -> str:
    return "".join(ch for ch in (val or "").lower() if ch.isalnum())


def resolve_student_records(
    actor: VerifiedActor,
    ctx: AcademicContextPayload,
) -> tuple[str, list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]], str]:
    """
    Resolve authorized student's sessions, attendance logs, timetables, and target student ID.
    Returns (student_id, sessions, attendance_logs, timetables, data_mode).
    """
    if not ctx.use_synthetic_demo:
        return (
            actor.user_id,
            ctx.sessions,
            ctx.attendance_logs,
            ctx.timetables,
            "live_academic",
        )

    dataset = load_synthetic_dataset()
    students = dataset.get("students", [])
    target_stu = None
    if ctx.synthetic_student_id:
        target_stu = next((s for s in students if s["id"] == ctx.synthetic_student_id), None)
    if target_stu is None and actor.department:
        target_stu = next(
            (
                s
                for s in students
                if _norm(s.get("department")) == _norm(actor.department)
                and (not actor.section or _norm(s.get("section")) == _norm(actor.section))
            ),
            None,
        )
    if target_stu is None:
        target_stu = students[0]

    sid = target_stu["id"]
    dept = target_stu["department"]
    sec = target_stu["section"]
    sem = target_stu["semester"]

    scoped_sessions = [
        s
        for s in dataset.get("sessions", [])
        if _norm(s.get("department")) == _norm(dept)
        and _norm(s.get("section")) == _norm(sec)
        and _norm(s.get("semester")) == _norm(sem)
    ]
    scoped_logs = [a for a in dataset.get("attendance_records", []) if a.get("studentId") == sid]
    scoped_tts = [
        t
        for t in dataset.get("timetables", [])
        if _norm(t.get("department")) == _norm(dept)
        and _norm(t.get("section")) == _norm(sec)
        and _norm(t.get("semester")) == _norm(sem)
    ]
    return sid, scoped_sessions, scoped_logs, scoped_tts, "synthetic_demo"


def calculate_missable_lectures(attended: int, total: int, required_pct: float = 75.0) -> int:
    if total <= 0 or required_pct <= 0.0:
        return 0
    p = required_pct / 100.0
    if p <= 0.0:
        return 0
    if p >= 1.0:
        return 0
    return max(0, int(math.floor((attended / p) - total)))


def calculate_required_consecutive(attended: int, total: int, target_pct: float = 75.0) -> Optional[int]:
    if target_pct <= 0.0:
        return 0
    p = target_pct / 100.0
    if p >= 1.0:
        return None if attended < total else 0
    if total == 0:
        return 1
    current_frac = attended / total
    if current_frac >= p:
        return 0
    numerator = (p * total) - attended
    denom = 1.0 - p
    return max(0, int(math.ceil(numerator / denom)))


def simulate_attendance(
    *,
    attended: int,
    total: int,
    required_pct: float = 75.0,
    target_pct: Optional[float] = None,
    miss_next_n: int = 0,
    attend_next_n: int = 0,
) -> dict[str, Any]:
    effective_target = target_pct if target_pct is not None else required_pct
    current_pct = round((attended / total) * 100.0, 2) if total > 0 else None
    projected_total = total + miss_next_n + attend_next_n
    projected_attended = attended + attend_next_n
    projected_pct = round((projected_attended / projected_total) * 100.0, 2) if projected_total > 0 else None

    return {
        "attended": attended,
        "total": total,
        "current_percentage": current_pct,
        "required_percentage": required_pct,
        "target_percentage": effective_target,
        "missable_classes": calculate_missable_lectures(attended, total, required_pct),
        "classes_needed_for_required": calculate_required_consecutive(attended, total, required_pct),
        "classes_needed_for_target": calculate_required_consecutive(attended, total, effective_target),
        "simulated_miss_n": miss_next_n,
        "simulated_attend_n": attend_next_n,
        "projected_attended": projected_attended,
        "projected_total": projected_total,
        "projected_percentage": projected_pct,
        "meets_required_after_simulation": (
            projected_pct >= required_pct if projected_pct is not None else None
        ),
    }


def _compute_subject_rows(
    student_id: str,
    sessions: list[dict[str, Any]],
    logs: list[dict[str, Any]],
    required_pct: float,
) -> tuple[int, int, list[dict[str, Any]]]:
    attended_session_ids = {
        str(l["sessionId"])
        for l in logs
        if l.get("studentId") == student_id
    }

    eligible_sessions = [
        s
        for s in sessions
        if s.get("status") != "cancelled"
        and (s.get("status") == "completed" or str(s["id"]) in attended_session_ids)
    ]

    by_subject: dict[str, dict[str, Any]] = {}
    for s in eligible_sessions:
        subj = str(s.get("subject") or "General")
        code = str(s.get("subjectCode") or subj[:6].upper())
        key = _norm(subj)
        if key not in by_subject:
            by_subject[key] = {
                "subject": subj,
                "subjectCode": code,
                "attended": 0,
                "total": 0,
                "late_count": 0,
                "excused_count": 0,
            }
        by_subject[key]["total"] += 1
        if str(s["id"]) in attended_session_ids:
            by_subject[key]["attended"] += 1

    for l in logs:
        if l.get("studentId") != student_id:
            continue
        sess = next((s for s in eligible_sessions if str(s["id"]) == str(l["sessionId"])), None)
        if not sess:
            continue
        key = _norm(str(sess.get("subject") or "General"))
        if key in by_subject:
            st = l.get("status")
            if st == "late":
                by_subject[key]["late_count"] += 1
            elif st == "excused":
                by_subject[key]["excused_count"] += 1

    rows: list[dict[str, Any]] = []
    total_att = 0
    total_cond = 0
    for item in by_subject.values():
        a = item["attended"]
        t = item["total"]
        total_att += a
        total_cond += t
        pct = round((a / t) * 100.0, 2) if t > 0 else None
        rows.append(
            {
                **item,
                "percentage": pct,
                "status": (
                    "no_records"
                    if pct is None
                    else "safe"
                    if pct >= required_pct + 5
                    else "warning"
                    if pct >= required_pct
                    else "critical"
                ),
                "missable": calculate_missable_lectures(a, t, required_pct),
                "needed_for_required": calculate_required_consecutive(a, t, required_pct),
            }
        )

    rows.sort(key=lambda r: (r["percentage"] if r["percentage"] is not None else 999.0))
    return total_att, total_cond, rows


def get_attendance_summary(
    actor: VerifiedActor,
    ctx: AcademicContextPayload,
    required_pct: float = 75.0,
) -> dict[str, Any]:
    sid, sessions, logs, _, mode = resolve_student_records(actor, ctx)
    att, tot, rows = _compute_subject_rows(sid, sessions, logs, required_pct)
    pct = round((att / tot) * 100.0, 2) if tot > 0 else None
    below_req = [r for r in rows if r["percentage"] is not None and r["percentage"] < required_pct]
    lowest = rows[0] if rows else None

    return {
        "data_mode": mode,
        "student_id": sid,
        "attended": att,
        "total": tot,
        "overall_percentage": pct,
        "required_percentage": required_pct,
        "missable_overall": calculate_missable_lectures(att, tot, required_pct),
        "classes_needed_overall": calculate_required_consecutive(att, tot, required_pct),
        "below_threshold_subjects": below_req,
        "lowest_subject": lowest,
        "subjects": rows,
        "has_records": tot > 0,
    }


def get_subject_attendance(
    actor: VerifiedActor,
    ctx: AcademicContextPayload,
    subject_query: Optional[str] = None,
    required_pct: float = 75.0,
) -> dict[str, Any]:
    summary = get_attendance_summary(actor, ctx, required_pct=required_pct)
    subjects = summary["subjects"]
    if subject_query:
        q = _norm(subject_query)
        matched = [
            s
            for s in subjects
            if q in _norm(s["subject"]) or q == _norm(s["subjectCode"])
        ]
    else:
        matched = subjects
    return {
        **summary,
        "matched_subjects": matched,
    }


def calculate_attendance_impact(
    actor: VerifiedActor,
    ctx: AcademicContextPayload,
    *,
    miss_tomorrow: bool = False,
    miss_next_n: int = 0,
    attend_next_n: int = 0,
    target_pct: float = 75.0,
    subject_filter: Optional[str] = None,
) -> dict[str, Any]:
    sid, sessions, logs, timetables, mode = resolve_student_records(actor, ctx)
    ref_date = get_reference_date(ctx.reference_date)
    tmr_date = tomorrow_date(ref_date)
    tmr_day = weekday_name_for_date(tmr_date)

    summary = get_attendance_summary(actor, ctx, required_pct=75.0)
    subject_rows = summary["subjects"]

    # Determine tomorrow's scheduled classes from authorized timetable
    tmr_classes: list[dict[str, Any]] = []
    if timetables:
        for cls in timetables[0].get("classes", []):
            if cls.get("day") == tmr_day and cls.get("type") not in ("recess", "free"):
                tmr_classes.append(cls)

    subject_impacts: list[dict[str, Any]] = []
    will_fall_below: list[dict[str, Any]] = []

    for row in subject_rows:
        if subject_filter and _norm(subject_filter) not in _norm(row["subject"]) and _norm(subject_filter) != _norm(row["subjectCode"]):
            continue
        delta_miss = (
            sum(1 for tc in tmr_classes if _norm(tc.get("subject")) == _norm(row["subject"]) or _norm(tc.get("subjectCode")) == _norm(row["subjectCode"]))
            if miss_tomorrow
            else miss_next_n
        )
        sim = simulate_attendance(
            attended=row["attended"],
            total=row["total"],
            required_pct=75.0,
            target_pct=target_pct,
            miss_next_n=delta_miss,
            attend_next_n=attend_next_n,
        )
        entry = {
            "subject": row["subject"],
            "subjectCode": row["subjectCode"],
            **sim,
        }
        subject_impacts.append(entry)
        if sim["projected_percentage"] is not None and sim["projected_percentage"] < target_pct:
            will_fall_below.append(entry)

    overall_miss = len(tmr_classes) if miss_tomorrow else miss_next_n
    overall_sim = simulate_attendance(
        attended=summary["attended"],
        total=summary["total"],
        required_pct=75.0,
        target_pct=target_pct,
        miss_next_n=overall_miss,
        attend_next_n=attend_next_n,
    )

    return {
        "data_mode": mode,
        "reference_date": ref_date.isoformat(),
        "tomorrow_date": tmr_date.isoformat(),
        "tomorrow_day": tmr_day,
        "tomorrow_scheduled_count": len(tmr_classes),
        "tomorrow_classes": tmr_classes,
        "overall": overall_sim,
        "subject_impacts": subject_impacts,
        "subjects_falling_below_target": will_fall_below,
        "safe_to_miss_tomorrow": len(will_fall_below) == 0 if miss_tomorrow else None,
        "assumptions": [
            "Cancelled lectures are excluded from denominator.",
            "Approved leaves are credited under institutional policy.",
            "Projected figures represent simulations, not official recorded attendance.",
        ],
    }
