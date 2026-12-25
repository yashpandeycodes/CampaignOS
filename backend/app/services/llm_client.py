"""LLM client protocol, deterministic mock stub, and Member 4 grounded adapter."""

from __future__ import annotations

import json
import logging
import re
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any, Protocol

from pydantic import BaseModel, ConfigDict, Field, ValidationError

from backend.app.llm import MockPredictionExplainer, PredictionExplainer, PredictionInput
from backend.app.schemas.agents import AgentRecommendation, DisagreementRecord
from backend.app.schemas.allocation import AllocationResult
from backend.app.schemas.common import ObjectiveType
from backend.app.schemas.errors import DomainError
from backend.app.schemas.ml_prediction import CreatorPrediction
from backend.app.schemas.plan import InterpretedGoal, PlanExplanation

logger = logging.getLogger("campaignos.llm")


@dataclass(frozen=True)
class ParsedGoalResult:
    interpreted_goal: InterpretedGoal
    inferred_budget_inr: int | None
    is_mock: bool


@dataclass(frozen=True)
class ParsedRefinementResult:
    budget_inr: int | None
    excluded_creator_ids: list[str]
    pinned_creator_ids: list[str]
    ask_about_creator_id: str | None
    max_posts_per_creator: int | None
    notes: str
    is_mock: bool


class LLMClientProtocol(Protocol):
    provider_name: str
    is_mock: bool

    def parse_goal(self, goal_text: str, budget_inr: int | None) -> ParsedGoalResult: ...

    def parse_refinement(
        self, instruction_text: str, current_budget_inr: int
    ) -> ParsedRefinementResult: ...

    def explain_plan(
        self,
        interpreted_goal: InterpretedGoal,
        allocation: AllocationResult,
        recommendations: list[AgentRecommendation],
        disagreements: list[DisagreementRecord],
        asked_about_creator_id: str | None = None,
    ) -> PlanExplanation: ...


class _StructuredGoalPayload(BaseModel):
    """Strict schema validating any external LLM goal-parsing JSON output."""

    model_config = ConfigDict(extra="forbid")

    summary: str = Field(min_length=1)
    inferred_topics: list[str] = Field(min_length=1)
    target_audience: str | None = None
    avoided_topics: list[str] = Field(default_factory=list)
    objective: ObjectiveType = "views"
    inferred_budget_inr: int | None = Field(default=None, gt=0)


class _StructuredRefinementPayload(BaseModel):
    """Strict schema validating any external LLM refinement JSON output."""

    model_config = ConfigDict(extra="forbid")

    budget_inr: int | None = Field(default=None, gt=0)
    excluded_creator_ids: list[str] = Field(default_factory=list)
    pinned_creator_ids: list[str] = Field(default_factory=list)
    ask_about_creator_id: str | None = None
    max_posts_per_creator: int | None = Field(default=None, ge=1, le=10)
    notes: str = Field(default="")


_SAFE_CREATOR_ID_RE = re.compile(r"^cr_[a-zA-Z0-9_-]+$")
_KNOWN_TOPICS = (
    "skincare",
    "sunscreen",
    "college",
    "tutorial",
    "tutorials",
    "beauty",
    "fitness",
    "outdoors",
    "summer",
    "lifestyle",
    "budget",
    "science",
    "travel",
)


def _extract_budget_inr(text: str) -> int | None:
    lakh_match = re.search(
        r"(?:₹|inr\s*|rs\.?\s*)?(\d+(?:\.\d+)?)\s*(?:lakhs?|lacs?|l)\b",
        text,
        flags=re.IGNORECASE,
    )
    if lakh_match:
        return int(round(float(lakh_match.group(1)) * 100_000))
    rupee_match = re.search(r"(?:₹|inr\s*|rs\.?\s*)([\d,]+)", text, flags=re.IGNORECASE)
    if rupee_match:
        digits = rupee_match.group(1).replace(",", "")
        if digits.isdigit() and int(digits) > 0:
            return int(digits)
    return None


