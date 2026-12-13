import re
from collections import Counter


def clean_extracted_text(text: str) -> str:
    """Normalize whitespace, fix soft hyphens, and trim noisy spacing while preserving paragraphs."""
    if not text:
        return ""
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = text.replace("\u00ad", "")  # soft hyphen
    text = re.sub(r"-\n([a-z])", r"\1", text)  # join line-broken words
    lines = [re.sub(r"[ \t]+", " ", line).strip() for line in text.split("\n")]
    cleaned = "\n".join(lines)
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
    return cleaned.strip()


def strip_repeated_headers_footers(pages: list[tuple[int | None, str]]) -> list[tuple[int | None, str]]:
    """Remove boilerplate single lines that appear identically on >=3 pages."""
    if len(pages) < 3:
        return pages

    first_lines: Counter[str] = Counter()
    last_lines: Counter[str] = Counter()
    for _, content in pages:
        lines = [ln.strip() for ln in content.splitlines() if ln.strip()]
        if lines:
            first_lines[lines[0]] += 1
            last_lines[lines[-1]] += 1

    repeated = {ln for ln, c in first_lines.items() if c >= 3 and len(ln) < 100} | {
        ln for ln, c in last_lines.items() if c >= 3 and len(ln) < 100
    }
    if not repeated:
        return pages

    cleaned_pages: list[tuple[int | None, str]] = []
    for page_num, content in pages:
        kept = [ln for ln in content.splitlines() if ln.strip() not in repeated]
        cleaned_pages.append((page_num, clean_extracted_text("\n".join(kept))))
    return cleaned_pages
