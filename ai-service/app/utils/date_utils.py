from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo


WEEKDAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]


def get_institutional_now(timezone_name: str = "Asia/Kolkata") -> datetime:
    try:
        tz = ZoneInfo(timezone_name)
    except Exception:
        tz = ZoneInfo("Asia/Kolkata")
    return datetime.now(tz)


def get_reference_date(reference_date_str: str | None = None, timezone_name: str = "Asia/Kolkata") -> date:
    if reference_date_str:
        return date.fromisoformat(reference_date_str)
    return get_institutional_now(timezone_name).date()


def weekday_name_for_date(d: date) -> str:
    return WEEKDAY_NAMES[d.weekday()]


def tomorrow_date(ref: date) -> date:
    return ref + timedelta(days=1)


def time_to_minutes(hhmm: str) -> int:
    parts = hhmm.strip().split(":")
    if len(parts) != 2:
        return 0
    return int(parts[0]) * 60 + int(parts[1])
