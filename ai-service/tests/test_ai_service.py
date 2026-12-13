from __future__ import annotations

import atexit
import json
import os
import shutil
import tempfile
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest
from fastapi.testclient import TestClient

_TEST_INDEX_DIR = tempfile.mkdtemp(prefix="upasthiti_ai_test_idx_")
atexit.register(lambda: shutil.rmtree(_TEST_INDEX_DIR, ignore_errors=True))

# Configure isolated test environment before importing app singletons
os.environ["UPASTHITI_TEST_OFFLINE_EMBEDDER"] = "1"
os.environ["FAISS_INDEX_PATH"] = _TEST_INDEX_DIR
os.environ["AI_SERVICE_SECRET"] = "test-internal-secret"
os.environ["GEMINI_API_KEY"] = ""
os.environ["AI_DEMO_MODE"] = "true"
os.environ["AI_ALLOW_EXTERNAL_DATA"] = "false"

import sys

AI_ROOT = Path(__file__).resolve().parents[1]
if str(AI_ROOT) not in sys.path:
    sys.path.insert(0, str(AI_ROOT))

from app.core.config import get_settings
from app.core.exceptions import QuotaExhaustedError
from app.core.security import VerifiedActor
from app.main import app
from app.rag.pipeline import INSUFFICIENT_INFO_RESPONSE, RagPipeline
from app.rag.retriever import HybridRetriever
from app.rag.vector_store import PersistentVectorStore
from app.schemas.chat import AcademicContextPayload
from app.schemas.quizzes import QuizGenerateRequest, QuizSubmissionRequest, StudyPlanRequest
from app.services.conversation_service import ConversationStore
from app.services.document_service import ingest_document_bytes
from app.services.gemini_service import gemini_service
from app.services.quiz_service import generate_quiz, score_quiz_submission
from app.services.study_planner import build_study_plan
from app.services.synthetic_data import generate_synthetic_dataset
from app.tools.assignment_tools import get_pending_assignments
from app.tools.attendance_tools import (
    calculate_missable_lectures,
    calculate_required_consecutive,
    get_attendance_summary,
    simulate_attendance,
)
from app.tools.subject_tools import get_authorized_class_analytics
from app.tools.timetable_tools import get_today_timetable
from app.utils.language import detect_language

SECRET_HEADERS = {"X-AI-Service-Secret": "test-internal-secret"}


def _actor_headers(user_id: str = "stu-test-1", role: str = "student", dept: str = "Computer Science & Engineering") -> dict:
    return {
        **SECRET_HEADERS,
        "X-Verified-User-Id": user_id,
        "X-Verified-Role": role,
        "X-Verified-Department": dept,
    }


def test_health_endpoint_startup():
    with TestClient(app) as client:
        resp = client.get("/health")
        assert resp.status_code == 200
        body = resp.json()
        assert body["ok"] is True
        assert body["service"] == "upasthiti-ai"
        assert body["gemini_configured"] is False


def test_internal_secret_and_identity_enforcement():
    with TestClient(app) as client:
        unauth = client.get("/conversations", headers={"X-Verified-User-Id": "u1"})
        assert unauth.status_code == 401

        spoofed = client.post(
            "/chat",
            headers=_actor_headers("user-real", "student"),
            json={
                "actor": {"user_id": "different-user", "role": "admin"},
                "message": "Show attendance",
            },
        )
        assert spoofed.status_code == 403


