from __future__ import annotations

import asyncio
import re
import uuid
from datetime import datetime, timezone
from typing import Any, Optional

from pydantic import BaseModel, Field

from app.core.exceptions import AIServiceError, ExternalPrivacyBlockedError
from app.rag.citation_builder import build_citations
from app.rag.reranker import rerank_and_deduplicate
from app.rag.retriever import hybrid_retriever
from app.rag.vector_store import vector_store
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


_METADATA_PREFIXES = {
    "institution",
    "department",
    "program",
    "semester",
    "subject",
    "faculty",
    "prepared by",
    "unit",
    "module",
    "course",
    "date",
    "reference",
    "prerequisites",
    "course code",
    "outcomes",
}


def _strip_md(text: str) -> str:
    cleaned = re.sub(r"\*\*(.*?)\*\*", r"\1", text)
    cleaned = cleaned.replace("`", "")
    cleaned = re.sub(r"\s+", " ", cleaned)
    return cleaned.strip(" -*#\t")


def _extract_fact_pairs(chunks_text: list[str]) -> list[tuple[str, str]]:
    pairs: list[tuple[str, str]] = []
    seen_terms: set[str] = set()
    for txt in chunks_text:
        for raw_line in txt.splitlines():
            clean = _strip_md(raw_line)
            if len(clean) < 28 or ":" not in clean:
                continue
            term_raw, desc_raw = clean.split(":", 1)
            term = _strip_md(term_raw)
            desc = _strip_md(desc_raw)
            if not term or len(term) < 2 or len(term) > 70 or len(desc) < 20:
                continue
            if term.lower() in _METADATA_PREFIXES or any(term.lower().startswith(m + " ") for m in _METADATA_PREFIXES):
                continue
            if term.lower() in seen_terms:
                continue
            seen_terms.add(term.lower())
            pairs.append((term, desc))
    return pairs


def _extract_factual_sentences(chunks_text: list[str]) -> list[str]:
    sentences: list[str] = []
    seen: set[str] = set()
    for txt in chunks_text:
        for raw_line in txt.splitlines():
            clean = _strip_md(raw_line)
            if len(clean) < 35 or ":" in clean[:35]:
                low = clean.lower()
                if any(low.startswith(m + ":") for m in _METADATA_PREFIXES):
                    continue
            for part in re.split(r"(?<=[.!?])\s+", clean):
                s = part.strip()
                if 40 <= len(s) <= 220 and s.lower() not in seen:
                    seen.add(s.lower())
                    sentences.append(s)
    return sentences


def _build_extractive_questions_from_chunks(
    req: QuizGenerateRequest,
    chunks_text: list[str],
) -> list[dict[str, Any]]:
    """
    Deterministic fact-grounded question builder when external Gemini LLM is not configured
    or blocked for private uploaded materials. Produces verified questions strictly from indexed text.
    """
    pairs = _extract_fact_pairs(chunks_text)
    extra_sentences = _extract_factual_sentences(chunks_text)
    items: list[dict[str, Any]] = []
    used_stems: set[str] = set()

    labels = [term for term, _ in pairs]
    fallback_pool = [
        f"{req.subject} Core Principle",
        "Deterministic Evaluation",
        "State Consistency Rule",
        "Memory Allocation Bound",
        "Protocol Synchronization",
        "Asymptotic Upper Bound",
    ]
    for fb in fallback_pool:
        if fb not in labels:
            labels.append(fb)

    focus_label = req.topic or req.subject
    pair_idx = 0
    sent_idx = 0

    for idx in range(req.question_count):
        if pair_idx < len(pairs):
            term, desc = pairs[pair_idx]
            pair_idx += 1
        elif sent_idx < len(extra_sentences):
            sent = extra_sentences[sent_idx]
            sent_idx += 1
            term = f"{focus_label} Concept {idx + 1}"
            desc = sent
        else:
            break

        diff_tag = f"[{req.difficulty}] " if req.difficulty != "Intermediate" else ""
        if req.question_type == "multiple_choice":
            distractors = [lbl for lbl in labels if lbl.lower() != term.lower()][:3]
            while len(distractors) < 3:
                distractors.append(f"Unrelated Mechanism {len(distractors) + 1}")
            opts = [term] + distractors[:3]
            shift = idx % 4
            opts = opts[shift:] + opts[:shift]
            stem = f"{diff_tag}In {req.subject}, which concept is defined as: \"{desc[:175]}\"?"
            if stem in used_stems:
                stem = f"{diff_tag}Question {idx + 1}: Which {req.subject} concept matches \"{desc[:165]}\"?"
            used_stems.add(stem)
            items.append(
                {
                    "question": stem,
                    "options": opts,
                    "correct_answer": term,
                    "explanation": f"{term}: {desc[:230]}",
                    "topic": focus_label,
                    "question_type": "multiple_choice",
                }
            )
        elif req.question_type == "true_false":
            is_true_stmt = idx % 2 == 0 or len(pairs) < 2
            displayed_term = term
            expected = "True"
            if not is_true_stmt:
                alt = next((lbl for lbl in labels if lbl.lower() != term.lower()), None)
                if alt:
                    displayed_term = alt
                    expected = "False"
            stem = f"{diff_tag}True or False ({req.subject}): {displayed_term} — {desc[:180]}"
            used_stems.add(stem)
            items.append(
                {
                    "question": stem,
                    "options": ["True", "False"],
                    "correct_answer": expected,
                    "explanation": f"Verified from indexed notes: {term} — {desc[:210]}",
                    "topic": focus_label,
                    "question_type": "true_false",
                }
            )
        else:
            prompt_prefix = "Viva Question" if req.question_type == "viva" else "Short Answer"
            stem = f"{diff_tag}{prompt_prefix}: Explain {term} in the context of {req.subject}."
            if stem in used_stems:
                stem = f"{diff_tag}{prompt_prefix} ({idx + 1}): Summarize {desc[:110]}"
            used_stems.add(stem)
            items.append(
                {
                    "question": stem,
                    "options": [],
                    "correct_answer": desc[:240],
                    "explanation": f"Key expected points ({term}): {desc[:230]}",
                    "topic": focus_label,
                    "question_type": req.question_type,
                }
            )

    return items


