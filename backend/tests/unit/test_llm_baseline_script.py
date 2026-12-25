"""Unit tests for scripts/run_llm_baseline.py (zero network calls)."""
from __future__ import annotations

import json
import math
from pathlib import Path

import pytest

from scripts.run_llm_baseline import (
    build_prompt,
    build_result_payload,
    compute_metrics,
    parse_predicted_views,
)

RESULTS_PATH = Path(__file__).resolve().parents[3] / "reports" / "llm_baseline_results.json"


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


def test_result_payload_matches_committed_report_schema() -> None:
    payload = build_result_payload(
        model="gemini-3.1-flash-lite",
        dataset_fingerprint="abc123",
        split="test",
        total_test_rows=821,
        requested_rows=100,
        failed_rows=18,
        actuals=[100.0, 200.0],
        llm_preds=[110.0, 180.0],
        mean_preds=[90.0, 210.0],
        median_preds=[95.0, 205.0],
    )
    committed = json.loads(RESULTS_PATH.read_text(encoding="utf-8"))
    assert set(payload.keys()) == set(committed.keys())
    assert set(payload["llm_baseline_metrics"].keys()) == set(committed["llm_baseline_metrics"].keys())
    assert payload["creator_names_sent"] is False
