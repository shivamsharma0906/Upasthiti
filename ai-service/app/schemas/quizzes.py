from typing import Literal, Optional
from pydantic import BaseModel, Field

from app.core.security import VerifiedActor


class QuizGenerateRequest(BaseModel):
    actor: VerifiedActor
    subject: str = Field(..., min_length=1, max_length=160)
    topic: Optional[str] = Field(default=None, max_length=200)
    document_ids: list[str] = Field(default_factory=list)
    difficulty: Literal["Beginner", "Intermediate", "Advanced", "Mixed"] = "Intermediate"
    question_count: Literal[5, 10, 15, 20] = 5
    question_type: Literal["multiple_choice", "true_false", "short_answer", "viva"] = "multiple_choice"
    language: Literal["english", "hindi", "hinglish"] = "english"
    timed_minutes: Optional[int] = Field(default=None, ge=1, le=120)
    is_assessment_mode: bool = True


class QuizSubmissionRequest(BaseModel):
    actor: VerifiedActor
    quiz_id: str
    answers: dict[str, str] = Field(default_factory=dict)


class StudyPlanRequest(BaseModel):
    actor: VerifiedActor
    subjects: list[str] = Field(..., min_length=1)
    exam_dates: dict[str, str] = Field(default_factory=dict)
    daily_study_hours: float = Field(default=3.0, ge=0.5, le=14.0)
    preferred_slot: Literal["morning", "afternoon", "evening", "night"] = "evening"
    plan_horizon: Literal["daily", "7_day", "14_day", "30_day", "exam_focused"] = "7_day"
    confidence_levels: dict[str, Literal["low", "medium", "high"]] = Field(default_factory=dict)
    weak_topics: list[str] = Field(default_factory=list)
    timetable_classes: list[dict] = Field(default_factory=list)
    pending_assignments: list[dict] = Field(default_factory=list)


class StudyTaskToggleRequest(BaseModel):
    actor: VerifiedActor
    completed: bool
