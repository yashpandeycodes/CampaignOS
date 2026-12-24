"""Shared enums and constants for CampaignOS contracts (v1.0.0)."""

from __future__ import annotations

from typing import Literal

SCHEMA_VERSION = "1.0.0"

DataSource = Literal[
    "real_dataset",
    "trained_model",
    "user_input",
    "simulated",
    "mock_stub",
]
AgentName = Literal["trend_scout", "influencer_intel", "campaign_auditor"]
Verdict = Literal["back", "caution", "skip", "needs_review"]
Platform = Literal["youtube", "instagram", "other"]
ConfidenceLevel = Literal["low", "medium", "high"]
ObjectiveType = Literal["views", "engagement", "balanced"]
PlanStatus = Literal["needs_clarification", "draft", "approved"]
ErrorCode = Literal[
    "VALIDATION_ERROR",
    "NOT_FOUND",
    "INFEASIBLE_BUDGET",
    "INVALID_STATE",
    "UPSTREAM_UNAVAILABLE",
    "INTERNAL_ERROR",
]