def _sanitize_creator_ids(ids: list[str]) -> list[str]:
    clean: list[str] = []
    for raw in ids:
        cid = raw.strip()
        if not _SAFE_CREATOR_ID_RE.match(cid):
            raise DomainError(
                code="UPSTREAM_UNAVAILABLE",
                message=f"LLM returned invalid creator identifier '{cid}'.",
                status_code=503,
                details=[{"field": "creator_id", "value": cid}],
            )
        if cid not in clean:
            clean.append(cid)
    return clean


def _parse_json_object(raw: str | dict[str, Any]) -> dict[str, Any]:
    if isinstance(raw, dict):
        return raw
    if isinstance(raw, str):
        try:
            parsed = json.loads(raw)
        except json.JSONDecodeError as exc:
            raise DomainError(
                code="UPSTREAM_UNAVAILABLE",
                message="LLM returned malformed JSON output.",
                status_code=503,
                details=[{"error": "invalid_json"}],
            ) from exc
        if not isinstance(parsed, dict):
            raise DomainError(
                code="UPSTREAM_UNAVAILABLE",
                message="LLM output must be a JSON object.",
                status_code=503,
                details=[{"error": "expected_object"}],
            )
        return parsed
    raise DomainError(
        code="UPSTREAM_UNAVAILABLE",
        message="LLM output has unsupported type.",
        status_code=503,
        details=[{"error": "invalid_type"}],
    )


class MockLLMClient:
    """Deterministic keyword parser & template explainer with zero external API calls."""

    provider_name = "mock_stub"
    is_mock = True

    def parse_goal(self, goal_text: str, budget_inr: int | None) -> ParsedGoalResult:
        lower = goal_text.lower()
        topics: list[str] = []
        for token in _KNOWN_TOPICS:
            if token in lower:
                norm = "tutorial" if token == "tutorials" else token
                if norm not in topics:
                    topics.append(norm)
        if not topics:
            topics = ["skincare"]

        objective: ObjectiveType = "views"
        if "engagement" in lower or "community" in lower:
            objective = "engagement"
        elif "balanced" in lower:
            objective = "balanced"

        audience = "college students" if "college" in lower or "student" in lower else None
        inferred_budget = budget_inr if budget_inr is not None else _extract_budget_inr(goal_text)

        return ParsedGoalResult(
            interpreted_goal=InterpretedGoal(
                summary=goal_text.strip(),
                inferred_topics=topics,
                target_audience=audience,
                avoided_topics=[],
                objective=objective,
            ),
            inferred_budget_inr=inferred_budget,
            is_mock=True,
        )

    def parse_refinement(
        self, instruction_text: str, current_budget_inr: int
    ) -> ParsedRefinementResult:
        del current_budget_inr
        lower = instruction_text.lower()
        new_budget = _extract_budget_inr(instruction_text)
        excluded = re.findall(r"(?:exclude|remove|drop|skip)\s+(cr_\d+)", lower)
        pinned = re.findall(r"(?:pin|include|keep|add)\s+(cr_\d+)", lower)
        why_match = re.search(r"why\s+not\s+(cr_\d+)", lower)
        asked: str | None = why_match.group(1) if why_match else None

        max_posts: int | None = None
        posts_match = re.search(r"max\s*(\d+)\s*post", lower)
        if posts_match:
            val = int(posts_match.group(1))
            if 1 <= val <= 10:
                max_posts = val

        return ParsedRefinementResult(
            budget_inr=new_budget,
            excluded_creator_ids=excluded,
            pinned_creator_ids=pinned,
            ask_about_creator_id=asked,
            max_posts_per_creator=max_posts,
            notes="Parsed deterministically by MockLLMClient.",
            is_mock=True,
        )

    def explain_plan(
        self,
        interpreted_goal: InterpretedGoal,
        allocation: AllocationResult,
        recommendations: list[AgentRecommendation],
        disagreements: list[DisagreementRecord],
        asked_about_creator_id: str | None = None,
    ) -> PlanExplanation:
        del interpreted_goal, recommendations
        why = [
            (
                f"Allocated ₹{allocation.total_spend_inr:,} of ₹{allocation.budget_inr:,} "
                f"across {len(allocation.allocations)} creator(s) using deterministic mock heuristic."
            ),
            (
                f"Summed scenario p50 estimate is {allocation.scenario_views_estimate.p50:,} views "
                "(not a calibrated campaign-level 80% interval)."
            ),
        ]
        if disagreements:
            why.append(
                f"Detected {len(disagreements)} agent disagreement(s) and flagged them for review."
            )
        if asked_about_creator_id:
            skipped_match = next(
                (s for s in allocation.skipped_candidates if s.creator_id == asked_about_creator_id),
                None,
            )
            if skipped_match:
                why.append(f"Regarding {asked_about_creator_id}: {skipped_match.reason}")

        return PlanExplanation(
            headline=(
                f"Mock draft plan allocates ₹{allocation.total_spend_inr:,} "
                f"of ₹{allocation.budget_inr:,} ({len(allocation.allocations)} creator(s))."
            ),
            why_this_plan=why,
            what_could_prove_it_wrong=[
                "Phase 1–5 default uses deterministic mock LLM parsing/explanations.",
                "Creator pricing and profiles are synthetic placeholders.",
                "Campaign-level summed views are scenario estimates, not calibrated intervals.",
            ],
            simulated_data_notice=(
                "CONTAINS SIMULATED DATA: Creator profiles/prices are synthetic, "
                "and LLM parsing/explanations are mocked."
            ),
        )


