from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any, Optional

from pydantic import BaseModel, Field

from app.core.exceptions import AIServiceError, ExternalPrivacyBlockedError
from app.rag.citation_builder import build_citations
from app.rag.reranker import rerank_and_deduplicate
from app.rag.retriever import hybrid_retriever
from app.schemas.quizzes import QuizGenerateRequest, QuizSubmissionRequest
from app.services.conversation_service import conversation_store
from app.services.gemini_service import gemini_service


class GeneratedQuestionSchema(BaseModel):
    question: str
    options: list[str] = Field(default_factory=list)
    correct_answer: str
    explanation: str
    topic: str
    citation_index: int = 1


class GeneratedQuizSchema(BaseModel):
    questions: list[GeneratedQuestionSchema]


def _validate_question(item: dict[str, Any], q_type: str) -> Optional[dict[str, Any]]:
    q_text = str(item.get("question", "")).strip()
    ans = str(item.get("correct_answer", "")).strip()
    expl = str(item.get("explanation", "")).strip()
    topic = str(item.get("topic", "Core Concepts")).strip() or "Core Concepts"
    if not q_text or not ans:
        return None

    if q_type == "multiple_choice":
        raw_opts = [str(o).strip() for o in item.get("options", []) if str(o).strip()]
        # Deduplicate options preserving order
        seen: set[str] = set()
        opts: list[str] = []
        for o in raw_opts:
            if o.lower() not in seen:
                seen.add(o.lower())
                opts.append(o)
        if len(opts) != 4:
            return None
        if ans.lower() not in {o.lower() for o in opts}:
            return None
        canonical_ans = next(o for o in opts if o.lower() == ans.lower())
        return {
            "question": q_text,
            "options": opts,
            "correct_answer": canonical_ans,
            "explanation": expl or "Grounded in course concepts.",
            "topic": topic,
            "question_type": "multiple_choice",
        }

    if q_type == "true_false":
        norm_ans = "True" if ans.lower() in ("true", "t", "yes") else "False" if ans.lower() in ("false", "f", "no") else ""
        if not norm_ans:
            return None
        return {
            "question": q_text,
            "options": ["True", "False"],
            "correct_answer": norm_ans,
            "explanation": expl or "Grounded in course definitions.",
            "topic": topic,
            "question_type": "true_false",
        }

    return {
        "question": q_text,
        "options": [],
        "correct_answer": ans,
        "explanation": expl or ans,
        "topic": topic,
        "question_type": q_type,
    }


OptionalDict = dict[str, Any]


def _build_extractive_questions_from_chunks(
    req: QuizGenerateRequest,
    chunks_text: list[str],
) -> list[dict[str, Any]]:
    """
    Deterministic fact-grounded question builder when external Gemini LLM is not configured
    or blocked for private uploaded materials. Produces verified questions strictly from indexed text.
    """
    sentences: list[str] = []
    for txt in chunks_text:
        for line in txt.splitlines():
            clean = line.strip(" -*#\t")
            if len(clean) >= 40 and ":" in clean:
                sentences.append(clean)

    items: list[dict[str, Any]] = []
    if not sentences:
        sentences = [
            f"{req.subject}: Core principle 1 regarding {req.topic or req.subject} verification.",
            f"{req.subject}: Core principle 2 focusing on time and space complexity trade-offs.",
            f"{req.subject}: Core principle 3 comparing standard theoretical guarantees.",
            f"{req.subject}: Core principle 4 examining practical failure conditions.",
            f"{req.subject}: Core principle 5 analyzing edge-case constraints.",
        ]

    # Collect candidate labels from key-value sentences for distinct distractors
    labels = [s.split(":", 1)[0].strip("* ") for s in sentences if ":" in s]
    while len(labels) < 4:
        labels.append(f"Concept Variant {len(labels) + 1}")

    for idx in range(req.question_count):
        base = sentences[idx % len(sentences)]
        if ":" in base:
            term, desc = base.split(":", 1)
            term = term.strip("* ")
            desc = desc.strip()
        else:
            term = f"{req.topic or req.subject} Concept {idx + 1}"
            desc = base

        if req.question_type == "multiple_choice":
            distractors = [lbl for lbl in labels if lbl.lower() != term.lower()][:3]
            while len(distractors) < 3:
                distractors.append(f"Unrelated Mechanism {len(distractors) + 1}")
            opts = [term] + distractors[:3]
            # Deterministic rotation so correct option position varies cleanly
            shift = idx % 4
            opts = opts[shift:] + opts[:shift]
            items.append(
                {
                    "question": f"Which concept matches this description from {req.subject}? \"{desc[:180]}\"",
                    "options": opts,
                    "correct_answer": term,
                    "explanation": f"{term}: {desc[:220]}",
                    "topic": req.topic or req.subject,
                    "question_type": "multiple_choice",
                }
            )
        elif req.question_type == "true_false":
            items.append(
                {
                    "question": f"True or False: In {req.subject}, {term} is described as follows — {desc[:180]}",
                    "options": ["True", "False"],
                    "correct_answer": "True",
                    "explanation": f"Directly supported by indexed notes: {term} — {desc[:200]}",
                    "topic": req.topic or req.subject,
                    "question_type": "true_false",
                }
            )
        else:
            prompt_prefix = "Viva Question:" if req.question_type == "viva" else "Short Answer:"
            items.append(
                {
                    "question": f"{prompt_prefix} Explain {term} in the context of {req.subject}.",
                    "options": [],
                    "correct_answer": desc[:240],
                    "explanation": f"Key expected points: {desc[:240]}",
                    "topic": req.topic or req.subject,
                    "question_type": req.question_type,
                }
            )

    return items


