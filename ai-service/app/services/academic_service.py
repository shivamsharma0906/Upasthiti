from __future__ import annotations

import re
from typing import Any, Optional

from app.schemas.academic import IntentResult
from app.utils.math_engine import try_parse_and_evaluate_math

MUTATION_BLOCK_PATTERNS = [
    re.compile(r"\b(mark|update|change|approve|reject|modify|delete|edit)\b.*\b(attendance|leave|grade|marks|timetable|user)\b", re.IGNORECASE),
    re.compile(r"\b(drop\s+table|select\s+\*|insert\s+into|delete\s+from|sql)\b", re.IGNORECASE),
]

_GREETING_ONLY_RE = re.compile(
    r"^(?:hi+|hello+|hey+|hii+|namaste|good\s*(?:morning|afternoon|evening)|kaise\s*ho|kya\s*haal(?:\s*hai)?)(?:\s+(?:upasthiti|ai|sir|ma'?am|there|bot))?[!.,?\s]*$",
    re.IGNORECASE,
)
_THANKS_ONLY_RE = re.compile(
    r"^(?:thanks?(?:\s+you)?|thank\s*you(?:\s+so\s+much)?|shukriya|dhanyawad|thx|ty)[!.,?\s]*$",
    re.IGNORECASE,
)
_FAREWELL_ONLY_RE = re.compile(
    r"^(?:bye+|goodbye|see\s+you(?:\s+soon)?|good\s*night|alvida|take\s*care)[!.,?\s]*$",
    re.IGNORECASE,
)


