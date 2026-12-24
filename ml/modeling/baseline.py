from datetime import datetime, timezone
from typing import Iterable, Optional

import numpy as np


def parse_utc(value: str) -> datetime:
    if not isinstance(value, str) or not value.strip():
        raise ValueError("Timestamp must be a non-empty ISO 8601 string")

    text = value.strip()
    if text.endswith("Z"):
        text = text[:-1] + "+00:00"
    try:
        parsed = datetime.fromisoformat(text)
    except ValueError as exc:
        raise ValueError("Timestamp is not valid ISO 8601") from exc
    if parsed.tzinfo is None:
        raise ValueError("Timestamp must include a timezone")
    return parsed.astimezone(timezone.utc)


def calculate_historical_baseline(
    creator_id: str,
    cutoff_date: str,
    historical_posts: Iterable[dict],
    window: int = 5,
) -> dict:
    cutoff = parse_utc(cutoff_date)
    eligible = []
    seen_post_ids = set()

    for post in historical_posts:
        if not isinstance(post, dict):
            continue
        if post.get("creator_id") not in (None, creator_id):
            continue

        if "published_at" not in post or "observed_at" not in post:
            continue
        try:
            published = parse_utc(post["published_at"])
            observed = parse_utc(post["observed_at"])
        except ValueError:
            continue

        views = post.get("views")
        if isinstance(views, bool) or not isinstance(views, (int, float)):
            continue
        if views < 0 or not np.isfinite(views):
            continue

        post_id = post.get("post_id", post.get("item_id"))
        if post_id is not None:
            if post_id in seen_post_ids:
                continue
            seen_post_ids.add(post_id)

        if published <= cutoff and observed <= cutoff:
            eligible.append((published, float(views), post_id))

    eligible.sort(key=lambda row: row[0], reverse=True)
    selected = eligible[: max(0, window)]
    count = len(selected)
    baseline = (
        float(sum(row[1] for row in selected) / count)
        if count
        else None
    )

    return {
        "baseline_views": baseline,
        "baseline_post_count": count,
        "baseline_available": count > 0,
    }

def compare(df,point):
    mask = df[['recent_mean_views','recent_median_views']].notna().all(axis=1).to_numpy()
    if not mask.any():
        raise ValueError('No common baseline rows')
    y = df.target_views.to_numpy()[mask]
    result = {'common_rows':len(y)}
    for name,pred in [('catboost',point),('mean',df.recent_mean_views),('median',df.recent_median_views)]:
        error = np.abs(y-np.asarray(pred)[mask])
        result[name] = dict(mae=float(error.mean()),rmse=float(np.sqrt((error**2).mean())),
            wape_pct=float(100*error.sum()/y.sum()) if y.sum() else None)
    return result
