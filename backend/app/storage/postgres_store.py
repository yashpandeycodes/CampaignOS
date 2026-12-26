"""PostgreSQL-backed repository matching SQLiteStore's exact interface and schema.

Activated automatically when DATABASE_URL is set (postgresql:// or postgres://).
When DATABASE_URL is unset, CampaignOS falls back cleanly to SQLiteStore so all
existing local dev setups and unit tests keep working unchanged.
"""

from __future__ import annotations

import json
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterator

from backend.app.schemas.campaign import PlanConstraints
from backend.app.schemas.creator import CreatorProfile
from backend.app.schemas.errors import DomainError
from backend.app.schemas.plan import CampaignPlanResponse
from backend.app.storage.memory_store import PlanContext

_PG_SCHEMA_SQL = """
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
    campaign_id TEXT NOT NULL REFERENCES campaigns(campaign_id) ON DELETE RESTRICT,
    parent_plan_id TEXT REFERENCES plans(plan_id) ON DELETE RESTRICT,
    status TEXT NOT NULL CHECK (status IN ('needs_clarification', 'draft', 'approved')),
    created_at TEXT NOT NULL,
    approved_at TEXT,
    goal_text TEXT,
    budget_inr INTEGER,
    objective TEXT,
    constraints_json TEXT NOT NULL,
    topics_avoid_json TEXT NOT NULL,
    plan_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS allocations (
    id BIGSERIAL PRIMARY KEY,
    plan_id TEXT NOT NULL REFERENCES plans(plan_id) ON DELETE CASCADE,
    creator_id TEXT NOT NULL REFERENCES creators(creator_id) ON DELETE RESTRICT,
    posts_allocated INTEGER NOT NULL CHECK (posts_allocated >= 1),
    unit_price_inr INTEGER NOT NULL CHECK (unit_price_inr > 0),
    total_cost_inr INTEGER NOT NULL CHECK (total_cost_inr > 0),
    payload_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS agent_evidence (
    id BIGSERIAL PRIMARY KEY,
    plan_id TEXT NOT NULL REFERENCES plans(plan_id) ON DELETE CASCADE,
    creator_id TEXT NOT NULL,
    agent TEXT NOT NULL,
    verdict TEXT NOT NULL,
    confidence_level TEXT NOT NULL,
    is_mock INTEGER NOT NULL,
    payload_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS disagreements (
    id BIGSERIAL PRIMARY KEY,
    plan_id TEXT NOT NULL REFERENCES plans(plan_id) ON DELETE CASCADE,
    creator_id TEXT NOT NULL,
    impact_on_plan TEXT NOT NULL,
    payload_json TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_plans_campaign_id ON plans(campaign_id);
CREATE INDEX IF NOT EXISTS idx_plans_parent_plan_id ON plans(parent_plan_id);
CREATE INDEX IF NOT EXISTS idx_allocations_plan_id ON allocations(plan_id);
CREATE INDEX IF NOT EXISTS idx_agent_evidence_plan_id ON agent_evidence(plan_id);
CREATE INDEX IF NOT EXISTS idx_disagreements_plan_id ON disagreements(plan_id);

-- Personal Workspace & Campaign Memory (strictly isolated from ML training datasets)
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    display_name TEXT NOT NULL,
    account_status TEXT NOT NULL DEFAULT 'active' CHECK (account_status IN ('active', 'disabled')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    csrf_token TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS workspace_campaigns (
    id TEXT PRIMARY KEY,
    owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'approved', 'archived')),
    latest_version_number INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS workspace_runs (
    id TEXT PRIMARY KEY,
    owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    campaign_id TEXT REFERENCES workspace_campaigns(id) ON DELETE CASCADE,
    version_number INTEGER,
    plan_id TEXT,
    run_type TEXT NOT NULL,
    original_input_snapshot_json TEXT NOT NULL,
    complete_result_snapshot_json TEXT NOT NULL,
    execution_status TEXT NOT NULL,
    model_metadata_json TEXT NOT NULL,
    output_schema_version TEXT NOT NULL,
    idempotency_key TEXT,
    created_at TEXT NOT NULL,
    completed_at TEXT
);

CREATE TABLE IF NOT EXISTS workspace_activity_logs (
    id TEXT PRIMARY KEY,
    owner_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    entity_type TEXT NOT NULL,
    entity_id TEXT,
    action TEXT NOT NULL,
    minimal_metadata_json TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_ws_campaigns_owner ON workspace_campaigns(owner_user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_ws_runs_owner ON workspace_runs(owner_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ws_runs_campaign ON workspace_runs(campaign_id, version_number DESC);
CREATE UNIQUE INDEX IF NOT EXISTS uq_ws_runs_campaign_version
    ON workspace_runs(campaign_id, version_number)
    WHERE campaign_id IS NOT NULL AND version_number IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_ws_runs_owner_idempotency
    ON workspace_runs(owner_user_id, idempotency_key)
    WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_ws_activity_owner ON workspace_activity_logs(owner_user_id, created_at DESC);
"""


