from __future__ import annotations

from typing import Any, Optional

from app.core.security import VerifiedActor
from app.schemas.chat import AcademicContextPayload
from app.services.synthetic_data import load_synthetic_dataset
from app.tools.attendance_tools import resolve_student_records
from app.utils.date_utils import (
    get_institutional_now,
    get_reference_date,
    time_to_minutes,
    tomorrow_date,
    weekday_name_for_date,
)


def _match_active_timetable(actor: VerifiedActor, ctx: AcademicContextPayload) -> tuple[Optional[dict[str, Any]], str]:
    _, _, _, timetables, mode = resolve_student_records(actor, ctx)
    if not timetables:
        return None, mode
    return timetables[0], mode


def get_today_timetable(actor: VerifiedActor, ctx: AcademicContextPayload, for_tomorrow: bool = False) -> dict[str, Any]:
    tt, mode = _match_active_timetable(actor, ctx)
    ref = get_reference_date(ctx.reference_date)
    target = tomorrow_date(ref) if for_tomorrow else ref
    day_name = weekday_name_for_date(target)

    if not tt:
        return {
            "data_mode": mode,
            "published": False,
            "date": target.isoformat(),
            "day": day_name,
            "classes": [],
            "message": "Your timetable has not been published yet.",
        }

    periods = [
        c
        for c in tt.get("classes", [])
        if c.get("day") == day_name and c.get("type") not in ("recess", "free")
    ]
    periods.sort(key=lambda c: time_to_minutes(str(c.get("startTime", "00:00"))))

    return {
        "data_mode": mode,
        "published": True,
        "timetable_id": tt.get("id"),
        "department": tt.get("department"),
        "program": tt.get("program"),
        "semester": tt.get("semester"),
        "section": tt.get("section"),
        "date": target.isoformat(),
        "day": day_name,
        "classes": periods,
    }


def get_weekly_timetable(actor: VerifiedActor, ctx: AcademicContextPayload) -> dict[str, Any]:
    tt, mode = _match_active_timetable(actor, ctx)
    if not tt:
        return {
            "data_mode": mode,
            "published": False,
            "days": {},
            "message": "Your timetable has not been published yet.",
        }

    days: dict[str, list[dict[str, Any]]] = {}
    for cls in tt.get("classes", []):
        if cls.get("type") in ("recess", "free"):
            continue
        day = str(cls.get("day", ""))
        days.setdefault(day, []).append(cls)
    for d in days:
        days[d].sort(key=lambda c: time_to_minutes(str(c.get("startTime", "00:00"))))

    return {
        "data_mode": mode,
        "published": True,
        "timetable_id": tt.get("id"),
        "department": tt.get("department"),
        "semester": tt.get("semester"),
        "section": tt.get("section"),
        "days": days,
    }


def get_next_class(actor: VerifiedActor, ctx: AcademicContextPayload) -> dict[str, Any]:
    weekly = get_weekly_timetable(actor, ctx)
    if not weekly["published"]:
        return {
            "data_mode": weekly["data_mode"],
            "published": False,
            "next_class": None,
            "message": weekly["message"],
        }

    now = get_institutional_now()
    ref = get_reference_date(ctx.reference_date)
    now_mins = now.hour * 60 + now.minute if not ctx.reference_date else 8 * 60 + 30
    weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]

    for offset in range(7):
        check_day_idx = (ref.weekday() + offset) % 7
        day_name = weekdays[check_day_idx]
        day_classes = weekly["days"].get(day_name, [])
        for cls in day_classes:
            st_mins = time_to_minutes(str(cls.get("startTime", "00:00")))
            if offset == 0 and st_mins < now_mins:
                continue
            return {
                "data_mode": weekly["data_mode"],
                "published": True,
                "day_offset": offset,
                "day": day_name,
                "next_class": cls,
            }

    return {"data_mode": weekly["data_mode"], "published": True, "next_class": None}


def get_upcoming_exams(actor: VerifiedActor, ctx: AcademicContextPayload) -> dict[str, Any]:
    if not ctx.use_synthetic_demo and ctx.exams:
        return {"data_mode": "live_academic", "exams": ctx.exams}

    if not ctx.use_synthetic_demo and not ctx.exams:
        return {
            "data_mode": "live_academic",
            "exams": [],
            "message": "No examination schedule has been published yet.",
        }

    dataset = load_synthetic_dataset()
    students = dataset.get("students", [])
    stu = next((s for s in students if s["id"] == (ctx.synthetic_student_id or students[0]["id"])), students[0])
    exams = [
        e
        for e in dataset.get("exams", [])
        if e.get("department") == stu["department"]
        and e.get("section") == stu["section"]
    ]
    exams.sort(key=lambda e: str(e.get("date", "")))
    return {"data_mode": "synthetic_demo", "exams": exams}
