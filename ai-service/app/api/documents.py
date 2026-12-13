from __future__ import annotations

import json
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, Header, Request, UploadFile

from app.core.exceptions import AIServiceError, to_http_exception
from app.core.security import VerifiedActor, enforce_request_identity, verify_internal_secret
from app.rag.retriever import hybrid_retriever
from app.rag.vector_store import vector_store
from app.schemas.documents import DocumentDeleteRequest, DocumentSearchRequest
from app.services.document_service import ingest_document_bytes, seed_sample_academic_documents

router = APIRouter(prefix="/documents", dependencies=[Depends(verify_internal_secret)], tags=["documents"])


@router.get("")
def list_documents(
    x_verified_user_id: str = Header(..., alias="X-Verified-User-Id"),
    x_verified_role: str = Header(default="student", alias="X-Verified-Role"),
    x_verified_department: Optional[str] = Header(default=None, alias="X-Verified-Department"),
) -> dict:
    actor = VerifiedActor(
        user_id=x_verified_user_id,
        role=x_verified_role if x_verified_role in ("student", "teacher", "admin") else "student",  # type: ignore[arg-type]
        department=x_verified_department,
    )
    return {"documents": vector_store.list_documents(actor)}


@router.post("/upload")
async def upload_document(
    actor_json: str = Form(...),
    subject: Optional[str] = Form(default=None),
    is_sensitive: bool = Form(default=False),
    is_shared_academic: bool = Form(default=False),
    file: UploadFile = File(...),
) -> dict:
    try:
        actor = VerifiedActor(**json.loads(actor_json))
    except Exception as exc:
        raise to_http_exception(AIServiceError(f"Invalid verified actor metadata: {exc}", status_code=400)) from exc

    raw = await file.read()
    try:
        meta, is_dup = ingest_document_bytes(
            filename=file.filename or "document.txt",
            payload=raw,
            actor=actor,
            subject=subject,
            is_sensitive=is_sensitive,
            is_shared_academic=is_shared_academic and actor.role in ("teacher", "admin"),
        )
        return {"ok": True, "duplicate": is_dup, "document": meta}
    except AIServiceError as err:
        raise to_http_exception(err) from err


@router.post("/search")
def search_documents(req: DocumentSearchRequest, request: Request) -> dict:
    enforce_request_identity(request, req.actor)
    hits, latency_ms = hybrid_retriever.retrieve(
        query=req.query,
        actor=req.actor,
        document_ids=req.document_ids or None,
        mode=req.mode,
        top_k=req.top_k,
    )
    comparison = None
    if req.compare_modes:
        sem_h, sem_ms = hybrid_retriever.retrieve(query=req.query, actor=req.actor, document_ids=req.document_ids or None, mode="semantic", top_k=req.top_k)
        kw_h, kw_ms = hybrid_retriever.retrieve(query=req.query, actor=req.actor, document_ids=req.document_ids or None, mode="keyword", top_k=req.top_k)
        hyb_h, hyb_ms = hybrid_retriever.retrieve(query=req.query, actor=req.actor, document_ids=req.document_ids or None, mode="hybrid", top_k=req.top_k)
        comparison = {
            "semantic": {"latency_ms": sem_ms, "results": [h.chunk["chunk_id"] for h in sem_h]},
            "keyword": {"latency_ms": kw_ms, "results": [h.chunk["chunk_id"] for h in kw_h]},
            "hybrid": {"latency_ms": hyb_ms, "results": [h.chunk["chunk_id"] for h in hyb_h]},
        }

    return {
        "mode": req.mode,
        "latency_ms": latency_ms,
        "results": [
            {
                "chunk_id": h.chunk["chunk_id"],
                "document_id": h.chunk["document_id"],
                "filename": h.chunk["filename"],
                "subject": h.chunk.get("subject"),
                "page": h.chunk.get("page"),
                "score": round(h.score, 4),
                "text": h.chunk["text"],
            }
            for h in hits
        ],
        "comparison": comparison,
    }


@router.post("/seed-demo")
def seed_demo_documents() -> dict:
    count = seed_sample_academic_documents()
    return {"ok": True, "newly_indexed": count, "stats": vector_store.stats()}


@router.delete("/{document_id}")
def delete_document(document_id: str, body: DocumentDeleteRequest, request: Request) -> dict:
    enforce_request_identity(request, body.actor)
    try:
        deleted = vector_store.delete_document(document_id, body.actor)
    except PermissionError as err:
        raise to_http_exception(AIServiceError(str(err), status_code=403, code="FORBIDDEN")) from err
    if not deleted:
        raise to_http_exception(AIServiceError("Document not found.", status_code=404, code="NOT_FOUND"))
    return {"ok": True, "stats": vector_store.stats()}
