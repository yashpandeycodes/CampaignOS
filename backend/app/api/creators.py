"""Creator catalog endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Query, Request

from backend.app.schemas.creator import CreatorListResponse, CreatorProfile
from backend.app.schemas.errors import DomainError

router = APIRouter(prefix="/api/v1/creators", tags=["creators"])


@router.get("", response_model=CreatorListResponse)
def list_creators(
    request: Request,
    topic: str | None = Query(default=None),
    platform: str | None = Query(default=None),
) -> CreatorListResponse:
    creators = request.app.state.store.list_creators(topic=topic, platform=platform)
    contains_simulated = any(
        c.data_source == "simulated" or c.price_is_simulated for c in creators
    )
    return CreatorListResponse(
        creators=creators,
        total_count=len(creators),
        contains_simulated_data=contains_simulated,
    )


@router.get("/{creator_id}", response_model=CreatorProfile)
def get_creator(creator_id: str, request: Request) -> CreatorProfile:
    creator = request.app.state.store.get_creator(creator_id)
    if creator is None:
        raise DomainError(
            code="NOT_FOUND",
            message=f"Creator '{creator_id}' was not found.",
            status_code=404,
            details=[{"creator_id": creator_id}],
        )
    return creator