def classify_academic_intent(query: str, *, has_selected_documents: bool = False) -> IntentResult:
    """
    Fast, deterministic intent router across English, Hindi, and Hinglish queries.
    Handles pure greetings, math, date/time, and academic queries without false positives.
    """
    q = query.strip()
    ql = q.lower()

    # Pure greetings, thanks, farewells (only if short & non-compound)
    if _GREETING_ONLY_RE.match(ql):
        return IntentResult(intent="GREETING", confidence=0.99)
    if _THANKS_ONLY_RE.match(ql):
        return IntentResult(intent="THANKS", confidence=0.99)
    if _FAREWELL_ONLY_RE.match(ql):
        return IntentResult(intent="FAREWELL", confidence=0.99)

    # Pure date / time queries (when not asking about timetable/classes/exams)
    if (
        not any(w in ql for w in ("class", "lecture", "timetable", "exam", "attendance", "assignment", "schedule"))
        and re.search(r"\b(today'?s\s+date|current\s+date|what\s+date|what\s+time|time\s+is\s+it|aaj\s+ki\s+date|date\s+kya|time\s+kya)\b", ql)
    ):
        return IntentResult(intent="DATE_TIME", confidence=0.96)

    # Deterministic safe local math evaluation (guarded against attendance/academic terms inside math_engine)
    is_math, math_res, math_err = try_parse_and_evaluate_math(q)
    if is_math and (math_res is not None or math_err is not None):
        return IntentResult(
            intent="BASIC_MATH",
            confidence=0.98,
            parameters={
                "expression": math_res.expression if math_res else q,
                "result": math_res.formatted_value if math_res else None,
                "explanation": math_res.explanation if math_res else None,
                "error": math_err,
            },
        )

    # Block unauthorized write/mutation/SQL commands cleanly
    for pat in MUTATION_BLOCK_PATTERNS:
        if pat.search(ql):
            return IntentResult(intent="UNSUPPORTED_QUERY", confidence=0.98)

    # Strip leading greeting words cleanly so "Hi, what is my attendance?" hits attendance logic cleanly
    ql_norm = re.sub(r"^(?:hi+|hello+|hey+|namaste)[,!\s]+", "", ql).strip()
    if ql_norm:
        ql = ql_norm

    # Attendance simulations / what-if math
    if any(
        kw in ql
        for kw in (
            "if i miss",
            "miss tomorrow",
            "take leave tomorrow",
            "skip tomorrow",
            "can i miss",
            "how many classes can i miss",
            "classes can i skip",
            "must i attend",
            "need to attend",
            "reach ",
            "fall below",
            "after attending",
            "miss the next",
            "kitni chutti",
            "kitne class",
            "bunk",
        )
    ):
        target_match = re.search(r"(\d{2,3})\s*(?:%|percent)", ql)
        miss_match = re.search(r"miss\s+(?:the\s+next\s+)?(\d+)", ql)
        attend_match = re.search(r"attend(?:ing)?\s+(?:the\s+next\s+)?(\d+)", ql)
        miss_tomorrow = ("tomorrow" in ql or "kal" in ql) and any(w in ql for w in ("miss", "leave", "skip", "chutti"))
        return IntentResult(
            intent="ATTENDANCE_SIMULATION",
            confidence=0.96,
            parameters={
                "target_pct": float(target_match.group(1)) if target_match else 75.0,
                "miss_next_n": int(miss_match.group(1)) if miss_match else 0,
                "attend_next_n": int(attend_match.group(1)) if attend_match else 0,
                "miss_tomorrow": 1 if miss_tomorrow else 0,
            },
        )

    # Quiz / Viva generation
    if any(kw in ql for kw in ("quiz", "mcq", "mcqs", "practice questions", "important questions", "viva question", "test me")):
        count_match = re.search(r"\b(5|10|15|20)\b", ql)
        q_count = int(count_match.group(1)) if count_match else 5
        return IntentResult(intent="QUIZ_GENERATION", confidence=0.95, parameters={"question_count": q_count})

    # Study plan / Revision schedule
    if any(kw in ql for kw in ("study plan", "revision plan", "schedule my study", "prepare for exam", "revise first", "study schedule", "padhai plan")):
        return IntentResult(intent="STUDY_PLAN", confidence=0.94)

    # Faculty classroom analytics / lesson prep
    if any(kw in ql for kw in ("assigned class", "class attendance summary", "classroom report", "faculty analytics", "my section attendance", "lesson outline", "assignment draft")):
        return IntentResult(intent="FACULTY_ANALYTICS", confidence=0.93)

    # Subject-wise attendance / lowest / below threshold
    if any(kw in ql for kw in ("lowest attendance", "below 75", "below minimum", "subject-wise attendance", "subject attendance", "attendance in ")):
        return IntentResult(intent="SUBJECT_ATTENDANCE", confidence=0.94)

    # General attendance summary / trend
    if any(kw in ql for kw in ("my attendance", "attendance trend", "current attendance", "overall attendance", "attendance status", "meri attendance", "attendance batao")):
        return IntentResult(intent="ATTENDANCE_SUMMARY", confidence=0.95)

    # Next / upcoming class
    if any(kw in ql for kw in ("next class", "upcoming class", "upcoming lecture", "agla class", "next lecture")):
        return IntentResult(intent="UPCOMING_CLASS", confidence=0.95)

    # Timetable queries (today, tomorrow, weekly, lab)
    if any(kw in ql for kw in ("timetable", "routine", "classes today", "classes tomorrow", "schedule", "laboratory tomorrow", "lab tomorrow", "kaunsi classes", "kal meri")):
        for_tomorrow = ("tomorrow" in ql) or ("kal " in ql) or (ql.startswith("kal"))
        is_weekly = "week" in ql or "weekly" in ql or "summary of my academic week" in ql
        return IntentResult(
            intent="TIMETABLE_QUERY",
            confidence=0.94,
            parameters={"for_tomorrow": 1 if for_tomorrow else 0, "weekly": 1 if is_weekly else 0},
        )

    # Assignments & deadlines
    if any(kw in ql for kw in ("assignment", "homework", "deadline", "due this week", "pending work", "coursework", "submission")):
        return IntentResult(intent="ASSIGNMENT_QUERY", confidence=0.94)

    # Exams
    if any(kw in ql for kw in ("exam", "mid-sem", "midsem", "end-sem", "datesheet", "examination")):
        return IntentResult(intent="EXAM_QUERY", confidence=0.94)

    # Document summary
    if any(
        kw in ql
        for kw in (
            "summarize note",
            "summarize document",
            "summarize the pdf",
            "summary of my document",
            "summarize material",
            "summarize selected",
        )
    ) or re.search(r"\bsummariz(?:e|ing)\b.*\b(note|notes|document|pdf|material|syllabus|unit)\b", ql):
        return IntentResult(intent="DOCUMENT_SUMMARY", confidence=0.94)

    # Explicit or contextual document question
    if has_selected_documents or any(
        kw in ql
        for kw in (
            "from my notes",
            "in the document",
            "uploaded pdf",
            "according to the notes",
            "study material",
            "fcfs",
            "sstf",
            "round robin",
            "deadlock",
            "normalization",
            "acid property",
            "acid properties",
            "bcnf",
            "inheritance",
            "polymorphism",
            "backpropagation",
            "gradient descent",
            "convolutional neural",
            "cnn",
            "dijkstra",
            "coffman",
            "dynamic programming",
        )
    ):
        return IntentResult(intent="DOCUMENT_QUESTION", confidence=0.90)

    # Academic explanation (general CS/study concept)
    if any(kw in ql for kw in ("explain", "what is", "define", "difference between", "how does", "samjhao", "kya hota hai", "numerical", "algorithm", "compare ")):
        return IntentResult(intent="ACADEMIC_EXPLANATION", confidence=0.86)

    if any(kw in ql for kw in ("who are you", "what can you do", "your capabilities", "help")):
        return IntentResult(intent="GENERAL_CONVERSATION", confidence=0.92)

    return IntentResult(intent="ACADEMIC_EXPLANATION" if len(ql.split()) > 3 else "GENERAL_CONVERSATION", confidence=0.7)


def extract_subject_hint(query: str) -> Optional[str]:
    known = [
        "Operating Systems",
        "Database Management Systems",
        "DBMS",
        "Object-Oriented Programming",
        "OOP",
        "Computer Networks",
        "Machine Learning",
        "Artificial Intelligence",
        "Data Structures",
        "DSA",
        "Cloud Computing",
        "Algorithms",
    ]
    ql = query.lower()
    for name in known:
        if name.lower() in ql:
            return name
    return None
