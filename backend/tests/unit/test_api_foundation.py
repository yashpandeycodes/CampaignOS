"""FastAPI endpoint and plan lifecycle tests."""

from __future__ import annotations

from fastapi.testclient import TestClient

from backend.app.main import create_app


def _make_client() -> TestClient:
    return TestClient(create_app())


def test_health_endpoint() -> None:
    client = _make_client()
    resp = client.get("/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["schema_version"] == "1.0.0"
    assert body["ml_mode"] == "mock"
    assert body["llm_mode"] == "mock"
    assert body["optimizer_mode"] == "ortools"
    assert body["creator_data_source"] == "simulated"


def test_creators_list_and_filter_and_not_found() -> None:
    client = _make_client()
    resp = client.get("/api/v1/creators")
    assert resp.status_code == 200
    body = resp.json()
    assert body["total_count"] == 7
    assert body["contains_simulated_data"] is True

    yt_resp = client.get("/api/v1/creators", params={"platform": "youtube", "topic": "sunscreen"})
    assert yt_resp.status_code == 200
    yt_ids = [c["creator_id"] for c in yt_resp.json()["creators"]]
    assert "cr_001" in yt_ids
    assert "cr_003" not in yt_ids

    missing = client.get("/api/v1/creators/cr_999")
    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == "NOT_FOUND"


def test_incomplete_plan_returns_needs_clarification_then_clarifies() -> None:
    client = _make_client()
    create_resp = client.post(
        "/api/v1/plans",
        json={"goal_text": "Launching a sunscreen for college students."},
    )
    assert create_resp.status_code == 200
    plan = create_resp.json()
    assert plan["status"] == "needs_clarification"
    assert plan["allocation"] is None
    assert len(plan["clarifying_questions"]) == 1
    assert plan["clarifying_questions"][0]["field_target"] == "budget_inr"

    plan_id = plan["plan_id"]
    # Refining or approving before clarification must return 409 INVALID_STATE.
    bad_refine = client.post(
        f"/api/v1/plans/{plan_id}/refine",
        json={"instruction_text": "Cut budget to 6 lakh"},
    )
    assert bad_refine.status_code == 409
    assert bad_refine.json()["error"]["code"] == "INVALID_STATE"

    bad_approve = client.post(f"/api/v1/plans/{plan_id}/approve", json={})
    assert bad_approve.status_code == 409
    assert bad_approve.json()["error"]["code"] == "INVALID_STATE"

    # Provide missing budget via /clarify.
    clarify_resp = client.post(
        f"/api/v1/plans/{plan_id}/clarify",
        json={"budget_inr": 800000},
    )
    assert clarify_resp.status_code == 200
    draft = clarify_resp.json()
    assert draft["status"] == "draft"
    assert draft["parent_plan_id"] == plan_id
    assert draft["allocation"] is not None
    assert draft["allocation"]["budget_inr"] == 800000
    assert draft["allocation"]["scenario_views_estimate"]["is_calibrated_campaign_interval"] is False


def test_full_lifecycle_create_refine_approve() -> None:
    client = _make_client()
    resp = client.post(
        "/api/v1/plans",
        json={
            "goal_text": "Launching a sunscreen for college students with tutorials.",
            "budget_inr": 1000000,
            "constraints": {"max_posts_per_creator": 2},
        },
    )
    assert resp.status_code == 200
    draft = resp.json()
    assert draft["status"] == "draft"
    assert draft["metadata"]["ml_is_mock"] is True
    assert draft["metadata"]["llm_is_mock"] is True
    assert draft["metadata"]["data_contains_simulated_fields"] is True
    assert draft["allocation"]["total_spend_inr"] <= 1000000

    # Refine budget down to 6 lakh and exclude cr_001.
    refined_resp = client.post(
        f"/api/v1/plans/{draft['plan_id']}/refine",
        json={
            "instruction_text": "Cut the budget to ₹6,00,000 and exclude cr_001",
        },
    )
    assert refined_resp.status_code == 200
    refined = refined_resp.json()
    assert refined["parent_plan_id"] == draft["plan_id"]
    assert refined["allocation"]["budget_inr"] == 600000
    assert refined["allocation"]["total_spend_inr"] <= 600000
    assert all(a["creator_id"] != "cr_001" for a in refined["allocation"]["allocations"])

    # Approve refined plan.
    approved_resp = client.post(
        f"/api/v1/plans/{refined['plan_id']}/approve",
        json={"approved_by": "manager_demo"},
    )
    assert approved_resp.status_code == 200
    approved = approved_resp.json()
    assert approved["status"] == "approved"
    assert approved["approved_at"] is not None

    # Refining or re-approving an approved plan must fail with 409 INVALID_STATE.
    re_refine = client.post(
        f"/api/v1/plans/{approved['plan_id']}/refine",
        json={"instruction_text": "Cut budget to 4 lakh"},
    )
    assert re_refine.status_code == 409
    assert re_refine.json()["error"]["code"] == "INVALID_STATE"

    re_approve = client.post(f"/api/v1/plans/{approved['plan_id']}/approve", json={})
    assert re_approve.status_code == 409
    assert re_approve.json()["error"]["code"] == "INVALID_STATE"


def test_pinned_conflict_and_infeasible_budget() -> None:
    client = _make_client()
    conflict = client.post(
        "/api/v1/plans",
        json={
            "goal_text": "Sunscreen campaign for students.",
            "budget_inr": 500000,
            "constraints": {
                "pinned_creator_ids": ["cr_001"],
                "excluded_creator_ids": ["cr_001"],
            },
        },
    )
    assert conflict.status_code == 409
    assert conflict.json()["error"]["code"] == "INFEASIBLE_BUDGET"

    over_budget = client.post(
        "/api/v1/plans",
        json={
            "goal_text": "Sunscreen campaign for students.",
            "budget_inr": 100000,
            "constraints": {"pinned_creator_ids": ["cr_006"]},
        },
    )
    assert over_budget.status_code == 409
    assert over_budget.json()["error"]["code"] == "INFEASIBLE_BUDGET"


def test_validation_error_uses_standard_shape() -> None:
    client = _make_client()
    resp = client.post(
        "/api/v1/plans",
        json={"goal_text": "Sunscreen launch", "budget_inr": -500},
    )
    assert resp.status_code == 422
    body = resp.json()
    assert body["error"]["code"] == "VALIDATION_ERROR"
    assert body["error"]["request_id"]
    assert isinstance(body["error"]["details"], list)


def test_ml_debug_endpoint_handles_multiple_posts_and_zero_baseline() -> None:
    client = _make_client()
    resp = client.post(
        "/api/v1/ml/predict",
        json={
            "as_of_date": "2026-06-01",
            "interval_coverage": 0.8,
            "items": [
                {"item_id": "i1", "creator_id": "cr_001", "post_index": 1},
                {"item_id": "i2", "creator_id": "cr_001", "post_index": 2},
                {"item_id": "i3", "creator_id": "cr_007", "post_index": 1},
            ],
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["is_mock"] is True
    preds = {p["item_id"]: p for p in body["predictions"]}
    assert set(preds.keys()) == {"i1", "i2", "i3"}
    assert preds["i3"]["baseline_recent_avg_views"] == 0
    assert preds["i3"]["lift_vs_baseline_pct"] is None


def test_cors_preflight_allows_all_origins_and_headers() -> None:
    client = _make_client()
    resp = client.options(
        "/api/v1/plans",
        headers={
            "Origin": "http://localhost:3099",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "Content-Type, X-Request-ID",
        },
    )
    assert resp.status_code == 200
    assert resp.headers.get("access-control-allow-origin") == "http://localhost:3099"
    assert resp.headers.get("access-control-allow-credentials") == "true"
    allow_methods = resp.headers.get("access-control-allow-methods", "")
    for method in ("GET", "POST", "OPTIONS"):
        assert method in allow_methods
    allow_headers = resp.headers.get("access-control-allow-headers", "").lower()
    assert "content-type" in allow_headers
    assert "x-request-id" in allow_headers


def test_clarify_replaces_short_non_empty_goal_text() -> None:
    client = _make_client()
    create_resp = client.post(
        "/api/v1/plans",
        json={"goal_text": "hi", "budget_inr": 600_000},
    )
    assert create_resp.status_code == 200
    plan = create_resp.json()
    assert plan["status"] == "needs_clarification"
    assert plan["clarifying_questions"][0]["field_target"] == "goal_text"

    clarify_resp = client.post(
        f"/api/v1/plans/{plan['plan_id']}/clarify",
        json={
            "answers": [
                {
                    "question_id": "q_goal",
                    "answer": "Launching a sunscreen for college students with tutorials.",
                }
            ]
        },
    )
    assert clarify_resp.status_code == 200
    draft = clarify_resp.json()
    assert draft["status"] == "draft"
    assert "sunscreen" in draft["interpreted_goal"]["inferred_topics"]
