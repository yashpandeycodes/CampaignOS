"""Determinism tests excluding generated IDs and timestamps."""

from __future__ import annotations

from fastapi.testclient import TestClient

from backend.app.main import create_app


def _strip_volatile(plan: dict) -> dict:
    cleaned = dict(plan)
    for key in ("plan_id", "campaign_id", "parent_plan_id", "created_at", "approved_at"):
        cleaned.pop(key, None)
    return cleaned


def test_mock_plan_business_outputs_are_deterministic() -> None:
    payload = {
        "goal_text": "We are launching a sunscreen for college students with tutorials.",
        "budget_inr": 1000000,
        "as_of_date": "2026-06-01",
        "constraints": {"max_posts_per_creator": 2},
    }
    client_a = TestClient(create_app())
    client_b = TestClient(create_app())

    resp_a = client_a.post("/api/v1/plans", json=payload)
    resp_b = client_b.post("/api/v1/plans", json=payload)

    assert resp_a.status_code == 200
    assert resp_b.status_code == 200
    assert _strip_volatile(resp_a.json()) == _strip_volatile(resp_b.json())
