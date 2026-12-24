"""Tests for Member 1A data pipeline and Member 1B ``data_loader`` compatibility."""
from __future__ import annotations

from pathlib import Path

import pandas as pd

from ml.modeling.data_loader import load as load_1b

ROOT = Path(__file__).resolve().parents[2]
PROCESSED = ROOT / "data" / "processed"


def test_real_splits_load_in_member_1b_loader() -> None:
    frames, meta = load_1b(PROCESSED, real=True, include_test=True)
    assert meta["synthetic"] is False
    assert meta["schema_version"] == "1b-v1"
    assert meta["reviewed"] is True
    assert set(frames.keys()) == {"train", "validation", "calibration", "test"}
    for name, df in frames.items():
        assert len(df) > 0, f"{name} is empty"


def test_no_duplicate_post_ids_across_splits() -> None:
    frames, _ = load_1b(PROCESSED, real=True, include_test=True)
    seen: set[str] = set()
    for name, df in frames.items():
        ids = set(df["post_id"].astype(str))
        assert len(ids) == len(df), f"Duplicate post_id inside {name}"
        assert not (ids & seen), f"Overlap in post_id for {name}"
        seen.update(ids)


def test_chronological_non_overlapping_windows() -> None:
    frames, _ = load_1b(PROCESSED, real=True, include_test=True)
    order = ["train", "validation", "calibration", "test"]
    for prev_name, next_name in zip(order[:-1], order[1:]):
        prev_end = pd.to_datetime(frames[prev_name]["target_observed_at"], utc=True).max()
        next_start = pd.to_datetime(frames[next_name]["prediction_at"], utc=True).min()
        assert prev_end < next_start, f"Outcome overlap between {prev_name} and {next_name}"
