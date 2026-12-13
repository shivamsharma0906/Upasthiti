from __future__ import annotations

import hmac
import re
import time
from collections import defaultdict, deque
from typing import Literal, Optional

from fastapi import Header, HTTPException, Request, status
from pydantic import BaseModel, Field

from app.core.config import get_settings

PII_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
PII_PHONE_RE = re.compile(r"\b(?:\+?\d{1,3}[\s-]?)?[6-9]\d{9}\b")


class VerifiedActor(BaseModel):
    """Server-verified identity forwarded from the authenticated Express backend."""

    user_id: str = Field(..., min_length=1)
    role: Literal["student", "teacher", "admin"]
    first_name: str = Field(default="User")
    department: Optional[str] = None
    program: Optional[str] = None
    year: Optional[str] = None
    semester: Optional[str] = None
    section: Optional[str] = None
    academic_session: Optional[str] = None
    is_synthetic_demo: bool = True


def verify_internal_secret(x_ai_service_secret: Optional[str] = Header(default=None)) -> None:
    """Enforce shared-secret authentication from Express -> FastAPI."""
    settings = get_settings()
    expected = (settings.ai_service_secret or "").strip()
    if expected:
        provided = (x_ai_service_secret or "").strip()
        if not provided or not hmac.compare_digest(provided, expected):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={"error": "Unauthorized internal AI service call.", "code": "INVALID_INTERNAL_SECRET"},
            )


class UsageGuard:
    """In-memory sliding-window per-user RPM + global RPD rate limiter."""

    def __init__(self) -> None:
        self._user_hits: dict[str, deque[float]] = defaultdict(deque)
        self._daily_hits: deque[float] = deque()

    def check_and_record(self, user_id: str) -> None:
        settings = get_settings()
        now = time.time()

        # Global 24-hour window
        day_cutoff = now - 86400
        while self._daily_hits and self._daily_hits[0] < day_cutoff:
            self._daily_hits.popleft()
        if len(self._daily_hits) >= settings.ai_global_rpd:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail={
                    "error": "Upasthiti AI has temporarily reached its usage limit. Please try again later.",
                    "code": "GLOBAL_DAILY_LIMIT",
                },
            )

        # Per-user 60-second window
        rpm_cutoff = now - 60
        user_q = self._user_hits[user_id]
        while user_q and user_q[0] < rpm_cutoff:
            user_q.popleft()
        if len(user_q) >= settings.ai_per_user_rpm:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail={
                    "error": "Too many AI requests. Please wait a moment before sending another query.",
                    "code": "USER_RATE_LIMIT",
                },
            )

        user_q.append(now)
        self._daily_hits.append(now)

    def reset(self) -> None:
        self._user_hits.clear()
        self._daily_hits.clear()


usage_guard = UsageGuard()


def check_external_provider_eligibility(
    *,
    is_synthetic_demo: bool,
    contains_private_documents: bool = False,
) -> tuple[bool, str]:
    """
    Phase 19 privacy gate:
    Free external LLM APIs are permitted ONLY for synthetic demo records / approved non-sensitive
    documents unless AI_ALLOW_EXTERNAL_DATA is explicitly enabled by institutional admin.
    """
    settings = get_settings()
    if not settings.ai_enabled:
        return False, "AI service is disabled by configuration."
    if not settings.has_gemini_key:
        return False, "GEMINI_API_KEY is not configured."
    if not is_synthetic_demo and not settings.ai_allow_external_data:
        return False, "External LLM calls are restricted to synthetic demonstration records when AI_ALLOW_EXTERNAL_DATA=false."
    if contains_private_documents and not settings.ai_allow_external_data:
        return False, "Confidential document content kept strictly local."
    return True, "Eligible for synthetic free-tier Gemini processing."


def scrub_pii_for_external_llm(text: str) -> str:
    """Redact emails and phone numbers before sending text to an external LLM."""
    cleaned = PII_EMAIL_RE.sub("[email-redacted]", text)
    cleaned = PII_PHONE_RE.sub("[phone-redacted]", cleaned)
    return cleaned


def enforce_request_identity(request: Request, actor: VerifiedActor) -> VerifiedActor:
    """Validate optional defense-in-depth header consistency with verified actor payload."""
    hdr_uid = request.headers.get("X-Verified-User-Id")
    if hdr_uid and hdr_uid != actor.user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"error": "Actor identity mismatch rejected.", "code": "IDENTITY_MISMATCH"},
        )
    return actor
