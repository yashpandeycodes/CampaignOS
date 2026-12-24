"""Campaign Auditor specialist agent — robust MAD anomaly & data-quality checks.

Statistical anomalies are flagged for human review — NEVER as accusations of fraud.
"""

from __future__ import annotations

import statistics
from dataclasses import dataclass
from datetime import date

from backend.app.agents.base import posts_on_or_before
from backend.app.schemas.agents import AgentRecommendation, EvidenceItem
from backend.app.schemas.common import ConfidenceLevel, Verdict
from backend.app.schemas.creator import CreatorProfile
from backend.app.schemas.ml_prediction import CreatorPrediction


@dataclass(frozen=True)
class AuditorConfig:
    """Documented configurable thresholds for Campaign Auditor checks."""

    anomaly_robust_z_threshold: float = 3.5
    min_sample_size_posts: int = 5
    low_engagement_threshold: float = 0.015
    high_engagement_threshold: float = 0.25


def compute_robust_mad_zscores(values: list[float]) -> tuple[float, float, list[float] | None]:
    """Return (median, MAD, robust_z_scores or None when MAD == 0)."""
    if not values:
        return 0.0, 0.0, None
    med = float(statistics.median(values))
    abs_devs = [abs(v - med) for v in values]
    mad = float(statistics.median(abs_devs))
    if mad == 0.0:
        return med, 0.0, None
    z_scores = [0.6745 * (v - med) / mad for v in values]
    return med, mad, z_scores


