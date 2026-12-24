"""Public ML prediction interface for CampaignOS.

Supports:
1. Official shared contract (contracts/ml_prediction.schema.json v1.0.0):
   request keys: schema_version, as_of_date (YYYY-MM-DD), target_metric, interval_coverage, items
   response keys: schema_version, model_name, model_version, is_mock, interval_coverage, predictions
2. Legacy provisional Member 1B format (cutoff_date ISO-8601 UTC string) for backward compatibility
   with existing ml/modeling/tests/.

Real mode NEVER falls back to mock; missing or corrupt artifacts raise ModelNotReadyError.
"""

from __future__ import annotations

import json
from copy import deepcopy
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from ml.modeling.contract_adapter import (
    InvalidPredictionRequest,
    validate_batch_request,
    validate_request,
    validate_response,
)
from ml.modeling.mock_predictor import predict_mock

ROOT = Path(__file__).resolve().parents[1]
ARTIFACTS_DIR = ROOT / "artifacts" / "ml"
PROCESSED_DIR = ROOT / "data" / "processed"
REQUIRED_ARTIFACTS = (
    "model_q10.cbm",
    "model_q50.cbm",
    "model_q90.cbm",
    "model_metadata.json",
)

_MODEL_CACHE: dict[str, Any] = {}
_HISTORY_CACHE: pd.DataFrame | None = None


class ModelNotReadyError(RuntimeError):
    """Raised when real prediction artifacts are missing, incomplete, or invalid."""


def _is_official_request(request: dict[str, Any]) -> bool:
    return "as_of_date" in request and "cutoff_date" not in request


def _load_real_bundle(artifacts_dir: Path = ARTIFACTS_DIR) -> dict[str, Any]:
    cache_key = str(artifacts_dir.resolve())
    if cache_key in _MODEL_CACHE:
        return _MODEL_CACHE[cache_key]

    if not artifacts_dir.is_dir():
        raise ModelNotReadyError(f"Real model artifact directory not found: {artifacts_dir}")
    missing = [name for name in REQUIRED_ARTIFACTS if not (artifacts_dir / name).is_file()]
    if missing:
        raise ModelNotReadyError(
            f"Real model artifact(s) missing in {artifacts_dir}: {', '.join(missing)}"
        )

    from catboost import CatBoostRegressor

    metadata = json.loads((artifacts_dir / "model_metadata.json").read_text(encoding="utf-8"))
    models: dict[str, Any] = {}
    for qname in ("q10", "q50", "q90"):
        model = CatBoostRegressor()
        model.load_model(str(artifacts_dir / f"model_{qname}.cbm"))
        if model.feature_names_ != metadata["features"]:
            raise ModelNotReadyError(
                f"Feature mismatch in model_{qname}.cbm: expected {metadata['features']}, "
                f"got {model.feature_names_}"
            )
        models[qname] = model

    bundle = {"models": models, "metadata": metadata}
    _MODEL_CACHE[cache_key] = bundle
    return bundle


def clear_model_cache() -> None:
    """Clear lazy-loaded model/history caches (useful in tests)."""
    global _HISTORY_CACHE
    _MODEL_CACHE.clear()
    _HISTORY_CACHE = None


def _load_history_table(processed_dir: Path = PROCESSED_DIR) -> pd.DataFrame:
    global _HISTORY_CACHE
    if _HISTORY_CACHE is not None:
        return _HISTORY_CACHE

    frames = []
    for split in ("train", "validation", "calibration", "test"):
        path = processed_dir / f"{split}.parquet"
        if path.is_file():
            df = pd.read_parquet(
                path,
                columns=[
                    "post_id",
                    "creator_id",
                    "published_at",
                    "target_observed_at",
                    "target_views",
                    "topic",
                    "format",
                ],
            )
            frames.append(df)
    if not frames:
        _HISTORY_CACHE = pd.DataFrame(
            columns=[
                "post_id",
                "creator_id",
                "published_at",
                "target_observed_at",
                "target_views",
                "topic",
                "format",
            ]
        )
        return _HISTORY_CACHE

    combined = pd.concat(frames, ignore_index=True)
    combined["target_observed_at"] = pd.to_datetime(combined["target_observed_at"], utc=True)
    combined["published_at"] = pd.to_datetime(combined["published_at"], utc=True)
    _HISTORY_CACHE = combined
    return _HISTORY_CACHE


def _parse_as_of_date(value: Any) -> date:
    if not isinstance(value, str) or not value.strip():
        raise InvalidPredictionRequest("as_of_date must be a non-empty YYYY-MM-DD string")
    try:
        return date.fromisoformat(value.strip())
    except ValueError as exc:
        raise InvalidPredictionRequest("as_of_date must be a valid YYYY-MM-DD date") from exc


