"""Owner-scoped Personal Workspace API endpoints (campaigns, versions, history, activity, export)."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Query, Request, Response

from backend.app.api.auth import SESSION_COOKIE_NAME, require_user
from backend.app.schemas.workspace import (
    WorkspaceActivityListResponse,
    WorkspaceCampaignCreateRequest,
    WorkspaceCampaignListResponse,
    WorkspaceCampaignSummary,
    WorkspaceCampaignUpdateRequest,
    WorkspaceRunDetail,
    WorkspaceRunListResponse,
    WorkspaceRunSummary,
    WorkspaceVersionDiff,
)

router = APIRouter(prefix="/api/v1/workspace", tags=["workspace"])


@router.get("/campaigns", response_model=WorkspaceCampaignListResponse)
def list_campaigns(
    request: Request,
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> WorkspaceCampaignListResponse:
    user = require_user(request)
    items, total = request.app.state.workspace_store.list_campaigns(user.id, limit=limit, offset=offset)
    return WorkspaceCampaignListResponse(items=items, total=total, limit=limit, offset=offset)


@router.post("/campaigns", response_model=WorkspaceCampaignSummary, status_code=201)
def create_campaign(payload: WorkspaceCampaignCreateRequest, request: Request) -> WorkspaceCampaignSummary:
    user = require_user(request)
    return request.app.state.workspace_store.create_campaign(
        owner_user_id=user.id,
        title=payload.title,
        description=payload.description,
    )


@router.get("/campaigns/{campaign_id}", response_model=WorkspaceCampaignSummary)
def get_campaign(campaign_id: str, request: Request) -> WorkspaceCampaignSummary:
    user = require_user(request)
    return request.app.state.workspace_store.get_campaign(user.id, campaign_id)


@router.patch("/campaigns/{campaign_id}", response_model=WorkspaceCampaignSummary)
def update_campaign(
    campaign_id: str,
    payload: WorkspaceCampaignUpdateRequest,
    request: Request,
) -> WorkspaceCampaignSummary:
    user = require_user(request)
    return request.app.state.workspace_store.update_campaign(
        owner_user_id=user.id,
        campaign_id=campaign_id,
        title=payload.title,
        description=payload.description,
        status=payload.status,
    )


@router.delete("/campaigns/{campaign_id}")
def delete_campaign(campaign_id: str, request: Request) -> dict[str, str]:
    user = require_user(request)
    request.app.state.workspace_store.delete_campaign(user.id, campaign_id)
    return {"status": "deleted", "campaign_id": campaign_id}


@router.get("/campaigns/{campaign_id}/versions", response_model=list[WorkspaceRunSummary])
def list_campaign_versions(campaign_id: str, request: Request) -> list[WorkspaceRunSummary]:
    user = require_user(request)
    return request.app.state.workspace_store.list_campaign_versions(user.id, campaign_id)


@router.get("/campaigns/{campaign_id}/versions/{version_number}", response_model=WorkspaceRunDetail)
def get_campaign_version(
    campaign_id: str,
    version_number: int,
    request: Request,
) -> WorkspaceRunDetail:
    user = require_user(request)
    return request.app.state.workspace_store.get_campaign_version(user.id, campaign_id, version_number)


@router.get("/campaigns/{campaign_id}/compare", response_model=WorkspaceVersionDiff)
def compare_campaign_versions(
    campaign_id: str,
    request: Request,
    from_v: int = Query(..., ge=1),
    to_v: int = Query(..., ge=1),
) -> WorkspaceVersionDiff:
    user = require_user(request)
    return request.app.state.workspace_store.compare_campaign_versions(user.id, campaign_id, from_v, to_v)


@router.get("/history", response_model=WorkspaceRunListResponse)
def list_history(
    request: Request,
    limit: int = Query(default=30, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> WorkspaceRunListResponse:
    user = require_user(request)
    items, total = request.app.state.workspace_store.list_history(user.id, limit=limit, offset=offset)
    return WorkspaceRunListResponse(items=items, total=total, limit=limit, offset=offset)


@router.get("/runs/{run_id}", response_model=WorkspaceRunDetail)
def get_run(run_id: str, request: Request) -> WorkspaceRunDetail:
    user = require_user(request)
    return request.app.state.workspace_store.get_run(user.id, run_id)


@router.get("/activity", response_model=WorkspaceActivityListResponse)
def list_activity(
    request: Request,
    limit: int = Query(default=30, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> WorkspaceActivityListResponse:
    user = require_user(request)
    items, total = request.app.state.workspace_store.list_activity(user.id, limit=limit, offset=offset)
    return WorkspaceActivityListResponse(items=items, total=total, limit=limit, offset=offset)


@router.get("/export")
def export_data(request: Request) -> dict[str, Any]:
    user = require_user(request)
    ws = request.app.state.workspace_store
    ws.log_activity(user.id, "account", user.id, "data_exported", {})
    return ws.export_user_data(user.id)


@router.delete("/account")
def delete_account(request: Request, response: Response) -> dict[str, str]:
    user = require_user(request)
    request.app.state.workspace_store.delete_user_account(user.id)
    response.delete_cookie(key=SESSION_COOKIE_NAME, path="/")
    return {"status": "account_deleted"}
