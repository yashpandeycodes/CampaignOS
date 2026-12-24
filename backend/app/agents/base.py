"""Agent interfaces and deterministic Phase 1 mock stubs."""

from __future__ import annotations

from typing import Protocol

from backend.app.schemas.agents import (
    AgentRecommendation,
    DisagreementRecord,
    EvidenceItem,
)
from backend.app.schemas.creator import CreatorProfile
from backend.app.schemas.ml_prediction import CreatorPrediction


class SpecialistAgentProtocol(Protocol):
    agent_name: str

    def evaluate(
        self,
        creators: list[CreatorProfile],
        predictions_by_creator: dict[str, CreatorPrediction],
        inferred_topics: list[str],
    ) -> list[AgentRecommendation]: ...


class MockTrendScoutAgent:
    agent_name = "trend_scout"

    def evaluate(
        self,
        creators: list[CreatorProfile],
        predictions_by_creator: dict[str, CreatorPrediction],
        inferred_topics: list[str],
    ) -> list[AgentRecommendation]:
        topic_set = {t.lower() for t in inferred_topics}
        recs: list[AgentRecommendation] = []
        for creator in creators:
            overlap = sorted(topic_set.intersection(t.lower() for t in creator.primary_topics))
            score = round(min(1.0, 0.35 + 0.2 * len(overlap)), 2) if topic_set else 0.5
            verdict = "back" if score >= 0.55 else "caution"
            recs.append(
                AgentRecommendation(
                    creator_id=creator.creator_id,
                    agent="trend_scout",
                    verdict=verdict,
                    score=score,
                    confidence_level="low",
                    summary=(
                        f"Mock trend check: {len(overlap)} matching topic(s) for current goal."
                    ),
                    evidence=[
                        EvidenceItem(
                            metric_name="matching_topic_count",
                            value=len(overlap),
                            unit="topics",
                            source="mock_stub",
                            note="Deterministic keyword overlap stub.",
                        )
                    ],
                    is_mock=True,
                )
            )
        return recs


class MockInfluencerIntelAgent:
    agent_name = "influencer_intel"

    def evaluate(
        self,
        creators: list[CreatorProfile],
        predictions_by_creator: dict[str, CreatorPrediction],
        inferred_topics: list[str],
    ) -> list[AgentRecommendation]:
        recs: list[AgentRecommendation] = []
        for creator in creators:
            pred = predictions_by_creator[creator.creator_id]
            verdict = "back" if pred.predicted_views_p50 >= 30000 else "caution"
            if pred.baseline_recent_avg_views == 0:
                verdict = "needs_review"
            score = round(min(1.0, pred.predicted_views_p50 / 120000.0), 2)
            recs.append(
                AgentRecommendation(
                    creator_id=creator.creator_id,
                    agent="influencer_intel",
                    verdict=verdict,
                    score=score,
                    confidence_level=pred.confidence_level,
                    summary=(
                        "Mock ML estimate anchored to creator recent average "
                        f"({pred.predicted_views_p50} p50 views)."
                    ),
                    evidence=[
                        EvidenceItem(
                            metric_name="predicted_views_p50",
                            value=pred.predicted_views_p50,
                            unit="views",
                            source="mock_stub",
                            note="Pending Member 1 trained model.",
                        ),
                        EvidenceItem(
                            metric_name="sample_size_posts",
                            value=pred.sample_size_posts,
                            unit="posts",
                            source="simulated",
                        ),
                    ],
                    is_mock=True,
                )
            )
        return recs


class MockCampaignAuditorAgent:
    """Flags unusual patterns as items to check — never as accusations."""

    agent_name = "campaign_auditor"

    def evaluate(
        self,
        creators: list[CreatorProfile],
        predictions_by_creator: dict[str, CreatorPrediction],
        inferred_topics: list[str],
    ) -> list[AgentRecommendation]:
        recs: list[AgentRecommendation] = []
        for creator in creators:
            eng = creator.history_summary.median_engagement_rate
            posts = creator.history_summary.post_count
            if posts == 0:
                verdict = "needs_review"
                score = 0.35
                summary = "Insufficient historical posts to verify typical performance pattern."
            elif eng < 0.02:
                verdict = "needs_review"
                score = 0.4
                summary = (
                    "Engagement rate is unusually low relative to simulated peers; "
                    "worth checking before committing full budget."
                )
            else:
                verdict = "back"
                score = 0.85
                summary = "No unusual patterns detected in simulated summary metrics."
            recs.append(
                AgentRecommendation(
                    creator_id=creator.creator_id,
                    agent="campaign_auditor",
                    verdict=verdict,
                    score=score,
                    confidence_level="low" if posts < 10 else "medium",
                    summary=summary,
                    evidence=[
                        EvidenceItem(
                            metric_name="median_engagement_rate",
                            value=eng,
                            unit="ratio",
                            source="simulated",
                        ),
                        EvidenceItem(
                            metric_name="post_count",
                            value=posts,
                            unit="posts",
                            source="simulated",
                        ),
                    ],
                    is_mock=True,
                )
            )
        return recs


def resolve_mock_disagreements(
    recommendations: list[AgentRecommendation],
    allocated_creator_ids: set[str],
) -> tuple[list[DisagreementRecord], set[str]]:
    """Detect simple mock disagreements (e.g. Trend/Intel say back, Auditor says needs_review)."""
    by_creator: dict[str, dict[str, AgentRecommendation]] = {}
    for rec in recommendations:
        by_creator.setdefault(rec.creator_id, {})[rec.agent] = rec

    disagreements: list[DisagreementRecord] = []
    flagged_to_hold: set[str] = set()
    for creator_id in sorted(by_creator):
        agent_map = by_creator[creator_id]
        auditor = agent_map.get("campaign_auditor")
        trend = agent_map.get("trend_scout")
        intel = agent_map.get("influencer_intel")
        positive = [
            name
            for name, rec in (("trend_scout", trend), ("influencer_intel", intel))
            if rec is not None and rec.verdict == "back"
        ]
        if auditor and auditor.verdict == "needs_review" and positive:
            impact = "kept_with_warning" if creator_id in allocated_creator_ids else "excluded"
            if impact == "excluded":
                flagged_to_hold.add(creator_id)
            disagreements.append(
                DisagreementRecord(
                    creator_id=creator_id,
                    agents_involved=[*positive, "campaign_auditor"],
                    description=(
                        f"{', '.join(positive)} rated this creator favorably, while "
                        "campaign_auditor flagged simulated metrics to review."
                    ),
                    resolution=(
                        "Included with warning because constraint/override kept it in plan."
                        if impact == "kept_with_warning"
                        else "Held out of primary mock allocation pending review."
                    ),
                    impact_on_plan=impact,
                )
            )
    return disagreements, flagged_to_hold
