"""Influencer Intel specialist agent — evidence-based creator performance analysis."""

from __future__ import annotations

import math
import statistics
from dataclasses import dataclass
from datetime import date

from backend.app.agents.base import posts_on_or_before
from backend.app.schemas.agents import AgentRecommendation, EvidenceItem
from backend.app.schemas.common import ConfidenceLevel, Verdict
from backend.app.schemas.creator import CreatorProfile
from backend.app.schemas.ml_prediction import CreatorPrediction


@dataclass(frozen=True)
class InfluencerIntelConfig:
    """Documented thresholds for Influencer Intel evaluation."""

    min_relevant_posts: int = 5
    good_topic_overlap_threshold: float = 0.25
    consistent_cv_threshold: float = 0.35
    moderate_cv_threshold: float = 0.70


class InfluencerIntelAgent:
    """Evaluates topic fit, historical views, engagement completeness, consistency, and CPV."""

    agent_name = "influencer_intel"

    def __init__(
        self,
        as_of_date: date | None = None,
        config: InfluencerIntelConfig | None = None,
    ) -> None:
        self._as_of_date = as_of_date
        self._config = config or InfluencerIntelConfig()

    def evaluate(
        self,
        creators: list[CreatorProfile],
        predictions_by_creator: dict[str, CreatorPrediction],
        inferred_topics: list[str],
    ) -> list[AgentRecommendation]:
        campaign_topics = {t.lower() for t in inferred_topics if t.strip()}
        topic_denom = max(1, len(campaign_topics))

        recs: list[AgentRecommendation] = []
        for creator in sorted(creators, key=lambda c: c.creator_id):
            pred = predictions_by_creator.get(creator.creator_id)
            creator_topics = {t.lower() for t in creator.primary_topics}
            overlap = creator_topics.intersection(campaign_topics)
            overlap_ratio = round(len(overlap) / topic_denom, 4)

            safe_posts = posts_on_or_before(creator, self._as_of_date)
            if safe_posts:
                views_list = [p.views for p in safe_posts]
                median_views = int(round(statistics.median(views_list)))
                recent_slice = views_list[-5:]
                recent_avg_views = int(round(sum(recent_slice) / len(recent_slice)))
                post_count = len(safe_posts)
                stats_note = f"Computed from {post_count} cutoff-safe post(s)."
            else:
                median_views = creator.history_summary.median_views
                recent_avg_views = creator.history_summary.avg_views_recent_k
                post_count = creator.history_summary.post_count
                stats_note = "Computed from creator history_summary (no post-level records provided)."

            # Historical engagement strictly requires likes, comments, shares present and views > 0.
            computed_eng: list[float] = []
            missing_eng_posts = 0
            zero_view_posts = 0
            for post in safe_posts:
                if post.views == 0:
                    zero_view_posts += 1
                    continue
                if post.likes is None or post.comments is None or post.shares is None:
                    missing_eng_posts += 1
                    continue
                computed_eng.append((post.likes + post.comments + post.shares) / post.views)

            if safe_posts and computed_eng:
                eng_value: float | str = round(statistics.median(computed_eng), 4)
                eng_note = (
                    f"Median (likes+comments+shares)/views across {len(computed_eng)} complete post(s); "
                    f"missing_fields={missing_eng_posts}, zero_view_posts={zero_view_posts}."
                )
            elif safe_posts and not computed_eng:
                eng_value = "missing"
                eng_note = (
                    f"Cannot compute engagement rate: missing_fields={missing_eng_posts}, "
                    f"zero_view_posts={zero_view_posts}."
                )
            elif post_count > 0:
                eng_value = creator.history_summary.median_engagement_rate
                eng_note = "From creator history_summary; post-level inputs not supplied."
            else:
                eng_value = "missing"
                eng_note = "No historical posts available to compute engagement rate."

            # Performance consistency (coefficient of variation) when post-level series has >= 2 posts.
            if len(safe_posts) >= 2:
                views_vals = [float(p.views) for p in safe_posts]
                mean_v = sum(views_vals) / len(views_vals)
                if mean_v > 0:
                    variance = sum((v - mean_v) ** 2 for v in views_vals) / len(views_vals)
                    cv = math.sqrt(variance) / mean_v
                    if cv <= self._config.consistent_cv_threshold:
                        consistency = "consistent"
                    elif cv <= self._config.moderate_cv_threshold:
                        consistency = "moderate"
                    else:
                        consistency = "volatile"
                    consistency_note = f"Coefficient of variation={round(cv, 4)} across {len(safe_posts)} post(s)."
                else:
                    consistency = "zero_views"
                    consistency_note = "All cutoff-safe posts have 0 views; CV undefined."
            else:
                consistency = "insufficient_data"
                consistency_note = "Requires at least 2 cutoff-safe post records."

            # Cost per predicted view (CPV).
            if pred is None:
                cpv_value: float | str = "missing"
                cpv_note = "No ML prediction supplied for this creator."
                pred_p50 = None
                confidence: ConfidenceLevel = "low"
                pred_source = "mock_stub"
            elif pred.predicted_views_p50 <= 0:
                cpv_value = "null"
                cpv_note = "predicted_views_p50 is 0; CPV is null."
                pred_p50 = 0
                confidence = "low"
                pred_source = pred.data_source
            else:
                cpv_value = round(creator.price_per_post_inr / pred.predicted_views_p50, 4)
                cpv_note = (
                    f"price_per_post_inr ({creator.price_per_post_inr}) / "
                    f"predicted_views_p50 ({pred.predicted_views_p50})."
                )
                pred_p50 = pred.predicted_views_p50
                confidence = pred.confidence_level
                pred_source = pred.data_source

            evidence: list[EvidenceItem] = [
                EvidenceItem(
                    metric_name="topic_overlap",
                    value=overlap_ratio,
                    unit="ratio",
                    source=creator.data_source,
                    note=f"Matched {len(overlap)}/{len(campaign_topics)} campaign topic(s).",
                ),
                EvidenceItem(
                    metric_name="historical_median_views",
                    value=median_views,
                    unit="views",
                    source=creator.data_source,
                    note=stats_note,
                ),
                EvidenceItem(
                    metric_name="historical_recent_avg_views",
                    value=recent_avg_views,
                    unit="views",
                    source=creator.data_source,
                    note=stats_note,
                ),
                EvidenceItem(
                    metric_name="historical_engagement_rate",
                    value=eng_value,
                    unit="ratio" if isinstance(eng_value, float) else "status",
                    source=creator.data_source,
                    note=eng_note,
                ),
                EvidenceItem(
                    metric_name="performance_consistency",
                    value=consistency,
                    unit="category",
                    source=creator.data_source,
                    note=consistency_note,
                ),
                EvidenceItem(
                    metric_name="predicted_cpv_inr",
                    value=cpv_value,
                    unit="INR/view" if isinstance(cpv_value, float) else "status",
                    source=pred_source,  # type: ignore[arg-type]
                    note=cpv_note,
                ),
                EvidenceItem(
                    metric_name="sample_size_posts",
                    value=post_count,
                    unit="posts",
                    source=creator.data_source,
                    note=f"Minimum recommended relevant posts: {self._config.min_relevant_posts}.",
                ),
            ]

            if post_count < self._config.min_relevant_posts:
                verdict: Verdict = "needs_review"
                confidence = "low"
                score = round(0.25 + 0.25 * overlap_ratio, 2)
                summary = (
                    f"Insufficient post history ({post_count} < {self._config.min_relevant_posts}); "
                    "recommend review before larger allocation."
                )
            elif pred_p50 is None or pred_p50 == 0:
                verdict = "needs_review"
                confidence = "low"
                score = 0.2
                summary = "Predicted views are zero or missing; CPV cannot be evaluated."
            elif overlap_ratio < self._config.good_topic_overlap_threshold:
                verdict = "caution"
                score = round(min(0.5, 0.2 + 0.3 * overlap_ratio), 2)
                summary = (
                    f"Low topic overlap ({overlap_ratio}) despite {pred_p50:,} predicted p50 views."
                )
            else:
                verdict = "back"
                score = round(min(1.0, 0.55 + 0.45 * overlap_ratio), 2)
                consistency_label = consistency.replace("_", " ")
                summary = (
                    f"Topic overlap {overlap_ratio}, {pred_p50:,} predicted p50 views, "
                    f"performance consistency: {consistency_label}."
                )

            recs.append(
                AgentRecommendation(
                    creator_id=creator.creator_id,
                    agent="influencer_intel",
                    verdict=verdict,
                    score=score,
                    confidence_level=confidence,
                    summary=summary,
                    evidence=evidence,
                    is_mock=(pred_source == "mock_stub"),
                )
            )
        return recs
