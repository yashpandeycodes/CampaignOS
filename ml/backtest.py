"""As-of historical proxy backtest comparing Quantile CatBoost vs recent-average baseline.

Usage:
    python -m ml.backtest
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from catboost import CatBoostRegressor

from ml.calibrate import apply_calibrated_bounds
from ml.evaluate import compute_interval_metrics, compute_regression_metrics
from ml.modeling.data_loader import REAL, ROOT, features, load

ARTIFACTS_DIR = ROOT / "artifacts" / "ml"
SIMULATED_BUDGET_INR = 1_000_000
SIMULATED_COST_PER_POST_INR = 100_000  # Clearly labeled simulated flat proxy price


def run_backtest(
    budget_inr: int = SIMULATED_BUDGET_INR,
    cost_per_post_inr: int = SIMULATED_COST_PER_POST_INR,
    artifacts_dir: Path = ARTIFACTS_DIR,
) -> dict[str, Any]:
    """Select top-K posts by predicted views under a simulated equal-price budget.

    Because USvideos.csv contains no creator pricing, cost_per_post_inr and budget_inr
    are explicitly labeled SIMULATED. This is a ranking proxy backtest, not causal ROI.
    """
    frames, manifest = load(REAL, real=True, include_test=True)
    test_df = frames["test"].copy().reset_index(drop=True)
    meta = json.loads((artifacts_dir / "model_metadata.json").read_text(encoding="utf-8"))
    q_hat = float(meta["calibration_q_hat_log1p"])
    fallback = float(meta["train_cold_start_median_fallback_views"])

    x_test = features(test_df)
    q10 = CatBoostRegressor().load_model(str(artifacts_dir / "model_q10.cbm")).predict(x_test)
    q50 = CatBoostRegressor().load_model(str(artifacts_dir / "model_q50.cbm")).predict(x_test)
    q90 = CatBoostRegressor().load_model(str(artifacts_dir / "model_q90.cbm")).predict(x_test)

    low, p50, high = apply_calibrated_bounds(q10, q50, q90, q_hat=q_hat)
    test_df["pred_low"] = low
    test_df["pred_p50"] = p50
    test_df["pred_high"] = high
    test_df["baseline_pred"] = np.where(
        test_df["history_count"].to_numpy(dtype=float) > 0,
        test_df["recent_mean_views"].to_numpy(dtype=float),
        fallback,
    )

    slots = max(0, budget_inr // cost_per_post_inr)
    spend = slots * cost_per_post_inr
    unallocated = budget_inr - spend

    model_picks = test_df.sort_values(["pred_p50", "post_id"], ascending=[False, True]).head(slots)
    base_picks = test_df.sort_values(["baseline_pred", "post_id"], ascending=[False, True]).head(slots)

    def _summarize(picks: pd.DataFrame, pred_col: str) -> dict[str, Any]:
        realized = float(picks["target_views"].sum())
        predicted = float(picks[pred_col].sum())
        return {
            "posts_selected": int(len(picks)),
            "spend_inr_simulated": spend,
            "unallocated_inr_simulated": unallocated,
            "predicted_views_sum": round(predicted, 2),
            "realized_views_sum": round(realized, 2),
            "realized_cpv_inr_simulated": round(spend / realized, 4) if realized > 0 else None,
        }

    return {
        "budget_inr_simulated": budget_inr,
        "cost_per_post_inr_simulated": cost_per_post_inr,
        "is_simulated_pricing": True,
        "dataset_fingerprint": manifest["dataset_fingerprint"],
        "test_rows_evaluated": int(len(test_df)),
        "model_metrics": {
            **compute_regression_metrics(test_df["target_views"].to_numpy(), p50),
            **compute_interval_metrics(test_df["target_views"].to_numpy(), low, high),
        },
        "model_top_k_selection": _summarize(model_picks, "pred_p50"),
        "recent_mean_baseline_top_k_selection": _summarize(base_picks, "baseline_pred"),
        "disclaimer": (
            "Proxy backtest using simulated flat pricing on historical trending snapshots. "
            "Does not establish causal lift or real sponsored campaign ROI."
        ),
    }


if __name__ == "__main__":
    print(json.dumps(run_backtest(), indent=2))
