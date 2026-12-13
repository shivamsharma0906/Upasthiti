from __future__ import annotations

import uuid
from datetime import date, datetime, timedelta, timezone
from typing import Any

from app.schemas.quizzes import StudyPlanRequest
from app.services.conversation_service import conversation_store
from app.utils.date_utils import get_reference_date, time_to_minutes, weekday_name_for_date

HORIZON_DAYS = {
    "daily": 1,
    "7_day": 7,
    "14_day": 14,
    "30_day": 30,
    "exam_focused": 14,
}

SLOT_BASE_WINDOWS = {
    "morning": (6 * 60 + 30, 12 * 60),
    "afternoon": (13 * 60, 17 * 60 + 30),
    "evening": (17 * 60 + 30, 22 * 60),
    "night": (20 * 60, 23 * 60 + 45),
}


def _mins_to_hhmm(mins: int) -> str:
    h = (mins // 60) % 24
    m = mins % 60
    return f"{h:02d}:{m:02d}"


def _overlaps(a_start: int, a_end: int, b_start: int, b_end: int) -> bool:
    return a_start < b_end and b_start < a_end


def build_study_plan(req: StudyPlanRequest, reference_date_str: str | None = None) -> dict[str, Any]:
    """
    Deterministic non-overlapping study schedule honoring class timetable,
    exam proximity, weak-topic weights, user-reported confidence, and break intervals.
    """
    ref_day = get_reference_date(reference_date_str)
    num_days = HORIZON_DAYS[req.plan_horizon]

    if req.plan_horizon == "exam_focused" and req.exam_dates:
        parsed_exams = []
        for d_str in req.exam_dates.values():
            try:
                parsed_exams.append(date.fromisoformat(d_str))
            except ValueError:
                pass
        if parsed_exams:
            max_exam = max(parsed_exams)
            span = (max_exam - ref_day).days
            if 1 <= span <= 30:
                num_days = span

    confidence_weight = {"low": 3.0, "medium": 2.0, "high": 1.0}

    # Pre-index busy class timetable intervals by weekday
    busy_by_day: dict[str, list[tuple[int, int]]] = {}
    for cls in req.timetable_classes:
        day = str(cls.get("day", ""))
        st = time_to_minutes(str(cls.get("startTime", "00:00")))
        et = time_to_minutes(str(cls.get("endTime", "00:00")))
        if et > st:
            busy_by_day.setdefault(day, []).append((st, et))

    # Build weighted round-robin subject queue prioritizing exam proximity + lower confidence
    ranked_subjects: list[tuple[float, str]] = []
    for subj in req.subjects:
        conf = req.confidence_levels.get(subj, "medium")
        w = confidence_weight[conf]
        exam_str = req.exam_dates.get(subj)
        if exam_str:
            try:
                days_left = max(1, (date.fromisoformat(exam_str) - ref_day).days)
                w += 14.0 / days_left
            except ValueError:
                pass
        ranked_subjects.append((w, subj))
    ranked_subjects.sort(key=lambda pair: pair[0], reverse=True)

    # Expand weighted pool for multi-day balanced coverage
    weighted_pool: list[str] = []
    for w, subj in ranked_subjects:
        reps = 3 if w >= 3.5 else 2 if w >= 2.0 else 1
        weighted_pool.extend([subj] * reps)
    if not weighted_pool:
        weighted_pool = list(req.subjects)

    pref_start, pref_end = SLOT_BASE_WINDOWS[req.preferred_slot]
    target_daily_mins = int(round(req.daily_study_hours * 60))
    block_mins = 50
    break_mins = 10

    tasks: list[dict[str, Any]] = []
    pool_cursor = 0

    for day_offset in range(num_days):
        curr = ref_day + timedelta(days=day_offset)
        day_iso = curr.isoformat()
        day_name = weekday_name_for_date(curr)
        busy_slots = list(busy_by_day.get(day_name, []))

        allocated_today = 0
        # Search candidate non-overlapping windows starting from preferred window, then full day (06:30..23:30)
        candidate_windows = [(pref_start, pref_end), (6 * 60 + 30, 23 * 60 + 30)]
        day_scheduled: list[tuple[int, int]] = list(busy_slots)

        for win_start, win_end in candidate_windows:
            t = win_start
            while t + block_mins <= win_end and allocated_today + block_mins <= target_daily_mins:
                cand_end = t + block_mins
                if any(_overlaps(t, cand_end, bs, be) for bs, be in day_scheduled):
                    t += 15
                    continue

                subj = weighted_pool[pool_cursor % len(weighted_pool)]
                pool_cursor += 1
                conf = req.confidence_levels.get(subj, "medium")

                matching_weak = [wt for wt in req.weak_topics if subj.lower() in wt.lower() or wt.lower() in subj.lower()]
                focus_label = matching_weak[0] if matching_weak else (
                    "Active Practice & Revision" if day_offset % 3 != 2 else "Spaced Repetition Review"
                )

                tasks.append(
                    {
                        "task_id": f"task-{day_offset + 1}-{len(tasks) + 1}",
                        "date": day_iso,
                        "day": day_name,
                        "start_time": _mins_to_hhmm(t),
                        "end_time": _mins_to_hhmm(cand_end),
                        "duration_minutes": block_mins,
                        "subject": subj,
                        "focus": focus_label,
                        "user_confidence": conf,
                        "completed": False,
                    }
                )
                day_scheduled.append((t, cand_end))
                allocated_today += block_mins
                t = cand_end + break_mins

            if allocated_today + block_mins > target_daily_mins:
                break

    plan = {
        "plan_id": f"plan-{uuid.uuid4().hex[:12]}",
        "horizon": req.plan_horizon,
        "start_date": ref_day.isoformat(),
        "days_count": num_days,
        "daily_study_hours": req.daily_study_hours,
        "preferred_slot": req.preferred_slot,
        "subjects": req.subjects,
        "confidence_levels": req.confidence_levels,
        "confidence_note": "Prioritization reflects your self-reported confidence levels alongside exam proximity (distinct from official academic marks).",
        "completion_pct": 0.0,
        "tasks": tasks,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    conversation_store.save_study_plan(req.actor.user_id, plan)
    return plan
