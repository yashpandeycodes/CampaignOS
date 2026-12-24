"""Campaign allocation schemas and accounting invariants."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


class ViewsRange(BaseModel):
    model_config = ConfigDict(extra="forbid")

    low: int = Field(ge=0)
    p50: int = Field(ge=0)
    high: int = Field(ge=0)

    @model_validator(mode="after")
    def _validate_order(self) -> "ViewsRange":
        if not (self.low <= self.p50 <= self.high):
            raise ValueError("Expected views must satisfy low <= p50 <= high")
        return self


class ScenarioViewsEstimate(ViewsRange):
    is_calibrated_campaign_interval: Literal[False] = False
    note: str = Field(min_length=1)


class AllocationItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    creator_id: str = Field(min_length=1)
    display_alias: str = Field(min_length=1)
    posts_allocated: int = Field(ge=1)
    unit_price_inr: int = Field(gt=0)
    total_cost_inr: int = Field(gt=0)
    price_is_simulated: bool
    expected_views: ViewsRange
    expected_engagement_rate: float | None = Field(default=None, ge=0.0, le=1.0)
    share_of_budget_pct: float = Field(ge=0.0, le=100.0)
    selection_reason: str = Field(min_length=1)

    @model_validator(mode="after")
    def _validate_cost(self) -> "AllocationItem":
        if self.total_cost_inr != self.posts_allocated * self.unit_price_inr:
            raise ValueError("total_cost_inr must equal posts_allocated * unit_price_inr")
        return self


class SkippedCandidate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    creator_id: str = Field(min_length=1)
    display_alias: str = Field(min_length=1)
    reason: str = Field(min_length=1)


class AllocationResult(BaseModel):
    model_config = ConfigDict(extra="forbid")

    optimizer_status: Literal["optimal", "feasible", "infeasible", "mock_heuristic"]
    objective_used: str = Field(min_length=1)
    budget_inr: int = Field(gt=0)
    total_spend_inr: int = Field(ge=0)
    unallocated_budget_inr: int = Field(ge=0)
    scenario_views_estimate: ScenarioViewsEstimate
    expected_cpv_inr: float | None = Field(default=None, ge=0.0)
    allocations: list[AllocationItem]
    skipped_candidates: list[SkippedCandidate]
    tradeoffs: list[str]

    @model_validator(mode="after")
    def _validate_budget_invariants(self) -> "AllocationResult":
        summed_cost = sum(item.total_cost_inr for item in self.allocations)
        if self.total_spend_inr != summed_cost:
            raise ValueError("total_spend_inr must equal sum of allocation total_cost_inr")
        if self.unallocated_budget_inr != self.budget_inr - self.total_spend_inr:
            raise ValueError(
                "unallocated_budget_inr must equal budget_inr - total_spend_inr"
            )
        if self.unallocated_budget_inr < 0:
            raise ValueError("unallocated_budget_inr must be >= 0")
        return self
