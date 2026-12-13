from typing import Literal, Optional
from pydantic import BaseModel, Field

from app.core.security import VerifiedActor


class AttendanceMathRequest(BaseModel):
    actor: VerifiedActor
    attended: int = Field(..., ge=0)
    total: int = Field(..., ge=0)
    required_pct: float = Field(default=75.0, ge=0.0, le=100.0)
    target_pct: float = Field(default=85.0, ge=0.0, le=100.0)
    miss_next_n: int = Field(default=0, ge=0, le=200)
    attend_next_n: int = Field(default=0, ge=0, le=200)


class IntentResult(BaseModel):
    intent: Literal[
        "GREETING",
        "FAREWELL",
        "THANKS",
        "BASIC_MATH",
        "DATE_TIME",
        "ATTENDANCE_SUMMARY",
        "ATTENDANCE_SIMULATION",
        "SUBJECT_ATTENDANCE",
        "TIMETABLE_QUERY",
        "UPCOMING_CLASS",
        "ASSIGNMENT_QUERY",
        "EXAM_QUERY",
        "DOCUMENT_QUESTION",
        "DOCUMENT_SUMMARY",
        "QUIZ_GENERATION",
        "STUDY_PLAN",
        "ACADEMIC_EXPLANATION",
        "FACULTY_ANALYTICS",
        "GENERAL_CONVERSATION",
        "UNSUPPORTED_QUERY",
        "UNKNOWN",
    ]
    confidence: float = Field(default=1.0, ge=0.0, le=1.0)
    parameters: dict[str, str | int | float | None] = Field(default_factory=dict)
