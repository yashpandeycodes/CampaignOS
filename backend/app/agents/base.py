"""Shared agent interfaces, cutoff-safe helpers, and deterministic time-bucket type."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from typing import Protocol

from backend.app.schemas.agents import AgentRecommendation
from backend.app.schemas.creator import CreatorProfile, PostRecord
from backend.app.schemas.ml_prediction import CreatorPrediction


@dataclass(frozen=True)
class TopicTimeBucket:
    """Single historical observation for a topic at or before as_of_date."""

    bucket_date: date
    topic: str
    value: float


class SpecialistAgentProtocol(Protocol):
    """Stable interface implemented by all three CampaignOS specialist agents."""

    agent_name: str

    def evaluate(
        self,
        creators: list[CreatorProfile],
        predictions_by_creator: dict[str, CreatorPrediction],
        inferred_topics: list[str],
    ) -> list[AgentRecommendation]: ...


def posts_on_or_before(
    creator: CreatorProfile,
    as_of_date: date | None,
) -> list[PostRecord]:
    """Return creator posts strictly safe for planning cutoff date."""
    posts = list(creator.recent_posts)
    if as_of_date is not None:
        posts = [p for p in posts if p.published_at.date() <= as_of_date]
    return sorted(posts, key=lambda p: (p.published_at, p.post_id))
