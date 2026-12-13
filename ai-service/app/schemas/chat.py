from typing import Any, Literal, Optional
from pydantic import BaseModel, Field

from app.core.security import VerifiedActor


class AcademicContextPayload(BaseModel):
    """Real or synthetic authorized records forwarded securely from Express / synthetic demo store."""

    use_synthetic_demo: bool = True
    synthetic_student_id: Optional[str] = None
    sessions: list[dict[str, Any]] = Field(default_factory=list)
    attendance_logs: list[dict[str, Any]] = Field(default_factory=list)
    timetables: list[dict[str, Any]] = Field(default_factory=list)
    assignments: list[dict[str, Any]] = Field(default_factory=list)
    submissions: list[dict[str, Any]] = Field(default_factory=list)
    classes: list[dict[str, Any]] = Field(default_factory=list)
    exams: list[dict[str, Any]] = Field(default_factory=list)
    materials: list[dict[str, Any]] = Field(default_factory=list)
    announcements: list[dict[str, Any]] = Field(default_factory=list)
    leave_requests: list[dict[str, Any]] = Field(default_factory=list)
    performance: list[dict[str, Any]] = Field(default_factory=list)
    reference_date: Optional[str] = None
    last_updated_iso: Optional[str] = None


class ChatRequest(BaseModel):
    actor: VerifiedActor
    message: str = Field(..., min_length=1, max_length=4000)
    conversation_id: Optional[str] = None
    document_ids: list[str] = Field(default_factory=list)
    language: Literal["auto", "english", "hindi", "hinglish"] = "auto"
    response_style: Literal[
        "simple",
        "detailed",
        "exam",
        "interview",
        "short_notes",
        "step_by_step",
        "viva",
    ] = "simple"
    retrieval_mode: Literal["hybrid", "semantic", "keyword"] = "hybrid"
    academic_context: AcademicContextPayload = Field(default_factory=AcademicContextPayload)
    stream: bool = False


class CitationItem(BaseModel):
    index: int
    document_id: str
    filename: str
    subject: Optional[str] = None
    page: Optional[int] = None
    chunk_id: str
    score: float
    excerpt: str
    source_type: Literal["document", "academic_record", "synthetic_demo"] = "document"


class StructuredCard(BaseModel):
    card_type: Literal[
        "AttendanceSummaryCard",
        "AttendanceProjectionCard",
        "SubjectAttendanceTable",
        "UpcomingClassCard",
        "WeeklyScheduleCard",
        "AssignmentDeadlineCard",
        "DocumentCitationCard",
        "QuizPreviewCard",
        "StudyPlanCard",
        "AcademicSummaryCard",
        "FacultyAnalyticsCard",
    ]
    title: str
    data: dict[str, Any] = Field(default_factory=dict)


class ChatResponse(BaseModel):
    conversation_id: str
    message_id: str
    intent: str
    detected_language: str
    answer_markdown: str
    source_kind: Literal[
        "academic_record",
        "document_grounded",
        "general_ai",
        "mathematical_simulation",
        "synthetic_demo",
    ]
    data_mode: Literal["synthetic_demo", "live_academic"]
    provider_used: str
    model_used: str
    latency_ms: float
    token_usage: dict[str, int] = Field(default_factory=dict)
    tools_invoked: list[str] = Field(default_factory=list)
    citations: list[CitationItem] = Field(default_factory=list)
    structured_cards: list[StructuredCard] = Field(default_factory=list)
    retrieval_comparison: Optional[dict[str, Any]] = None
    warning: Optional[str] = None


class FeedbackRequest(BaseModel):
    actor: VerifiedActor
    conversation_id: str
    message_id: str
    rating: Literal["helpful", "not_helpful"]
    comment: Optional[str] = Field(default=None, max_length=500)


class ConversationMutationRequest(BaseModel):
    actor: VerifiedActor
    title: Optional[str] = Field(default=None, max_length=120)
    pinned: Optional[bool] = None
