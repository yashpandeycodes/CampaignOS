"""Specialist agent recommendation, evidence, and disagreement schemas."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from backend.app.schemas.common import AgentName, ConfidenceLevel, DataSource, Verdict


class EvidenceItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    metric_name: str = Field(min_length=1)
    value: int | float | str | bool
    unit: str | None = None
    source: DataSource
    note: str | None = None


class AgentRecommendation(BaseModel):
    model_config = ConfigDict(extra="forbid")

    creator_id: str = Field(min_length=1)
    agent: AgentName
    verdict: Verdict
    score: float | None = Field(default=None, ge=0.0, le=1.0)
    confidence_level: ConfidenceLevel
    summary: str = Field(min_length=1)
    evidence: list[EvidenceItem]
    is_mock: bool


class DisagreementRecord(BaseModel):
    model_config = ConfigDict(extra="forbid")

    creator_id: str = Field(min_length=1)
    agents_involved: list[AgentName] = Field(min_length=2)
    description: str = Field(min_length=1)
    resolution: str = Field(min_length=1)
    impact_on_plan: Literal["reduced_allocation", "excluded", "kept_with_warning"]
