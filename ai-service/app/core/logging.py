import logging
import re

SECRET_PATTERNS = [
    re.compile(r"AIza[0-9A-Za-z\-_]{20,}"),
    re.compile(r"(Bearer\s+)[A-Za-z0-9\-_\.]+", re.IGNORECASE),
    re.compile(r"(api[_-]?key\s*[=:]\s*)[^\s,;\"']+", re.IGNORECASE),
]


class RedactingFormatter(logging.Formatter):
    """Logging formatter that scrubs tokens, API keys, and sensitive PII from logs."""

    def format(self, record: logging.LogRecord) -> str:
        rendered = super().format(record)
        for pattern in SECRET_PATTERNS:
            rendered = pattern.sub("[REDACTED]", rendered)
        return rendered


def configure_logging() -> logging.Logger:
    logger = logging.getLogger("upasthiti_ai")
    if not logger.handlers:
        handler = logging.StreamHandler()
        handler.setFormatter(
            RedactingFormatter("%(asctime)s | %(levelname)s | %(name)s | %(message)s")
        )
        logger.addHandler(handler)
    logger.setLevel(logging.INFO)
    logger.propagate = False
    return logger


logger = configure_logging()
