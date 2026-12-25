"""Typed interface aligned with ``contracts/ml_prediction.schema.json`` (v1.0.0).

Defines the grounded per-creator explanation contract handed to the LLM layer
without modifying Member 1B or Member 2 files.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Mapping, Protocol

ALLOWED_CONFIDENCE = {"low", "medium", "high"}
ALLOWED_DATA_SOURCES = {"trained_model", "mock_stub"}


@dataclass(frozen=True)
class PredictionInput:
    """Validated v1.0.0 ``CreatorPrediction`` payload handed to the LLM layer."""

    item_id: str
    creator_id: str
    predicted_views_low: int
    predicted_views_p50: int
    predicted_views_high: int
    baseline_recent_avg_views: int
    lift_vs_baseline_pct: float | None
    confidence_level: str
    sample_size_posts: int
    data_source: str
    model_version: str | None = None

    @classmethod
    def from_dict(
        cls,
        payload: Mapping[str, Any],
        *,
        model_version: str | None = None,
    ) -> "PredictionInput":
        required = (
            "item_id",
            "creator_id",
            "predicted_views_low",
            "predicted_views_p50",
            "predicted_views_high",
            "baseline_recent_avg_views",
            "confidence_level",
            "sample_size_posts",
            "data_source",
        )
        missing = [k for k in required if k not in payload or payload[k] is None]
        if missing:
            raise ValueError(f"Missing required prediction fields: {missing}")

        low = int(payload["predicted_views_low"])
        p50 = int(payload["predicted_views_p50"])
        high = int(payload["predicted_views_high"])
        if not (0 <= low <= p50 <= high):
            raise ValueError(
                "Invalid quantile ordering: expected "
                "0 <= predicted_views_low <= predicted_views_p50 <= predicted_views_high"
            )

        baseline = int(payload["baseline_recent_avg_views"])
        if baseline < 0:
            raise ValueError("baseline_recent_avg_views must be >= 0")

        sample_size = int(payload["sample_size_posts"])
        if sample_size < 0:
            raise ValueError("sample_size_posts must be >= 0")

        lift_raw = payload.get("lift_vs_baseline_pct")
        lift = None if lift_raw is None else float(lift_raw)
        if baseline == 0 and lift is not None:
            raise ValueError("lift_vs_baseline_pct must be null when baseline_recent_avg_views == 0")

        confidence = str(payload["confidence_level"])
        if confidence not in ALLOWED_CONFIDENCE:
            raise ValueError(f"confidence_level must be one of {sorted(ALLOWED_CONFIDENCE)}")

        data_source = str(payload["data_source"])
        if data_source not in ALLOWED_DATA_SOURCES:
            raise ValueError(f"data_source must be one of {sorted(ALLOWED_DATA_SOURCES)}")

        resolved_version = model_version if model_version is not None else payload.get("model_version")
        return cls(
            item_id=str(payload["item_id"]),
            creator_id=str(payload["creator_id"]),
            predicted_views_low=low,
            predicted_views_p50=p50,
            predicted_views_high=high,
            baseline_recent_avg_views=baseline,
            lift_vs_baseline_pct=lift,
            confidence_level=confidence,
            sample_size_posts=sample_size,
            data_source=data_source,
            model_version=None if resolved_version is None else str(resolved_version),
        )


@dataclass(frozen=True)
class PredictionExplanation:
    """Structured explanation strictly grounded in ``PredictionInput``."""

    creator_id: str
    item_id: str
    summary: str
    provider: str
    is_mock: bool
    model_version: str | None
    data_source: str
    cited_values: dict[str, Any]


class PredictionExplainer(Protocol):
    """Protocol implemented by mock and real LLM explainers."""

    def explain(self, prediction: PredictionInput) -> PredictionExplanation:
        ...
