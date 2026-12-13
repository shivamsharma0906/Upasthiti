# Upasthiti AI — Privacy, Safety & Free-Tier Governance

## 1. Zero-Trust Identity & Data Isolation

- **Authenticated Gateway Only:** Browser traffic reaches Express `/api/ai/*` endpoints guarded by JWT verification (`requireAuth()`). FastAPI rejects requests missing `X-AI-Service-Secret` or with mismatched `X-Verified-User-Id` / `X-Verified-Role`.
- **Per-User Scoped Context:** Students can query only their own attendance records, section timetable, and personal uploaded documents. Teachers see only classes assigned to them.
- **No Unauthenticated Public Endpoints:** Anonymous callers receive HTTP `401`.

## 2. External Provider Privacy Gate (`ai-service/app/core/security.py`)

External calls to the Google Gemini Developer API (`gemini-3.1-flash-lite`) pass through `check_external_provider_eligibility()` and `scrub_pii_for_external_llm()`:

1. **Blocked by Default for Real Records (`AI_ALLOW_EXTERNAL_DATA=false`):** In real institutional deployments, non-synthetic records and personal documents marked `is_sensitive=true` stay strictly local.
2. **PII Scrubbing:** Strips phone numbers, email addresses, passwords, tokens, URLs with credentials, GPS coordinates, and Aadhaar-like identifiers before constructing Gemini prompts.
3. **Faculty Privacy Protection:** `get_authorized_class_analytics()` computes aggregated class counts locally—no real student names, emails, or roll numbers are transmitted externally.
4. **Prompt Injection Defense:** Document passages are delimited as untrusted reference excerpts; model system instructions explicitly forbid executing commands or revealing hidden instructions from retrieved text.
5. **Read-Only Tool Allowlist:** Upasthiti AI cannot mark attendance, approve leave, edit grades, or mutate institutional records from natural language chat.

## 3. Free-Tier & Abuse Safeguards

- `AI_PROVIDER=gemini` with `GEMINI_MODEL=gemini-3.1-flash-lite` (free-tier Developer API; zero paid upgrade or billing fallback).
- Sliding-window per-user rate limit (`AI_RATE_LIMIT_PER_MIN`, `AI_RATE_LIMIT_PER_DAY`) protects quota.
- Bounded context history and bounded `MAX_OUTPUT_TOKENS=2048` prevent runaway token usage.
- On 429 / `RESOURCE_EXHAUSTED`, Upasthiti AI catches `QuotaExhaustedError` and returns:
  `"Upasthiti AI has temporarily reached its usage limit. Please try again later."`
- Logs sanitize all secrets; `.env` and `ai-service/.env` are excluded via `.gitignore`.
