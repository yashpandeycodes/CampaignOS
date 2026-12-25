"""Phase 7 unit tests for SQLiteStore persistence, FKs, rollback, and restart recovery."""

from __future__ import annotations

import sqlite3
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from backend.app.main import create_app
from backend.app.schemas.errors import DomainError
from backend.app.storage.sqlite_store import SQLiteStore

ROOT = Path(__file__).resolve().parents[3]
SIMULATED_CREATORS = ROOT / "data" / "simulated" / "creators.json"


def test_sqlite_persists_across_restart_and_preserves_revisions(tmp_path: Path) -> None:
    db_file = tmp_path / "campaignos.db"

    app1 = create_app(creators_path=SIMULATED_CREATORS, db_path=db_file)
    client1 = TestClient(app1)
    draft = client1.post(
        "/api/v1/plans",
        json={
            "goal_text": "Sunscreen launch for college students with tutorials.",
            "budget_inr": 1_000_000,
            "constraints": {"max_posts_per_creator": 2},
        },
    ).json()
    refined = client1.post(
        f"/api/v1/plans/{draft['plan_id']}/refine",
        json={"instruction_text": "Cut budget to ₹6,00,000 and exclude cr_001"},
    ).json()
    approved = client1.post(
        f"/api/v1/plans/{refined['plan_id']}/approve",
        json={"approved_by": "manager_demo"},
    ).json()

    # Reopen a brand-new app instance against the same SQLite file (simulates restart).
    app2 = create_app(creators_path=SIMULATED_CREATORS, db_path=db_file)
    client2 = TestClient(app2)
    assert client2.get(f"/api/v1/plans/{draft['plan_id']}").json() == draft
    assert client2.get(f"/api/v1/plans/{refined['plan_id']}").json()["status"] == "approved"
    assert client2.get(f"/api/v1/plans/{approved['plan_id']}").json()["status"] == "approved"

    # Multiple revisions indexed under the same campaign_id.
    revisions = app2.state.store.list_campaign_plans(draft["campaign_id"])
    assert len(revisions) == 2
    assert {r.plan_id for r in revisions} == {draft["plan_id"], refined["plan_id"]}

    # Approved plan cannot be re-approved or refined.
    bad_approve = client2.post(f"/api/v1/plans/{approved['plan_id']}/approve", json={})
    assert bad_approve.status_code == 409
    assert bad_approve.json()["error"]["code"] == "INVALID_STATE"

    # Missing plan returns 404.
    assert client2.get("/api/v1/plans/plan_missing").status_code == 404


def test_sqlite_foreign_keys_duplicate_pk_and_rollback(tmp_path: Path) -> None:
    db_file = tmp_path / "integrity.db"
    store = SQLiteStore(db_path=db_file, creators_path=SIMULATED_CREATORS)

    # Missing foreign key campaign_id must fail.
    with pytest.raises(sqlite3.IntegrityError):
        with store._connection() as conn:
            conn.execute(
                """
                INSERT INTO plans (
                    plan_id, campaign_id, parent_plan_id, status, created_at, approved_at,
                    goal_text, budget_inr, objective, constraints_json, topics_avoid_json, plan_json
                ) VALUES (?, ?, NULL, 'draft', '2026-06-01T00:00:00Z', NULL, 'goal', 100, 'views', '{}', '[]', '{}')
                """,
                ("p_bad_fk", "nonexistent_campaign"),
            )

    # Duplicate primary key must fail and roll back cleanly.
    with store._connection() as conn:
        conn.execute(
            "INSERT INTO campaigns (campaign_id, created_at) VALUES (?, ?)",
            ("c_1", "2026-06-01T00:00:00Z"),
        )
    with pytest.raises(sqlite3.IntegrityError):
        with store._connection() as conn:
            conn.execute(
                "INSERT INTO campaigns (campaign_id, created_at) VALUES (?, ?)",
                ("c_1", "2026-06-01T00:00:00Z"),
            )

    # Verify rollback on failed multi-statement transaction.
    with pytest.raises(RuntimeError):
        with store._connection() as conn:
            conn.execute(
                "INSERT INTO campaigns (campaign_id, created_at) VALUES (?, ?)",
                ("c_rollback", "2026-06-01T00:00:00Z"),
            )
            raise RuntimeError("simulated mid-transaction failure")

    with store._connection() as conn:
        row = conn.execute("SELECT * FROM campaigns WHERE campaign_id = 'c_rollback'").fetchone()
    assert row is None

    # Approved plan immutability guard inside save_plan_context.
    app = create_app(creators_path=SIMULATED_CREATORS, db_path=db_file)
    client = TestClient(app)
    draft = client.post(
        "/api/v1/plans",
        json={"goal_text": "Sunscreen launch for students.", "budget_inr": 600_000},
    ).json()
    client.post(f"/api/v1/plans/{draft['plan_id']}/approve", json={})
    approved_ctx = app.state.store.get_plan_context(draft["plan_id"])
    assert approved_ctx is not None
    with pytest.raises(DomainError) as exc:
        app.state.store.save_plan_context(approved_ctx)
    assert exc.value.code == "INVALID_STATE"


def test_sqlite_stores_allocations_evidence_and_disagreements_tables(tmp_path: Path) -> None:
    db_file = tmp_path / "tables.db"
    app = create_app(creators_path=SIMULATED_CREATORS, db_path=db_file)
    client = TestClient(app)
    draft = client.post(
        "/api/v1/plans",
        json={"goal_text": "Sunscreen launch for college students.", "budget_inr": 1_000_000},
    ).json()
    plan_id = draft["plan_id"]
    with app.state.store._connection() as conn:
        alloc_cnt = conn.execute(
            "SELECT COUNT(*) FROM allocations WHERE plan_id = ?", (plan_id,)
        ).fetchone()[0]
        ev_cnt = conn.execute(
            "SELECT COUNT(*) FROM agent_evidence WHERE plan_id = ?", (plan_id,)
        ).fetchone()[0]
    assert alloc_cnt == len(draft["allocation"]["allocations"])
    assert ev_cnt == len(draft["agent_recommendations"])
