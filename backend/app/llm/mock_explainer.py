"""Deterministic, API-key-free mock explainer for CampaignOS.

Formats structured prediction values without inventing metrics or modifying
any upstream estimate. Always sets ``is_mock=True`` so callers can label it.
"""
from __future__ import annotations

from .interface import PredictionExplanation, PredictionInput


def _fmt_views(value: float) -> str:
    return f"{int(round(value)):,}"


class MockPredictionExplainer:
    """Template-based explainer used when ``CAMPAIGNOS_LLM_PROVIDER=mock``."""

    provider_name = "mock-template-v1"

    def explain(self, prediction: PredictionInput) -> PredictionExplanation:
        low_s = _fmt_views(prediction.low_views)
        p50_s = _fmt_views(prediction.p50_views)
        high_s = _fmt_views(prediction.high_views)

        parts = [
            (
                f"For creator {prediction.creator_id} (item {prediction.item_id}), "
                f"the predicted view estimate is {p50_s} views "
                f"(range: {low_s} to {high_s} views)."
            )
        ]

        if prediction.historical_baseline is not None:
            parts.append(
                f"Historical baseline: {_fmt_views(prediction.historical_baseline)} views."
            )
        else:
            parts.append("Historical baseline: unavailable (no eligible prior history).")

        if prediction.confidence is not None:
            parts.append(f"Confidence metadata: {prediction.confidence}.")

        if prediction.model_version.startswith("mock"):
            parts.append("Note: generated from a mock prediction fixture, not a real trained model.")

        return PredictionExplanation(
            creator_id=prediction.creator_id,
            item_id=prediction.item_id,
            summary=" ".join(parts),
            provider=self.provider_name,
            is_mock=True,
            model_version=prediction.model_version,
            cited_values={
                "low_views": prediction.low_views,
                "p50_views": prediction.p50_views,
                "high_views": prediction.high_views,
                "historical_baseline": prediction.historical_baseline,
                "confidence": prediction.confidence,
            },
        )