def test_gemini_missing_key_and_quota_exhaustion_handling(monkeypatch):
    get_settings.cache_clear()
    settings = get_settings()
    assert settings.has_gemini_key is False

    # Missing key allows local attendance/RAG chat seamlessly
    with TestClient(app) as client:
        res = client.post(
            "/chat",
            headers=_actor_headers("stu-local-1"),
            json={
                "actor": {"user_id": "stu-local-1", "role": "student", "first_name": "Aarav"},
                "message": "What is my current attendance?",
                "academic_context": {"use_synthetic_demo": True},
            },
        )
        assert res.status_code == 200
        data = res.json()
        assert data["intent"] == "ATTENDANCE_SUMMARY"
        assert "75%" in data["answer_markdown"] or "Attendance" in data["answer_markdown"]

    # Simulate free-tier quota error when Gemini IS enabled
    monkeypatch.setenv("GEMINI_API_KEY", "fake-test-key-never-called")
    monkeypatch.setenv("AI_ALLOW_EXTERNAL_DATA", "true")
    get_settings.cache_clear()

    mock_client = SimpleNamespace(
        models=SimpleNamespace(
            generate_content=lambda **_kwargs: (_ for _ in ()).throw(RuntimeError("429 RESOURCE_EXHAUSTED quota exceeded"))
        )
    )
    with patch.object(gemini_service, "_get_client", return_value=mock_client):
        import asyncio

        with pytest.raises(QuotaExhaustedError) as exc_info:
            asyncio.run(
                gemini_service.generate_text(
                    prompt="Explain Deadlock",
                    system_instruction="Be concise",
                    is_synthetic_demo=True,
                )
            )
        assert exc_info.value.message == "Upasthiti AI has temporarily reached its usage limit. Please try again later."

    monkeypatch.setenv("GEMINI_API_KEY", "")
    monkeypatch.setenv("AI_ALLOW_EXTERNAL_DATA", "false")
    get_settings.cache_clear()


def test_rag_ingestion_hybrid_search_citations_deletion_and_isolation(tmp_path):
    store = PersistentVectorStore(index_dir=tmp_path / "vec")
    retriever = HybridRetriever(store=store)
    pipeline = RagPipeline(store=store, retriever=retriever)

    owner = VerifiedActor(user_id="student-alpha", role="student", department="CSE", is_synthetic_demo=True)
    other = VerifiedActor(user_id="student-beta", role="student", department="CSE", is_synthetic_demo=True)

    # Unsupported file extension rejection
    from app.core.exceptions import AIServiceError

    with pytest.raises(AIServiceError):
        ingest_document_bytes(filename="malware.exe", payload=b"MZ...", actor=owner, store=store)

    os_doc = (
        b"Page 1\n"
        b"Operating Systems Deadlock: A deadlock happens when processes hold resources and wait forever.\n"
        b"Coffman conditions: Mutual Exclusion, Hold and Wait, No Preemption, Circular Wait.\n"
        b"Page 2\n"
        b"Banker Algorithm checks for safe sequence before allocating resources to avoid deadlock."
    )
    meta, dup = ingest_document_bytes(
        filename="os_deadlock_notes.md",
        payload=os_doc,
        actor=owner,
        subject="Operating Systems",
        is_sensitive=True,
        store=store,
    )
    assert dup is False
    assert meta["page_count"] == 2
    assert meta["chunk_count"] >= 2

    # Duplicate hash detection
    meta2, dup2 = ingest_document_bytes(
        filename="os_deadlock_notes.md",
        payload=os_doc,
        actor=owner,
        subject="Operating Systems",
        store=store,
    )
    assert dup2 is True
    assert meta2["document_id"] == meta["document_id"]

    # Owner semantic / hybrid retrieval & citation page accuracy
    import asyncio

    rag_res = asyncio.run(
        pipeline.answer_question(
            query="What are the four Coffman conditions for Deadlock?",
            actor=owner,
            document_ids=[meta["document_id"]],
            mode="hybrid",
        )
    )
    assert rag_res.insufficient_evidence is False
    assert len(rag_res.citations) >= 1
    assert rag_res.citations[0].filename == "os_deadlock_notes.md"
    assert rag_res.citations[0].page == 1

    # Unanswerable question abstention
    unans = asyncio.run(
        pipeline.answer_question(
            query="Who won the 1998 FIFA World Cup Golden Boot?",
            actor=owner,
            document_ids=[meta["document_id"]],
            mode="hybrid",
        )
    )
    assert unans.insufficient_evidence is True
    assert unans.answer_markdown == INSUFFICIENT_INFO_RESPONSE

    # Access isolation: beta student must NOT see alpha's personal document
    beta_hits, _ = retriever.retrieve(query="Coffman deadlock", actor=other, mode="hybrid", top_k=5)
    assert all(h.chunk["document_id"] != meta["document_id"] for h in beta_hits)

    # Non-owner deletion blocked; owner deletion purges chunks & FAISS index
    with pytest.raises(PermissionError):
        store.delete_document(meta["document_id"], other)
    assert store.delete_document(meta["document_id"], owner) is True
    after_hits, _ = retriever.retrieve(query="Coffman deadlock", actor=owner, mode="hybrid", top_k=5)
    assert all(h.chunk["document_id"] != meta["document_id"] for h in after_hits)


