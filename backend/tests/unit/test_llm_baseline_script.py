"""Unit tests for scripts/run_llm_baseline.py (zero network calls)."""
from __future__ import annotations

import math

import pytest

from scripts.run_llm_baseline import build_prompt, compute_metrics, parse_predicted_views


def test_build_prompt_excludes_creator_name_and_target() -> None:
    row = {
        "creator_id": "SECRET_REAL_CHANNEL_NAME",
        "post_id": "vid_123",
        "target_views": 9999999,
        "recent_mean_views": 120000,
        "recent_median_views": 110000,
        "history_count": 6,
        "day_of_week": 2,
        "topic": "science_tech",
        "format": "video",
    }
    prompt = build_prompt(row)
    assert "SECRET_REAL_CHANNEL_NAME" not in prompt
    assert "9999999" not in prompt
    assert "vid_123" not in prompt
    assert "120000" in prompt
    assert "110000" in prompt
    assert "Wednesday" in prompt
    assert "science_tech" in prompt


def test_parse_predicted_views_handles_commas_and_rejects_invalid() -> None:
    assert parse_predicted_views("1,250,000") == 1250000.0
    assert parse_predicted_views("Approx 42000 views") == 42000.0
    with pytest.raises(ValueError, match="Could not parse"):
        parse_predicted_views("no number here")


def test_compute_metrics_matches_exact_math() -> None:
    metrics = compute_metrics([100.0, 200.0], [110.0, 180.0])
    assert metrics["n_rows"] == 2
    assert metrics["mae"] == 15.0
    assert math.isclose(metrics["rmse"], math.sqrt(250.0), rel_tol=1e-4)
    assert math.isclose(metrics["wape"], 0.1, rel_tol=1e-6)