def _validate_official_request_basic(request: dict[str, Any]) -> None:
    if request.get("schema_version", "1.0.0") != "1.0.0":
        raise InvalidPredictionRequest("schema_version must be '1.0.0'")
    _parse_as_of_date(request.get("as_of_date"))
    if request.get("target_metric", "views") != "views":
        raise InvalidPredictionRequest("target_metric must be 'views'")
    cov = request.get("interval_coverage", 0.80)
    if isinstance(cov, bool) or not isinstance(cov, (int, float)) or not (0.0 < float(cov) < 1.0):
        raise InvalidPredictionRequest("interval_coverage must be strictly between 0 and 1")
    items = request.get("items")
    if not isinstance(items, list) or not items:
        raise InvalidPredictionRequest("items must be a non-empty array")
    seen: set[str] = set()
    for idx, item in enumerate(items):
        if not isinstance(item, dict):
            raise InvalidPredictionRequest(f"items[{idx}] must be an object")
        item_id = item.get("item_id")
        creator_id = item.get("creator_id")
        if not isinstance(item_id, str) or not item_id.strip():
            raise InvalidPredictionRequest(f"items[{idx}].item_id must be a non-empty string")
        if not isinstance(creator_id, str) or not creator_id.strip():
            raise InvalidPredictionRequest(f"items[{idx}].creator_id must be a non-empty string")
        if item_id in seen:
            raise InvalidPredictionRequest(f"Duplicate item_id: {item_id}")
        seen.add(item_id)


def _predict_official_real(
    request: dict[str, Any],
    artifacts_dir: Path = ARTIFACTS_DIR,
) -> dict[str, Any]:
    from ml.calibrate import apply_calibrated_bounds
    from ml.evaluate import compute_lift_pct

    bundle = _load_real_bundle(artifacts_dir)
    models = bundle["models"]
    meta = bundle["metadata"]
    q_hat = float(meta["calibration_q_hat_log1p"])
    feature_cols: list[str] = list(meta["features"])
    as_of = _parse_as_of_date(request["as_of_date"])
    cutoff_ts = datetime(as_of.year, as_of.month, as_of.day, 23, 59, 59, tzinfo=timezone.utc)
    day_of_week = as_of.weekday()

    history = _load_history_table()
    if not history.empty:
        safe_history = history[history["target_observed_at"] <= cutoff_ts]
    else:
        safe_history = history

    rows: list[dict[str, Any]] = []
    item_meta: list[dict[str, Any]] = []
    for item in request["items"]:
        cid = item["creator_id"]
        item_id = item["item_id"]
        if not safe_history.empty:
            creator_rows = safe_history[
                (safe_history["creator_id"] == cid) & (safe_history["post_id"] != item_id)
            ].sort_values("target_observed_at", ascending=False)
        else:
            creator_rows = safe_history

        count = int(len(creator_rows))
        if count > 0:
            recent_views = creator_rows["target_views"].head(5).to_numpy(dtype=float)
            recent_mean = float(np.mean(recent_views))
            recent_median = float(np.median(recent_views))
            default_topic = str(creator_rows.iloc[0]["topic"])
            default_format = str(creator_rows.iloc[0]["format"])
        else:
            recent_mean = 0.0
            recent_median = 0.0
            default_topic = "unknown"
            default_format = "video"

        topic_tags = item.get("topic_tags") or []
        topic = str(topic_tags[0]).lower() if topic_tags else default_topic
        fmt = str(item.get("content_format")) if item.get("content_format") else default_format

        rows.append(
            {
                "recent_mean_views": recent_mean,
                "recent_median_views": recent_median,
                "history_count": float(count),
                "day_of_week": int(day_of_week),
                "topic": topic,
                "format": fmt,
            }
        )
        item_meta.append(
            {
                "item_id": item_id,
                "creator_id": cid,
                "baseline_views": int(round(recent_mean)),
                "sample_size_posts": count,
            }
        )

    x_df = pd.DataFrame(rows)[feature_cols]
    log_q10 = models["q10"].predict(x_df)
    log_q50 = models["q50"].predict(x_df)
    log_q90 = models["q90"].predict(x_df)
    low_arr, p50_arr, high_arr = apply_calibrated_bounds(log_q10, log_q50, log_q90, q_hat=q_hat)

    predictions: list[dict[str, Any]] = []
    for idx, im in enumerate(item_meta):
        low = max(0, int(round(float(low_arr[idx]))))
        p50 = max(low, int(round(float(p50_arr[idx]))))
        high = max(p50, int(round(float(high_arr[idx]))))
        baseline = im["baseline_views"]
        count = im["sample_size_posts"]

        if count >= 5:
            confidence = "high"
            uncertainty_reason = None
        elif count >= 1:
            confidence = "medium"
            uncertainty_reason = f"Limited cutoff-safe history ({count} observed post(s))."
        else:
            confidence = "low"
            uncertainty_reason = (
                "Cold-start or unknown creator at as_of_date; no prior observed trending posts."
            )

        predictions.append(
            {
                "item_id": im["item_id"],
                "creator_id": im["creator_id"],
                "predicted_views_low": low,
                "predicted_views_p50": p50,
                "predicted_views_high": high,
                "predicted_engagement_rate": None,
                "baseline_recent_avg_views": baseline,
                "lift_vs_baseline_pct": compute_lift_pct(float(p50), float(baseline)),
                "confidence_level": confidence,
                "sample_size_posts": count,
                "uncertainty_reason": uncertainty_reason,
                "key_drivers": ["recent_mean_views", "recent_median_views", "history_count", "topic"],
                "data_source": "trained_model",
            }
        )

    return {
        "schema_version": "1.0.0",
        "model_name": str(meta["model_name"]),
        "model_version": str(meta["model_version"]),
        "is_mock": False,
        "interval_coverage": float(meta["nominal_coverage"]),
        "predictions": predictions,
    }


