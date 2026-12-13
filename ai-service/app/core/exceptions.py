from fastapi import HTTPException, status


class AIServiceError(Exception):
    """Base domain exception for Upasthiti AI."""

    def __init__(self, message: str, status_code: int = 500, code: str = "AI_SERVICE_ERROR") -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.code = code


class QuotaExhaustedError(AIServiceError):
    def __init__(self) -> None:
        super().__init__(
            "Upasthiti AI has temporarily reached its usage limit. Please try again later.",
            status_code=429,
            code="QUOTA_EXHAUSTED",
        )


class ExternalPrivacyBlockedError(AIServiceError):
    def __init__(self, reason: str = "Real institutional or personal records cannot be transmitted to external AI providers.") -> None:
        super().__init__(reason, status_code=403, code="EXTERNAL_AI_BLOCKED")


def to_http_exception(err: AIServiceError) -> HTTPException:
    return HTTPException(
        status_code=err.status_code or status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail={"error": err.message, "code": err.code},
    )
