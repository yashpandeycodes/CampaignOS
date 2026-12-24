"""Validate raw YouTube trending dataset before preprocessing."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
RAW_PATH = ROOT / "data" / "raw" / "USvideos.csv"
REQUIRED_COLUMNS = [
    "video_id",
    "trending_date",
    "channel_title",
    "category_id",
    "publish_time",
    "views",
    "likes",
    "dislikes",
    "comment_count",
]


def validate_raw_csv(path: Path = RAW_PATH) -> dict[str, Any]:
    """Run structural and quality checks on the raw CSV file."""
    if not path.exists():
        raise FileNotFoundError(f"Raw dataset not found: {path}")

    df = pd.read_csv(path)
    missing_cols = [c for c in REQUIRED_COLUMNS if c not in df.columns]
    if missing_cols:
        raise ValueError(f"Missing required columns: {missing_cols}")

    report: dict[str, Any] = {
        "file": str(path.name),
        "rows": int(len(df)),
        "columns": list(df.columns),
        "unique_video_ids": int(df["video_id"].nunique(dropna=True)),
        "unique_channels": int(df["channel_title"].nunique(dropna=True)),
        "null_counts": {c: int(df[c].isna().sum()) for c in REQUIRED_COLUMNS},
        "exact_duplicate_rows": int(df.duplicated().sum()),
        "negative_views": int((pd.to_numeric(df["views"], errors="coerce") < 0).sum()),
        "invalid_publish_time": int(
            pd.to_datetime(df["publish_time"], utc=True, errors="coerce").isna().sum()
        ),
        "invalid_trending_date": int(
            pd.to_datetime(
                df["trending_date"], format="%y.%d.%m", utc=True, errors="coerce"
            )
            .isna()
            .sum()
        ),
    }
    return report


def main() -> None:
    report = validate_raw_csv()
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
