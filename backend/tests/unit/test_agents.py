"""Comprehensive Phase 3 unit tests for Trend Scout, Influencer Intel, Campaign Auditor,
and the deterministic disagreement resolver (cases 1-18).
"""

from __future__ import annotations

from datetime import date, datetime, timezone

from backend.app.agents import (
    CampaignAuditorAgent,
    InfluencerIntelAgent,
    TopicTimeBucket,
    TrendScoutAgent,
    compute_robust_mad_zscores,
    resolve_agent_disagreements,
)
from backend.app.schemas.agents import AgentRecommendation
from backend.app.schemas.creator import CreatorProfile, HistorySummary, PostRecord
from backend.app.schemas.ml_prediction import CreatorPrediction


def _post(
    post_id: str,
    day: int,
    views: int,
    likes: int | None = 100,
    comments: int | None = 10,
    shares: int | None = 5,
    month: int = 5,
    year: int = 2026,
) -> PostRecord:
    return PostRecord(
        post_id=post_id,
        published_at=datetime(year, month, day, 12, 0, tzinfo=timezone.utc),
        topic_tags=["skincare"],
        format="tutorial",
        views=views,
        likes=likes,
        comments=comments,
        shares=shares,
        data_source="simulated",
    )


def _creator(
    cid: str,
    topics: list[str] | None = None,
    price: int = 100_000,
    posts: list[PostRecord] | None = None,
    post_hoc: bool = False,
    post_count: int = 10,
    median_eng: float = 0.05,
    median_views: int = 20_000,
    avg_recent: int = 20_000,
    data_source: str = "simulated",
) -> CreatorProfile:
    return CreatorProfile(
        creator_id=cid,
        display_alias=f"Creator {cid}",
        platform="youtube",
        primary_topics=topics if topics is not None else ["skincare", "sunscreen"],
        follower_count=50_000,
        follower_count_is_post_hoc=post_hoc,
        price_per_post_inr=price,
        price_is_simulated=True,
        data_source=data_source,  # type: ignore[arg-type]
        history_summary=HistorySummary(
            post_count=post_count,
            date_start=date(2026, 1, 1),
            date_end=date(2026, 5, 30),
            median_views=median_views,
            avg_views_recent_k=avg_recent,
            recent_k_used=5,
            median_engagement_rate=median_eng,
        ),
        recent_posts=posts or [],
    )


def _pred(
    cid: str,
    p50: int = 20_000,
    low: int | None = None,
    high: int | None = None,
    eng: float | None = 0.05,
    conf: str = "medium",
) -> CreatorPrediction:
    resolved_low = int(p50 * 0.75) if low is None else low
    resolved_high = int(p50 * 1.25) if high is None else high
    return CreatorPrediction(
        item_id=f"{cid}_post_1",
        creator_id=cid,
        predicted_views_low=resolved_low,
        predicted_views_p50=p50,
        predicted_views_high=resolved_high,
        predicted_engagement_rate=eng,
        baseline_recent_avg_views=p50,
        lift_vs_baseline_pct=0.0 if p50 > 0 else None,
        confidence_level=conf,  # type: ignore[arg-type]
        sample_size_posts=10,
        data_source="mock_stub",
    )


def _ev_map(rec: AgentRecommendation) -> dict:
    return {e.metric_name: e for e in rec.evidence}


# --- Trend Scout ---

def test_trend_scout_rising_topic() -> None:
    buckets = {
        "sunscreen": [
            TopicTimeBucket(date(2026, 5, 1), "sunscreen", 100),
            TopicTimeBucket(date(2026, 5, 8), "sunscreen", 120),
            TopicTimeBucket(date(2026, 5, 15), "sunscreen", 145),
            TopicTimeBucket(date(2026, 5, 22), "sunscreen", 180),
            # Future observation AFTER as_of_date must be ignored.
            TopicTimeBucket(date(2026, 6, 15), "sunscreen", 1),
        ]
    }
    agent = TrendScoutAgent(topic_time_buckets=buckets, as_of_date=date(2026, 6, 1))
    rec = agent.evaluate([_creator("cr_1", topics=["sunscreen"])], {}, ["sunscreen"])[0]
    AgentRecommendation.model_validate(rec.model_dump())
    ev = _ev_map(rec)
    assert ev["topic_trend_sunscreen"].value == "rising"
    assert rec.verdict == "back"
    assert ev["mean_topic_momentum"].value > 0
    assert ev["mean_rolling_slope"].value > 0


