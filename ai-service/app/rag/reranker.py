from __future__ import annotations

from app.rag.retriever import RetrievedChunk, tokenize_technical


def rerank_and_deduplicate(
    query: str,
    hits: list[RetrievedChunk],
    top_k: int = 5,
) -> list[RetrievedChunk]:
    """
    Lightweight local cross-signal reranking & near-duplicate suppression.
    Rewards exact query-term coverage and removes overlapping redundant passages.
    """
    if not hits:
        return []

    query_terms = set(tokenize_technical(query))
    rescored: list[tuple[float, RetrievedChunk]] = []

    for h in hits:
        chunk_terms = set(tokenize_technical(h.chunk["text"]))
        overlap = len(query_terms & chunk_terms) / max(1, len(query_terms))
        bonus = 0.25 * overlap
        combined = h.score + bonus
        rescored.append((combined, h))

    rescored.sort(key=lambda pair: pair[0], reverse=True)

    selected: list[RetrievedChunk] = []
    selected_term_sets: list[set[str]] = []

    for final_score, item in rescored:
        terms = set(tokenize_technical(item.chunk["text"]))
        is_duplicate = False
        for prev_terms in selected_term_sets:
            union = len(terms | prev_terms)
            if union > 0 and (len(terms & prev_terms) / union) > 0.85:
                is_duplicate = True
                break
        if is_duplicate:
            continue

        item.score = round(final_score, 4)
        selected.append(item)
        selected_term_sets.append(terms)
        if len(selected) >= top_k:
            break

    return selected
