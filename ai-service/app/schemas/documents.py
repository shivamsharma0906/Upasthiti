from typing import Literal, Optional
from pydantic import BaseModel, Field

from app.core.security import VerifiedActor


class DocumentMetadataRecord(BaseModel):
    document_id: str
    owner_id: str
    owner_role: Literal["student", "teacher", "admin"]
    department: Optional[str] = None
    subject: Optional[str] = None
    filename: str
    file_ext: str
    file_hash: str
    byte_size: int
    page_count: Optional[int] = None
    chunk_count: int
    is_synthetic_demo: bool = True
    is_sensitive: bool = False
    status: Literal["ready", "failed"] = "ready"
    error_message: Optional[str] = None
    created_at: str


class DocumentSearchRequest(BaseModel):
    actor: VerifiedActor
    query: str = Field(..., min_length=1, max_length=1000)
    document_ids: list[str] = Field(default_factory=list)
    mode: Literal["hybrid", "semantic", "keyword"] = "hybrid"
    top_k: int = Field(default=5, ge=1, le=20)
    compare_modes: bool = False


class DocumentDeleteRequest(BaseModel):
    actor: VerifiedActor
