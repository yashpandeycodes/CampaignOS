"""LLM client protocol and deterministic Phase 1 mock implementation."""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Protocol

from backend.app.schemas.agents import AgentRecommendation, DisagreementRecord
from backend.app.schemas.allocation import AllocationResult
from backend.app.schemas.plan import InterpretedGoal, PlanExplanation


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
    lakh_match = re.search(r"(\d+(?:\.\d+)?)\s*lakh", text, flags=re.IGNORECASE)
    if lakh_match:
        return int(round(float(lakh_match.group(1)) * 100_000))
    rupee_match = re.search(r"(?:₹|inr\s*|rs\.?\s*)([\d,]+)", text, flags=re.IGNORECASE)
    if rupee_match:
        digits = rupee_match.group(1).replace(",", "")
        if digits.isdigit() and int(digits) > 0:
            return int(digits)
    return None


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

        objective = "views"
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
                objective=objective,  # type: ignore[arg-type]
            ),
            inferred_budget_inr=inferred_budget,
            is_mock=True,
        )

    def parse_refinement(
        self, instruction_text: str, current_budget_inr: int
    ) -> ParsedRefinementResult:
        lower = instruction_text.lower()
        new_budget = _extract_budget_inr(instruction_text)
        creator_ids = re.findall(r"cr_\d+", lower)
        excluded: list[str] = []
        pinned: list[str] = []
        asked: str | None = None

        if any(word in lower for word in ("exclude", "remove", "drop", "skip")):
            excluded = creator_ids
        elif any(word in lower for word in ("pin", "include", "keep", "add")):
            pinned = creator_ids
        elif "why not" in lower and creator_ids:
            asked = creator_ids[0]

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
                why.append(
                    f"Regarding {asked_about_creator_id}: {skipped_match.reason}"
                )

        return PlanExplanation(
            headline=(
                f"Mock draft plan allocates ₹{allocation.total_spend_inr:,} "
                f"of ₹{allocation.budget_inr:,} ({len(allocation.allocations)} creator(s))."
            ),
            why_this_plan=why,
            what_could_prove_it_wrong=[
                "Phase 1 uses deterministic mock predictions instead of Member 1's trained model.",
                "Creator pricing and profiles are synthetic placeholders.",
                "Campaign-level summed views are scenario estimates, not calibrated intervals.",
            ],
            simulated_data_notice=(
                "CONTAINS SIMULATED DATA: Creator profiles/prices are synthetic, "
                "ML predictions are deterministic mock stubs, and LLM output is mocked."
            ),
        )
