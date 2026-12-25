"""Deterministic, API-key-free mock explainer aligned with v1.0.0 schema.

Formats structured ``CreatorPrediction`` values without inventing metrics or
modifying any upstream estimate. Always sets ``is_mock=True``.
"""
from __future__ import annotations

from .interface import PredictionExplanation, PredictionInput


class MockPredictionExplainer:
    """Template-based explainer used when ``CAMPAIGNOS_LLM_PROVIDER=mock``."""

    provider_name = "mock-template-v1"

    def explain(self, prediction: PredictionInput) -> PredictionExplanation:
        low_s = f"{prediction.predicted_views_low:,}"
        p50_s = f"{prediction.predicted_views_p50:,}"
        high_s = f"{prediction.predicted_views_high:,}"

        parts = [
            (
                f"For creator {prediction.creator_id} (item {prediction.item_id}), "
                f"the predicted view estimate is {p50_s} views "
                f"(range: {low_s} to {high_s} views)."
            ),
            (
                f"Recent baseline average: {prediction.baseline_recent_avg_views:,} views "
                f"(based on {prediction.sample_size_posts} prior post(s))."
            ),
        ]

        if prediction.lift_vs_baseline_pct is not None:
            parts.append(f"Estimated lift vs baseline: {prediction.lift_vs_baseline_pct:+.1f}%.")
        elif prediction.baseline_recent_avg_views == 0:
            parts.append("Lift vs baseline: unavailable (baseline is 0).")

        parts.append(f"Confidence level: {prediction.confidence_level}.")

        if prediction.data_source == "mock_stub":
            parts.append("Note: generated from a mock prediction stub, not a real trained model.")

        return PredictionExplanation(
            creator_id=prediction.creator_id,
            item_id=prediction.item_id,
            summary=" ".join(parts),
            provider=self.provider_name,
            is_mock=True,
            model_version=prediction.model_version,
            data_source=prediction.data_source,
            cited_values={
                "predicted_views_low": prediction.predicted_views_low,
                "predicted_views_p50": prediction.predicted_views_p50,
                "predicted_views_high": prediction.predicted_views_high,
                "baseline_recent_avg_views": prediction.baseline_recent_avg_views,
                "lift_vs_baseline_pct": prediction.lift_vs_baseline_pct,
                "confidence_level": prediction.confidence_level,
                "sample_size_posts": prediction.sample_size_posts,
                "data_source": prediction.data_source,
            },
        )
