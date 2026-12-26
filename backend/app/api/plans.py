"""Campaign plan lifecycle endpoints with optional authenticated workspace persistence."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Request, Response

from backend.app.api.auth import get_optional_user
from backend.app.schemas.campaign import (
    CampaignPlanRequest,
    PlanApproveRequest,
    PlanClarifyRequest,
    PlanRefineRequest,
)
from backend.app.schemas.plan import CampaignPlanResponse

router = APIRouter(prefix="/api/v1/plans", tags=["plans"])


def _persist_if_authenticated(
    request: Request,
    response: Response,
    plan: CampaignPlanResponse,
    run_type: str,
    input_snapshot: dict[str, Any],
) -> None:
    """Save immutable run snapshot for signed-in users without altering guest behavior."""
    user = get_optional_user(request)
    if user is None:
        return
    try:
        metadata = plan.metadata.model_dump(mode="json") if plan.metadata else {}
        suggested_title = (
            input_snapshot.get("goal_text")
            or input_snapshot.get("instruction_text")
            or (plan.plan_explanation.headline if plan.plan_explanation else None)
        )
        idempotency_key = request.headers.get("X-Idempotency-Key")
        request.app.state.workspace_store.save_run_for_plan(
            owner_user_id=user.id,
            plan_campaign_id=plan.campaign_id,
            plan_id=plan.plan_id,
            run_type=run_type,
            original_input_snapshot=input_snapshot,
            complete_result_snapshot=plan.model_dump(mode="json"),
            execution_status=plan.status,
            model_metadata=metadata,
            suggested_title=str(suggested_title) if suggested_title else None,
            output_schema_version=plan.schema_version,
            idempotency_key=idempotency_key,
        )
        response.headers["X-Workspace-Save-Status"] = "saved"
    except Exception:
        # Never discard a completed generated plan if persistence hits a transient error.
        response.headers["X-Workspace-Save-Status"] = "failed"


@router.post("", response_model=CampaignPlanResponse)
def create_plan(
    payload: CampaignPlanRequest,
    request: Request,
    response: Response,
) -> CampaignPlanResponse:
    plan = request.app.state.planner.create_plan(payload)
    _persist_if_authenticated(
        request,
        response,
        plan,
        run_type="plan_create",
        input_snapshot=payload.model_dump(mode="json"),
    )
    return plan


@router.get("/{plan_id}", response_model=CampaignPlanResponse)
def get_plan(plan_id: str, request: Request) -> CampaignPlanResponse:
    return request.app.state.planner.get_plan(plan_id)


@router.post("/{plan_id}/clarify", response_model=CampaignPlanResponse)
def clarify_plan(
    plan_id: str,
    payload: PlanClarifyRequest,
    request: Request,
    response: Response,
) -> CampaignPlanResponse:
    plan = request.app.state.planner.clarify_plan(plan_id, payload)
    _persist_if_authenticated(
        request,
        response,
        plan,
        run_type="plan_clarify",
        input_snapshot=payload.model_dump(mode="json"),
    )
    return plan


@router.post("/{plan_id}/refine", response_model=CampaignPlanResponse)
def refine_plan(
    plan_id: str,
    payload: PlanRefineRequest,
    request: Request,
    response: Response,
) -> CampaignPlanResponse:
    plan = request.app.state.planner.refine_plan(plan_id, payload)
    _persist_if_authenticated(
        request,
        response,
        plan,
        run_type="plan_refine",
        input_snapshot=payload.model_dump(mode="json"),
    )
    return plan


@router.post("/{plan_id}/approve", response_model=CampaignPlanResponse)
def approve_plan(
    plan_id: str,
    payload: PlanApproveRequest,
    request: Request,
    response: Response,
) -> CampaignPlanResponse:
    plan = request.app.state.planner.approve_plan(plan_id, payload)
    _persist_if_authenticated(
        request,
        response,
        plan,
        run_type="plan_approve",
        input_snapshot={"plan_id": plan_id, **payload.model_dump(mode="json")},
    )
    return plan
