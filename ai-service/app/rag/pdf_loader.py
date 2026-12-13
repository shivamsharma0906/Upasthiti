from __future__ import annotations

import io
import re
from pathlib import Path

from docx import Document as DocxDocument
from pypdf import PdfReader

from app.core.exceptions import AIServiceError
from app.rag.text_cleaner import clean_extracted_text, strip_repeated_headers_footers

ALLOWED_EXTENSIONS = {".pdf", ".txt", ".md", ".docx"}
PAGE_MARKER_RE = re.compile(r"(?:^|\n)\s*Page\s+(\d+)\s*(?:\n|$)", re.IGNORECASE)


def extract_pages_from_bytes(filename: str, payload: bytes) -> list[tuple[int | None, str]]:
    """
    Extract normalized text segments with verified page numbers when available.
    Returns list of (page_number_or_None, cleaned_text). Never fabricates page numbers.
    """
    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise AIServiceError(
            f"Unsupported file format '{ext}'. Allowed formats: PDF, TXT, DOCX, Markdown.",
            status_code=400,
            code="UNSUPPORTED_FILE_TYPE",
        )
    if not payload:
        raise AIServiceError("Uploaded file is empty.", status_code=400, code="EMPTY_DOCUMENT")

    if ext == ".pdf":
        try:
            reader = PdfReader(io.BytesIO(payload))
            pages: list[tuple[int | None, str]] = []
            for idx, page in enumerate(reader.pages, start=1):
                txt = clean_extracted_text(page.extract_text() or "")
                if txt:
                    pages.append((idx, txt))
            if not pages:
                raise AIServiceError(
                    "Could not extract readable text from PDF (file may be image-only or encrypted).",
                    status_code=422,
                    code="PDF_EXTRACTION_EMPTY",
                )
            return strip_repeated_headers_footers(pages)
        except AIServiceError:
            raise
        except Exception as exc:
            raise AIServiceError(f"Failed to parse PDF document: {exc}", status_code=422, code="PDF_PARSE_ERROR") from exc

    if ext == ".docx":
        try:
            doc = DocxDocument(io.BytesIO(payload))
            paragraphs = [p.text.strip() for p in doc.paragraphs if p.text.strip()]
            for table in doc.tables:
                for row in table.rows:
                    row_vals = [cell.text.strip() for cell in row.cells if cell.text.strip()]
                    if row_vals:
                        paragraphs.append(" | ".join(row_vals))
            full_text = clean_extracted_text("\n\n".join(paragraphs))
            if not full_text:
                raise AIServiceError("Uploaded DOCX file contains no extractable text.", status_code=422, code="DOCX_EMPTY")
            return [(None, full_text)]
        except AIServiceError:
            raise
        except Exception as exc:
            raise AIServiceError(f"Failed to parse DOCX document: {exc}", status_code=422, code="DOCX_PARSE_ERROR") from exc

    # TXT / Markdown
    try:
        decoded = payload.decode("utf-8")
    except UnicodeDecodeError:
        decoded = payload.decode("latin-1", errors="replace")

    cleaned = clean_extracted_text(decoded)
    if not cleaned:
        raise AIServiceError("Document contains no readable text.", status_code=422, code="TEXT_EMPTY")

    # Preserve explicit page markers if formatted inside Markdown/Text notes
    matches = list(PAGE_MARKER_RE.finditer(cleaned))
    if matches:
        sections: list[tuple[int | None, str]] = []
        prefix = cleaned[: matches[0].start()].strip()
        for i, match in enumerate(matches):
            page_no = int(match.group(1))
            start = match.end()
            end = matches[i + 1].start() if i + 1 < len(matches) else len(cleaned)
            body = cleaned[start:end].strip()
            if i == 0 and prefix:
                body = f"{prefix}\n\n{body}".strip()
            if body:
                sections.append((page_no, body))
        if sections:
            return sections

    return [(None, cleaned)]
