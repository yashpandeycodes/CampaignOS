"""Leakage-free as-of feature engineering for Member 1A."""
from __future__ import annotations

import numpy as np
import pandas as pd

CATEGORY_MAP: dict[int, str] = {
    1: "film_animation",
    2: "autos_vehicles",
    10: "music",
    15: "pets_animals",
    17: "sports",
    18: "short_movies",
    19: "travel_events",
    20: "gaming",
    22: "people_blogs",
    23: "comedy",
    24: "entertainment",
    25: "news_politics",
    26: "howto_style",
    27: "education",
    28: "science_tech",
    29: "nonprofits_activism",
    43: "shows",
}


def build_asof_features(df: pd.DataFrame) -> pd.DataFrame:
    """Compute creator historical features using strictly past observed posts.

    For each row i (sorted by published_at, post_id), only earlier rows j of the
    same creator with ``target_observed_at[j] <= prediction_at[i]`` and
    ``post_id[j] != post_id[i]`` are eligible.
    """
    work = df.sort_values(["prediction_at", "post_id"]).reset_index(drop=True).copy()

    recent_mean = np.zeros(len(work), dtype=float)
    recent_median = np.zeros(len(work), dtype=float)
    history_count = np.zeros(len(work), dtype=float)

    # Track observed history per creator as lists of (observed_at, views).
    creator_history: dict[str, list[tuple[pd.Timestamp, float]]] = {}

    for idx, row in work.iterrows():
        creator = str(row["creator_id"])
        pred_at = row["prediction_at"]
        obs_at = row["target_observed_at"]
        views = float(row["target_views"])

        past = [v for t, v in creator_history.get(creator, []) if t <= pred_at]
        if past:
            recent = past[-5:]
            recent_mean[idx] = float(np.mean(recent))
            recent_median[idx] = float(np.median(recent))
            history_count[idx] = float(len(past))
        else:
            recent_mean[idx] = 0.0
            recent_median[idx] = 0.0
            history_count[idx] = 0.0

        creator_history.setdefault(creator, []).append((obs_at, views))

    work["recent_mean_views"] = recent_mean
    work["recent_median_views"] = recent_median
    work["history_count"] = history_count
    work["day_of_week"] = work["published_at"].dt.dayofweek.astype(int)
    work["topic"] = work["topic"].astype("string").fillna("unknown").astype(str)
    work["format"] = work["format"].astype("string").fillna("video").astype(str)
    return work