def test_trend_scout_declining_topic() -> None:
    buckets = {
        "sunscreen": [
            TopicTimeBucket(date(2026, 5, 1), "sunscreen", 200),
            TopicTimeBucket(date(2026, 5, 8), "sunscreen", 170),
            TopicTimeBucket(date(2026, 5, 15), "sunscreen", 140),
            TopicTimeBucket(date(2026, 5, 22), "sunscreen", 110),
        ]
    }
    agent = TrendScoutAgent(topic_time_buckets=buckets, as_of_date=date(2026, 6, 1))
    rec = agent.evaluate([_creator("cr_1", topics=["sunscreen"])], {}, ["sunscreen"])[0]
    ev = _ev_map(rec)
    assert ev["topic_trend_sunscreen"].value == "declining"
    assert rec.verdict == "caution"


def test_trend_scout_missing_topic_history() -> None:
    agent = TrendScoutAgent(topic_time_buckets={}, as_of_date=date(2026, 6, 1))
    rec = agent.evaluate([_creator("cr_1", topics=["sunscreen"])], {}, ["sunscreen"])[0]
    ev = _ev_map(rec)
    assert ev["topic_trend_sunscreen"].value == "insufficient_data"
    assert rec.verdict == "needs_review"
    assert rec.confidence_level == "low"


def test_trend_scout_empty_and_full_overlap() -> None:
    agent = TrendScoutAgent(topic_time_buckets={}, as_of_date=date(2026, 6, 1))
    empty_rec = agent.evaluate([_creator("cr_1", topics=["gaming"])], {}, ["skincare", "sunscreen"])[0]
    assert _ev_map(empty_rec)["topic_relevance"].value == 0.0
    assert empty_rec.verdict == "caution"

    full_rec = agent.evaluate([_creator("cr_2", topics=["skincare", "sunscreen"])], {}, ["skincare", "sunscreen"])[0]
    assert _ev_map(full_rec)["topic_relevance"].value == 1.0


# --- Influencer Intel ---

def test_influencer_intel_missing_engagement_and_zero_views() -> None:
    posts_missing = [
        _post("p1", 1, views=10_000, likes=None, comments=10, shares=5),
        _post("p2", 2, views=12_000, likes=50, comments=None, shares=5),
    ]
    c_missing = _creator("cr_m", posts=posts_missing)
    agent = InfluencerIntelAgent(as_of_date=date(2026, 6, 1))
    rec_m = agent.evaluate([c_missing], {"cr_m": _pred("cr_m", p50=11_000)}, ["skincare"])[0]
    assert _ev_map(rec_m)["historical_engagement_rate"].value == "missing"

    posts_zero = [_post("z1", 1, views=0, likes=0, comments=0, shares=0)]
    c_zero = _creator("cr_z", posts=posts_zero, post_count=1, median_views=0, avg_recent=0)
    rec_z = agent.evaluate([c_zero], {"cr_z": _pred("cr_z", p50=0, low=0, high=0)}, ["skincare"])[0]
    ev_z = _ev_map(rec_z)
    assert ev_z["predicted_cpv_inr"].value == "null"
    assert rec_z.verdict == "needs_review"


def test_influencer_intel_stable_performance_and_provenance() -> None:
    posts = [
        _post("p1", 1, views=20_000),
        _post("p2", 2, views=20_500),
        _post("p3", 3, views=19_800),
        _post("p4", 4, views=20_200),
        _post("p5", 5, views=20_100),
    ]
    c = _creator("cr_s", posts=posts, data_source="simulated")
    rec = InfluencerIntelAgent(as_of_date=date(2026, 6, 1)).evaluate(
        [c], {"cr_s": _pred("cr_s", p50=20_000)}, ["skincare"]
    )[0]
    AgentRecommendation.model_validate(rec.model_dump())
    ev = _ev_map(rec)
    assert ev["performance_consistency"].value == "consistent"
    assert ev["topic_overlap"].source == "simulated"
    assert ev["predicted_cpv_inr"].value == 5.0
    assert rec.verdict == "back"


# --- Campaign Auditor ---

def test_auditor_extreme_view_spike_and_no_fraud_accusation() -> None:
    posts = [
        _post("p1", 1, views=10_000),
        _post("p2", 2, views=10_200),
        _post("p3", 3, views=9_900),
        _post("p4", 4, views=10_100),
        _post("p5", 5, views=10_050),
        _post("p6", 6, views=500_000),  # Extreme spike
    ]
    c = _creator("cr_sp", posts=posts, post_count=6)
    rec = CampaignAuditorAgent(as_of_date=date(2026, 6, 1)).evaluate([c], {}, ["skincare"])[0]
    AgentRecommendation.model_validate(rec.model_dump())
    ev = _ev_map(rec)
    assert rec.verdict == "needs_review"
    assert ev["extreme_view_spike_posts"].value == 1
    assert "fraud" not in rec.summary.lower()
    assert "fake" not in rec.summary.lower()


