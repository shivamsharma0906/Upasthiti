from __future__ import annotations

from fastapi import APIRouter, Depends, Header, Request

from app.core.exceptions import AIServiceError, to_http_exception
from app.core.security import enforce_request_identity, verify_internal_secret
from app.schemas.quizzes import StudyPlanRequest, StudyTaskToggleRequest
from app.services.conversation_service import conversation_store
from app.services.study_planner import build_study_plan

router = APIRouter(prefix="/study-plans", dependencies=[Depends(verify_internal_secret)], tags=["study-plans"])


@router.post("/generate")
def generate_study_plan(req: StudyPlanRequest, request: Request) -> dict:
    enforce_request_identity(request, req.actor)
    plan = build_study_plan(req)
    return {"ok": True, "plan": plan}


@router.get("")
def list_study_plans(x_verified_user_id: str = Header(..., alias="X-Verified-User-Id")) -> dict:
    return {"plans": conversation_store.list_study_plans(x_verified_user_id)}


@router.patch("/{plan_id}/tasks/{task_id}")
def toggle_study_task(plan_id: str, task_id: str, body: StudyTaskToggleRequest, request: Request) -> dict:
    enforce_request_identity(request, body.actor)
    plan = conversation_store.update_study_task(
        user_id=body.actor.user_id,
        plan_id=plan_id,
        task_id=task_id,
        completed=body.completed,
    )
    if not plan:
        raise to_http_exception(AIServiceError("Study plan or task not found.", status_code=404, code="NOT_FOUND"))
    return {"ok": True, "plan": plan}
