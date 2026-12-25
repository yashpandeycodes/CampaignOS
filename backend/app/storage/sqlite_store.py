"""SQLite-backed repository for CampaignOS plans, allocations, evidence, and disagreements."""

from __future__ import annotations

import json
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator

from backend.app.schemas.campaign import PlanConstraints
from backend.app.schemas.creator import CreatorProfile
from backend.app.schemas.errors import DomainError
from backend.app.schemas.plan import CampaignPlanResponse
from backend.app.storage.memory_store import PlanContext

_SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS creators (
    creator_id TEXT PRIMARY KEY,
    display_alias TEXT NOT NULL,
    platform TEXT NOT NULL,
    price_per_post_inr INTEGER NOT NULL CHECK (price_per_post_inr > 0),
    price_is_simulated INTEGER NOT NULL,
    data_source TEXT NOT NULL,
    payload_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS campaigns (
    campaign_id TEXT PRIMARY KEY,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS plans (
    plan_id TEXT PRIMARY KEY,
    campaign_id TEXT NOT NULL,
    parent_plan_id TEXT,
    status TEXT NOT NULL CHECK (status IN ('needs_clarification', 'draft', 'approved')),
    created_at TEXT NOT NULL,
    approved_at TEXT,
    goal_text TEXT,
    budget_inr INTEGER,
    objective TEXT,
    constraints_json TEXT NOT NULL,
    topics_avoid_json TEXT NOT NULL,
    plan_json TEXT NOT NULL,
    FOREIGN KEY (campaign_id) REFERENCES campaigns(campaign_id) ON DELETE RESTRICT,
    FOREIGN KEY (parent_plan_id) REFERENCES plans(plan_id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS allocations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    plan_id TEXT NOT NULL,
    creator_id TEXT NOT NULL,
    posts_allocated INTEGER NOT NULL CHECK (posts_allocated >= 1),
    unit_price_inr INTEGER NOT NULL CHECK (unit_price_inr > 0),
    total_cost_inr INTEGER NOT NULL CHECK (total_cost_inr > 0),
    payload_json TEXT NOT NULL,
    FOREIGN KEY (plan_id) REFERENCES plans(plan_id) ON DELETE CASCADE,
    FOREIGN KEY (creator_id) REFERENCES creators(creator_id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS agent_evidence (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    plan_id TEXT NOT NULL,
    creator_id TEXT NOT NULL,
    agent TEXT NOT NULL,
    verdict TEXT NOT NULL,
    confidence_level TEXT NOT NULL,
    is_mock INTEGER NOT NULL,
    payload_json TEXT NOT NULL,
    FOREIGN KEY (plan_id) REFERENCES plans(plan_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS disagreements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    plan_id TEXT NOT NULL,
    creator_id TEXT NOT NULL,
    impact_on_plan TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    FOREIGN KEY (plan_id) REFERENCES plans(plan_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_plans_campaign_id ON plans(campaign_id);
CREATE INDEX IF NOT EXISTS idx_plans_parent_plan_id ON plans(parent_plan_id);
CREATE INDEX IF NOT EXISTS idx_allocations_plan_id ON allocations(plan_id);
CREATE INDEX IF NOT EXISTS idx_agent_evidence_plan_id ON agent_evidence(plan_id);
CREATE INDEX IF NOT EXISTS idx_disagreements_plan_id ON disagreements(plan_id);
"""


class SQLiteStore:
    """Thread-safe, transactional SQLite repository matching MemoryStore's interface."""

    def __init__(
        self,
        db_path: Path | str = ":memory:",
        creators_path: Path | None = None,
    ) -> None:
        self._db_target = str(db_path)
        self._is_memory = self._db_target == ":memory:"
        self._mem_conn: sqlite3.Connection | None = None
        if not self._is_memory:
            Path(self._db_target).parent.mkdir(parents=True, exist_ok=True)
        else:
            self._mem_conn = sqlite3.connect(":memory:", check_same_thread=False)
            self._mem_conn.row_factory = sqlite3.Row
            self._mem_conn.execute("PRAGMA foreign_keys = ON;")
        self._init_schema()
        if creators_path is not None:
            self.load_creators_from_json(creators_path)

    @contextmanager
    def _connection(self) -> Iterator[sqlite3.Connection]:
        if self._is_memory:
            assert self._mem_conn is not None
            try:
                yield self._mem_conn
                self._mem_conn.commit()
            except Exception:
                self._mem_conn.rollback()
                raise
            return

        conn: sqlite3.Connection | None = None
        try:
            conn = sqlite3.connect(self._db_target)
            conn.row_factory = sqlite3.Row
            conn.execute("PRAGMA foreign_keys = ON;")
            yield conn
            conn.commit()
        except sqlite3.OperationalError as exc:
            if conn is not None:
                conn.rollback()
            raise DomainError(
                code="UPSTREAM_UNAVAILABLE",
                message="Database is temporarily unavailable.",
                status_code=503,
                details=[{"error": str(exc)}],
            ) from exc
        except Exception:
            if conn is not None:
                conn.rollback()
            raise
        finally:
            if conn is not None:
                conn.close()

    def _init_schema(self) -> None:
        with self._connection() as conn:
            conn.executescript(_SCHEMA_SQL)

    def close(self) -> None:
        if self._mem_conn is not None:
            self._mem_conn.close()
            self._mem_conn = None

    def load_creators_from_json(self, path: Path) -> None:
        raw_items = json.loads(path.read_text(encoding="utf-8"))
        with self._connection() as conn:
            for item in raw_items:
                profile = CreatorProfile.model_validate(item)
                conn.execute(
                    """
                    INSERT INTO creators (
                        creator_id, display_alias, platform,
                        price_per_post_inr, price_is_simulated, data_source, payload_json
                    ) VALUES (?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(creator_id) DO UPDATE SET
                        display_alias = excluded.display_alias,
                        platform = excluded.platform,
                        price_per_post_inr = excluded.price_per_post_inr,
                        price_is_simulated = excluded.price_is_simulated,
                        data_source = excluded.data_source,
                        payload_json = excluded.payload_json
                    """,
                    (
                        profile.creator_id,
                        profile.display_alias,
                        profile.platform,
                        profile.price_per_post_inr,
                        int(profile.price_is_simulated),
                        profile.data_source,
                        profile.model_dump_json(),
                    ),
                )

    def list_creators(
        self,
        topic: str | None = None,
        platform: str | None = None,
    ) -> list[CreatorProfile]:
        with self._connection() as conn:
            if platform:
                rows = conn.execute(
                    "SELECT payload_json FROM creators WHERE LOWER(platform) = LOWER(?) ORDER BY creator_id",
                    (platform,),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT payload_json FROM creators ORDER BY creator_id"
                ).fetchall()
        results = [CreatorProfile.model_validate_json(row["payload_json"]) for row in rows]
        if topic:
            topic_lower = topic.lower()
            results = [
                c
                for c in results
                if any(topic_lower == t.lower() for t in c.primary_topics)
            ]
        return results

    def get_creator(self, creator_id: str) -> CreatorProfile | None:
        with self._connection() as conn:
            row = conn.execute(
                "SELECT payload_json FROM creators WHERE creator_id = ?",
                (creator_id,),
            ).fetchone()
        return CreatorProfile.model_validate_json(row["payload_json"]) if row else None

    def save_plan_context(self, context: PlanContext) -> None:
        plan = context.plan
        plan_json = plan.model_dump_json()
        constraints_json = context.constraints.model_dump_json()
        topics_avoid_json = json.dumps(context.topics_avoid)
        created_at = plan.created_at.isoformat()
        approved_at = plan.approved_at.isoformat() if plan.approved_at else None

        with self._connection() as conn:
            conn.execute(
                "INSERT OR IGNORE INTO campaigns (campaign_id, created_at) VALUES (?, ?)",
                (plan.campaign_id, created_at),
            )
            existing = conn.execute(
                "SELECT status FROM plans WHERE plan_id = ?",
                (plan.plan_id,),
            ).fetchone()
            if existing is not None:
                if existing["status"] == "approved":
                    raise DomainError(
                        code="INVALID_STATE",
                        message=f"Plan '{plan.plan_id}' is approved and immutable.",
                        status_code=409,
                        details=[{"plan_id": plan.plan_id}],
                    )
                conn.execute(
                    """
                    UPDATE plans
                    SET status = ?, approved_at = ?, goal_text = ?, budget_inr = ?,
                        objective = ?, constraints_json = ?, topics_avoid_json = ?, plan_json = ?
                    WHERE plan_id = ?
                    """,
                    (
                        plan.status,
                        approved_at,
                        context.goal_text,
                        context.budget_inr,
                        context.objective,
                        constraints_json,
                        topics_avoid_json,
                        plan_json,
                        plan.plan_id,
                    ),
                )
                return

            conn.execute(
                """
                INSERT INTO plans (
                    plan_id, campaign_id, parent_plan_id, status, created_at, approved_at,
                    goal_text, budget_inr, objective, constraints_json, topics_avoid_json, plan_json
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    plan.plan_id,
                    plan.campaign_id,
                    plan.parent_plan_id,
                    plan.status,
                    created_at,
                    approved_at,
                    context.goal_text,
                    context.budget_inr,
                    context.objective,
                    constraints_json,
                    topics_avoid_json,
                    plan_json,
                ),
            )

            if plan.allocation is not None:
                for item in plan.allocation.allocations:
                    conn.execute(
                        """
                        INSERT INTO allocations (
                            plan_id, creator_id, posts_allocated,
                            unit_price_inr, total_cost_inr, payload_json
                        ) VALUES (?, ?, ?, ?, ?, ?)
                        """,
                        (
                            plan.plan_id,
                            item.creator_id,
                            item.posts_allocated,
                            item.unit_price_inr,
                            item.total_cost_inr,
                            item.model_dump_json(),
                        ),
                    )

            for rec in plan.agent_recommendations:
                conn.execute(
                    """
                    INSERT INTO agent_evidence (
                        plan_id, creator_id, agent, verdict,
                        confidence_level, is_mock, payload_json
                    ) VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        plan.plan_id,
                        rec.creator_id,
                        rec.agent,
                        rec.verdict,
                        rec.confidence_level,
                        int(rec.is_mock),
                        rec.model_dump_json(),
                    ),
                )

            for dis in plan.disagreements:
                conn.execute(
                    """
                    INSERT INTO disagreements (
                        plan_id, creator_id, impact_on_plan, payload_json
                    ) VALUES (?, ?, ?, ?)
                    """,
                    (
                        plan.plan_id,
                        dis.creator_id,
                        dis.impact_on_plan,
                        dis.model_dump_json(),
                    ),
                )

    def get_plan_context(self, plan_id: str) -> PlanContext | None:
        with self._connection() as conn:
            row = conn.execute(
                """
                SELECT goal_text, budget_inr, objective, constraints_json, topics_avoid_json, plan_json
                FROM plans WHERE plan_id = ?
                """,
                (plan_id,),
            ).fetchone()
        if row is None:
            return None
        return PlanContext(
            plan=CampaignPlanResponse.model_validate_json(row["plan_json"]),
            goal_text=row["goal_text"],
            budget_inr=row["budget_inr"],
            objective=row["objective"],
            constraints=PlanConstraints.model_validate_json(row["constraints_json"]),
            topics_avoid=json.loads(row["topics_avoid_json"]),
        )

    def get_plan(self, plan_id: str) -> CampaignPlanResponse | None:
        ctx = self.get_plan_context(plan_id)
        return ctx.plan if ctx else None

    def list_campaign_plans(self, campaign_id: str) -> list[CampaignPlanResponse]:
        with self._connection() as conn:
            rows = conn.execute(
                "SELECT plan_json FROM plans WHERE campaign_id = ? ORDER BY created_at, plan_id",
                (campaign_id,),
            ).fetchall()
        return [CampaignPlanResponse.model_validate_json(row["plan_json"]) for row in rows]