def test_multilingual_detection_english_hindi_hinglish():
    assert detect_language("Explain DBMS normalization briefly", "auto") == "english"
    assert detect_language("Deadlock kya hota hai simple language mein samjhao", "auto") == "hinglish"
    assert detect_language("ऑपरेटिंग सिस्टम में डेडलॉक क्या होता है?", "auto") == "hindi"
    assert detect_language("anything", "hinglish") == "hinglish"


def test_deterministic_attendance_math_zero_records_and_simulations():
    # Standard formulas
    assert calculate_missable_lectures(30, 34, 75.0) == 6
    assert calculate_required_consecutive(18, 30, 75.0) == 18

    # Division-by-zero & empty session safety
    empty_sim = simulate_attendance(attended=0, total=0, required_pct=75.0)
    assert empty_sim["current_percentage"] is None
    assert empty_sim["missable_classes"] == 0

    # Miss next 3 classes simulation
    sim = simulate_attendance(attended=24, total=30, required_pct=75.0, miss_next_n=3)
    assert sim["current_percentage"] == 80.0
    assert sim["projected_total"] == 33
    assert sim["projected_attended"] == 24
    assert sim["projected_percentage"] == 72.73
    assert sim["meets_required_after_simulation"] is False

    # Subject-wise attendance & zero live records state
    actor = VerifiedActor(user_id="live-stu-empty", role="student", is_synthetic_demo=False)
    live_empty = get_attendance_summary(actor, AcademicContextPayload(use_synthetic_demo=False))
    assert live_empty["has_records"] is False
    assert live_empty["overall_percentage"] is None


def test_synthetic_dataset_timetable_assignments_and_faculty_rbac(tmp_path):
    syn_dir = tmp_path / "syn"
    summary = generate_synthetic_dataset(seed=2026, reference_date_str="2026-10-15", output_dir=syn_dir)
    assert summary["counts"]["departments"] == 5
    assert summary["counts"]["students"] == 500
    assert summary["counts"]["faculty"] == 30
    assert summary["counts"]["sections"] == 15

    ds = json.loads((syn_dir / "dataset.json").read_text(encoding="utf-8"))
    # Ensure zero attendance created strictly after reference_date
    for rec in ds["attendance_records"]:
        assert rec["date"] <= "2026-10-15"

    # Timetable & pending assignments from synthetic demo context
    stu_actor = VerifiedActor(user_id="syn-u1", role="student", department="Computer Science & Engineering")
    ctx = AcademicContextPayload(use_synthetic_demo=True)
    tt = get_today_timetable(stu_actor, ctx)
    assert tt["data_mode"] == "synthetic_demo"

    assigns = get_pending_assignments(stu_actor, ctx)
    assert assigns["data_mode"] == "synthetic_demo"

    # Faculty analytics strict RBAC
    from app.core.exceptions import AIServiceError

    with pytest.raises(AIServiceError):
        get_authorized_class_analytics(stu_actor, ctx)

    fac_actor = VerifiedActor(user_id="fac-1", role="teacher", department="Computer Science & Engineering")
    fac_res = get_authorized_class_analytics(fac_actor, ctx)
    assert fac_res["total_classes"] >= 1


