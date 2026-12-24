"""Simple in-memory repository for Phase 1 creators and plans."""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

from backend.app.schemas.campaign import PlanConstraints
from backend.app.schemas.creator import CreatorProfile
from backend.app.schemas.plan import CampaignPlanResponse


@dataclass
class PlanContext:
    """Internal state retained so /clarify and /refine can recompute cleanly."""

    plan: CampaignPlanResponse
    goal_text: str | None
    budget_inr: int | None
    objective: str | None
    constraints: PlanConstraints
    topics_avoid: list[str]


class MemoryStore:
    """Deterministic dict-backed store for isolated Phase 1 development."""

    def __init__(self, creators_path: Path | None = None) -> None:
        self._creators: dict[str, CreatorProfile] = {}
        self._plans: dict[str, PlanContext] = {}
        if creators_path is not None:
            self.load_creators_from_json(creators_path)

    def load_creators_from_json(self, path: Path) -> None:
        raw_items = json.loads(path.read_text(encoding="utf-8"))
        for item in raw_items:
            profile = CreatorProfile.model_validate(item)
            self._creators[profile.creator_id] = profile

    def list_creators(
        self,
        topic: str | None = None,
        platform: str | None = None,
    ) -> list[CreatorProfile]:
        results = sorted(self._creators.values(), key=lambda c: c.creator_id)
        if platform:
            plat_lower = platform.lower()
            results = [c for c in results if c.platform.lower() == plat_lower]
        if topic:
            topic_lower = topic.lower()
            results = [
                c
                for c in results
                if any(topic_lower == t.lower() for t in c.primary_topics)
            ]
        return results

    def get_creator(self, creator_id: str) -> CreatorProfile | None:
        return self._creators.get(creator_id)

    def save_plan_context(self, context: PlanContext) -> None:
        self._plans[context.plan.plan_id] = context

    def get_plan_context(self, plan_id: str) -> PlanContext | None:
        return self._plans.get(plan_id)

    def get_plan(self, plan_id: str) -> CampaignPlanResponse | None:
        ctx = self._plans.get(plan_id)
        return ctx.plan if ctx else None
