"""Split conformal calibration for CatBoost quantile intervals (log1p scale)."""

from __future__ import annotations

import math

import numpy as np


def conformal_quantile_adjustment(
    actual_views: np.ndarray,
    log_q10: np.ndarray,
    log_q90: np.ndarray,
    coverage: float = 0.80,
) -> float:
    """Compute finite-sample split conformal expansion q_hat on log1p scale.

    Nonconformity score:
        s_i = max(log_q10_i - log1p(y_i), log1p(y_i) - log_q90_i, 0)

    Uses finite-sample index k = ceil((n + 1) * coverage).
    """
    if not (0.0 < coverage < 1.0):
        raise ValueError("coverage must be strictly between 0 and 1")
    y_log = np.log1p(np.asarray(actual_views, dtype=float))
    q10 = np.asarray(log_q10, dtype=float)
    q90 = np.asarray(log_q90, dtype=float)
    if not (len(y_log) == len(q10) == len(q90)) or len(y_log) == 0:
        raise ValueError("Calibration arrays must be non-empty and equal length")

    scores = np.maximum(np.maximum(q10 - y_log, y_log - q90), 0.0)
    if not np.isfinite(scores).all():
        raise ValueError("Non-finite nonconformity score in calibration set")

    k = math.ceil((len(scores) + 1) * coverage)
    k = min(len(scores), max(1, k))
    return float(np.sort(scores)[k - 1])


def apply_calibrated_bounds(
    log_q10: np.ndarray,
    log_q50: np.ndarray,
    log_q90: np.ndarray,
    q_hat: float,
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Enforce deterministic non-crossing, apply conformal shift, invert with expm1."""
    stacked = np.sort(
        np.vstack([
            np.asarray(log_q10, dtype=float),
            np.asarray(log_q50, dtype=float),
            np.asarray(log_q90, dtype=float),
        ]),
        axis=0,
    )
    low_log = stacked[0] - q_hat
    mid_log = stacked[1]
    high_log = stacked[2] + q_hat

    low = np.maximum(0.0, np.expm1(low_log))
    p50 = np.maximum(low, np.expm1(mid_log))
    high = np.maximum(p50, np.expm1(high_log))
    return low, p50, high
