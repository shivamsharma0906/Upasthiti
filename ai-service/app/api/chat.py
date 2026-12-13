from __future__ import annotations

import json
from typing import Optional

from fastapi import APIRouter, Depends, Header, Query, Request
from fastapi.responses import StreamingResponse

from app.core.exceptions import AIServiceError, to_http_exception
from app.core.security import VerifiedActor, enforce_request_identity, usage_guard, verify_internal_secret
from app.schemas.chat import ChatRequest, ChatResponse, ConversationMutationRequest, FeedbackRequest
from app.services.chat_service import handle_chat
from app.services.conversation_service import conversation_store

router = APIRouter(dependencies=[Depends(verify_internal_secret)], tags=["chat"])


@router.post("/chat", response_model=ChatResponse)
async def chat_endpoint(req: ChatRequest, request: Request) -> ChatResponse:
    enforce_request_identity(request, req.actor)
    usage_guard.check_and_record(req.actor.user_id)
    try:
        return await handle_chat(req)
    except AIServiceError as err:
        raise to_http_exception(err) from err


@router.post("/chat/stream")
async def chat_stream_endpoint(req: ChatRequest, request: Request) -> StreamingResponse:
    enforce_request_identity(request, req.actor)
    usage_guard.check_and_record(req.actor.user_id)

    async def event_stream():
        try:
            res = await handle_chat(req)
            words = res.answer_markdown.split(" ")
            buf: list[str] = []
            for w in words:
                buf.append(w)
                if len(buf) >= 6:
                    yield json.dumps({"type": "delta", "text": " ".join(buf) + " "}) + "\n"
                    buf.clear()
            if buf:
                yield json.dumps({"type": "delta", "text": " ".join(buf)}) + "\n"
            yield json.dumps({"type": "done", "payload": res.model_dump()}) + "\n"
        except AIServiceError as err:
            yield json.dumps({"type": "error", "error": err.message, "code": err.code}) + "\n"

    return StreamingResponse(event_stream(), media_type="application/x-ndjson")


@router.get("/conversations")
def list_conversations(
    search: str = Query(default=""),
    x_verified_user_id: str = Header(..., alias="X-Verified-User-Id"),
) -> dict:
    return {"conversations": conversation_store.list_conversations(x_verified_user_id, search=search)}


@router.get("/conversations/{conversation_id}")
def get_conversation(
    conversation_id: str,
    x_verified_user_id: str = Header(..., alias="X-Verified-User-Id"),
) -> dict:
    conv = conversation_store.get_conversation(x_verified_user_id, conversation_id)
    if not conv:
        raise to_http_exception(AIServiceError("Conversation not found.", status_code=404, code="NOT_FOUND"))
    return {"conversation": conv}


@router.patch("/conversations/{conversation_id}")
def update_conversation(conversation_id: str, body: ConversationMutationRequest, request: Request) -> dict:
    enforce_request_identity(request, body.actor)
    conv = conversation_store.update_conversation(
        user_id=body.actor.user_id,
        conversation_id=conversation_id,
        title=body.title,
        pinned=body.pinned,
    )
    if not conv:
        raise to_http_exception(AIServiceError("Conversation not found.", status_code=404, code="NOT_FOUND"))
    return {"conversation": conv}


@router.delete("/conversations/{conversation_id}")
def delete_conversation(
    conversation_id: str,
    x_verified_user_id: str = Header(..., alias="X-Verified-User-Id"),
) -> dict:
    deleted = conversation_store.delete_conversation(x_verified_user_id, conversation_id)
    if not deleted:
        raise to_http_exception(AIServiceError("Conversation not found.", status_code=404, code="NOT_FOUND"))
    return {"ok": True}


@router.delete("/conversations")
def clear_conversations(x_verified_user_id: str = Header(..., alias="X-Verified-User-Id")) -> dict:
    removed = conversation_store.clear_user_history(x_verified_user_id)
    return {"ok": True, "removed": removed}


@router.post("/feedback")
def submit_feedback(body: FeedbackRequest, request: Request) -> dict:
    enforce_request_identity(request, body.actor)
    item = conversation_store.record_feedback(
        body.actor.user_id,
        body.conversation_id,
        body.message_id,
        body.rating,
        body.comment,
    )
    return {"ok": True, "feedback": item}
