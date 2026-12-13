from typing import Any, Literal, Optional
from pydantic import BaseModel, Field, field_validator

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

    @field_validator("topic", mode="before")
    @classmethod
    def normalize_topic(cls, v: Any) -> Optional[str]:
        if v is None:
            return None
        s = str(v).strip()
        return s if s else None

    @field_validator("timed_minutes", mode="before")
    @classmethod
    def normalize_timed_minutes(cls, v: Any) -> Optional[int]:
        if v is None or v == "" or str(v).strip().lower() in ("none", "null"):
            return None
        try:
            num = int(v)
            return num if num > 0 else None
        except (TypeError, ValueError) as exc:
            raise ValueError("Timer duration must be a positive integer between 1 and 120 minutes.") from exc

    @field_validator("difficulty", mode="before")
    @classmethod
    def normalize_difficulty(cls, v: Any) -> str:
        s = str(v or "Intermediate").strip().lower()
        mapping = {
            "beginner": "Beginner",
            "easy": "Beginner",
            "intermediate": "Intermediate",
            "medium": "Intermediate",
            "advanced": "Advanced",
            "hard": "Advanced",
            "mixed": "Mixed",
        }
        return mapping.get(s, "Intermediate")

    @field_validator("question_type", mode="before")
    @classmethod
    def normalize_question_type(cls, v: Any) -> str:
        s = str(v or "multiple_choice").strip().lower().replace("-", "_").replace(" ", "_")
        mapping = {
            "multiple_choice": "multiple_choice",
            "mcq": "multiple_choice",
            "true_false": "true_false",
            "true_or_false": "true_false",
            "short_answer": "short_answer",
            "viva": "viva",
            "viva_questions": "viva",
        }
        return mapping.get(s, s)

    @field_validator("question_count", mode="before")
    @classmethod
    def normalize_question_count(cls, v: Any) -> int:
        try:
            return int(v)
        except (TypeError, ValueError) as exc:
            raise ValueError("Question count must be 5, 10, 15, or 20.") from exc

    @field_validator("language", mode="before")
    @classmethod
    def normalize_language(cls, v: Any) -> str:
        s = str(v or "english").strip().lower()
        return s if s in ("english", "hindi", "hinglish") else "english"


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
