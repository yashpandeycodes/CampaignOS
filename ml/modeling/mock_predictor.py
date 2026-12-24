from copy import deepcopy
from typing import Iterable

import numpy as np

from .baseline import calculate_historical_baseline


MOCK_MODEL_VERSION = "mock-v0.1.0"
FIXTURE_VERSION = "fixture-v1"

FIXTURE_HISTORY = {
    "DEMO_CREATOR_A": [
        {"post_id": "DEMO_A_1", "creator_id": "DEMO_CREATOR_A", "published_at": "2025-09-01T00:00:00Z", "observed_at": "2025-09-08T00:00:00Z", "views": 1200},
        {"post_id": "DEMO_A_2", "creator_id": "DEMO_CREATOR_A", "published_at": "2025-10-01T00:00:00Z", "observed_at": "2025-10-08T00:00:00Z", "views": 1450},
        {"post_id": "DEMO_A_3", "creator_id": "DEMO_CREATOR_A", "published_at": "2025-11-01T00:00:00Z", "observed_at": "2025-11-08T00:00:00Z", "views": 1600},
        {"post_id": "DEMO_A_4", "creator_id": "DEMO_CREATOR_A", "published_at": "2025-12-01T00:00:00Z", "observed_at": "2025-12-08T00:00:00Z", "views": 1800},
        {"post_id": "DEMO_A_5", "creator_id": "DEMO_CREATOR_A", "published_at": "2026-01-01T00:00:00Z", "observed_at": "2026-01-08T00:00:00Z", "views": 2000},
    ],
    "DEMO_CREATOR_B": [
        {"post_id": "DEMO_B_1", "creator_id": "DEMO_CREATOR_B", "published_at": "2025-09-15T00:00:00Z", "observed_at": "2025-09-22T00:00:00Z", "views": 800},
        {"post_id": "DEMO_B_2", "creator_id": "DEMO_CREATOR_B", "published_at": "2025-10-15T00:00:00Z", "observed_at": "2025-10-22T00:00:00Z", "views": 900},
        {"post_id": "DEMO_B_3", "creator_id": "DEMO_CREATOR_B", "published_at": "2025-11-15T00:00:00Z", "observed_at": "2025-11-22T00:00:00Z", "views": 950},
        {"post_id": "DEMO_B_4", "creator_id": "DEMO_CREATOR_B", "published_at": "2025-12-15T00:00:00Z", "observed_at": "2025-12-22T00:00:00Z", "views": 1100},
        {"post_id": "DEMO_B_5", "creator_id": "DEMO_CREATOR_B", "published_at": "2026-01-15T00:00:00Z", "observed_at": "2026-01-22T00:00:00Z", "views": 1250},
    ],
}


def _percentile(values: Iterable[float], percentile: float) -> float:
    return float(np.quantile(np.asarray(list(values), dtype=float), percentile))


def predict_mock(request: dict) -> dict:
    creator_id = request["creator_id"]
    item_id = request["item_id"]
    cutoff = request["cutoff_date"]

    historical_posts = []
    for row in request.get("history", []):
        if row.get("creator_id", creator_id) != creator_id:
            continue
        if row.get("item_id") == item_id:
            continue
        historical_posts.append(deepcopy(row))

    baseline_info = calculate_historical_baseline(
        creator_id,
        cutoff,
        historical_posts,
        window=5,
    )
    selected_posts = historical_posts

    if not baseline_info["baseline_available"]:
        fixture_posts = FIXTURE_HISTORY.get(creator_id)
        if fixture_posts is not None:
            baseline_info = calculate_historical_baseline(
                creator_id,
                cutoff,
                fixture_posts,
                window=5,
            )
            selected_posts = fixture_posts

    baseline = baseline_info["baseline_views"]
    count = baseline_info["baseline_post_count"]

    views = []
    if count:
        from .baseline import parse_utc
        cutoff_dt = parse_utc(cutoff)
        eligible_views = []
        seen = set()
        for post in selected_posts:
            post_id = post.get("post_id", post.get("item_id"))
            if post_id is not None:
                if post_id in seen:
                    continue
                seen.add(post_id)
            try:
                published = parse_utc(post["published_at"])
                observed = parse_utc(post["observed_at"])
            except (KeyError, ValueError):
                continue
            views_value = post.get("views")
            if (
                published <= cutoff_dt
                and observed <= cutoff_dt
                and isinstance(views_value, (int, float))
                and not isinstance(views_value, bool)
                and np.isfinite(views_value)
                and views_value >= 0
            ):
                eligible_views.append((published, float(views_value)))
        eligible_views.sort(key=lambda row: row[0], reverse=True)
        views = [row[1] for row in eligible_views[:5]]

    if views:
        low = int(round(_percentile(views, 0.10)))
        p50 = int(round(_percentile(views, 0.50)))
        high = int(round(_percentile(views, 0.90)))
        confidence = "high" if len(views) >= 5 else "medium" if len(views) >= 3 else "low"
    else:
        low = p50 = high = 0
        confidence = "low"

    low = max(0, low)
    p50 = max(low, p50)
    high = max(p50, high)

    warnings = ["Sparse history"] if 0 < len(views) < 5 else []
    if not views and creator_id not in FIXTURE_HISTORY:
        warnings = ["Unknown creator; no eligible history"]

    return {
        "creator_id": creator_id,
        "item_id": item_id,
        "low_views": low,
        "p50_views": p50,
        "high_views": high,
        "historical_baseline": None if baseline is None else int(round(baseline)),
        "confidence": confidence,
        "model_version": MOCK_MODEL_VERSION,
        "mock_metadata": {
            "mode": "mock",
            "is_synthetic": True,
            "fixture_version": FIXTURE_VERSION,
            "eligible_post_count": len(views),
            "notice": "Fictional development output; fixture confidence is not calibrated real-world confidence",
        },
        "warnings": warnings,
    }