def _resolve_subject_doc_ids(req: QuizGenerateRequest) -> Optional[list[str]]:
    if req.document_ids:
        return req.document_ids
    subject_low = req.subject.strip().lower()
    if not subject_low:
        return None
    docs = vector_store.list_documents(req.actor)

    # First pass: exact/substring match against document subject
    strict: list[str] = [
        str(d["document_id"])
        for d in docs
        if subject_low in str(d.get("subject") or "").lower()
        or (str(d.get("subject") or "").strip().lower() in subject_low and bool(str(d.get("subject") or "").strip()))
    ]
    if strict:
        return strict

    # Second pass: meaningful domain tokens (excluding generic academic words like "systems", "management", "engineering")
    generic = {"systems", "system", "management", "engineering", "laboratory", "lab", "fundamentals", "introduction"}
    tokens = [t for t in re.split(r"[^a-z0-9]+", subject_low) if len(t) > 2 and t not in generic]
    matched = [
        str(d["document_id"])
        for d in docs
        if tokens and any(tok in str(d.get("subject") or "").lower() or tok in str(d.get("filename") or "").lower() for tok in tokens)
    ]
    return matched or None


def _retrieve_grounded_hits(req: QuizGenerateRequest):
    query_str = f"{req.subject} {req.topic or ''}".strip()
    scoped_doc_ids = _resolve_subject_doc_ids(req)
    fetch_k = max(10, req.question_count)
    raw_hits, _ = hybrid_retriever.retrieve(
        query=query_str,
        actor=req.actor,
        document_ids=scoped_doc_ids,
        mode="hybrid",
        top_k=fetch_k,
    )
    if not raw_hits and scoped_doc_ids:
        raw_hits, _ = hybrid_retriever.retrieve(
            query=query_str,
            actor=req.actor,
            document_ids=None,
            mode="hybrid",
            top_k=fetch_k,
        )
    return rerank_and_deduplicate(query_str, raw_hits, top_k=fetch_k)


async def generate_quiz(req: QuizGenerateRequest) -> dict[str, Any]:
    hits = await asyncio.to_thread(_retrieve_grounded_hits, req)
    if not hits:
        raise AIServiceError(
            f"No indexed educational material matched '{req.subject}'. Please upload notes or select a subject with materials.",
            status_code=404,
            code="NO_RELEVANT_DOCUMENTS",
        )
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

    # Idempotency guard against accidental rapid double-submissions
    normalized_req_answers = {str(k): str(v).strip() for k, v in (req.answers or {}).items()}
    recent_attempts = conversation_store.list_quiz_attempts(req.actor.user_id)
    now_dt = datetime.now(timezone.utc)
    for prev in recent_attempts:
        if prev.get("quiz_id") != quiz["quiz_id"]:
            continue
        prev_answers = {str(r.get("question_id")): str(r.get("user_answer", "")) for r in prev.get("results", []) if r.get("user_answer") != "Not answered"}
        try:
            prev_ts = datetime.fromisoformat(str(prev.get("submitted_at", "")).replace("Z", "+00:00"))
            age_s = (now_dt - prev_ts).total_seconds()
        except Exception:
            age_s = 9999
        if prev_answers == normalized_req_answers and age_s < 15:
            return prev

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
