"""Deterministic disagreement resolver preserving all original agent findings."""

from __future__ import annotations

from typing import Literal

from backend.app.schemas.agents import AgentRecommendation, DisagreementRecord


def resolve_agent_disagreements(
    recommendations: list[AgentRecommendation],
    allocated_creator_ids: set[str],
) -> tuple[list[DisagreementRecord], set[str]]:
    """Detect and resolve disagreements without erasing any agent warning.

    Returns:
        (disagreement_records, held_out_creator_ids)
    """
    by_creator: dict[str, dict[str, AgentRecommendation]] = {}
    for rec in recommendations:
        by_creator.setdefault(rec.creator_id, {})[rec.agent] = rec

    disagreements: list[DisagreementRecord] = []
    held_out: set[str] = set()

    for creator_id in sorted(by_creator):
        agent_map = by_creator[creator_id]
        trend = agent_map.get("trend_scout")
        intel = agent_map.get("influencer_intel")
        auditor = agent_map.get("campaign_auditor")

        # Pattern 1: Positive signal(s) vs Campaign Auditor review/skip flag.
        positive_agents = [
            name
            for name, rec in (("trend_scout", trend), ("influencer_intel", intel))
            if rec is not None and rec.verdict == "back"
        ]
        if auditor is not None and auditor.verdict in ("needs_review", "skip") and positive_agents:
            impact: Literal["reduced_allocation", "excluded", "kept_with_warning"] = (
                "kept_with_warning" if creator_id in allocated_creator_ids else "excluded"
            )
            if impact == "excluded":
                held_out.add(creator_id)
            disagreements.append(
                DisagreementRecord(
                    creator_id=creator_id,
                    agents_involved=[*positive_agents, "campaign_auditor"],
                    description=(
                        f"{', '.join(positive_agents)} rated this creator 'back', while "
                        f"campaign_auditor returned '{auditor.verdict}' ({auditor.summary})"
                    ),
                    resolution=(
                        "Retained with warning because manager constraint/allocation included creator."
                        if impact == "kept_with_warning"
                        else "Held out of primary allocation for manual review; original findings preserved."
                    ),
                    impact_on_plan=impact,
                )
            )

        # Pattern 2: Trend Scout sees rising topic ('back') while Influencer Intel flags caution/review.
        if (
            trend is not None
            and intel is not None
            and trend.verdict == "back"
            and intel.verdict in ("caution", "needs_review", "skip")
        ):
            impact2: Literal["reduced_allocation", "excluded", "kept_with_warning"] = (
                "kept_with_warning" if creator_id in allocated_creator_ids else "reduced_allocation"
            )
            disagreements.append(
                DisagreementRecord(
                    creator_id=creator_id,
                    agents_involved=["trend_scout", "influencer_intel"],
                    description=(
                        f"trend_scout rated this creator 'back' on topic momentum, while "
                        f"influencer_intel returned '{intel.verdict}' ({intel.summary})"
                    ),
                    resolution=(
                        "Topic growth is noted, but creator fit/history caution remains visible; "
                        "do not treat trend momentum alone as proof of creator performance."
                    ),
                    impact_on_plan=impact2,
                )
            )

    return disagreements, held_out
