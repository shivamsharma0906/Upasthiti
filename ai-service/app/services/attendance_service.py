from __future__ import annotations

from typing import Any

from app.schemas.academic import AttendanceMathRequest
from app.tools.attendance_tools import simulate_attendance


def evaluate_attendance_math(req: AttendanceMathRequest) -> dict[str, Any]:
    return simulate_attendance(
        attended=req.attended,
        total=req.total,
        required_pct=req.required_pct,
        target_pct=req.target_pct,
        miss_next_n=req.miss_next_n,
        attend_next_n=req.attend_next_n,
    )
