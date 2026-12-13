from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Request

from app.core.exceptions import AIServiceError, to_http_exception
from app.core.security import enforce_request_identity, verify_internal_secret
from app.evaluation.benchmark import run_full_benchmark
from app.schemas.academic import AttendanceMathRequest
from app.services.attendance_service import evaluate_attendance_math
from app.services.synthetic_data import generate_synthetic_dataset, load_synthetic_dataset

router = APIRouter(prefix="/analytics", dependencies=[Depends(verify_internal_secret)], tags=["analytics"])


@router.post("/attendance-math")
def attendance_math_endpoint(req: AttendanceMathRequest, request: Request) -> dict:
    enforce_request_identity(request, req.actor)
    return {"ok": True, "calculation": evaluate_attendance_math(req)}


@router.post("/evaluation")
async def evaluation_benchmark_endpoint(
    top_k: int = Query(default=5, ge=1, le=10),
    x_verified_role: str = Query(default="admin"),
) -> dict:
    if x_verified_role not in ("admin", "teacher", "developer"):
        raise to_http_exception(AIServiceError("Evaluation benchmark is restricted.", status_code=403, code="FORBIDDEN"))
    metrics = await run_full_benchmark(top_k=top_k)
    return {"ok": True, "evaluation": metrics}


@router.post("/demo-seed")
def seed_demo_dataset(seed: int = Query(default=2026), reference_date: str = Query(default="2026-10-15")) -> dict:
    summary = generate_synthetic_dataset(seed=seed, reference_date_str=reference_date)
    return {"ok": True, "summary": summary}


@router.get("/demo-summary")
def get_demo_summary() -> dict:
    dataset = load_synthetic_dataset()
    return {
        "university": dataset.get("university"),
        "counts": {
            "departments": len(dataset.get("departments", [])),
            "sections": len(dataset.get("sections", [])),
            "subjects": len(dataset.get("subjects", [])),
            "faculty": len(dataset.get("faculty", [])),
            "students": len(dataset.get("students", [])),
            "sessions": len(dataset.get("sessions", [])),
            "attendance_records": len(dataset.get("attendance_records", [])),
            "assignments": len(dataset.get("assignments", [])),
            "exams": len(dataset.get("exams", [])),
        },
        "sample_students": [
            {
                "id": s["id"],
                "name": s["name"],
                "department": s["department"],
                "section": s["section"],
                "attendance_profile": s["attendance_profile"],
            }
            for s in dataset.get("students", [])[:6]
        ],
    }
