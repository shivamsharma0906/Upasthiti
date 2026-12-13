from __future__ import annotations

from typing import Any

from app.core.exceptions import AIServiceError
from app.core.security import VerifiedActor
from app.schemas.chat import AcademicContextPayload
from app.services.synthetic_data import load_synthetic_dataset


def get_course_materials(actor: VerifiedActor, ctx: AcademicContextPayload) -> dict[str, Any]:
    if not ctx.use_synthetic_demo:
        return {"data_mode": "live_academic", "materials": ctx.materials}

    dataset = load_synthetic_dataset()
    students = dataset.get("students", [])
    stu = next((s for s in students if s["id"] == (ctx.synthetic_student_id or students[0]["id"])), students[0])
    mats = [
        m
        for m in dataset.get("materials", [])
        if m.get("department") == stu["department"] and m.get("section") == stu["section"]
    ]
    return {"data_mode": "synthetic_demo", "materials": mats}


def get_authorized_class_analytics(actor: VerifiedActor, ctx: AcademicContextPayload) -> dict[str, Any]:
    """
    Phase 14 Faculty AI Copilot analytics: strictly scoped to teacher's assigned classes or admin overview.
    Returns aggregated statistics only (never sends individual real student PII externally).
    """
    if actor.role not in ("teacher", "admin"):
        raise AIServiceError(
            "Faculty analytics tools are restricted to authorized faculty and administrator accounts.",
            status_code=403,
            code="FACULTY_ONLY_TOOL",
        )

    if not ctx.use_synthetic_demo:
        assigned = (
            ctx.classes
            if actor.role == "admin"
            else [c for c in ctx.classes if c.get("facultyId") == actor.user_id]
        )
        summaries = []
        for cls in assigned:
            cls_sessions = [
                s
                for s in ctx.sessions
                if s.get("status") != "cancelled"
                and (s.get("classId") == cls.get("id") or s.get("subject") == cls.get("subject"))
            ]
            sess_ids = {str(s["id"]) for s in cls_sessions}
            logs_count = sum(1 for l in ctx.attendance_logs if str(l.get("sessionId")) in sess_ids)
            summaries.append(
                {
                    "class_id": cls.get("id"),
                    "subject": cls.get("subject"),
                    "subjectCode": cls.get("subjectCode"),
                    "department": cls.get("department"),
                    "section": cls.get("section"),
                    "semester": cls.get("semester"),
                    "sessions_conducted": len(cls_sessions),
                    "total_checkins": logs_count,
                    "enrolled_count": cls.get("enrolledStudentsCount", 0),
                }
            )
        return {"data_mode": "live_academic", "classes": summaries, "total_classes": len(summaries)}

    dataset = load_synthetic_dataset()
    faculty_list = dataset.get("faculty", [])
    target_fac = faculty_list[0]
    assignments = [a for a in dataset.get("faculty_assignments", []) if a.get("facultyId") == target_fac["id"]]
    if actor.role == "admin":
        assignments = dataset.get("faculty_assignments", [])[:8]

    sessions = dataset.get("sessions", [])
    att_logs = dataset.get("attendance_records", [])
    att_by_sess: dict[str, int] = {}
    for l in att_logs:
        sid = str(l["sessionId"])
        att_by_sess[sid] = att_by_sess.get(sid, 0) + 1

    students_per_sec = {
        (sec["department"], sec["section"]): sum(
            1
            for stu in dataset.get("students", [])
            if stu["department"] == sec["department"] and stu["section"] == sec["section"]
        )
        for sec in dataset.get("sections", [])
    }

    summaries = []
    for cls in assignments:
        cls_sessions = [
            s
            for s in sessions
            if s.get("classId") == cls["id"] and s.get("status") != "cancelled"
        ]
        enrolled = students_per_sec.get((cls["department"], cls["section"]), 33)
        total_checkins = sum(att_by_sess.get(str(s["id"]), 0) for s in cls_sessions)
        expected = len(cls_sessions) * enrolled
        avg_rate = round((total_checkins / expected) * 100.0, 1) if expected > 0 else None
        summaries.append(
            {
                "class_id": cls["id"],
                "facultyName": cls["facultyName"],
                "subject": cls["subject"],
                "subjectCode": cls["subjectCode"],
                "department": cls["department"],
                "section": cls["section"],
                "semester": cls["semester"],
                "enrolled_count": enrolled,
                "sessions_conducted": len(cls_sessions),
                "total_checkins": total_checkins,
                "average_attendance_pct": avg_rate,
            }
        )

    return {"data_mode": "synthetic_demo", "classes": summaries, "total_classes": len(summaries)}
