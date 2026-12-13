from __future__ import annotations

from fastapi import APIRouter, Depends, Header, Request

from app.core.exceptions import AIServiceError, to_http_exception
from app.core.security import enforce_request_identity, usage_guard, verify_internal_secret
from app.schemas.quizzes import QuizGenerateRequest, QuizSubmissionRequest
from app.services.conversation_service import conversation_store
from app.services.quiz_service import generate_quiz, sanitize_quiz_for_client, score_quiz_submission

router = APIRouter(prefix="/quizzes", dependencies=[Depends(verify_internal_secret)], tags=["quizzes"])


@router.post("/generate")
async def generate_quiz_endpoint(req: QuizGenerateRequest, request: Request) -> dict:
    enforce_request_identity(request, req.actor)
    usage_guard.check_and_record(req.actor.user_id)
    try:
        quiz = await generate_quiz(req)
        return {"ok": True, "quiz": quiz}
    except AIServiceError as err:
        raise to_http_exception(err) from err


@router.post("/submit")
def submit_quiz_endpoint(req: QuizSubmissionRequest, request: Request) -> dict:
    enforce_request_identity(request, req.actor)
    try:
        attempt = score_quiz_submission(req)
        return {"ok": True, "attempt": attempt}
    except AIServiceError as err:
        raise to_http_exception(err) from err


@router.get("/history")
def quiz_history(x_verified_user_id: str = Header(..., alias="X-Verified-User-Id")) -> dict:
    quizzes = [sanitize_quiz_for_client(q) for q in conversation_store.list_quizzes(x_verified_user_id)]
    attempts = conversation_store.list_quiz_attempts(x_verified_user_id)
    return {"quizzes": quizzes, "attempts": attempts}
