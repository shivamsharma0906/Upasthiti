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
        temperature: float = 0.3,
        max_output_tokens: Optional[int] = None,
    ) -> AsyncIterator[str]:
        """True async streaming generator powered by google-genai generate_content_stream."""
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

        queue: asyncio.Queue[tuple[str, Any]] = asyncio.Queue()
        loop = asyncio.get_running_loop()

        def _producer() -> None:
            try:
                stream = client.models.generate_content_stream(
                    model=settings.gemini_model,
                    contents=safe_prompt,
                    config=config,
                )
                for chunk in stream:
                    piece = getattr(chunk, "text", None) or ""
                    if piece:
                        loop.call_soon_threadsafe(queue.put_nowait, ("delta", piece))
                loop.call_soon_threadsafe(queue.put_nowait, ("done", None))
            except Exception as exc:
                loop.call_soon_threadsafe(queue.put_nowait, ("error", exc))

        worker = asyncio.create_task(asyncio.to_thread(_producer))
        try:
            while True:
                kind, val = await asyncio.wait_for(queue.get(), timeout=settings.ai_request_timeout_seconds)
                if kind == "delta":
                    yield str(val)
                elif kind == "done":
                    break
                elif kind == "error":
                    exc = val
                    if self._is_quota_error(exc):
                        raise QuotaExhaustedError() from exc
                    raise AIServiceError(
                        "Gemini provider streaming request failed.",
                        status_code=502,
                        code="GEMINI_UPSTREAM_ERROR",
                    ) from exc
        except asyncio.TimeoutError as exc:
            raise AIServiceError(
                "Gemini streaming request timed out.",
                status_code=504,
                code="GEMINI_TIMEOUT",
            ) from exc
        finally:
            await asyncio.gather(worker, return_exceptions=True)


gemini_service = GeminiService()
