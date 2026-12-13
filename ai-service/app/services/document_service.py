from __future__ import annotations

import uuid
from pathlib import Path
from typing import Any, Optional

from app.core.config import get_settings
from app.core.exceptions import AIServiceError
from app.core.logging import logger
from app.core.security import VerifiedActor
from app.rag.chunking import chunk_pages
from app.rag.pdf_loader import extract_pages_from_bytes
from app.rag.vector_store import PersistentVectorStore, vector_store

SAMPLE_DOC_SUBJECT_MAP = {
    "operating_systems_notes.md": "Operating Systems",
    "dbms_notes.md": "Database Management Systems",
    "machine_learning_ai_notes.md": "Machine Learning & AI",
    "oop_notes.md": "Object-Oriented Programming",
    "computer_networks_notes.md": "Computer Networks",
    "dsa_notes.md": "Data Structures & Algorithms",
}


def ingest_document_bytes(
    *,
    filename: str,
    payload: bytes,
    actor: VerifiedActor,
    subject: Optional[str] = None,
    is_sensitive: bool = False,
    is_shared_academic: bool = False,
    document_id_override: Optional[str] = None,
    store: Optional[PersistentVectorStore] = None,
) -> tuple[dict[str, Any], bool]:
    """
    Validate, extract, deduplicate, chunk, embed, and index a document into persistent FAISS.
    Returns (document_metadata, was_duplicate).
    """
    target_store = store or vector_store
    settings = get_settings()
    max_bytes = settings.max_upload_mb * 1024 * 1024
    if len(payload) > max_bytes:
        raise AIServiceError(
            f"File exceeds maximum allowed upload size of {settings.max_upload_mb} MB.",
            status_code=413,
            code="FILE_TOO_LARGE",
        )

    file_hash = target_store.compute_hash(payload)
    existing = target_store.find_duplicate(actor.user_id, file_hash)
    if existing:
        return existing, True

    pages = extract_pages_from_bytes(filename, payload)
    doc_id = document_id_override or f"doc-{uuid.uuid4().hex[:12]}"
    chunks = chunk_pages(
        document_id=doc_id,
        filename=filename,
        subject=subject,
        pages=pages,
        chunk_size=settings.chunk_size,
        chunk_overlap=settings.chunk_overlap,
    )
    if not chunks:
        raise AIServiceError("Document produced zero searchable chunks.", status_code=422, code="CHUNKING_EMPTY")

    numeric_pages = [p for p, _ in pages if isinstance(p, int)]
    page_count = max(numeric_pages) if numeric_pages else None

    meta = target_store.add_document(
        document_id=doc_id,
        owner_id=actor.user_id,
        owner_role=actor.role,
        department=actor.department,
        subject=subject,
        filename=filename,
        file_ext=Path(filename).suffix.lower(),
        file_hash=file_hash,
        byte_size=len(payload),
        page_count=page_count,
        chunks=chunks,
        is_synthetic_demo=actor.is_synthetic_demo and not is_sensitive,
        is_sensitive=is_sensitive,
        is_shared_academic=is_shared_academic,
    )
    return meta, False


def seed_sample_academic_documents() -> int:
    """Index bundled non-sensitive synthetic sample study notes if vector store is empty."""
    settings = get_settings()
    sample_dir = settings.resolved_sample_docs_dir
    if not sample_dir.exists():
        return 0

    system_actor = VerifiedActor(
        user_id="system-synthetic-library",
        role="admin",
        first_name="Library",
        department="Computer Science & Engineering",
        is_synthetic_demo=True,
    )
    existing_hashes = {
        d.get("file_hash") for d in vector_store.list_documents(system_actor)
    }

    indexed = 0
    for file_path in sorted(sample_dir.iterdir()):
        if not file_path.is_file() or file_path.suffix.lower() not in {".md", ".txt", ".pdf", ".docx"}:
            continue
        raw = file_path.read_bytes()
        h = vector_store.compute_hash(raw)
        if h in existing_hashes:
            continue
        subj = SAMPLE_DOC_SUBJECT_MAP.get(file_path.name, "Computer Science")
        try:
            _, is_dup = ingest_document_bytes(
                filename=file_path.name,
                payload=raw,
                actor=system_actor,
                subject=subj,
                is_sensitive=False,
                is_shared_academic=True,
                document_id_override=f"sample-{file_path.stem}",
            )
            if not is_dup:
                indexed += 1
        except Exception as exc:
            logger.warning("Skipping sample doc %s: %s", file_path.name, exc)
    return indexed


def seed_college_materials_index(max_subjects: int = 25) -> int:
    """Index generated Apex Institute of Technology course materials into shared FAISS storage."""
    import json
    base = Path.cwd() / "server" / "data-synthetic"
    mats_path = base / "materials.json"
    files_dir = base / "files"
    if not mats_path.exists() or not files_dir.exists():
        return 0

    system_actor = VerifiedActor(
        user_id="system-synthetic-library",
        role="admin",
        first_name="Library",
        department="Computer Science and Engineering (AI & ML)",
        is_synthetic_demo=True,
    )
    materials = json.loads(mats_path.read_text(encoding="utf-8"))
    indexed = 0
    seen_subjects: set[str] = set()
    for m in materials:
        subj = m.get("subject") or ""
        mat_id = m.get("id") or ""
        if not subj or subj in seen_subjects:
            continue
        f_path = files_dir / f"{mat_id}.md"
        if not f_path.exists():
            continue
        try:
            _, is_dup = ingest_document_bytes(
                filename=f"{mat_id}.md",
                payload=f_path.read_bytes(),
                actor=system_actor,
                subject=subj,
                is_sensitive=False,
                is_shared_academic=True,
                document_id_override=mat_id,
            )
            seen_subjects.add(subj)
            if not is_dup:
                indexed += 1
            if len(seen_subjects) >= max_subjects:
                break
        except Exception as exc:
            logger.warning("Skipping college material %s: %s", mat_id, exc)
    return indexed
