from datetime import datetime, timezone
from typing import Iterable, Optional


MOCK_MODEL_VERSION = "mock-1.0"

FIXTURE_HISTORY = {
    "DEMO_CREATOR_A": [1200, 1450, 1600, 1800, 2000],
    "DEMO_CREATOR_B": [800, 900, 950, 1100, 1250],
}


def _parse_iso8601(value: str, field_name: str) -> datetime:
    if not isinstance(value, str) or not value.strip():
        raise ValueError(field_name + " must be a non-empty ISO 8601 string")

    text = value.strip()
    if text.endswith("Z"):
        text = text[:-1] + "+00:00"

    try:
        parsed = datetime.fromisoformat(text)
    except ValueError as exc:
        raise ValueError(field_name + " is not valid ISO 8601") from exc

    if parsed.tzinfo is None:
        raise ValueError(field_name + " must include a timezone")

    return parsed.astimezone(timezone.utc)


def _percentile(values: Iterable[float], percentile: float) -> float:
    ordered = sorted(float(value) for value in values)
    if not ordered:
        return 0.0
    if len(ordered) == 1:
        return ordered[0]

    position = (len(ordered) - 1) * percentile
    lower = int(position)
    upper = min(lower + 1, len(ordered) - 1)
    fraction = position - lower
    return ordered[lower] + (ordered[upper] - ordered[lower]) * fraction


def predict_mock(request: dict) -> dict:
    cutoff = _parse_iso8601(request["cutoff_date"], "cutoff_date")
    eligible = []

    for row in request.get("history", []):
        item_id = row.get("item_id")
        if item_id == request["item_id"]:
            continue

        published = _parse_iso8601(row["published_at"], "history.published_at")
        observed = _parse_iso8601(row["observed_at"], "history.observed_at")
        if published <= cutoff and observed <= cutoff:
            eligible.append(int(row["views"]))

    if not eligible:
        creator_history = FIXTURE_HISTORY.get(request["creator_id"])
        if creator_history is not None:
            eligible = list(creator_history)

    eligible = eligible[-5:]
    if eligible:
        baseline = sum(eligible) / len(eligible)
    else:
        baseline = 0.0

    low = _percentile(eligible, 0.10)
    p50 = _percentile(eligible, 0.50)
    high = _percentile(eligible, 0.90)

    low = int(round(low))
    p50 = int(round(p50))
    high = int(round(high))
    baseline = int(round(baseline))

    low = max(0, low)
    p50 = max(low, p50)
    high = max(p50, high)

    warnings = []
    if request["creator_id"] not in FIXTURE_HISTORY and not request.get("history"):
        warnings.append("Unknown creator; no eligible history")
    elif len(eligible) < 5:
        warnings.append("Sparse history")

    return {
        "creator_id": request["creator_id"],
        "item_id": request["item_id"],
        "low_views": low,
        "p50_views": p50,
        "high_views": high,
        "historical_baseline": baseline,
        "confidence": None,
        "model_version": MOCK_MODEL_VERSION,
        "mock_metadata": {
            "mode": "mock",
            "is_synthetic": True,
            "notice": "Fictional development output; not calibrated real-world confidence",
        },
        "warnings": warnings,
    }
