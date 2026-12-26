"""Unit & API tests for auth, multi-user isolation, campaign memory, versioning, and ML boundary."""

from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from backend.app.main import DEFAULT_CREATORS_PATH, create_app
from backend.app.services.llm_client import MockLLMClient
from backend.app.services.ml_client import MockMLClient
from backend.app.storage.memory_store import MemoryStore


def _make_client(tmp_path: Path) -> TestClient:
    db_file = tmp_path / "workspace_test.db"
    app = create_app(
        creators_path=DEFAULT_CREATORS_PATH,
        ml_client=MockMLClient(store=MemoryStore(DEFAULT_CREATORS_PATH)),
        llm_client=MockLLMClient(),
        db_path=db_file,
    )
    return TestClient(app)


def test_register_login_me_logout_and_password_security(tmp_path: Path) -> None:
    client = _make_client(tmp_path)

    # Unauthenticated /me returns 401
    assert client.get("/api/v1/auth/me").status_code == 401

    # Register user A
    res = client.post(
        "/api/v1/auth/register",
        json={"email": "  OwnerA@Brand.COM ", "password": "StrongPassword123!", "display_name": "Brand A"},
    )
    assert res.status_code == 201
    body = res.json()
    assert body["user"]["email"] == "ownera@brand.com"
    assert "password_hash" not in body["user"]
    assert "password" not in body["user"]

    # Password is stored hashed (scrypt$), never plaintext
    with client.app.state.store._connection() as conn:
        row = conn.execute("SELECT password_hash FROM users WHERE email = 'ownera@brand.com'").fetchone()
        assert row is not None
        assert row["password_hash"].startswith("scrypt$")
        assert "StrongPassword123!" not in row["password_hash"]

    # Duplicate email rejected with 409
    dup = client.post(
        "/api/v1/auth/register",
        json={"email": "ownera@brand.com", "password": "AnotherPassword99!"},
    )
    assert dup.status_code == 409

    # /me works with HttpOnly session cookie
    me = client.get("/api/v1/auth/me")
    assert me.status_code == 200
    assert me.json()["user"]["id"] == body["user"]["id"]

    # Logout invalidates session
    assert client.post("/api/v1/auth/logout").status_code == 200
    assert client.get("/api/v1/auth/me").status_code == 401

    # Wrong password rejected with generic 401
    bad = client.post(
        "/api/v1/auth/login",
        json={"email": "ownera@brand.com", "password": "wrong-password"},
    )
    assert bad.status_code == 401
    assert bad.json()["error"]["message"] == "Invalid email or password."

    # Valid login restores session
    ok = client.post(
        "/api/v1/auth/login",
        json={"email": "ownera@brand.com", "password": "StrongPassword123!"},
    )
    assert ok.status_code == 200
    assert client.get("/api/v1/auth/me").status_code == 200


