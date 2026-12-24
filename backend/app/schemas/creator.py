"""Creator profile and historical performance schemas."""

from __future__ import annotations

from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field

from backend.app.schemas.common import DataSource, Platform


class PostRecord(BaseModel):
    model_config = ConfigDict(extra="forbid")

    post_id: str = Field(min_length=1)
    published_at: datetime
    topic_tags: list[str] = Field(default_factory=list)
    format: str | None = None
    views: int = Field(ge=0)
    likes: int | None = Field(default=None, ge=0)
    comments: int | None = Field(default=None, ge=0)
    shares: int | None = Field(default=None, ge=0)
    engagement_rate: float | None = Field(default=None, ge=0.0, le=1.0)
    data_source: DataSource


class HistorySummary(BaseModel):
    model_config = ConfigDict(extra="forbid")

    post_count: int = Field(ge=0)
    date_start: date
    date_end: date
    median_views: int = Field(ge=0)
    avg_views_recent_k: int = Field(ge=0)
    recent_k_used: int = Field(ge=1)
    median_engagement_rate: float = Field(ge=0.0, le=1.0)


class CreatorProfile(BaseModel):
    model_config = ConfigDict(extra="forbid")

    creator_id: str = Field(min_length=1)
    display_alias: str = Field(min_length=1)
    platform: Platform
    primary_topics: list[str] = Field(min_length=1)
    follower_count: int | None = Field(default=None, ge=0)
    follower_count_is_post_hoc: bool
    price_per_post_inr: int = Field(gt=0)
    price_is_simulated: bool
    data_source: DataSource
    history_summary: HistorySummary
    recent_posts: list[PostRecord] = Field(default_factory=list)


class CreatorListResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    creators: list[CreatorProfile]
    total_count: int = Field(ge=0)
    contains_simulated_data: bool
