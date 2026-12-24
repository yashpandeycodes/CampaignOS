"""Campaign plan response and health response schemas."""

from __future__ import annotations

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from backend.app.schemas.agents import AgentRecommendation, DisagreementRecord
from backend.app.schemas.allocation import AllocationResult
from backend.app.schemas.common import ObjectiveType, PlanStatus


class InterpretedGoal(BaseModel):
    model_config = ConfigDict(extra="forbid")

    summary: str = Field(min_length=1)
    inferred_topics: list[str]
    target_audience: str | None = None
    avoided_topics: list[str]
    objective: ObjectiveType


class ClarifyingQuestion(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question_id: str = Field(min_length=1)
    field_target: Literal["goal_text", "budget_inr", "constraint", "other"]
    question: str = Field(min_length=1)
    why_it_matters: str = Field(min_length=1)
    options: list[str] = Field(default_factory=list)


class PlanExplanation(BaseModel):
    model_config = ConfigDict(extra="forbid")

    headline: str = Field(min_length=1)
    why_this_plan: list[str]
    what_could_prove_it_wrong: list[str]
    simulated_data_notice: str = Field(min_length=1)


class PlanMetadata(BaseModel):
    model_config = ConfigDict(extra="forbid")

    ml_model_name: str
    ml_model_version: str
    ml_is_mock: bool
    llm_provider: str
    llm_is_mock: bool
    data_contains_simulated_fields: bool


class CampaignPlanResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    schema_version: Literal["1.0.0"] = "1.0.0"
    plan_id: str = Field(min_length=1)
    campaign_id: str = Field(min_length=1)
    parent_plan_id: str | None = None
    status: PlanStatus
    created_at: datetime
    approved_at: datetime | None = None
    as_of_date: date
    interpreted_goal: InterpretedGoal | None = None
    clarifying_questions: list[ClarifyingQuestion] = Field(default_factory=list)
    allocation: AllocationResult | None = None
    agent_recommendations: list[AgentRecommendation] = Field(default_factory=list)
    disagreements: list[DisagreementRecord] = Field(default_factory=list)
    plan_explanation: PlanExplanation | None = None
    metadata: PlanMetadata


class HealthResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: Literal["ok"] = "ok"
    schema_version: Literal["1.0.0"] = "1.0.0"
    ml_mode: Literal["mock", "live"]
    llm_mode: Literal["mock", "live"]
    optimizer_mode: Literal["mock_heuristic", "ortools"]
    creator_data_source: Literal["simulated", "real_dataset"]
