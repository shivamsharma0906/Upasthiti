from __future__ import annotations

import asyncio
import json
from dataclasses import dataclass
from typing import Any, AsyncIterator, Optional, Type

from google import genai
from google.genai import types
from pydantic import BaseModel

from app.core.config import get_settings
from app.core.exceptions import AIServiceError, ExternalPrivacyBlockedError, QuotaExhaustedError
from app.core.logging import logger
from app.core.security import check_external_provider_eligibility, scrub_pii_for_external_llm
from app.utils.token_counter import estimate_tokens


@dataclass
class LLMGenerationResult:
    text: str
    model: str
    provider: str
    input_tokens: int
    output_tokens: int
    total_tokens: int


class GeminiService:
    """Provider-abstracted client around the official google-genai SDK."""

    def __init__(self) -> None:
        self._client: Optional[genai.Client] = None
        self._cached_key: str = ""

    def _get_client(self) -> genai.Client:
        settings = get_settings()
        key = (settings.gemini_api_key or "").strip()
        if not settings.has_gemini_key:
            raise AIServiceError(
                "Gemini API key is not configured.",
                status_code=503,
                code="GEMINI_NOT_CONFIGURED",
            )
        if self._client is None or self._cached_key != key:
            self._client = genai.Client(api_key=key)
            self._cached_key = key
        return self._client

    def _ensure_eligible(self, *, is_synthetic_demo: bool, contains_private_documents: bool = False) -> None:
        allowed, reason = check_external_provider_eligibility(
            is_synthetic_demo=is_synthetic_demo,
            contains_private_documents=contains_private_documents,
        )
        if not allowed:
            if "not configured" in reason.lower():
                raise AIServiceError(reason, status_code=503, code="GEMINI_NOT_CONFIGURED")
            raise ExternalPrivacyBlockedError(reason)

    @staticmethod
    def _is_quota_error(exc: Exception) -> bool:
        msg = str(exc).lower()
        return any(
            token in msg
            for token in (
                "resource_exhausted",
                "quota",
                "429",
                "rate limit",
                "too many requests",
            )
        )

    @staticmethod
    def _is_transient_error(exc: Exception) -> bool:
        msg = str(exc).lower()
        return any(
            token in msg
            for token in ("503", "502", "504", "timeout", "temporarily unavailable", "connection")
        )

    async def generate_text(
        self,
        *,
        prompt: str,
        system_instruction: str,
        is_synthetic_demo: bool = True,
        contains_private_documents: bool = False,
        temperature: float = 0.3,
        max_output_tokens: Optional[int] = None,
    ) -> LLMGenerationResult:
        self._ensure_eligible(
            is_synthetic_demo=is_synthetic_demo,
            contains_private_documents=contains_private_documents,
        )
        settings = get_settings()
        client = self._get_client()

        safe_prompt = scrub_pii_for_external_llm(prompt)
        safe_system = scrub_pii_for_external_llm(system_instruction)
        token_cap = min(max_output_tokens or settings.max_output_tokens, settings.max_output_tokens)

        config = types.GenerateContentConfig(
            system_instruction=safe_system,
            temperature=temperature,
            max_output_tokens=token_cap,
        )

        last_err: Optional[Exception] = None
        for attempt in range(2):
            try:
                response = await asyncio.wait_for(
                    asyncio.to_thread(
                        client.models.generate_content,
                        model=settings.gemini_model,
                        contents=safe_prompt,
                        config=config,
                    ),
                    timeout=settings.ai_request_timeout_seconds,
                )
                text = (response.text or "").strip()
                usage = getattr(response, "usage_metadata", None)
                in_tok = int(getattr(usage, "prompt_token_count", 0) or estimate_tokens(safe_prompt))
                out_tok = int(getattr(usage, "candidates_token_count", 0) or estimate_tokens(text))
                tot_tok = int(getattr(usage, "total_token_count", 0) or (in_tok + out_tok))
                return LLMGenerationResult(
                    text=text,
                    model=settings.gemini_model,
                    provider=settings.ai_provider,
                    input_tokens=in_tok,
                    output_tokens=out_tok,
                    total_tokens=tot_tok,
                )
            except asyncio.TimeoutError as exc:
                last_err = exc
                logger.warning("Gemini request timed out on attempt %d", attempt + 1)
            except Exception as exc:
                last_err = exc
                if self._is_quota_error(exc):
                    raise QuotaExhaustedError() from exc
                if not self._is_transient_error(exc) or attempt == 1:
                    raise AIServiceError(
                        "Gemini provider request failed.",
                        status_code=502,
                        code="GEMINI_UPSTREAM_ERROR",
                    ) from exc
                await asyncio.sleep(0.5 * (attempt + 1))

        raise AIServiceError(
            f"Gemini request timed out after retries: {last_err}",
            status_code=504,
            code="GEMINI_TIMEOUT",
        )

    async def generate_json(
        self,
        *,
        prompt: str,
        system_instruction: str,
        response_schema: Type[BaseModel],
        is_synthetic_demo: bool = True,
        contains_private_documents: bool = False,
        temperature: float = 0.2,
    ) -> tuple[dict[str, Any], dict[str, int]]:
        self._ensure_eligible(
            is_synthetic_demo=is_synthetic_demo,
            contains_private_documents=contains_private_documents,
        )
        settings = get_settings()
        client = self._get_client()

        safe_prompt = scrub_pii_for_external_llm(prompt)
        safe_system = scrub_pii_for_external_llm(system_instruction)

        config = types.GenerateContentConfig(
            system_instruction=safe_system,
            temperature=temperature,
            max_output_tokens=settings.max_output_tokens,
            response_mime_type="application/json",
            response_schema=response_schema,
        )

        try:
            response = await asyncio.wait_for(
                asyncio.to_thread(
                    client.models.generate_content,
                    model=settings.gemini_model,
                    contents=safe_prompt,
                    config=config,
                ),
                timeout=settings.ai_request_timeout_seconds,
            )
            raw = (response.text or "").strip()
            parsed = json.loads(raw)
            usage = getattr(response, "usage_metadata", None)
            in_tok = int(getattr(usage, "prompt_token_count", 0) or estimate_tokens(safe_prompt))
            out_tok = int(getattr(usage, "candidates_token_count", 0) or estimate_tokens(raw))
            return parsed, {"input_tokens": in_tok, "output_tokens": out_tok, "total_tokens": in_tok + out_tok}
        except Exception as exc:
            if self._is_quota_error(exc):
                raise QuotaExhaustedError() from exc
            raise AIServiceError(
                "Structured Gemini generation failed.",
                status_code=502,
                code="GEMINI_STRUCTURED_ERROR",
            ) from exc

    async def stream_text(
        self,
        *,
        prompt: str,
        system_instruction: str,
        is_synthetic_demo: bool = True,
        contains_private_documents: bool = False,
    ) -> AsyncIterator[str]:
        result = await self.generate_text(
            prompt=prompt,
            system_instruction=system_instruction,
            is_synthetic_demo=is_synthetic_demo,
            contains_private_documents=contains_private_documents,
        )
        words = result.text.split(" ")
        chunk_buf: list[str] = []
        for word in words:
            chunk_buf.append(word)
            if len(chunk_buf) >= 6:
                yield " ".join(chunk_buf) + " "
                chunk_buf.clear()
                await asyncio.sleep(0.01)
        if chunk_buf:
            yield " ".join(chunk_buf)


gemini_service = GeminiService()
