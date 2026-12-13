import math
import re


def estimate_tokens(text: str) -> int:
    """Fast deterministic approximation (~4 chars / ~0.75 words per token) without external network downloads."""
    if not text:
        return 0
    word_count = len(re.findall(r"\S+", text))
    char_est = len(text) / 4.0
    return max(1, int(math.ceil(max(word_count * 1.3, char_est))))


def truncate_to_token_budget(text: str, max_tokens: int) -> str:
    if max_tokens <= 0 or not text:
        return ""
    if estimate_tokens(text) <= max_tokens:
        return text
    max_chars = max_tokens * 4
    return text[:max_chars].rstrip() + "..."