def test_quiz_generation_scoring_study_plan_and_chat_persistence(tmp_path, monkeypatch):
    # Test Study Plan non-overlapping with busy class slots
    plan_req = StudyPlanRequest(
        actor=VerifiedActor(user_id="stu-plan", role="student"),
        subjects=["Operating Systems", "DBMS"],
        daily_study_hours=3.0,
        preferred_slot="evening",
        plan_horizon="daily",
        confidence_levels={"Operating Systems": "low", "DBMS": "high"},
        weak_topics=["Deadlock"],
        timetable_classes=[{"day": "Thursday", "startTime": "17:30", "endTime": "18:30", "subject": "Evening Lab"}],
    )
    plan = build_study_plan(plan_req, reference_date_str="2026-10-15")
    assert plan["days_count"] == 1
    for task in plan["tasks"]:
        # Verify study block never overlaps 17:30-18:30 on Thursday
        assert not (task["start_time"] < "18:30" and "17:30" < task["end_time"])

    # Test Quiz generation fallback & objective scoring (with mocked LLM inside test)
    mock_quiz_json = {
        "questions": [
            {
                "question": "Which condition is mandatory for Deadlock?",
                "options": ["Circular Wait", "Paging", "Swapping", "Interrupt"],
                "correct_answer": "Circular Wait",
                "explanation": "Coffman lists Circular Wait as one of four deadlock conditions.",
                "topic": "Deadlock",
            },
            {
                "question": "Which CPU scheduling algorithm uses a time quantum?",
                "options": ["Round Robin", "FCFS", "SJF", "FIFO"],
                "correct_answer": "Round Robin",
                "explanation": "Round Robin rotates processes every time quantum.",
                "topic": "Scheduling",
            },
        ]
    }
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    monkeypatch.setenv("AI_ALLOW_EXTERNAL_DATA", "true")
    get_settings.cache_clear()

    with patch.object(
        gemini_service,
        "generate_json",
        new=AsyncMock(return_value=(mock_quiz_json, {"input_tokens": 10, "output_tokens": 20, "total_tokens": 30})),
    ):
        import asyncio

        q_req = QuizGenerateRequest(
            actor=VerifiedActor(user_id="stu-quiz", role="student", is_synthetic_demo=True),
            subject="Operating Systems",
            topic="   ",
            timed_minutes="",
            difficulty="Beginner",
            question_count=5,
            question_type="multiple_choice",
        )
        assert q_req.topic is None
        assert q_req.timed_minutes is None
        client_quiz = asyncio.run(generate_quiz(q_req))
        assert len(client_quiz["questions"]) >= 2
        # Client quiz must hide correct answers before submission
        assert all("correct_answer" not in q for q in client_quiz["questions"])
        assert all("**Institution**" not in q["question"] and "Apex Institute of Technology" not in q["question"] for q in client_quiz["questions"])

        q0 = client_quiz["questions"][0]["question_id"]
        attempt = score_quiz_submission(
            QuizSubmissionRequest(
                actor=VerifiedActor(user_id="stu-quiz", role="student"),
                quiz_id=client_quiz["quiz_id"],
                answers={q0: "Circular Wait"},
            )
        )
        assert attempt["objective_correct"] >= 1
        assert attempt["score_pct"] is not None

        # Duplicate identical submission within 15s returns same attempt_id without duplicating history
        dup_attempt = score_quiz_submission(
            QuizSubmissionRequest(
                actor=VerifiedActor(user_id="stu-quiz", role="student"),
                quiz_id=client_quiz["quiz_id"],
                answers={q0: "Circular Wait"},
            )
        )
        assert dup_attempt["attempt_id"] == attempt["attempt_id"]

    # Also verify local grounded True/False quiz when Gemini key is absent
    monkeypatch.setenv("GEMINI_API_KEY", "")
    monkeypatch.setenv("AI_ALLOW_EXTERNAL_DATA", "false")
    get_settings.cache_clear()
    import asyncio as _asyncio
    tf_req = QuizGenerateRequest(
        actor=VerifiedActor(user_id="stu-quiz", role="student", is_synthetic_demo=True),
        subject="Database Management Systems",
        topic="",
        timed_minutes=None,
        difficulty="Intermediate",
        question_count=5,
        question_type="true_false",
    )
    tf_quiz = _asyncio.run(generate_quiz(tf_req))
    assert len(tf_quiz["questions"]) == 5
    assert all(q["options"] == ["True", "False"] for q in tf_quiz["questions"])

    # Conversation persistence & strict user isolation
    cstore = ConversationStore(state_dir=tmp_path / "conv")
    c = cstore.get_or_create_conversation("alice", None, "Attendance help")
    assert cstore.get_conversation("alice", c["conversation_id"]) is not None
    assert cstore.get_conversation("bob", c["conversation_id"]) is None


