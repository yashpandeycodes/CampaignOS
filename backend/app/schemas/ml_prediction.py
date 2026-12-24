"""ML prediction input and output schemas (Draft v1.0.0 — pending Member 1 sign-off)."""

from __future__ import annotations

from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from backend.app.schemas.common import ConfidenceLevel


class PredictionInputItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    item_id: str = Field(min_length=1)
    creator_id: str = Field(min_length=1)
    topic_tags: list[str] = Field(default_factory=list)
    content_format: str | None = None
    post_index: int | None = Field(default=None, ge=1)


class MLPredictionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    schema_version: Literal["1.0.0"] = "1.0.0"
    as_of_date: date
    target_metric: Literal["views"] = "views"
    interval_coverage: float = Field(default=0.80, gt=0.0, lt=1.0)
    items: list[PredictionInputItem] = Field(min_length=1)

    @model_validator(mode="after")
    def _validate_unique_item_ids(self) -> "MLPredictionRequest":
        seen: set[str] = set()
        for item in self.items:
            if item.item_id in seen:
                raise ValueError(f"Duplicate item_id in request: {item.item_id}")
            seen.add(item.item_id)
        return self


class CreatorPrediction(BaseModel):
    model_config = ConfigDict(extra="forbid")

    item_id: str = Field(min_length=1)
    creator_id: str = Field(min_length=1)
    predicted_views_low: int = Field(ge=0)
    predicted_views_p50: int = Field(ge=0)
    predicted_views_high: int = Field(ge=0)
    predicted_engagement_rate: float | None = Field(default=None, ge=0.0, le=1.0)
    baseline_recent_avg_views: int = Field(ge=0)
    lift_vs_baseline_pct: float | None = None
    confidence_level: ConfidenceLevel
    sample_size_posts: int = Field(ge=0)
    uncertainty_reason: str | None = None
    key_drivers: list[str] = Field(default_factory=list)
    data_source: Literal["trained_model", "mock_stub"]

    @model_validator(mode="after")
    def _validate_invariants(self) -> "CreatorPrediction":
        if not (
            self.predicted_views_low
            <= self.predicted_views_p50
            <= self.predicted_views_high
        ):
            raise ValueError(
                "Prediction quantiles must satisfy low <= p50 <= high"
            )
        if self.baseline_recent_avg_views == 0 and self.lift_vs_baseline_pct is not None:
            raise ValueError(
                "lift_vs_baseline_pct must be None when baseline_recent_avg_views == 0"
            )
        return self


class MLPredictionResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    schema_version: Literal["1.0.0"] = "1.0.0"
    model_name: str = Field(min_length=1)
    model_version: str = Field(min_length=1)
    is_mock: bool
    interval_coverage: float = Field(gt=0.0, lt=1.0)
    predictions: list[CreatorPrediction] = Field(min_length=1)
