"""Campaign plan lifecycle endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Request

from backend.app.schemas.campaign import (
    CampaignPlanRequest,
    PlanApproveRequest,
    PlanClarifyRequest,
    PlanRefineRequest,
)
from backend.app.schemas.plan import CampaignPlanResponse

router = APIRouter(prefix="/api/v1/plans", tags=["plans"])


@router.post("", response_model=CampaignPlanResponse)
def create_plan(payload: CampaignPlanRequest, request: Request) -> CampaignPlanResponse:
    return request.app.state.planner.create_plan(payload)


@router.get("/{plan_id}", response_model=CampaignPlanResponse)
def get_plan(plan_id: str, request: Request) -> CampaignPlanResponse:
    return request.app.state.planner.get_plan(plan_id)


@router.post("/{plan_id}/clarify", response_model=CampaignPlanResponse)
def clarify_plan(
    plan_id: str,
    payload: PlanClarifyRequest,
    request: Request,
) -> CampaignPlanResponse:
    return request.app.state.planner.clarify_plan(plan_id, payload)


@router.post("/{plan_id}/refine", response_model=CampaignPlanResponse)
def refine_plan(
    plan_id: str,
    payload: PlanRefineRequest,
    request: Request,
) -> CampaignPlanResponse:
    return request.app.state.planner.refine_plan(plan_id, payload)


@router.post("/{plan_id}/approve", response_model=CampaignPlanResponse)
def approve_plan(
    plan_id: str,
    payload: PlanApproveRequest,
    request: Request,
) -> CampaignPlanResponse:
    return request.app.state.planner.approve_plan(plan_id, payload)