def test_auditor_mad_zero_handled_explicitly() -> None:
    med, mad, z_scores = compute_robust_mad_zscores([100.0, 100.0, 100.0, 100.0])
    assert med == 100.0
    assert mad == 0.0
    assert z_scores is None

    posts = [_post(f"p{i}", i, views=10_000) for i in range(1, 6)]
    rec = CampaignAuditorAgent(as_of_date=date(2026, 6, 1)).evaluate(
        [_creator("cr_mad0", posts=posts, post_count=5)], {}, ["skincare"]
    )[0]
    assert _ev_map(rec)["views_mad"].value == 0.0


def test_auditor_post_hoc_and_low_sample_warnings() -> None:
    posts = [_post("p1", 1, views=10_000), _post("p2", 2, views=10_500)]
    c = _creator("cr_ph", posts=posts, post_hoc=True, post_count=2)
    rec = CampaignAuditorAgent(as_of_date=date(2026, 6, 1)).evaluate([c], {}, ["skincare"])[0]
    ev = _ev_map(rec)
    assert ev["follower_count_is_post_hoc"].value is True
    assert ev["sample_size_posts"].value == 2
    assert rec.verdict == "needs_review"
    assert rec.confidence_level == "low"


# --- Disagreement Resolver & Determinism ---

def test_disagreement_resolver_and_no_disagreement() -> None:
    trend_back = AgentRecommendation(
        creator_id="cr_d",
        agent="trend_scout",
        verdict="back",
        score=0.9,
        confidence_level="medium",
        summary="Rising topic.",
        evidence=[],
        is_mock=False,
    )
    intel_caution = AgentRecommendation(
        creator_id="cr_d",
        agent="influencer_intel",
        verdict="caution",
        score=0.4,
        confidence_level="low",
        summary="Poor topic fit.",
        evidence=[],
        is_mock=False,
    )
    auditor_flag = AgentRecommendation(
        creator_id="cr_d",
        agent="campaign_auditor",
        verdict="needs_review",
        score=0.35,
        confidence_level="medium",
        summary="Extreme view spike flagged for manual review.",
        evidence=[],
        is_mock=False,
    )

    disagreements, held_out = resolve_agent_disagreements(
        [trend_back, intel_caution, auditor_flag],
        allocated_creator_ids=set(),
    )
    assert len(disagreements) == 2
    assert "cr_d" in held_out
    assert {tuple(d.agents_involved) for d in disagreements} == {
        ("trend_scout", "campaign_auditor"),
        ("trend_scout", "influencer_intel"),
    }

    # No disagreement case
    all_back = [
        trend_back,
        intel_caution.model_copy(update={"verdict": "back"}),
        auditor_flag.model_copy(update={"verdict": "back"}),
    ]
    no_dis, no_hold = resolve_agent_disagreements(all_back, allocated_creator_ids={"cr_d"})
    assert no_dis == []
    assert no_hold == set()


def test_agents_are_deterministic_and_pydantic_valid() -> None:
    buckets = {
        "skincare": [
            TopicTimeBucket(date(2026, 5, 1), "skincare", 100),
            TopicTimeBucket(date(2026, 5, 8), "skincare", 115),
            TopicTimeBucket(date(2026, 5, 15), "skincare", 130),
        ]
    }
    creators = [_creator("cr_2", posts=[_post("p1", 1, 10_000)]), _creator("cr_1", posts=[_post("p2", 2, 12_000)])]
    preds = {"cr_1": _pred("cr_1", 12_000), "cr_2": _pred("cr_2", 10_000)}

    t_agent = TrendScoutAgent(topic_time_buckets=buckets, as_of_date=date(2026, 6, 1))
    i_agent = InfluencerIntelAgent(as_of_date=date(2026, 6, 1))
    a_agent = CampaignAuditorAgent(as_of_date=date(2026, 6, 1))

    run_1 = [
        *t_agent.evaluate(creators, preds, ["skincare"]),
        *i_agent.evaluate(creators, preds, ["skincare"]),
        *a_agent.evaluate(creators, preds, ["skincare"]),
    ]
    run_2 = [
        *t_agent.evaluate(list(reversed(creators)), preds, ["skincare"]),
        *i_agent.evaluate(list(reversed(creators)), preds, ["skincare"]),
        *a_agent.evaluate(list(reversed(creators)), preds, ["skincare"]),
    ]
    assert [r.model_dump() for r in run_1] == [r.model_dump() for r in run_2]
    for rec in run_1:
        AgentRecommendation.model_validate(rec.model_dump())