def _predict_official_mock(request: dict[str, Any]) -> dict[str, Any]:
    as_of = request["as_of_date"]
    cutoff = f"{as_of}T23:59:59Z"
    predictions: list[dict[str, Any]] = []
    for item in request["items"]:
        single_req = {
            "creator_id": item["creator_id"],
            "item_id": item["item_id"],
            "cutoff_date": cutoff,
            "history": [],
        }
        mock_out = predict_mock(single_req)
        baseline = 0 if mock_out["historical_baseline"] is None else int(mock_out["historical_baseline"])
        p50 = int(mock_out["p50_views"])
        lift = round(((p50 - baseline) / baseline) * 100.0, 2) if baseline > 0 else None
        predictions.append(
            {
                "item_id": item["item_id"],
                "creator_id": item["creator_id"],
                "predicted_views_low": int(mock_out["low_views"]),
                "predicted_views_p50": p50,
                "predicted_views_high": int(mock_out["high_views"]),
                "predicted_engagement_rate": None,
                "baseline_recent_avg_views": baseline,
                "lift_vs_baseline_pct": lift,
                "confidence_level": mock_out["confidence"],
                "sample_size_posts": int(mock_out["mock_metadata"]["eligible_post_count"]),
                "uncertainty_reason": (
                    "Deterministic mock fixture output; not a trained model or calibrated interval."
                ),
                "key_drivers": ["mock_fixture_history"],
                "data_source": "mock_stub",
            }
        )

    return {
        "schema_version": "1.0.0",
        "model_name": "mock_stub",
        "model_version": "mock-v0.1.0",
        "is_mock": True,
        "interval_coverage": float(request.get("interval_coverage", 0.80)),
        "predictions": predictions,
    }


def predict(request: dict[str, Any], *, mode: str = "real") -> dict[str, Any]:
    """Public prediction entry point supporting official v1.0.0 contract and legacy tests."""
    if mode not in {"real", "mock"}:
        raise ValueError("mode must be 'real' or 'mock'")
    if not isinstance(request, dict):
        raise InvalidPredictionRequest("Prediction request must be a JSON object")

    request_copy = deepcopy(request)

    if _is_official_request(request_copy):
        _validate_official_request_basic(request_copy)
        if mode == "mock":
            return _predict_official_mock(request_copy)
        return _predict_official_real(request_copy)

    # Legacy provisional format used by existing ml/modeling/tests/.
    is_batch = "items" in request_copy
    validated = validate_batch_request(request_copy) if is_batch else validate_request(request_copy)

    if mode == "mock":
        if is_batch:
            predictions = [predict_mock(item) for item in validated["items"]]
            return {
                "predictions": [validate_response(item) for item in predictions],
                "mode": "mock",
                "model_version": "mock-v0.1.0",
            }
        return validate_response(predict_mock(validated))

    _load_real_bundle()
    raise ModelNotReadyError(
        "Legacy cutoff_date format is not supported in mode='real'. "
        "Use the official contracts/ml_prediction.schema.json format with as_of_date and items."
    )
