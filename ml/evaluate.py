"""Evaluation metrics for CampaignOS ML models and baselines (held-out test set)."""

from __future__ import annotations

import numpy as np


def pinball_loss(actual: np.ndarray, pred: np.ndarray, alpha: float) -> float:
    """Mean pinball (quantile) loss for quantile alpha in (0, 1)."""
    diff = np.asarray(actual, dtype=float) - np.asarray(pred, dtype=float)
    return float(np.mean(np.maximum(alpha * diff, (alpha - 1.0) * diff)))


def compute_regression_metrics(
    actual: np.ndarray,
    predicted: np.ndarray,
) -> dict[str, float | None]:
    """Compute MAE, RMSE, and WAPE (null if denominator is zero)."""
    y = np.asarray(actual, dtype=float)
    yhat = np.asarray(predicted, dtype=float)
    if len(y) == 0:
        return {"mae": None, "rmse": None, "wape": None}
    abs_err = np.abs(y - yhat)
    denom = float(np.sum(np.abs(y)))
    wape = float(np.sum(abs_err) / denom) if denom > 0.0 else None
    return {
        "mae": round(float(np.mean(abs_err)), 2),
        "rmse": round(float(np.sqrt(np.mean((y - yhat) ** 2))), 2),
        "wape": round(wape, 6) if wape is not None else None,
    }


def compute_interval_metrics(
    actual: np.ndarray,
    low: np.ndarray,
    high: np.ndarray,
) -> dict[str, float | None]:
    """Compute empirical coverage and median interval width."""
    y = np.asarray(actual, dtype=float)
    lo = np.asarray(low, dtype=float)
    hi = np.asarray(high, dtype=float)
    if len(y) == 0:
        return {"coverage": None, "median_interval_width": None}
    covered = (y >= lo) & (y <= hi)
    return {
        "coverage": round(float(np.mean(covered)), 4),
        "median_interval_width": round(float(np.median(hi - lo)), 2),
    }


def compute_lift_pct(p50: float, baseline: float | None) -> float | None:
    """100 * (p50 - baseline) / baseline, or None when baseline is unavailable or zero."""
    if baseline is None or baseline <= 0:
        return None
    return round(100.0 * (p50 - baseline) / baseline, 2)