class GroundedLLMClient:
    """Adapter connecting Member 4's grounded PredictionExplainer to LLMClientProtocol.

    - Treats all user text as untrusted input.
    - Strictly validates structured parser outputs via Pydantic (extra='forbid').
    - Never computes or overwrites numeric optimizer/ML fields.
    - Never silently falls back to mock unless allow_mock_fallback=True.
    - Never stores or exposes API keys in outputs or error messages.
    """

    def __init__(
        self,
        explainer: PredictionExplainer | None = None,
        goal_parser: Callable[[str, int | None], str | dict[str, Any]] | None = None,
        refinement_parser: Callable[[str, int], str | dict[str, Any]] | None = None,
        fallback_client: LLMClientProtocol | None = None,
        allow_mock_fallback: bool = False,
        provider_name: str = "member4_mock_explainer",
        is_mock: bool = True,
    ) -> None:
        self._explainer: PredictionExplainer = explainer or MockPredictionExplainer()
        self._goal_parser = goal_parser
        self._refinement_parser = refinement_parser
        self._fallback_client = fallback_client or MockLLMClient()
        self._allow_mock_fallback = allow_mock_fallback
        self._base_provider_name = provider_name
        self._base_is_mock = is_mock
        self.provider_name = provider_name
        self.is_mock = is_mock
        self.last_fallback_warning: str | None = None

    def _safe_error(self, message: str, error_code: str) -> DomainError:
        return DomainError(
            code="UPSTREAM_UNAVAILABLE",
            message=message,
            status_code=503,
            details=[{"error": error_code, "mock_fallback_enabled": self._allow_mock_fallback}],
        )

    def parse_goal(self, goal_text: str, budget_inr: int | None) -> ParsedGoalResult:
        if self._goal_parser is None:
            result = self._fallback_client.parse_goal(goal_text, budget_inr)
            self.is_mock = True
            return result

        try:
            raw = self._goal_parser(goal_text, budget_inr)
            data = _parse_json_object(raw)
            parsed = _StructuredGoalPayload.model_validate(data)
        except TimeoutError:
            if self._allow_mock_fallback:
                self.last_fallback_warning = "Goal parser timed out; mock fallback used."
                self.provider_name = "mock_stub_fallback"
                self.is_mock = True
                return self._fallback_client.parse_goal(goal_text, budget_inr)
            raise self._safe_error("LLM goal parsing timed out.", "timeout")
        except DomainError as exc:
            if self._allow_mock_fallback:
                self.last_fallback_warning = f"{exc.message} Mock fallback used."
                self.provider_name = "mock_stub_fallback"
                self.is_mock = True
                return self._fallback_client.parse_goal(goal_text, budget_inr)
            raise
        except ValidationError as exc:
            fields = [".".join(str(p) for p in err.get("loc", [])) for err in exc.errors()]
            logger.warning("LLM goal parser validation error fields=%s", fields)
            if self._allow_mock_fallback:
                self.last_fallback_warning = "LLM goal parser returned invalid schema; mock fallback used."
                self.provider_name = "mock_stub_fallback"
                self.is_mock = True
                return self._fallback_client.parse_goal(goal_text, budget_inr)
            raise DomainError(
                code="UPSTREAM_UNAVAILABLE",
                message="LLM goal parsing failed or returned invalid structured output.",
                status_code=503,
                details=[
                    {
                        "error": "validation_error",
                        "invalid_fields": fields,
                        "mock_fallback_enabled": self._allow_mock_fallback,
                    }
                ],
            ) from exc
        except Exception as exc:
            logger.warning("LLM goal parser failed error_type=%s", type(exc).__name__)
            if self._allow_mock_fallback:
                self.last_fallback_warning = "LLM goal parser failed; mock fallback used."
                self.provider_name = "mock_stub_fallback"
                self.is_mock = True
                return self._fallback_client.parse_goal(goal_text, budget_inr)
            raise DomainError(
                code="UPSTREAM_UNAVAILABLE",
                message="LLM goal parsing failed or returned invalid structured output.",
                status_code=503,
                details=[
                    {
                        "error": "provider_error",
                        "error_type": type(exc).__name__,
                        "mock_fallback_enabled": self._allow_mock_fallback,
                    }
                ],
            ) from exc

        resolved_budget = budget_inr if budget_inr is not None else parsed.inferred_budget_inr
        self.provider_name = self._base_provider_name
        self.is_mock = self._base_is_mock
        self.last_fallback_warning = None
        return ParsedGoalResult(
            interpreted_goal=InterpretedGoal(
                summary=parsed.summary,
                inferred_topics=parsed.inferred_topics,
                target_audience=parsed.target_audience,
                avoided_topics=parsed.avoided_topics,
                objective=parsed.objective,
            ),
            inferred_budget_inr=resolved_budget,
            is_mock=self.is_mock,
        )

    def parse_refinement(
        self, instruction_text: str, current_budget_inr: int
    ) -> ParsedRefinementResult:
        if self._refinement_parser is None:
            result = self._fallback_client.parse_refinement(instruction_text, current_budget_inr)
            self.is_mock = True
            return result

        try:
            raw = self._refinement_parser(instruction_text, current_budget_inr)
            data = _parse_json_object(raw)
            parsed = _StructuredRefinementPayload.model_validate(data)
            excluded = _sanitize_creator_ids(parsed.excluded_creator_ids)
            pinned = _sanitize_creator_ids(parsed.pinned_creator_ids)
            asked = (
                _sanitize_creator_ids([parsed.ask_about_creator_id])[0]
                if parsed.ask_about_creator_id
                else None
            )
        except TimeoutError:
            if self._allow_mock_fallback:
                self.last_fallback_warning = "Refinement parser timed out; mock fallback used."
                self.provider_name = "mock_stub_fallback"
                self.is_mock = True
                return self._fallback_client.parse_refinement(instruction_text, current_budget_inr)
            raise self._safe_error("LLM refinement parsing timed out.", "timeout")
        except DomainError as exc:
            if self._allow_mock_fallback:
                self.last_fallback_warning = f"{exc.message} Mock fallback used."
                self.provider_name = "mock_stub_fallback"
                self.is_mock = True
                return self._fallback_client.parse_refinement(instruction_text, current_budget_inr)
            raise
        except (ValidationError, Exception):
            if self._allow_mock_fallback:
                self.last_fallback_warning = "LLM refinement parser failed; mock fallback used."
                self.provider_name = "mock_stub_fallback"
                self.is_mock = True
                return self._fallback_client.parse_refinement(instruction_text, current_budget_inr)
            raise self._safe_error(
                "LLM refinement parsing failed or returned invalid structured output.",
                "provider_or_validation_error",
            )

        self.provider_name = self._base_provider_name
        self.is_mock = self._base_is_mock
        self.last_fallback_warning = None
        return ParsedRefinementResult(
            budget_inr=parsed.budget_inr,
            excluded_creator_ids=excluded,
            pinned_creator_ids=pinned,
            ask_about_creator_id=asked,
            max_posts_per_creator=parsed.max_posts_per_creator,
            notes=parsed.notes,
            is_mock=self.is_mock,
        )

    def explain_plan(
        self,
        interpreted_goal: InterpretedGoal,
        allocation: AllocationResult,
        recommendations: list[AgentRecommendation],
        disagreements: list[DisagreementRecord],
        asked_about_creator_id: str | None = None,
        predictions_by_creator: dict[str, CreatorPrediction] | None = None,
    ) -> PlanExplanation:
        del interpreted_goal, recommendations
        why: list[str] = [
            (
                f"Allocated ₹{allocation.total_spend_inr:,} of ₹{allocation.budget_inr:,} "
                f"across {len(allocation.allocations)} creator(s) via {allocation.optimizer_status} "
                f"({allocation.objective_used})."
            ),
            (
                f"Summed scenario p50 estimate is {allocation.scenario_views_estimate.p50:,} views "
                "(not a calibrated campaign-level 80% interval)."
            ),
        ]

        # Delegate per-creator explanation strictly to Member 4's grounded PredictionExplainer.
        used_mock = self._base_is_mock
        had_fallback = False
        for item in allocation.allocations:
            pred = predictions_by_creator.get(item.creator_id) if predictions_by_creator else None
            if pred is not None:
                pred_input = PredictionInput.from_dict(pred.model_dump())
                try:
                    exp = self._explainer.explain(pred_input)
                    used_mock = used_mock or exp.is_mock
                    why.append(exp.summary)
                except Exception:
                    if not self._allow_mock_fallback:
                        raise self._safe_error(
                            "Member 4 explanation provider failed.",
                            "explainer_error",
                        )
                    used_mock = True
                    had_fallback = True
                    self.last_fallback_warning = "Explainer failed; fallback summary used."
                    why.append(
                        f"Creator {item.creator_id}: {item.posts_allocated} post(s) allocated "
                        f"at ₹{item.unit_price_inr:,}/post (deterministic fallback summary)."
                    )

        if disagreements:
            why.append(
                f"Detected {len(disagreements)} specialist disagreement(s); original agent warnings preserved."
            )
        if asked_about_creator_id:
            skipped_match = next(
                (s for s in allocation.skipped_candidates if s.creator_id == asked_about_creator_id),
                None,
            )
            if skipped_match:
                why.append(f"Regarding {asked_about_creator_id}: {skipped_match.reason}")

        if had_fallback:
            self.provider_name = "mock_stub_fallback"
        else:
            self.provider_name = self._base_provider_name
            self.last_fallback_warning = None
        self.is_mock = used_mock
        notice = (
            "CONTAINS MOCK LLM EXPLANATION: Generated deterministically without inventing numbers."
            if used_mock
            else "Generated by configured LLM provider using strictly grounded backend/ML figures."
        )
        return PlanExplanation(
            headline=(
                f"Plan allocates ₹{allocation.total_spend_inr:,} of ₹{allocation.budget_inr:,} "
                f"across {len(allocation.allocations)} creator(s)."
            ),
            why_this_plan=why,
            what_could_prove_it_wrong=[
                "Creator prices in the current catalog are simulated placeholders.",
                "Campaign-level summed views are scenario estimates, not calibrated intervals.",
                "Observed historical performance can shift over time.",
            ],
            simulated_data_notice=notice,
        )
