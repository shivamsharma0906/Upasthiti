from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Optional

from app.utils.token_counter import estimate_tokens

MAX_EMBEDDING_TOKENS = 240  # Safe ceiling within MiniLM-L12-v2 context limits


@dataclass
class ChunkItem:
    chunk_id: str
    document_id: str
    filename: str
    subject: Optional[str]
    page: Optional[int]
    text: str
    token_count: int


def _split_into_sentences(text: str) -> list[str]:
    parts = re.split(r"(?<=[.!?])\s+|\n{2,}", text)
    return [p.strip() for p in parts if p and p.strip()]


def chunk_pages(
    *,
    document_id: str,
    filename: str,
    subject: Optional[str],
    pages: list[tuple[int | None, str]],
    chunk_size: int = 800,
    chunk_overlap: int = 150,
) -> list[ChunkItem]:
    """
    Split extracted pages into overlapping semantic chunks while respecting
    both configurable character budgets and embedding token limits.
    """
    effective_char_cap = min(chunk_size, MAX_EMBEDDING_TOKENS * 4)
    overlap_cap = min(chunk_overlap, max(0, effective_char_cap // 3))

    chunks: list[ChunkItem] = []
    chunk_idx = 0

    for page_no, page_text in pages:
        sentences = _split_into_sentences(page_text)
        current = ""

        for sent in sentences:
            if len(sent) > effective_char_cap:
                # Split oversized sentence cleanly on word boundaries
                words = sent.split()
                buf = ""
                for w in words:
                    cand = f"{buf} {w}".strip()
                    if len(cand) > effective_char_cap and buf:
                        chunks.append(
                            ChunkItem(
                                chunk_id=f"{document_id}-chk-{chunk_idx}",
                                document_id=document_id,
                                filename=filename,
                                subject=subject,
                                page=page_no,
                                text=buf,
                                token_count=estimate_tokens(buf),
                            )
                        )
                        chunk_idx += 1
                        buf = f"{buf[-overlap_cap:]} {w}".strip() if overlap_cap > 0 else w
                    else:
                        buf = cand
                if buf:
                    if current and len(current) + len(buf) + 1 <= effective_char_cap:
                        current = f"{current} {buf}".strip()
                    else:
                        if current:
                            chunks.append(
                                ChunkItem(
                                    chunk_id=f"{document_id}-chk-{chunk_idx}",
                                    document_id=document_id,
                                    filename=filename,
                                    subject=subject,
                                    page=page_no,
                                    text=current,
                                    token_count=estimate_tokens(current),
                                )
                            )
                            chunk_idx += 1
                        current = buf
                continue

            candidate = f"{current}\n{sent}".strip() if current else sent
            if len(candidate) <= effective_char_cap and estimate_tokens(candidate) <= MAX_EMBEDDING_TOKENS:
                current = candidate
            else:
                if current:
                    chunks.append(
                        ChunkItem(
                            chunk_id=f"{document_id}-chk-{chunk_idx}",
                            document_id=document_id,
                            filename=filename,
                            subject=subject,
                            page=page_no,
                            text=current,
                            token_count=estimate_tokens(current),
                        )
                    )
                    chunk_idx += 1
                tail = current[-overlap_cap:].strip() if (overlap_cap > 0 and current) else ""
                # Ensure tail starts at a word boundary
                if tail and " " in tail:
                    tail = tail.split(" ", 1)[1]
                current = f"{tail} {sent}".strip() if tail else sent

        if current:
            chunks.append(
                ChunkItem(
                    chunk_id=f"{document_id}-chk-{chunk_idx}",
                    document_id=document_id,
                    filename=filename,
                    subject=subject,
                    page=page_no,
                    text=current,
                    token_count=estimate_tokens(current),
                )
            )
            chunk_idx += 1

    return chunks
