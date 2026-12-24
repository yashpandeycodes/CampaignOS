"""Specialist agent package exports."""

from backend.app.agents.base import SpecialistAgentProtocol, TopicTimeBucket, posts_on_or_before
from backend.app.agents.campaign_auditor import AuditorConfig, CampaignAuditorAgent, compute_robust_mad_zscores
from backend.app.agents.influencer_intel import InfluencerIntelAgent, InfluencerIntelConfig
from backend.app.agents.resolver import resolve_agent_disagreements
from backend.app.agents.trend_scout import (
    TrendScoutAgent,
    TrendScoutConfig,
    classify_topic_series,
    compute_momentum,
    compute_rolling_slope,
)

__all__ = [
    "AuditorConfig",
    "CampaignAuditorAgent",
    "InfluencerIntelAgent",
    "InfluencerIntelConfig",
    "SpecialistAgentProtocol",
    "TopicTimeBucket",
    "TrendScoutAgent",
    "TrendScoutConfig",
    "classify_topic_series",
    "compute_momentum",
    "compute_robust_mad_zscores",
    "compute_rolling_slope",
    "posts_on_or_before",
    "resolve_agent_disagreements",
]
