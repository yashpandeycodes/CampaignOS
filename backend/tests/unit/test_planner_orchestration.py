"""Phase 6 integration-style orchestration tests inside Member 2 unit suite."""

from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from backend.app.main import create_app
from backend.app.schemas.plan import CampaignPlanResponse
from backend.app.services.llm_client import GroundedLLMClient
from backend.app.services.ml_client import RealMLClient

ROOT = Path(__file__).resolve().parents[3]
SIMULATED_CREATORS = ROOT / "data" / "simulated" / "creators.json"


def test_full_create_refine_objective_exclude_pin_explain_and_approve() -> None:
    app = create_app(creators_path=SIMULATED_CREATORS, llm_client=GroundedLLMClient())
    client = TestClient(app)

    # 1. Missing required fields -> needs_clarification, zero allocation
    missing_resp = client.post("/api/v1/plans", json={})
    assert missing_resp.status_code == 200
    missing_plan = missing_resp.json()
    assert missing_plan["status"] == "needs_clarification"
    assert missing_plan["allocation"] is None
    assert {q["field_target"] for q in missing_plan["clarifying_questions"]} == {"goal_text", "budget_inr"}

    # 2. Full create-plan flow
    create_resp = client.post(
        "/api/v1/plans",
        json={
            "goal_text": "We are launching a sunscreen for college students with tutorials.",
            "budget_inr": 1_000_000,
            "as_of_date": "2026-06-01",
            "constraints": {"max_posts_per_creator": 2},
        },
    )
    assert create_resp.status_code == 200
    draft = create_resp.json()
    CampaignPlanResponse.model_validate(draft)
    assert draft["status"] == "draft"
    assert draft["parent_plan_id"] is None
    assert draft["metadata"]["data_contains_simulated_fields"] is True
    original_snapshot = dict(draft)

    # 3. Budget cut + exclude + pin + objective switch creates new immutable revision
    refine_resp = client.post(
        f"/api/v1/plans/{draft['plan_id']}/refine",
        json={
            "instruction_text": "Cut budget to ₹6,00,000, focus on engagement, exclude cr_001, pin cr_003",
        },
    )
    assert refine_resp.status_code == 200
    refined = refine_resp.json()
    CampaignPlanResponse.model_validate(refined)
    assert refined["plan_id"] != draft["plan_id"]
    assert refined["parent_plan_id"] == draft["plan_id"]
    assert refined["allocation"]["budget_inr"] == 600_000
    assert refined["allocation"]["objective_used"] == "maximize_engagement"
    allocated_ids = {a["creator_id"] for a in refined["allocation"]["allocations"]}
    assert "cr_001" not in allocated_ids
    assert "cr_003" in allocated_ids

    # Original plan must remain completely unchanged
    orig_check = client.get(f"/api/v1/plans/{draft['plan_id']}")
    assert orig_check.status_code == 200
    assert orig_check.json() == original_snapshot

    # 4. Ask why a creator was not selected
    why_resp = client.post(
        f"/api/v1/plans/{refined['plan_id']}/refine",
        json={"instruction_text": "Why not cr_001?"},
    )
    assert why_resp.status_code == 200
    why_plan = why_resp.json()
    assert why_plan["parent_plan_id"] == refined["plan_id"]
    assert any("cr_001" in line for line in why_plan["plan_explanation"]["why_this_plan"])

    # 5. Approve refined plan; verify allocation is NOT recalculated
    approve_resp = client.post(
        f"/api/v1/plans/{why_plan['plan_id']}/approve",
        json={"approved_by": "manager_demo"},
    )
    assert approve_resp.status_code == 200
    approved = approve_resp.json()
    assert approved["status"] == "approved"
    assert approved["allocation"] == why_plan["allocation"]

    # 6. Repeated approval deterministically fails with 409 INVALID_STATE
    repeat_resp = client.post(f"/api/v1/plans/{approved['plan_id']}/approve", json={})
    assert repeat_resp.status_code == 409
    assert repeat_resp.json()["error"]["code"] == "INVALID_STATE"


def test_ml_and_llm_failure_return_standardized_503() -> None:
    def broken_ml(payload: dict, *, mode: str = "real") -> dict:
        del payload, mode
        raise RuntimeError("ML service offline")

    app_ml_fail = create_app(
        creators_path=SIMULATED_CREATORS,
        ml_client=RealMLClient(predictor=broken_ml, allow_mock_fallback=False),
    )
    resp = TestClient(app_ml_fail).post(
        "/api/v1/plans",
        json={"goal_text": "Sunscreen launch for students.", "budget_inr": 600_000},
    )
    assert resp.status_code == 503
    assert resp.json()["error"]["code"] == "UPSTREAM_UNAVAILABLE"

    def broken_llm(text: str, b: int | None):
        del text, b
        raise TimeoutError("LLM timeout")

    app_llm_fail = create_app(
        creators_path=SIMULATED_CREATORS,
        llm_client=GroundedLLMClient(goal_parser=broken_llm, allow_mock_fallback=False),
    )
    resp2 = TestClient(app_llm_fail).post(
        "/api/v1/plans",
        json={"goal_text": "Sunscreen launch for students.", "budget_inr": 600_000},
    )
    assert resp2.status_code == 503
    assert resp2.json()["error"]["code"] == "UPSTREAM_UNAVAILABLE"