class CampaignAuditorAgent:
    """Audits data quality, post-hoc snapshots, sample sizes, and MAD-based spikes."""

    agent_name = "campaign_auditor"

    def __init__(
        self,
        as_of_date: date | None = None,
        config: AuditorConfig | None = None,
    ) -> None:
        self._as_of_date = as_of_date
        self._config = config or AuditorConfig()

    def evaluate(
        self,
        creators: list[CreatorProfile],
        predictions_by_creator: dict[str, CreatorPrediction],
        inferred_topics: list[str],
    ) -> list[AgentRecommendation]:
        del predictions_by_creator, inferred_topics
        recs: list[AgentRecommendation] = []

        for creator in sorted(creators, key=lambda c: c.creator_id):
            safe_posts = posts_on_or_before(creator, self._as_of_date)
            post_count = len(safe_posts) if safe_posts else creator.history_summary.post_count
            flags: list[str] = []
            evidence: list[EvidenceItem] = []

            # 1. Post-hoc follower count check.
            if creator.follower_count_is_post_hoc:
                flags.append("post_hoc_follower_count")
            evidence.append(
                EvidenceItem(
                    metric_name="follower_count_is_post_hoc",
                    value=creator.follower_count_is_post_hoc,
                    unit="boolean",
                    source=creator.data_source,
                    note=(
                        "Post-hoc follower snapshot detected; must not be used as a historical predictor."
                        if creator.follower_count_is_post_hoc
                        else "Follower count snapshot recorded prior to cutoff."
                    ),
                )
            )

            # 2. Sample size sufficiency check.
            low_sample = post_count < self._config.min_sample_size_posts
            if low_sample:
                flags.append("insufficient_sample_size")
            evidence.append(
                EvidenceItem(
                    metric_name="sample_size_posts",
                    value=post_count,
                    unit="posts",
                    source=creator.data_source,
                    note=f"Minimum threshold for stable audit: {self._config.min_sample_size_posts} posts.",
                )
            )

            # 3. Missing/inconsistent field checks on cutoff-safe posts.
            missing_eng_count = 0
            inconsistent_zero_views = 0
            for p in safe_posts:
                if p.likes is None or p.comments is None or p.shares is None:
                    missing_eng_count += 1
                if p.views == 0 and (
                    (p.likes or 0) > 0 or (p.comments or 0) > 0 or (p.shares or 0) > 0
                ):
                    inconsistent_zero_views += 1
            if missing_eng_count > 0:
                flags.append("missing_engagement_fields")
                evidence.append(
                    EvidenceItem(
                        metric_name="missing_engagement_field_posts",
                        value=missing_eng_count,
                        unit="posts",
                        source=creator.data_source,
                        note="One or more of likes, comments, or shares are missing.",
                    )
                )
            if inconsistent_zero_views > 0:
                flags.append("inconsistent_zero_views")
                evidence.append(
                    EvidenceItem(
                        metric_name="inconsistent_zero_view_posts",
                        value=inconsistent_zero_views,
                        unit="posts",
                        source=creator.data_source,
                        note="Post reports 0 views alongside positive engagement counts; check data pipeline.",
                    )
                )

            # 4. Robust MAD anomaly check on post views.
            if len(safe_posts) >= 3:
                views_vals = [float(p.views) for p in safe_posts]
                med, mad, z_scores = compute_robust_mad_zscores(views_vals)
                if z_scores is None:
                    non_equal = sum(1 for v in views_vals if v != med)
                    evidence.append(
                        EvidenceItem(
                            metric_name="views_mad",
                            value=0.0,
                            unit="views",
                            source=creator.data_source,
                            note=(
                                f"MAD is zero (median={med}); robust z-score undefined. "
                                f"Posts differing from median: {non_equal}."
                            ),
                        )
                    )
                    if non_equal > 0:
                        flags.append("views_spike_with_zero_mad")
                else:
                    max_abs_z = max(abs(z) for z in z_scores)
                    spike_count = sum(
                        1 for z in z_scores if abs(z) >= self._config.anomaly_robust_z_threshold
                    )
                    evidence.append(
                        EvidenceItem(
                            metric_name="views_max_abs_robust_z",
                            value=round(max_abs_z, 4),
                            unit="robust_z",
                            source=creator.data_source,
                            note=(
                                f"MAD={round(mad, 2)}, threshold={self._config.anomaly_robust_z_threshold}. "
                                "Anomalies are flagged for manual review, not proof of misconduct."
                            ),
                        )
                    )
                    if spike_count > 0:
                        flags.append("extreme_view_spike")
                        evidence.append(
                            EvidenceItem(
                                metric_name="extreme_view_spike_posts",
                                value=spike_count,
                                unit="posts",
                                source=creator.data_source,
                                note=(
                                    f"{spike_count} post(s) exceeded |robust_z| >= "
                                    f"{self._config.anomaly_robust_z_threshold}; verify manually."
                                ),
                            )
                        )
            else:
                evidence.append(
                    EvidenceItem(
                        metric_name="views_mad",
                        value="insufficient_data",
                        unit="status",
                        source=creator.data_source,
                        note="Need at least 3 cutoff-safe post records for MAD anomaly check.",
                    )
                )

            # 5. Summary engagement-rate sanity check.
            eng = creator.history_summary.median_engagement_rate
            if post_count > 0 and eng < self._config.low_engagement_threshold:
                flags.append("low_engagement_ratio")
            elif post_count > 0 and eng > self._config.high_engagement_threshold:
                flags.append("high_engagement_ratio")
            evidence.append(
                EvidenceItem(
                    metric_name="median_engagement_rate",
                    value=eng,
                    unit="ratio",
                    source=creator.data_source,
                    note=(
                        f"Checked against [{self._config.low_engagement_threshold}, "
                        f"{self._config.high_engagement_threshold}] review band."
                    ),
                )
            )

            # Neutral, non-accusatory verdicts.
            review_triggers = {
                "insufficient_sample_size",
                "extreme_view_spike",
                "views_spike_with_zero_mad",
                "inconsistent_zero_views",
                "low_engagement_ratio",
                "high_engagement_ratio",
            }
            hard_flags = [f for f in flags if f in review_triggers]
            if hard_flags:
                verdict: Verdict = "needs_review"
                score = round(max(0.2, 0.7 - 0.15 * len(hard_flags)), 2)
                summary = (
                    f"Flagged for manual review ({', '.join(hard_flags)}). "
                    "Statistical patterns are checks to verify, not accusations."
                )
            elif flags:
                verdict = "caution"
                score = 0.72
                summary = (
                    f"Minor data-quality caveat(s) noted ({', '.join(flags)}); "
                    "no extreme statistical anomaly detected."
                )
            else:
                verdict = "back"
                score = 0.9
                summary = "No data-quality warnings or statistical anomalies detected."

            confidence: ConfidenceLevel = (
                "low" if low_sample else ("medium" if len(safe_posts) < 10 else "high")
            )
            recs.append(
                AgentRecommendation(
                    creator_id=creator.creator_id,
                    agent="campaign_auditor",
                    verdict=verdict,
                    score=score,
                    confidence_level=confidence,
                    summary=summary,
                    evidence=evidence,
                    is_mock=(creator.data_source == "mock_stub"),
                )
            )
        return recs