def test_user_a_user_b_strict_isolation_and_versioning(tmp_path: Path) -> None:
    client_a = _make_client(tmp_path)
    app = client_a.app
    client_b = TestClient(app)
    guest = TestClient(app)

    # Register A and B
    assert client_a.post(
        "/api/v1/auth/register",
        json={"email": "usera@example.com", "password": "PasswordA123!"},
    ).status_code == 201
    assert client_b.post(
        "/api/v1/auth/register",
        json={"email": "userb@example.com", "password": "PasswordB123!"},
    ).status_code == 201

    # Guest cannot access private workspace
    assert guest.get("/api/v1/workspace/campaigns").status_code == 401
    assert guest.get("/api/v1/workspace/history").status_code == 401
    assert guest.get("/api/v1/workspace/activity").status_code == 401

    # Guest demo STILL works cleanly without signing in
    guest_plan = guest.post(
        "/api/v1/plans",
        json={
            "schema_version": "1.0.0",
            "goal_text": "Launch sunscreen for college students with budget INR 1000000.",
            "budget_inr": 1000000,
        },
    )
    assert guest_plan.status_code == 200
    assert "X-Workspace-Save-Status" not in guest_plan.headers

    # User A generates v1
    plan_v1_res = client_a.post(
        "/api/v1/plans",
        json={
            "schema_version": "1.0.0",
            "goal_text": "Summer clothing launch campaign for young adults.",
            "budget_inr": 500000,
        },
    )
    assert plan_v1_res.status_code == 200
    assert plan_v1_res.headers.get("X-Workspace-Save-Status") == "saved"
    plan_v1 = plan_v1_res.json()
    cid = plan_v1["campaign_id"]

    # User A refines budget -> v2 (immutable version!)
    plan_v2_res = client_a.post(
        f"/api/v1/plans/{plan_v1['plan_id']}/refine",
        json={"instruction_text": "Reduce budget to INR 350000"},
    )
    assert plan_v2_res.status_code == 200
    assert plan_v2_res.headers.get("X-Workspace-Save-Status") == "saved"

    # Verify both immutable versions exist for A
    versions = client_a.get(f"/api/v1/workspace/campaigns/{cid}/versions")
    assert versions.status_code == 200
    assert len(versions.json()) == 2

    v1_saved = client_a.get(f"/api/v1/workspace/campaigns/{cid}/versions/1")
    assert v1_saved.status_code == 200
    assert v1_saved.json()["complete_result_snapshot"]["plan_id"] == plan_v1["plan_id"]
    assert v1_saved.json()["original_input_snapshot"]["budget_inr"] == 500000

    # Compare v1 vs v2
    diff = client_a.get(f"/api/v1/workspace/campaigns/{cid}/compare?from_v=1&to_v=2")
    assert diff.status_code == 200
    assert diff.json()["from_version"] == 1
    assert diff.json()["to_version"] == 2

    # User A activity log records meaningful events without duplicating full snapshots
    act = client_a.get("/api/v1/workspace/activity")
    assert act.status_code == 200
    assert act.json()["total"] >= 3
    for item in act.json()["items"]:
        assert "complete_result_snapshot" not in item["minimal_metadata"]

    # User B sees NONE of A's data (IDOR protection on every endpoint!)
    assert client_b.get("/api/v1/workspace/campaigns").json()["total"] == 0
    assert client_b.get(f"/api/v1/workspace/campaigns/{cid}").status_code == 404
    assert client_b.get(f"/api/v1/workspace/campaigns/{cid}/versions").status_code == 404
    assert client_b.get(f"/api/v1/workspace/campaigns/{cid}/versions/1").status_code == 404
    assert client_b.get(f"/api/v1/workspace/campaigns/{cid}/compare?from_v=1&to_v=2").status_code == 404
    assert client_b.patch(f"/api/v1/workspace/campaigns/{cid}", json={"title": "Hacked"}).status_code == 404
    assert client_b.delete(f"/api/v1/workspace/campaigns/{cid}").status_code == 404

    # User A rename, export, delete
    renamed = client_a.patch(f"/api/v1/workspace/campaigns/{cid}", json={"title": "Summer Launch Renamed"})
    assert renamed.status_code == 200
    assert renamed.json()["title"] == "Summer Launch Renamed"

    export = client_a.get("/api/v1/workspace/export")
    assert export.status_code == 200
    assert len(export.json()["campaigns"]) == 1

    assert client_a.delete(f"/api/v1/workspace/campaigns/{cid}").status_code == 200
    assert client_a.get(f"/api/v1/workspace/campaigns/{cid}").status_code == 404


def test_reopen_saved_version_never_invokes_ml_or_llm(tmp_path: Path) -> None:
    client = _make_client(tmp_path)
    assert client.post(
        "/api/v1/auth/register",
        json={"email": "memory@example.com", "password": "PasswordM123!"},
    ).status_code == 201

    created = client.post(
        "/api/v1/plans",
        json={
            "schema_version": "1.0.0",
            "goal_text": "Fitness launch campaign with budget INR 600000.",
            "budget_inr": 600000,
        },
    )
    assert created.status_code == 200
    cid = created.json()["campaign_id"]

    # Track calls by replacing predict/explain with failing stubs during reopen
    def _boom(*args, **kwargs):
        raise AssertionError("Reopening a saved campaign MUST NOT invoke ML or LLM!")

    client.app.state.planner._ml_client.predict = _boom  # type: ignore[method-assign]
    client.app.state.planner._llm_client.explain_plan = _boom  # type: ignore[method-assign]

    reopened = client.get(f"/api/v1/workspace/campaigns/{cid}/versions/1")
    assert reopened.status_code == 200
    assert reopened.json()["complete_result_snapshot"]["plan_id"] == created.json()["plan_id"]
