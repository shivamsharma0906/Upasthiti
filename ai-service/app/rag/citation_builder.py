from __future__ import annotations

from app.rag.retriever import RetrievedChunk
from app.schemas.chat import CitationItem


def build_citations(hits: list[RetrievedChunk], max_excerpt_chars: int = 240) -> list[CitationItem]:
    """Construct verified document citations strictly from retrieved evidence (never fabricates pages)."""
    citations: list[CitationItem] = []
    for idx, item in enumerate(hits, start=1):
        ch = item.chunk
        text = ch.get("text", "").strip()
        excerpt = text[:max_excerpt_chars].rstrip()
        if len(text) > max_excerpt_chars:
            excerpt += "..."

        raw_page = ch.get("page")
        page = int(raw_page) if isinstance(raw_page, int) and raw_page > 0 else None

        citations.append(
            CitationItem(
                index=idx,
                document_id=str(ch["document_id"]),
                filename=str(ch["filename"]),
                subject=ch.get("subject"),
                page=page,
                chunk_id=str(ch["chunk_id"]),
                score=round(float(item.score), 4),
                excerpt=excerpt,
                source_type="document",
            )
        )
    return citations


def format_citation_footer(citations: list[CitationItem]) -> str:
    if not citations:
        return ""
    lines = ["", "**Sources:**"]
    for c in citations:
        label = c.filename
        if c.subject:
            label = f"{c.subject} — {c.filename}"
        page_part = f", Page {c.page}" if c.page is not None else ""
        lines.append(f"[{c.index}] {label}{page_part}")
    return "\n".join(lines)
