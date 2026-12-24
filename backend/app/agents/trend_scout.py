"""Trend Scout specialist agent — evidence-based topic relevance & momentum."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from typing import Literal

from backend.app.agents.base import TopicTimeBucket
from backend.app.schemas.agents import AgentRecommendation, EvidenceItem
from backend.app.schemas.common import ConfidenceLevel, DataSource, Verdict
from backend.app.schemas.creator import CreatorProfile
from backend.app.schemas.ml_prediction import CreatorPrediction

TrendDirection = Literal["rising", "stable", "declining", "insufficient_data"]


@dataclass(frozen=True)
class TrendScoutConfig:
    """Documented thresholds for Trend Scout momentum and rolling slope."""

    epsilon: float = 1.0  # Prevents division by zero in growth_t
    rolling_window: int = 4  # Last N observations used for OLS slope
    min_observations: int = 3  # Minimum buckets required to compute rolling slope
    rising_momentum_threshold: float = 0.05  # >= +5% latest step growth
    declining_momentum_threshold: float = -0.05  # <= -5% latest step growth
    slope_relative_threshold: float = 0.02  # >= 2% of mean per bucket


def compute_momentum(prev_value: float, curr_value: float, epsilon: float = 1.0) -> float:
    """growth_t = (T_t - T_(t-1)) / max(T_(t-1), epsilon)."""
    return (curr_value - prev_value) / max(prev_value, epsilon)


def compute_rolling_slope(values: list[float]) -> float:
    """Simple ordinary least-squares slope over equally spaced time indices."""
    n = len(values)
    if n < 2:
        return 0.0
    x_mean = (n - 1) / 2.0
    y_mean = sum(values) / n
    numerator = sum((i - x_mean) * (y - y_mean) for i, y in enumerate(values))
    denominator = sum((i - x_mean) ** 2 for i in range(n))
    return numerator / denominator if denominator > 0 else 0.0


def classify_topic_series(
    buckets: list[TopicTimeBucket],
    as_of_date: date | None,
    config: TrendScoutConfig,
) -> tuple[TrendDirection, float | None, float | None, int]:
    """Return (direction, latest_momentum, rolling_slope, obs_count) using cutoff-safe data."""
    filtered = [
        b for b in buckets if as_of_date is None or b.bucket_date <= as_of_date
    ]
    filtered.sort(key=lambda b: b.bucket_date)
    values = [b.value for b in filtered]
    n = len(values)

    if n < 2:
        return "insufficient_data", None, None, n

    latest_momentum = compute_momentum(values[-2], values[-1], epsilon=config.epsilon)
    rolling_slope: float | None = None
    if n >= config.min_observations:
        window_vals = values[-config.rolling_window :]
        rolling_slope = compute_rolling_slope(window_vals)
        mean_val = sum(window_vals) / len(window_vals)
        slope_ref = max(abs(mean_val), config.epsilon)
        rel_slope = rolling_slope / slope_ref
        if latest_momentum >= config.rising_momentum_threshold or rel_slope >= config.slope_relative_threshold:
            return "rising", round(latest_momentum, 4), round(rolling_slope, 4), n
        if latest_momentum <= config.declining_momentum_threshold or rel_slope <= -config.slope_relative_threshold:
            return "declining", round(latest_momentum, 4), round(rolling_slope, 4), n
        return "stable", round(latest_momentum, 4), round(rolling_slope, 4), n

    # Exactly 2 observations: classify on momentum only.
    if latest_momentum >= config.rising_momentum_threshold:
        return "rising", round(latest_momentum, 4), None, n
    if latest_momentum <= config.declining_momentum_threshold:
        return "declining", round(latest_momentum, 4), None, n
    return "stable", round(latest_momentum, 4), None, n


class TrendScoutAgent:
    """Evaluates creator topic relevance and cutoff-safe topic time-series momentum."""

    agent_name = "trend_scout"

    def __init__(
        self,
        topic_time_buckets: dict[str, list[TopicTimeBucket]] | None = None,
        as_of_date: date | None = None,
        config: TrendScoutConfig | None = None,
        time_series_source: DataSource = "simulated",
    ) -> None:
        self._topic_buckets = {
            k.lower(): list(v) for k, v in (topic_time_buckets or {}).items()
        }
        self._as_of_date = as_of_date
        self._config = config or TrendScoutConfig()
        self._time_series_source = time_series_source

    def evaluate(
        self,
        creators: list[CreatorProfile],
        predictions_by_creator: dict[str, CreatorPrediction],
        inferred_topics: list[str],
    ) -> list[AgentRecommendation]:
        del predictions_by_creator  # Trend Scout uses topic relevance & time series only.
        campaign_topics = sorted({t.lower() for t in inferred_topics if t.strip()})
        denom = max(1, len(campaign_topics))

        recs: list[AgentRecommendation] = []
        for creator in sorted(creators, key=lambda c: c.creator_id):
            creator_topics = {t.lower() for t in creator.primary_topics}
            overlap_topics = sorted(creator_topics.intersection(campaign_topics))
            relevance = round(len(overlap_topics) / denom, 4)

            evidence: list[EvidenceItem] = [
                EvidenceItem(
                    metric_name="topic_relevance",
                    value=relevance,
                    unit="ratio",
                    source=creator.data_source,
                    note=(
                        f"{len(overlap_topics)} of {len(campaign_topics)} campaign topic(s) "
                        f"matched ({', '.join(overlap_topics) if overlap_topics else 'none'})."
                    ),
                )
            ]

            directions: list[TrendDirection] = []
            max_obs = 0
            momentums: list[float] = []
            slopes: list[float] = []

            for topic in overlap_topics:
                buckets = self._topic_buckets.get(topic, [])
                direction, mom, slope, obs = classify_topic_series(
                    buckets=buckets,
                    as_of_date=self._as_of_date,
                    config=self._config,
                )
                directions.append(direction)
                max_obs = max(max_obs, obs)
                if mom is not None:
                    momentums.append(mom)
                if slope is not None:
                    slopes.append(slope)
                evidence.append(
                    EvidenceItem(
                        metric_name=f"topic_trend_{topic}",
                        value=direction,
                        unit="category",
                        source=self._time_series_source if obs > 0 else "mock_stub",
                        note=(
                            f"obs={obs}, cutoff={self._as_of_date}, "
                            f"growth_t={mom if mom is not None else 'missing'}, "
                            f"rolling_slope={slope if slope is not None else 'insufficient_obs'} "
                            f"(window={self._config.rolling_window}, min_obs={self._config.min_observations})."
                        ),
                    )
                )

            if not overlap_topics:
                verdict: Verdict = "caution"
                confidence: ConfidenceLevel = "low"
                score = 0.2
                summary = "No topic overlap with the current campaign goal."
            elif all(d == "insufficient_data" for d in directions):
                verdict = "needs_review"
                confidence = "low"
                score = round(min(0.6, 0.3 + 0.3 * relevance), 2)
                summary = (
                    "Topic history time series is absent or insufficient; "
                    "cannot confirm trend direction without guessing."
                )
            else:
                rising_count = sum(1 for d in directions if d == "rising")
                declining_count = sum(1 for d in directions if d == "declining")
                avg_mom = round(sum(momentums) / len(momentums), 4) if momentums else 0.0
                evidence.append(
                    EvidenceItem(
                        metric_name="mean_topic_momentum",
                        value=avg_mom,
                        unit="growth_ratio",
                        source=self._time_series_source,
                        note="growth_t = (T_t - T_(t-1)) / max(T_(t-1), epsilon).",
                    )
                )
                if slopes:
                    evidence.append(
                        EvidenceItem(
                            metric_name="mean_rolling_slope",
                            value=round(sum(slopes) / len(slopes), 4),
                            unit="units_per_bucket",
                            source=self._time_series_source,
                            note=(
                                f"OLS slope over last {self._config.rolling_window} buckets "
                                f"(min {self._config.min_observations} observations)."
                            ),
                        )
                    )
                if rising_count > declining_count:
                    verdict = "back"
                    score = round(min(1.0, 0.6 + 0.4 * relevance), 2)
                    summary = (
                        f"{rising_count} matched topic(s) show rising momentum "
                        f"at cutoff {self._as_of_date}."
                    )
                elif declining_count > rising_count:
                    verdict = "caution"
                    score = round(max(0.1, 0.4 * relevance), 2)
                    summary = (
                        f"{declining_count} matched topic(s) show declining momentum "
                        f"at cutoff {self._as_of_date}."
                    )
                else:
                    verdict = "caution"
                    score = round(0.45 + 0.25 * relevance, 2)
                    summary = "Matched topics appear stable or mixed based on available time buckets."

                if max_obs >= self._config.rolling_window + 2:
                    confidence = "high"
                elif max_obs >= self._config.min_observations:
                    confidence = "medium"
                else:
                    confidence = "low"

            recs.append(
                AgentRecommendation(
                    creator_id=creator.creator_id,
                    agent="trend_scout",
                    verdict=verdict,
                    score=score,
                    confidence_level=confidence,
                    summary=summary,
                    evidence=evidence,
                    is_mock=(self._time_series_source == "mock_stub"),
                )
            )
        return recs
