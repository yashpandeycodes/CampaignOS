"""Train real CatBoost quantile models (P10/P50/P90) on Member 1A processed splits.

Usage:
    python -m ml.train
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import catboost
import numpy as np
import pandas as pd
from catboost import CatBoostRegressor

from ml.calibrate import apply_calibrated_bounds, conformal_quantile_adjustment
from ml.evaluate import compute_interval_metrics, compute_regression_metrics, pinball_loss
from ml.modeling.data_loader import CATS, FEATURES, REAL, ROOT, features, load
from ml.modeling.temporal_validation import (
    FEATURE_SCHEMA_VERSION,
    build_temporal_metadata,
)

ARTIFACTS_DIR = ROOT / "artifacts" / "ml"
MODEL_NAME = "catboost_quantile_log1p"
MODEL_VERSION = "1.0.0"
QUANTILES: tuple[tuple[str, float], ...] = (
    ("q10", 0.10),
    ("q50", 0.50),
    ("q90", 0.90),
)
NOMINAL_COVERAGE = 0.80
RANDOM_SEED = 42
CALIBRATION_METHOD = "split_conformal_log1p_max_quantile_residual"


def _baseline_predictions(
    df: pd.DataFrame,
    kind: str,
    train_cold_start_fallback: float,
) -> np.ndarray:
    col = "recent_mean_views" if kind == "mean" else "recent_median_views"
    vals = df[col].to_numpy(dtype=float)
    is_cold = df["history_count"].to_numpy(dtype=float) <= 0
    return np.where(is_cold, train_cold_start_fallback, vals)


def _evaluate_group(
    actual: np.ndarray,
    low: np.ndarray,
    p50: np.ndarray,
    high: np.ndarray,
    mean_base: np.ndarray,
    median_base: np.ndarray,
) -> dict[str, Any]:
    return {
        "n_rows": int(len(actual)),
        "catboost_quantile": {
            **compute_regression_metrics(actual, p50),
            **compute_interval_metrics(actual, low, high),
            "pinball_q10": round(pinball_loss(actual, low, 0.10), 2),
            "pinball_q50": round(pinball_loss(actual, p50, 0.50), 2),
            "pinball_q90": round(pinball_loss(actual, high, 0.90), 2),
        },
        "baseline_recent_mean": compute_regression_metrics(actual, mean_base),
        "baseline_recent_median": compute_regression_metrics(actual, median_base),
    }


def train_and_evaluate(
    output_dir: Path = ARTIFACTS_DIR,
    nominal_coverage: float = NOMINAL_COVERAGE,
) -> dict[str, Any]:
    """Fit P10/P50/P90 on train, early-stop on val, calibrate on cal, evaluate once on test."""
    frames, manifest = load(REAL, real=True, include_test=True)
    train_df = frames["train"]
    val_df = frames["validation"]
    cal_df = frames["calibration"]
    test_df = frames["test"]

    x_train, y_train_log = features(train_df), np.log1p(train_df["target_views"].to_numpy(dtype=float))
    x_val, y_val_log = features(val_df), np.log1p(val_df["target_views"].to_numpy(dtype=float))
    x_cal = features(cal_df)
    x_test = features(test_df)

    y_cal = cal_df["target_views"].to_numpy(dtype=float)
    y_test = test_df["target_views"].to_numpy(dtype=float)

    train_median_fallback = float(np.median(train_df["target_views"].to_numpy(dtype=float)))

    models: dict[str, CatBoostRegressor] = {}
    output_dir.mkdir(parents=True, exist_ok=True)
    trees: dict[str, int] = {}

    for name, alpha in QUANTILES:
        model = CatBoostRegressor(
            iterations=600,
            depth=6,
            learning_rate=0.05,
            loss_function=f"Quantile:alpha={alpha}",
            random_seed=RANDOM_SEED,
            verbose=False,
            thread_count=2,
            allow_writing_files=False,
        )
        model.fit(
            x_train,
            y_train_log,
            cat_features=CATS,
            eval_set=(x_val, y_val_log),
            early_stopping_rounds=40,
        )
        model_path = output_dir / f"model_{name}.cbm"
        model.save_model(str(model_path))
        models[name] = model
        trees[name] = int(model.tree_count_)

    artifact_created_at = datetime.now(timezone.utc)

    # Split conformal calibration on untouched calibration split.
    cal_q10 = models["q10"].predict(x_cal)
    cal_q50 = models["q50"].predict(x_cal)
    cal_q90 = models["q90"].predict(x_cal)
    q_hat = conformal_quantile_adjustment(y_cal, cal_q10, cal_q90, coverage=nominal_coverage)

    # Reload smoke check for all saved quantile models.
    for name, _alpha in QUANTILES:
        reloaded = CatBoostRegressor()
        reloaded.load_model(str(output_dir / f"model_{name}.cbm"))
        np.testing.assert_allclose(models[name].predict(x_val), reloaded.predict(x_val))

    # Single held-out evaluation on test split.
    test_q10_log = models["q10"].predict(x_test)
    test_q50_log = models["q50"].predict(x_test)
    test_q90_log = models["q90"].predict(x_test)

    low_raw, p50_raw, high_raw = apply_calibrated_bounds(test_q10_log, test_q50_log, test_q90_log, q_hat=0.0)
    low_cal, p50_cal, high_cal = apply_calibrated_bounds(test_q10_log, test_q50_log, test_q90_log, q_hat=q_hat)

    mean_base_test = _baseline_predictions(test_df, "mean", train_median_fallback)
    median_base_test = _baseline_predictions(test_df, "median", train_median_fallback)
    is_cold_test = test_df["history_count"].to_numpy(dtype=float) <= 0

    metrics: dict[str, Any] = {
        "model_name": MODEL_NAME,
        "model_version": MODEL_VERSION,
        "synthetic": False,
        "dataset_fingerprint": manifest["dataset_fingerprint"],
        "source": manifest["source"],
        "target_definition": manifest["target_definition"],
        "nominal_coverage": nominal_coverage,
        "calibration_method": CALIBRATION_METHOD,
        "calibration_q_hat_log1p": round(q_hat, 6),
        "test_overall_calibrated": _evaluate_group(
            y_test, low_cal, p50_cal, high_cal, mean_base_test, median_base_test
        ),
        "test_overall_uncalibrated": {
            **compute_interval_metrics(y_test, low_raw, high_raw),
        },
        "test_cold_start": _evaluate_group(
            y_test[is_cold_test],
            low_cal[is_cold_test],
            p50_cal[is_cold_test],
            high_cal[is_cold_test],
            mean_base_test[is_cold_test],
            median_base_test[is_cold_test],
        ),
        "test_warm_history": _evaluate_group(
            y_test[~is_cold_test],
            low_cal[~is_cold_test],
            p50_cal[~is_cold_test],
            high_cal[~is_cold_test],
            mean_base_test[~is_cold_test],
            median_base_test[~is_cold_test],
        ),
        "train_cold_start_median_fallback_views": round(train_median_fallback, 2),
        "limitations": [
            "USvideos.csv contains only videos that reached YouTube's US Trending tab (selection bias).",
            "Observation horizon varies within (0, 30] days (not a fixed 7-day or 30-day window).",
            "creator_id uses channel_title proxy because channel_id is absent in source CSV.",
            "Conformal interval endpoints are calibrated marginal intervals, not exact conditional P10/P90 quantiles.",
            "Distribution shift between historical periods can cause test coverage to differ from nominal 80%.",
        ],
    }

    temporal_metadata = build_temporal_metadata(
        train_df,
        val_df,
        cal_df,
        model_version=MODEL_VERSION,
        artifact_created_at=artifact_created_at,
        target_definition=manifest["target_definition"],
        dataset_fingerprint=manifest["dataset_fingerprint"],
        quantile_levels=tuple(alpha for _name, alpha in QUANTILES),
        calibration_method=CALIBRATION_METHOD,
        synthetic_status=bool(manifest["synthetic"]),
        feature_schema_version=FEATURE_SCHEMA_VERSION,
    )
    metadata: dict[str, Any] = {
        "model_name": MODEL_NAME,
        "model_version": MODEL_VERSION,
        "synthetic": False,
        "trained_at": artifact_created_at.isoformat().replace("+00:00", "Z"),
        "random_seed": RANDOM_SEED,
        "catboost_version": catboost.__version__,
        "numpy_version": np.__version__,
        "pandas_version": pd.__version__,
        "features": FEATURES,
        "categorical_features": CATS,
        "target_column": "target_views",
        "target_transform": "log1p",
        "nominal_coverage": nominal_coverage,
        "calibration_q_hat_log1p": q_hat,
        "train_cold_start_median_fallback_views": train_median_fallback,
        "trees": trees,
        "source_manifest": manifest,
        "split_date_ranges": {
            name: {
                "rows": int(len(df)),
                "prediction_at_min": df["prediction_at"].min().isoformat(),
                "prediction_at_max": df["prediction_at"].max().isoformat(),
                "target_observed_at_min": df["target_observed_at"].min().isoformat(),
                "target_observed_at_max": df["target_observed_at"].max().isoformat(),
            }
            for name, df in frames.items()
        },
        "confidence_rule": {
            "high": "history_count >= 5",
            "medium": "1 <= history_count < 5",
            "low": "history_count == 0 (cold start / unknown creator)",
            "note": "Categorical sample-sufficiency tier, distinct from 80% conformal interval coverage.",
        },
    }
    metadata.update(temporal_metadata)

    (output_dir / "model_metadata.json").write_text(json.dumps(metadata, indent=2), encoding="utf-8")
    (output_dir / "evaluation_metrics.json").write_text(json.dumps(metrics, indent=2), encoding="utf-8")
    return metrics


if __name__ == "__main__":
    result = train_and_evaluate()
    print(json.dumps(result, indent=2))