def _translate_sql(query: str) -> str:
    """Convert SQLite-style '?' placeholders outside single-quoted strings to Postgres '%s'."""
    out: list[str] = []
    in_single = False
    i = 0
    while i < len(query):
        ch = query[i]
        if ch == "'":
            out.append(ch)
            if in_single and i + 1 < len(query) and query[i + 1] == "'":
                out.append("'")
                i += 2
                continue
            in_single = not in_single
        elif ch == "?" and not in_single:
            out.append("%s")
        else:
            out.append(ch)
        i += 1
    return "".join(out)


class _PostgresConnectionAdapter:
    """Thin adapter giving WorkspaceStore an identical DB-API surface to SQLiteStore."""

    def __init__(self, conn: Any, integrity_exc_cls: type[Exception]) -> None:
        self._conn = conn
        self._integrity_exc_cls = integrity_exc_cls

    def execute(self, query: str, params: tuple[Any, ...] | list[Any] = ()) -> Any:
        pg_sql = _translate_sql(query)
        try:
            return self._conn.execute(pg_sql, params or None)
        except self._integrity_exc_cls as exc:
            # WorkspaceStore catches sqlite3.IntegrityError for duplicate emails/versions.
            raise sqlite3.IntegrityError(str(exc)) from exc


class PostgresStore:
    """Transactional PostgreSQL repository compatible with SQLiteStore and WorkspaceStore."""

    def __init__(
        self,
        database_url: str,
        creators_path: Path | None = None,
    ) -> None:
        try:
            import psycopg  # type: ignore[import-not-found]
            from psycopg.rows import dict_row  # type: ignore[import-not-found]
        except ImportError as exc:
            raise RuntimeError(
                "DATABASE_URL is set to PostgreSQL, but 'psycopg' is not installed. "
                "Install it with: pip install 'psycopg[binary]>=3.2'"
            ) from exc

        self._psycopg = psycopg
        self._dict_row = dict_row
        self._database_url = database_url
        self._init_schema()
        if creators_path is not None:
            self.load_creators_from_json(creators_path)

    @contextmanager
    def _connection(self) -> Iterator[_PostgresConnectionAdapter]:
        conn = None
        try:
            conn = self._psycopg.connect(self._database_url, row_factory=self._dict_row)
            yield _PostgresConnectionAdapter(conn, self._psycopg.IntegrityError)
            conn.commit()
        except self._psycopg.OperationalError as exc:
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
            conn._conn.execute(_PG_SCHEMA_SQL)

    def close(self) -> None:
        return None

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
                        display_alias = EXCLUDED.display_alias,
                        platform = EXCLUDED.platform,
                        price_per_post_inr = EXCLUDED.price_per_post_inr,
                        price_is_simulated = EXCLUDED.price_is_simulated,
                        data_source = EXCLUDED.data_source,
                        payload_json = EXCLUDED.payload_json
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
                c for c in results if any(topic_lower == t.lower() for t in c.primary_topics)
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
                "INSERT INTO campaigns (campaign_id, created_at) VALUES (?, ?) ON CONFLICT (campaign_id) DO NOTHING",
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
