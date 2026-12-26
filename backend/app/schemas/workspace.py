"""Pydantic schemas for CampaignOS personal workspaces, auth, history, versioning, and activity."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field


class AuthRegisterRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=254)
    password: str = Field(..., min_length=8, max_length=128)
    display_name: str | None = Field(default=None, max_length=80)


class AuthLoginRequest(BaseModel):
    email: str = Field(..., min_length=3, max_length=254)
    password: str = Field(..., min_length=1, max_length=128)


class UserPublic(BaseModel):
    id: str
    email: str
    display_name: str
    account_status: str
    created_at: str
    updated_at: str


class AuthSessionResponse(BaseModel):
    user: UserPublic
    csrf_token: str | None = None


class WorkspaceCampaignCreateRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=1000)


class WorkspaceCampaignUpdateRequest(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=1000)
    status: Literal["active", "approved", "archived"] | None = None


class WorkspaceCampaignSummary(BaseModel):
    id: str
    title: str
    description: str | None = None
    status: str
    latest_version_number: int
    created_at: str
    updated_at: str


class WorkspaceCampaignListResponse(BaseModel):
    items: list[WorkspaceCampaignSummary]
    total: int
    limit: int
    offset: int


class WorkspaceRunSummary(BaseModel):
    id: str
    campaign_id: str | None = None
    version_number: int | None = None
    plan_id: str | None = None
    run_type: str
    execution_status: str
    output_schema_version: str
    model_metadata: dict[str, Any] = Field(default_factory=dict)
    input_preview: str | None = None
    budget_inr: int | None = None
    created_at: str
    completed_at: str | None = None


class WorkspaceRunDetail(WorkspaceRunSummary):
    original_input_snapshot: dict[str, Any]
    complete_result_snapshot: dict[str, Any]


class WorkspaceRunListResponse(BaseModel):
    items: list[WorkspaceRunSummary]
    total: int
    limit: int
    offset: int


class WorkspaceActivityItem(BaseModel):
    id: str
    entity_type: str
    entity_id: str | None = None
    action: str
    minimal_metadata: dict[str, Any] = Field(default_factory=dict)
    created_at: str


class WorkspaceActivityListResponse(BaseModel):
    items: list[WorkspaceActivityItem]
    total: int
    limit: int
    offset: int


class WorkspaceVersionDiff(BaseModel):
    campaign_id: str
    from_version: int
    to_version: int
    from_run: WorkspaceRunDetail
    to_run: WorkspaceRunDetail
    budget_delta_inr: int | None = None
    spend_delta_inr: int | None = None
    expected_views_p50_delta: float | None = None
    cpv_delta_inr: float | None = None
    added_creators: list[str] = Field(default_factory=list)
    removed_creators: list[str] = Field(default_factory=list)
    changed_post_counts: list[dict[str, Any]] = Field(default_factory=list)
    model_metadata_changed: bool = False
