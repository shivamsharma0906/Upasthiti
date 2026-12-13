import re
from typing import Literal

SupportedLanguage = Literal["auto", "english", "hindi", "hinglish"]
DetectedLanguage = Literal["english", "hindi", "hinglish"]

DEVANAGARI_RE = re.compile(r"[\u0900-\u097F]")
HINGLISH_MARKERS = {
    "kya", "hai", "hain", "ko", "ka", "ki", "ke", "mein", "me", "mera", "meri", "mere",
    "aaj", "kal", "parso", "kaunsi", "kaunsa", "kitni", "kitna", "samjhao", "batao",
    "karo", "chahiye", "liye", "nahi", "nhi", "mujhe", "hum", "aap", "kaise", "kyu",
    "kyun", "kahan", "kab", "tak", "padhai", "chutti", "kam", "jyada", "zyada", "do",
}


def detect_language(text: str, preferred: SupportedLanguage = "auto") -> DetectedLanguage:
    if preferred != "auto":
        return preferred

    if DEVANAGARI_RE.search(text):
        return "hindi"

    tokens = re.findall(r"[a-zA-Z]+", text.lower())
    if not tokens:
        return "english"

    hinglish_hits = sum(1 for tok in tokens if tok in HINGLISH_MARKERS)
    if hinglish_hits >= 2 or (len(tokens) <= 8 and hinglish_hits >= 1):
        return "hinglish"
    return "english"


def build_language_instruction(lang: DetectedLanguage, response_style: str) -> str:
    style_map = {
        "simple": "Explain in clear, beginner-friendly language using short bullet points and intuition.",
        "detailed": "Provide an in-depth, well-structured university-level explanation with clear subheadings.",
        "exam": "Structure cleanly for university theory exams: formal definition, key mechanisms, edge cases, and quick bullet points.",
        "interview": "Focus on technical recruiter / engineering interview expectations, trade-offs, complexity, and practical examples.",
        "short_notes": "Return concise, scannable revision bullet notes ideal for quick pre-exam review.",
        "step_by_step": "Break down the solution or concept sequentially into numbered steps.",
        "viva": "Format with crisp oral-viva style definitions and common follow-up examiner questions.",
    }
    lang_map = {
        "english": "Respond in clear academic English.",
        "hindi": "Respond in natural Hindi (Devanagari script), while keeping core Computer Science technical terms (such as Deadlock, Semaphore, Normalization, Backpropagation, ACID, FCFS) in English or alongside Hindi so technical clarity is preserved.",
        "hinglish": "Respond in conversational Hinglish (Hindi words written cleanly in Roman script mixed with standard English CS technical terms like Deadlock, ACID, FCFS, Gradient Descent). Never strip technical keywords.",
    }
    return f"{lang_map.get(lang, lang_map['english'])} {style_map.get(response_style, style_map['simple'])}"
