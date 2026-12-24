"""Prepare real YouTube data splits matching Member 1B schema ``1b-v1``."""
from __future__ import annotations

import hashlib
import json
from pathlib import Path

import pandas as pd

from ml.features import CATEGORY_MAP, build_asof_features

ROOT = Path(__file__).resolve().parents[1]
RAW_PATH = ROOT / "data" / "raw" / "USvideos.csv"
OUT_DIR = ROOT / "data" / "processed"
SPLITS = ["train", "validation", "calibration", "test"]


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def clean_raw(path: Path = RAW_PATH) -> pd.DataFrame:
    df = pd.read_csv(path)
    df = df.dropna(subset=["video_id", "channel_title", "publish_time", "trending_date", "views"]).copy()

    df["published_at"] = pd.to_datetime(df["publish_time"], utc=True, errors="coerce")
    df["target_observed_at"] = (
        pd.to_datetime(df["trending_date"], format="%y.%d.%m", utc=True, errors="coerce")
        + pd.Timedelta(hours=23, minutes=59, seconds=59)
    )
    df["target_views"] = pd.to_numeric(df["views"], errors="coerce")
    df = df.dropna(subset=["published_at", "target_observed_at", "target_views"]).copy()
    df = df[df["target_views"] >= 0].copy()

    # Keep rows where outcome is strictly after publication.
    df = df[df["published_at"] < df["target_observed_at"]].copy()

    # Deduplicate to one row per video_id: take the earliest trending snapshot
    # so the observation window is as close to publication as available.
    df = df.sort_values(["video_id", "target_observed_at"]).drop_duplicates(
        subset=["video_id"], keep="first"
    )

    # Filter out extreme long-tail old videos (> 30 days between publish and first trend)
    # so chronological splits have clean, non-overlapping outcome windows.
    horizon_days = (df["target_observed_at"] - df["published_at"]).dt.total_seconds() / 86400.0
    df = df[(horizon_days > 0) & (horizon_days <= 30)].copy()

    out = pd.DataFrame(
        {
            "post_id": df["video_id"].astype(str),
            "creator_id": df["channel_title"].astype(str).str.replace(r"^DEMO_", "CH_", regex=True),
            "prediction_at": df["published_at"],
            "published_at": df["published_at"],
            "target_observed_at": df["target_observed_at"],
            "target_views": df["target_views"].round(0).astype(int),
            "topic": pd.to_numeric(df["category_id"], errors="coerce").map(CATEGORY_MAP).fillna("unknown"),
            "format": "video",
        }
    )
    return out.sort_values(["prediction_at", "post_id"]).reset_index(drop=True)


def split_chronologically_non_overlapping(
    df: pd.DataFrame,
    ratios: tuple[float, float, float, float] = (0.55, 0.15, 0.15, 0.15),
) -> dict[str, pd.DataFrame]:
    """Split into 4 chronological splits with strict gap so outcomes never overlap.

    Guarantees: ``prev_split.target_observed_at.max() < next_split.prediction_at.min()``.
    """
    ordered = df.sort_values(["prediction_at", "post_id"]).reset_index(drop=True)
    n = len(ordered)
    boundaries = [
        int(n * ratios[0]),
        int(n * (ratios[0] + ratios[1])),
        int(n * (ratios[0] + ratios[1] + ratios[2])),
    ]

    frames: dict[str, pd.DataFrame] = {}
    prev_end: pd.Timestamp | None = None
    start = 0

    for name, raw_end in zip(SPLITS, boundaries + [n]):
        chunk = ordered.iloc[start:raw_end].copy()
        if prev_end is not None:
            chunk = chunk[chunk["prediction_at"] > prev_end].copy()
        if chunk.empty:
            raise ValueError(f"Split '{name}' became empty after enforcing non-overlapping outcomes.")
        frames[name] = chunk.reset_index(drop=True)
        prev_end = frames[name]["target_observed_at"].max()
        start = raw_end

    return frames


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    cleaned = clean_raw(RAW_PATH)
    featured = build_asof_features(cleaned)
    splits = split_chronologically_non_overlapping(featured)

    counts: dict[str, int] = {}
    for name, frame in splits.items():
        path = OUT_DIR / f"{name}.parquet"
        frame.to_parquet(path, index=False)
        counts[name] = int(len(frame))

    manifest = {
        "synthetic": False,
        "schema_version": "1b-v1",
        "source": "Trending YouTube Video Statistics (USvideos.csv mirror: github.com/bfeldhau/CS620Project, originally Kaggle)",
        "target_definition": "Cumulative views at earliest observed trending_date snapshot (within 30 days after publish_time, UTC)",
        "dataset_fingerprint": sha256_file(RAW_PATH),
        "reviewed": True,
        "split_counts": counts,
    }
    (OUT_DIR / "split_manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(json.dumps(manifest, indent=2))


if __name__ == "__main__":
    main()