def test_fast_greeting_math_and_rag_gating(monkeypatch):
    import asyncio
    from app.schemas.chat import ChatRequest, AcademicContextPayload
    from app.services.academic_service import classify_academic_intent
    from app.services.chat_service import handle_chat
    from app.rag.pipeline import rag_pipeline

    # Greetings, thanks, farewells, and compound greeting+attendance routing
    assert classify_academic_intent("Hi").intent == "GREETING"
    assert classify_academic_intent("Namaste").intent == "GREETING"
    assert classify_academic_intent("Thank you").intent == "THANKS"
    assert classify_academic_intent("Bye").intent == "FAREWELL"
    assert classify_academic_intent("Hi, what is my attendance?").intent == "ATTENDANCE_SUMMARY"

    # Math parsing (English, Hinglish, percentages, sqrt, division by zero, academic safety)
    m1 = classify_academic_intent("What is 2*2?")
    assert m1.intent == "BASIC_MATH" and m1.parameters.get("result") == "4"
    m2 = classify_academic_intent("Calculate 20 percent of 500")
    assert m2.intent == "BASIC_MATH" and m2.parameters.get("result") == "100"
    m3 = classify_academic_intent("100 ka 15 percent kitna hai?")
    assert m3.intent == "BASIC_MATH" and m3.parameters.get("result") == "15"
    m4 = classify_academic_intent("Calculate (10+5)*3")
    assert m4.intent == "BASIC_MATH" and m4.parameters.get("result") == "45"
    m5 = classify_academic_intent("Square root of 144")
    assert m5.intent == "BASIC_MATH" and m5.parameters.get("result") == "12"
    m_div0 = classify_academic_intent("What is 10 / 0?")
    assert m_div0.intent == "BASIC_MATH" and "zero" in str(m_div0.parameters.get("error", "")).lower()
    # Academic percentages must NOT be trapped as standalone math
    assert classify_academic_intent("If I miss tomorrow's classes, which subjects fall below 75 percent?").intent == "ATTENDANCE_SIMULATION"

    # Zero RAG & zero Gemini invocations for greetings and arithmetic
    called = {"rag": 0, "gemini": 0}
    monkeypatch.setattr(rag_pipeline, "answer_question", AsyncMock(side_effect=lambda *a, **kw: called.__setitem__("rag", called["rag"] + 1)))
    monkeypatch.setattr(gemini_service, "generate_text", AsyncMock(side_effect=lambda *a, **kw: called.__setitem__("gemini", called["gemini"] + 1)))

    actor = VerifiedActor(user_id="stu-fast", first_name="Aarav", role="student", is_synthetic_demo=False)
    for prompt, expected_sub in [("Hi", "Hello Aarav"), ("What is 25 + 75?", "100"), ("Calculate 15% of 1000.", "150")]:
        res = asyncio.run(handle_chat(ChatRequest(actor=actor, message=prompt, academic_context=AcademicContextPayload(use_synthetic_demo=False))))
        assert expected_sub in res.answer_markdown
    assert called["rag"] == 0
    assert called["gemini"] == 0