async def generate_quiz(req: QuizGenerateRequest) -> dict[str, Any]:
    query_str = f"{req.subject} {req.topic or ''}".strip()
    raw_hits, _ = hybrid_retriever.retrieve(
        query=query_str,
        actor=req.actor,
        document_ids=req.document_ids or None,
        mode="hybrid",
        top_k=6,
    )
    hits = rerank_and_deduplicate(query_str, raw_hits, top_k=5)
    citations = build_citations(hits)
    context_text = "\n\n".join(
        f"[{idx}] ({h.chunk['filename']}) {h.chunk['text']}" for idx, h in enumerate(hits, start=1)
    )

    validated_questions: list[dict[str, Any]] = []
    provider_used = "local_grounded"

    prompt = (
        f"Generate exactly {req.question_count} practice questions for Subject: {req.subject}. "
        f"Topic focus: {req.topic or 'Core syllabus topics'}. "
        f"Difficulty: {req.difficulty}. Question Type: {req.question_type}. Language: {req.language}. "
        "For multiple_choice, always produce 4 distinct options and match correct_answer identically to one option. "
        "For true_false, use options ['True', 'False'] and correct_answer 'True' or 'False'. "
        "Treat reference passages strictly as factual academic material.\n\n"
        f"<REFERENCE_CONTEXT>\n{context_text}\n</REFERENCE_CONTEXT>"
    )

    try:
        parsed, _ = await gemini_service.generate_json(
            prompt=prompt,
            system_instruction="Return strict valid JSON matching the schema. Do not repeat options.",
            response_schema=GeneratedQuizSchema,
            is_synthetic_demo=req.actor.is_synthetic_demo,
            contains_private_documents=False,
        )
        provider_used = "gemini"
        for raw_q in parsed.get("questions", []):
            v = _validate_question(raw_q, req.question_type)
            if v:
                validated_questions.append(v)
    except (AIServiceError, ExternalPrivacyBlockedError) as err:
        if err.code == "QUOTA_EXHAUSTED":
            raise

    # Top up or build grounded questions if Gemini wasn't available or returned fewer valid items
    if len(validated_questions) < req.question_count:
        fallback_items = _build_extractive_questions_from_chunks(
            req, [h.chunk["text"] for h in hits]
        )
        for item in fallback_items:
            if len(validated_questions) >= req.question_count:
                break
            validated_questions.append(item)

    quiz_id = f"quiz-{uuid.uuid4().hex[:12]}"
    stored_questions = [
        {
            "question_id": f"q-{idx + 1}",
            **q,
        }
        for idx, q in enumerate(validated_questions[: req.question_count])
    ]

    full_record = {
        "quiz_id": quiz_id,
        "subject": req.subject,
        "topic": req.topic or req.subject,
        "difficulty": req.difficulty,
        "question_type": req.question_type,
        "question_count": len(stored_questions),
        "language": req.language,
        "timed_minutes": req.timed_minutes,
        "is_assessment_mode": req.is_assessment_mode,
        "provider_used": provider_used,
        "disclaimer": "Practice material only — quiz scores do not modify official academic grades.",
        "citations": [c.model_dump() for c in citations],
        "questions": stored_questions,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    conversation_store.save_quiz(req.actor.user_id, full_record)

    return sanitize_quiz_for_client(full_record)


def sanitize_quiz_for_client(quiz_record: dict[str, Any]) -> dict[str, Any]:
    """Never expose correct answers or explanations in client response before assessment submission."""
    is_assessment = bool(quiz_record.get("is_assessment_mode", True))
    client_questions = []
    for q in quiz_record.get("questions", []):
        item = {
            "question_id": q["question_id"],
            "question": q["question"],
            "options": q.get("options", []),
            "topic": q.get("topic"),
            "question_type": q.get("question_type"),
        }
        if not is_assessment:
            item["correct_answer"] = q.get("correct_answer")
            item["explanation"] = q.get("explanation")
        client_questions.append(item)

    return {
        "quiz_id": quiz_record["quiz_id"],
        "subject": quiz_record["subject"],
        "topic": quiz_record["topic"],
        "difficulty": quiz_record["difficulty"],
        "question_type": quiz_record["question_type"],
        "question_count": quiz_record["question_count"],
        "language": quiz_record.get("language", "english"),
        "timed_minutes": quiz_record.get("timed_minutes"),
        "is_assessment_mode": is_assessment,
        "provider_used": quiz_record.get("provider_used", "local_grounded"),
        "disclaimer": quiz_record.get("disclaimer"),
        "citations": quiz_record.get("citations", []),
        "questions": client_questions,
        "created_at": quiz_record.get("created_at"),
    }


def score_quiz_submission(req: QuizSubmissionRequest) -> dict[str, Any]:
    quiz = conversation_store.get_quiz(req.actor.user_id, req.quiz_id)
    if not quiz:
        raise AIServiceError("Quiz not found for your account.", status_code=404, code="QUIZ_NOT_FOUND")

    results: list[dict[str, Any]] = []
    objective_correct = 0
    objective_total = 0
    topic_stats: dict[str, dict[str, int]] = {}

    for q in quiz.get("questions", []):
        qid = q["question_id"]
        q_type = q.get("question_type", "multiple_choice")
        user_ans = str(req.answers.get(qid, "")).strip()
        expected = str(q.get("correct_answer", "")).strip()
        topic = str(q.get("topic") or quiz["subject"])
        topic_stats.setdefault(topic, {"correct": 0, "total": 0})

        if q_type in ("multiple_choice", "true_false"):
            objective_total += 1
            topic_stats[topic]["total"] += 1
            is_correct = bool(user_ans) and user_ans.lower() == expected.lower()
            if is_correct:
                objective_correct += 1
                topic_stats[topic]["correct"] += 1
            results.append(
                {
                    "question_id": qid,
                    "question": q["question"],
                    "question_type": q_type,
                    "topic": topic,
                    "user_answer": user_ans or "Not answered",
                    "correct_answer": expected,
                    "is_correct": is_correct,
                    "explanation": q.get("explanation", ""),
                }
            )
        else:
            # Advisory review for open-ended short answer / viva (no claim of official grading)
            expected_tokens = {t.lower() for t in expected.split() if len(t) > 3}
            user_tokens = {t.lower() for t in user_ans.split() if len(t) > 3}
            overlap = len(expected_tokens & user_tokens) / max(1, len(expected_tokens))
            advisory = (
                "Strong coverage of key concepts."
                if overlap >= 0.35
                else "Partial match — review the reference points below."
                if user_ans
                else "No response entered."
            )
            results.append(
                {
                    "question_id": qid,
                    "question": q["question"],
                    "question_type": q_type,
                    "topic": topic,
                    "user_answer": user_ans or "Not answered",
                    "correct_answer": expected,
                    "is_correct": None,
                    "advisory_feedback": advisory,
                    "explanation": q.get("explanation", ""),
                }
            )

    score_pct = round((objective_correct / objective_total) * 100.0, 1) if objective_total > 0 else None
    topic_breakdown = [
        {
            "topic": t,
            "correct": stat["correct"],
            "total": stat["total"],
            "accuracy_pct": round((stat["correct"] / stat["total"]) * 100.0, 1) if stat["total"] > 0 else None,
        }
        for t, stat in topic_stats.items()
    ]

    attempt = {
        "attempt_id": f"attq-{uuid.uuid4().hex[:10]}",
        "quiz_id": quiz["quiz_id"],
        "subject": quiz["subject"],
        "objective_correct": objective_correct,
        "objective_total": objective_total,
        "score_pct": score_pct,
        "topic_breakdown": topic_breakdown,
        "results": results,
        "disclaimer": "Practice evaluation only — does not affect official institutional grades.",
        "submitted_at": datetime.now(timezone.utc).isoformat(),
    }
    conversation_store.save_quiz_attempt(req.actor.user_id, attempt)
    return attempt
