"""Typed, contract-neutral interface for grounded ML prediction explanations.

Matches the current provisional prediction payload emitted by ``ml.predict.predict``
without modifying Member 1B or Member 2 contracts.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Mapping, Protocol


@dataclass(frozen=True)
class PredictionInput:
    """Validated numeric prediction payload handed to the LLM layer."""

    creator_id: str
    item_id: str
    low_views: float
    p50_views: float
    high_views: float
    historical_baseline: float | None
    confidence: str | None
    model_version: str

    @classmethod
    def from_dict(cls, payload: Mapping[str, Any]) -> "PredictionInput":
        required = ("creator_id", "item_id", "low_views", "p50_views", "high_views", "model_version")
        missing = [k for k in required if k not in payload or payload[k] is None]
        if missing:
            raise ValueError(f"Missing required prediction fields: {missing}")

        low = float(payload["low_views"])
        p50 = float(payload["p50_views"])
        high = float(payload["high_views"])
        if not (low <= p50 <= high):
            raise ValueError("Invalid quantile ordering: expected low_views <= p50_views <= high_views")

        baseline_raw = payload.get("historical_baseline")
        baseline = None if baseline_raw is None else float(baseline_raw)

        confidence_raw = payload.get("confidence")
        confidence = None if confidence_raw is None else str(confidence_raw)

        return cls(
            creator_id=str(payload["creator_id"]),
            item_id=str(payload["item_id"]),
            low_views=low,
            p50_views=p50,
            high_views=high,
            historical_baseline=baseline,
            confidence=confidence,
            model_version=str(payload["model_version"]),
        )


@dataclass(frozen=True)
class PredictionExplanation:
    """Structured explanation strictly grounded in ``PredictionInput``."""

    creator_id: str
    item_id: str
    summary: str
    provider: str
    is_mock: bool
    model_version: str
    cited_values: dict[str, Any]


class PredictionExplainer(Protocol):
    """Protocol implemented by mock and real LLM explainers."""

    def explain(self, prediction: PredictionInput) -> PredictionExplanation:
        ...