def test_agent_failure_returns_standardized_500(monkeypatch) -> None:
    from backend.app.agents import trend_scout

    def boom(self, creators, predictions_by_creator, inferred_topics):
        del self, creators, predictions_by_creator, inferred_topics
        raise RuntimeError("boom")

    monkeypatch.setattr(trend_scout.TrendScoutAgent, "evaluate", boom)
    client = TestClient(create_app(creators_path=SIMULATED_CREATORS))
    resp = client.post(
        "/api/v1/plans",
        json={"goal_text": "Sunscreen launch for students.", "budget_inr": 600_000},
    )
    assert resp.status_code == 500
    assert resp.json()["error"]["code"] == "INTERNAL_ERROR"


def test_budget_shorthand_and_unknown_creator_regression() -> None:
    client = TestClient(create_app(creators_path=SIMULATED_CREATORS))
    draft = client.post(
        "/api/v1/plans",
        json={
            "goal_text": "Sunscreen launch for college students with tutorials.",
            "budget_inr": 1_000_000,
            "constraints": {"max_posts_per_creator": 2},
        },
    ).json()
    parent_id = draft["plan_id"]

    # Bug 01: All three budget formats must yield 600,000 and exclude cr_003.
    for instruction in (
        "Cut budget to ₹6L, exclude cr_003",
        "Cut budget to 6 lakh, exclude cr_003",
        "Cut budget to ₹6,00,000, exclude cr_003",
    ):
        resp = client.post(
            f"/api/v1/plans/{parent_id}/refine",
            json={"instruction_text": instruction},
        )
        assert resp.status_code == 200
        refined = resp.json()
        assert refined["status"] == "draft"
        assert refined["allocation"]["budget_inr"] == 600_000
        assert refined["allocation"]["total_spend_inr"] <= 600_000
        assert all(a["creator_id"] != "cr_003" for a in refined["allocation"]["allocations"])

    # Bug 02: Unknown creator must ask for clarification and leave parent plan unchanged.
    unknown_resp = client.post(
        f"/api/v1/plans/{parent_id}/refine",
        json={"instruction_text": "Exclude cr_99999"},
    )
    assert unknown_resp.status_code == 200
    unknown_plan = unknown_resp.json()
    assert unknown_plan["status"] == "needs_clarification"
    assert unknown_plan["allocation"] is None
    assert unknown_plan["parent_plan_id"] == parent_id
    assert "cr_99999" in unknown_plan["clarifying_questions"][0]["question"]
    assert client.get(f"/api/v1/plans/{parent_id}").json() == draft

    # Answering q_unknown_creator with another unknown ID keeps needs_clarification.
    still_bad = client.post(
        f"/api/v1/plans/{unknown_plan['plan_id']}/clarify",
        json={"answers": [{"question_id": "q_unknown_creator", "answer": "cr_88888"}]},
    )
    assert still_bad.status_code == 200
    assert still_bad.json()["status"] == "needs_clarification"
    assert "cr_88888" in still_bad.json()["clarifying_questions"][0]["question"]
    assert client.get(f"/api/v1/plans/{parent_id}").json() == draft

    # Answering q_unknown_creator with a valid ID applies the pending exclusion.
    resolved_excl = client.post(
        f"/api/v1/plans/{unknown_plan['plan_id']}/clarify",
        json={"answers": [{"question_id": "q_unknown_creator", "answer": "cr_003"}]},
    )
    assert resolved_excl.status_code == 200
    excl_draft = resolved_excl.json()
    assert excl_draft["status"] == "draft"
    assert excl_draft["parent_plan_id"] == unknown_plan["plan_id"]
    assert all(a["creator_id"] != "cr_003" for a in excl_draft["allocation"]["allocations"])
    assert client.get(f"/api/v1/plans/{parent_id}").json() == draft

    # Same flow for pending pin: "Pin cr_99999" -> clarify with "cr_003" pins cr_003.
    unknown_pin = client.post(
        f"/api/v1/plans/{parent_id}/refine",
        json={"instruction_text": "Cut budget to ₹6L, pin cr_99999"},
    ).json()
    assert unknown_pin["status"] == "needs_clarification"
    resolved_pin = client.post(
        f"/api/v1/plans/{unknown_pin['plan_id']}/clarify",
        json={"answers": [{"question_id": "q_unknown_creator", "answer": "cr_003"}]},
    )
    assert resolved_pin.status_code == 200
    pin_draft = resolved_pin.json()
    assert pin_draft["status"] == "draft"
    assert pin_draft["allocation"]["budget_inr"] == 600_000
    assert any(a["creator_id"] == "cr_003" for a in pin_draft["allocation"]["allocations"])
    assert client.get(f"/api/v1/plans/{parent_id}").json() == draft
