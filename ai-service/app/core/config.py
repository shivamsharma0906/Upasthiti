from functools import lru_cache
from pathlib import Path
from typing import Literal
from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

AI_SERVICE_ROOT = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    """Validated runtime settings for Upasthiti AI FastAPI service."""

    model_config = SettingsConfigDict(
        env_file=str(AI_SERVICE_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    gemini_api_key: str = Field(default="", alias="GEMINI_API_KEY")
    gemini_model: str = Field(default="gemini-3.1-flash-lite", alias="GEMINI_MODEL")
    ai_provider: Literal["gemini"] = Field(default="gemini", alias="AI_PROVIDER")
    ai_service_port: int = Field(default=8000, alias="AI_SERVICE_PORT", ge=1, le=65535)
    ai_service_secret: str = Field(default="", alias="AI_SERVICE_SECRET")
    ai_enabled: bool = Field(default=True, alias="AI_ENABLED")
    ai_demo_mode: bool = Field(default=True, alias="AI_DEMO_MODE")
    ai_allow_external_data: bool = Field(default=False, alias="AI_ALLOW_EXTERNAL_DATA")

    embedding_model: str = Field(
        default="sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2",
        alias="EMBEDDING_MODEL",
    )
    vector_store: Literal["faiss"] = Field(default="faiss", alias="VECTOR_STORE")
    faiss_index_path: str = Field(default="./data/vector_indexes", alias="FAISS_INDEX_PATH")
    rag_top_k: int = Field(default=5, alias="RAG_TOP_K", ge=1, le=20)
    chunk_size: int = Field(default=800, alias="CHUNK_SIZE", ge=150, le=2000)
    chunk_overlap: int = Field(default=150, alias="CHUNK_OVERLAP", ge=0, le=600)
    max_upload_mb: int = Field(default=10, alias="MAX_UPLOAD_MB", ge=1, le=50)
    max_output_tokens: int = Field(default=2048, alias="MAX_OUTPUT_TOKENS", ge=128, le=8192)
    ai_per_user_rpm: int = Field(default=20, alias="AI_PER_USER_RPM", ge=1, le=120)
    ai_global_rpd: int = Field(default=500, alias="AI_GLOBAL_RPD", ge=10, le=50000)
    ai_request_timeout_seconds: int = Field(default=25, alias="AI_REQUEST_TIMEOUT_SECONDS", ge=5, le=120)
    institutional_timezone: str = Field(default="Asia/Kolkata", alias="INSTITUTIONAL_TIMEZONE")
    min_attendance_threshold: float = Field(default=75.0, alias="MIN_ATTENDANCE_THRESHOLD", ge=1.0, le=100.0)

    @field_validator("chunk_overlap")
    @classmethod
    def validate_overlap(cls, v: int, info) -> int:
        chunk_size = info.data.get("chunk_size", 800)
        if v >= chunk_size:
            raise ValueError("CHUNK_OVERLAP must be strictly less than CHUNK_SIZE.")
        return v

    @property
    def resolved_index_dir(self) -> Path:
        p = Path(self.faiss_index_path)
        return p if p.is_absolute() else (AI_SERVICE_ROOT / p).resolve()

    @property
    def resolved_data_dir(self) -> Path:
        return (AI_SERVICE_ROOT / "data").resolve()

    @property
    def resolved_synthetic_dir(self) -> Path:
        return self.resolved_data_dir / "synthetic"

    @property
    def resolved_sample_docs_dir(self) -> Path:
        return self.resolved_data_dir / "sample_documents"

    @property
    def resolved_state_dir(self) -> Path:
        return self.resolved_data_dir / "state"

    @property
    def has_gemini_key(self) -> bool:
        key = (self.gemini_api_key or "").strip()
        return bool(key) and "replace_with" not in key.lower()


@lru_cache
def get_settings() -> Settings:
    settings = Settings()
    for directory in (
        settings.resolved_index_dir,
        settings.resolved_synthetic_dir,
        settings.resolved_sample_docs_dir,
        settings.resolved_state_dir,
    ):
        directory.mkdir(parents=True, exist_ok=True)
    return settings
