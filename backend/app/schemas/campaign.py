"""Request schemas for campaign planning, clarification, refinement, and approval."""

from __future__ import annotations

from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from backend.app.schemas.common import ConfidenceLevel, ObjectiveType


class BrandContext(BaseModel):
    model_config = ConfigDict(extra="forbid")

    brand_name: str | None = None
    industry: str | None = None
    target_audience: str | None = None
    topics_prefer: list[str] = Field(default_factory=list)
    topics_avoid: list[str] = Field(default_factory=list)


class PlanConstraints(BaseModel):
    model_config = ConfigDict(extra="forbid")

    max_creators: int | None = Field(default=None, ge=1)
    max_posts_per_creator: int | None = Field(default=None, ge=1, le=10)
    min_confidence: ConfidenceLevel | None = None
    excluded_creator_ids: list[str] = Field(default_factory=list)
    pinned_creator_ids: list[str] = Field(default_factory=list)
    max_share_per_creator: float | None = Field(default=None, gt=0.0, le=1.0)


class ClarificationAnswer(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question_id: str = Field(min_length=1)
    answer: str = Field(min_length=1)


class RequestMetadata(BaseModel):
    model_config = ConfigDict(extra="forbid")

    session_id: str | None = None
    client_turn: int | None = Field(default=None, ge=1)


class CampaignPlanRequest(BaseModel):
    """Initial intake payload.

    Both goal_text and budget_inr are optional so incomplete requests can return
    status='needs_clarification' instead of failing with a hard validation error.
    """

    model_config = ConfigDict(extra="forbid")

    schema_version: Literal["1.0.0"] = "1.0.0"
    campaign_id: str | None = None
    goal_text: str | None = None
    budget_inr: int | None = Field(default=None, gt=0)
    as_of_date: date | None = None
    objective: ObjectiveType | None = None
    brand_context: BrandContext | None = None
    constraints: PlanConstraints | None = None
    clarification_answers: list[ClarificationAnswer] = Field(default_factory=list)
    request_metadata: RequestMetadata | None = None


class PlanClarifyRequest(BaseModel):
    """Answers to clarifying questions. Path plan_id is the source of truth."""

    model_config = ConfigDict(extra="forbid")

    goal_text: str | None = None
    budget_inr: int | None = Field(default=None, gt=0)
    answers: list[ClarificationAnswer] = Field(default_factory=list)


class ParsedRefinementOverrides(BaseModel):
    model_config = ConfigDict(extra="forbid")

    budget_inr: int | None = Field(default=None, gt=0)
    excluded_creator_ids: list[str] = Field(default_factory=list)
    pinned_creator_ids: list[str] = Field(default_factory=list)
    ask_about_creator_id: str | None = None
    max_posts_per_creator: int | None = Field(default=None, ge=1, le=10)
    max_creators: int | None = Field(default=None, ge=1)


class PlanRefineRequest(BaseModel):
    """Pushback / adjustment request. Path plan_id is the source of truth."""

    model_config = ConfigDict(extra="forbid")

    instruction_text: str = Field(min_length=1)
    parsed_overrides: ParsedRefinementOverrides | None = None


class PlanApproveRequest(BaseModel):
    """Approval request. Path plan_id is the source of truth."""

    model_config = ConfigDict(extra="forbid")

    approved_by: str | None = None
    approval_note: str | None = None
