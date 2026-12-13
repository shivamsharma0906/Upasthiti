from __future__ import annotations

from typing import Any

from app.core.security import VerifiedActor
from app.schemas.chat import AcademicContextPayload
from app.services.synthetic_data import load_synthetic_dataset


def get_pending_assignments(actor: VerifiedActor, ctx: AcademicContextPayload) -> dict[str, Any]:
    if not ctx.use_synthetic_demo:
        submitted_ids = {str(s.get("assignmentId")) for s in ctx.submissions if s.get("studentId") == actor.user_id}
        pending = [a for a in ctx.assignments if str(a.get("id")) not in submitted_ids]
        pending.sort(key=lambda a: str(a.get("dueDate", "")))
        return {"data_mode": "live_academic", "assignments": pending, "total": len(pending)}

    dataset = load_synthetic_dataset()
    students = dataset.get("students", [])
    stu = next((s for s in students if s["id"] == (ctx.synthetic_student_id or students[0]["id"])), students[0])
    scoped = [
        a
        for a in dataset.get("assignments", [])
        if a.get("department") == stu["department"] and a.get("section") == stu["section"]
    ]
    scoped.sort(key=lambda a: str(a.get("dueDate", "")))
    return {"data_mode": "synthetic_demo", "assignments": scoped, "total": len(scoped)}


def get_leave_and_announcements(actor: VerifiedActor, ctx: AcademicContextPayload) -> dict[str, Any]:
    if not ctx.use_synthetic_demo:
        leaves = [lr for lr in ctx.leave_requests if lr.get("studentId") == actor.user_id]
        return {"data_mode": "live_academic", "leave_requests": leaves, "announcements": ctx.announcements}

    dataset = load_synthetic_dataset()
    stu_id = ctx.synthetic_student_id or dataset["students"][0]["id"]
    leaves = [lr for lr in dataset.get("leave_requests", []) if lr.get("studentId") == stu_id]
    return {
        "data_mode": "synthetic_demo",
        "leave_requests": leaves,
        "announcements": dataset.get("announcements", []),
    }
