"""Owner-scoped SQLite repository for users, sessions, campaigns, immutable runs, and activity."""

from __future__ import annotations

import json
import sqlite3
import uuid
from typing import Any

from backend.app.schemas.common import SCHEMA_VERSION
from backend.app.schemas.errors import DomainError
from backend.app.schemas.workspace import (
    WorkspaceActivityItem,
    WorkspaceCampaignSummary,
    WorkspaceRunDetail,
    WorkspaceRunSummary,
    WorkspaceVersionDiff,
)
from backend.app.services.auth import (
    AuthenticatedUser,
    compute_expiry,
    generate_csrf_token,
    generate_session_token,
    hash_session_token,
    utc_now,
)
from backend.app.storage.sqlite_store import SQLiteStore


def _new_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:12]}"


def _extract_input_preview(input_snapshot: dict[str, Any]) -> str | None:
    for key in ("goal_text", "instruction", "query", "title"):
        val = input_snapshot.get(key)
        if isinstance(val, str) and val.strip():
            text = val.strip()
            return text if len(text) <= 120 else text[:117] + "..."
    return None


def _extract_budget(input_snapshot: dict[str, Any], result_snapshot: dict[str, Any]) -> int | None:
    alloc = result_snapshot.get("allocation")
    if isinstance(alloc, dict) and isinstance(alloc.get("budget_inr"), int):
        return alloc["budget_inr"]
    if isinstance(input_snapshot.get("budget_inr"), int):
        return input_snapshot["budget_inr"]
    return None


def _row_to_run_summary(row: sqlite3.Row) -> WorkspaceRunSummary:
    input_snapshot = json.loads(row["original_input_snapshot_json"])
    result_snapshot = json.loads(row["complete_result_snapshot_json"])
    return WorkspaceRunSummary(
        id=row["id"],
        campaign_id=row["campaign_id"],
        version_number=row["version_number"],
        plan_id=row["plan_id"],
        run_type=row["run_type"],
        execution_status=row["execution_status"],
        output_schema_version=row["output_schema_version"],
        model_metadata=json.loads(row["model_metadata_json"]),
        input_preview=_extract_input_preview(input_snapshot),
        budget_inr=_extract_budget(input_snapshot, result_snapshot),
        created_at=row["created_at"],
        completed_at=row["completed_at"],
    )


def _row_to_run_detail(row: sqlite3.Row) -> WorkspaceRunDetail:
    summary = _row_to_run_summary(row)
    return WorkspaceRunDetail(
        **summary.model_dump(),
        original_input_snapshot=json.loads(row["original_input_snapshot_json"]),
        complete_result_snapshot=json.loads(row["complete_result_snapshot_json"]),
    )


def _row_to_campaign(row: sqlite3.Row) -> WorkspaceCampaignSummary:
    return WorkspaceCampaignSummary(
        id=row["id"],
        title=row["title"],
        description=row["description"],
        status=row["status"],
        latest_version_number=row["latest_version_number"],
        created_at=row["created_at"],
        updated_at=row["updated_at"],
    )


class WorkspaceStore:
    """Strict owner-scoped repository sharing SQLiteStore's database file."""

    def __init__(self, sqlite_store: SQLiteStore) -> None:
        self._db = sqlite_store

    # ── Users & Sessions ────────────────────────────────────────────────────

    def create_user(
        self,
        email: str,
        password_hash: str,
        display_name: str,
    ) -> AuthenticatedUser:
        now = utc_now().isoformat()
        user_id = _new_id("usr")
        try:
            with self._db._connection() as conn:
                conn.execute(
                    """
                    INSERT INTO users (id, email, password_hash, display_name, account_status, created_at, updated_at)
                    VALUES (?, ?, ?, ?, 'active', ?, ?)
                    """,
                    (user_id, email, password_hash, display_name, now, now),
                )
        except sqlite3.IntegrityError as exc:
            raise DomainError(
                code="INVALID_STATE",
                message="An account with this email already exists.",
                status_code=409,
                details=[{"field": "email", "issue": "duplicate"}],
            ) from exc

        self.log_activity(user_id, "account", user_id, "account_created", {})
        return AuthenticatedUser(
            id=user_id,
            email=email,
            display_name=display_name,
            account_status="active",
            created_at=now,
            updated_at=now,
        )

    def get_user_credentials_by_email(self, email: str) -> tuple[AuthenticatedUser, str] | None:
        with self._db._connection() as conn:
            row = conn.execute(
                """
                SELECT id, email, password_hash, display_name, account_status, created_at, updated_at
                FROM users WHERE email = ?
                """,
                (email,),
            ).fetchone()
        if row is None or row["account_status"] != "active":
            return None
        user = AuthenticatedUser(
            id=row["id"],
            email=row["email"],
            display_name=row["display_name"],
            account_status=row["account_status"],
            created_at=row["created_at"],
            updated_at=row["updated_at"],
        )
        return user, row["password_hash"]

    def create_session(self, user_id: str, ttl_hours: int = 168) -> tuple[str, str]:
        raw_token = generate_session_token()
        token_hash = hash_session_token(raw_token)
        csrf_token = generate_csrf_token()
        now = utc_now().isoformat()
        expires_at = compute_expiry(ttl_hours).isoformat()
        with self._db._connection() as conn:
            conn.execute(
                """
                INSERT INTO sessions (token_hash, user_id, csrf_token, expires_at, created_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (token_hash, user_id, csrf_token, expires_at, now),
            )
        return raw_token, csrf_token

    def get_user_by_session_token(self, raw_token: str | None) -> AuthenticatedUser | None:
        if not raw_token:
            return None
        token_hash = hash_session_token(raw_token)
        now = utc_now().isoformat()
        with self._db._connection() as conn:
            row = conn.execute(
                """
                SELECT u.id, u.email, u.display_name, u.account_status, u.created_at, u.updated_at,
                       s.csrf_token, s.expires_at
                FROM sessions s
                JOIN users u ON u.id = s.user_id
                WHERE s.token_hash = ?
                """,
                (token_hash,),
            ).fetchone()
            if row is None:
                return None
            if row["expires_at"] <= now or row["account_status"] != "active":
                conn.execute("DELETE FROM sessions WHERE token_hash = ?", (token_hash,))
                return None
        return AuthenticatedUser(
            id=row["id"],
            email=row["email"],
            display_name=row["display_name"],
            account_status=row["account_status"],
            created_at=row["created_at"],
            updated_at=row["updated_at"],
            csrf_token=row["csrf_token"],
        )

    def delete_session(self, raw_token: str | None) -> None:
        if not raw_token:
            return
        token_hash = hash_session_token(raw_token)
        with self._db._connection() as conn:
            conn.execute("DELETE FROM sessions WHERE token_hash = ?", (token_hash,))

    def delete_user_account(self, user_id: str) -> None:
        with self._db._connection() as conn:
            cur = conn.execute("DELETE FROM users WHERE id = ?", (user_id,))
            if cur.rowcount == 0:
                raise DomainError(
                    code="NOT_FOUND",
                    message="Account not found.",
                    status_code=404,
                )

    # ── Campaigns (owner-scoped) ────────────────────────────────────────────

    def create_campaign(
        self,
        owner_user_id: str,
        title: str,
        description: str | None = None,
        campaign_id: str | None = None,
    ) -> WorkspaceCampaignSummary:
        now = utc_now().isoformat()
        cid = campaign_id or _new_id("wcamp")
        with self._db._connection() as conn:
            conn.execute(
                """
                INSERT INTO workspace_campaigns (
                    id, owner_user_id, title, description, status, latest_version_number, created_at, updated_at
                ) VALUES (?, ?, ?, ?, 'active', 0, ?, ?)
                """,
                (cid, owner_user_id, title.strip(), description, now, now),
            )
            row = conn.execute(
                "SELECT * FROM workspace_campaigns WHERE id = ? AND owner_user_id = ?",
                (cid, owner_user_id),
            ).fetchone()
        self.log_activity(owner_user_id, "campaign", cid, "campaign_created", {"title": title.strip()})
        return _row_to_campaign(row)

    def list_campaigns(
        self,
        owner_user_id: str,
        limit: int = 20,
        offset: int = 0,
    ) -> tuple[list[WorkspaceCampaignSummary], int]:
        safe_limit = max(1, min(limit, 100))
        safe_offset = max(0, offset)
        with self._db._connection() as conn:
            total = conn.execute(
                "SELECT COUNT(*) AS cnt FROM workspace_campaigns WHERE owner_user_id = ?",
                (owner_user_id,),
            ).fetchone()["cnt"]
            rows = conn.execute(
                """
                SELECT * FROM workspace_campaigns
                WHERE owner_user_id = ?
                ORDER BY updated_at DESC, id DESC
                LIMIT ? OFFSET ?
                """,
                (owner_user_id, safe_limit, safe_offset),
            ).fetchall()
        return [_row_to_campaign(r) for r in rows], int(total)

    def get_campaign(self, owner_user_id: str, campaign_id: str) -> WorkspaceCampaignSummary:
        with self._db._connection() as conn:
            row = conn.execute(
                "SELECT * FROM workspace_campaigns WHERE id = ? AND owner_user_id = ?",
                (campaign_id, owner_user_id),
            ).fetchone()
        if row is None:
            raise DomainError(
                code="NOT_FOUND",
                message="Campaign not found.",
                status_code=404,
            )
        return _row_to_campaign(row)

    def update_campaign(
        self,
        owner_user_id: str,
        campaign_id: str,
        title: str | None = None,
        description: str | None = None,
        status: str | None = None,
    ) -> WorkspaceCampaignSummary:
        existing = self.get_campaign(owner_user_id, campaign_id)
        new_title = title.strip() if title is not None else existing.title
        new_desc = description if description is not None else existing.description
        new_status = status if status is not None else existing.status
        now = utc_now().isoformat()
        with self._db._connection() as conn:
            conn.execute(
                """
                UPDATE workspace_campaigns
                SET title = ?, description = ?, status = ?, updated_at = ?
                WHERE id = ? AND owner_user_id = ?
                """,
                (new_title, new_desc, new_status, now, campaign_id, owner_user_id),
            )
            row = conn.execute(
                "SELECT * FROM workspace_campaigns WHERE id = ? AND owner_user_id = ?",
                (campaign_id, owner_user_id),
            ).fetchone()
        action = "campaign_renamed" if title is not None and title.strip() != existing.title else "campaign_updated"
        self.log_activity(owner_user_id, "campaign", campaign_id, action, {"status": new_status})
        return _row_to_campaign(row)

    def delete_campaign(self, owner_user_id: str, campaign_id: str) -> None:
        with self._db._connection() as conn:
            cur = conn.execute(
                "DELETE FROM workspace_campaigns WHERE id = ? AND owner_user_id = ?",
                (campaign_id, owner_user_id),
            )
            if cur.rowcount == 0:
                raise DomainError(
                    code="NOT_FOUND",
                    message="Campaign not found.",
                    status_code=404,
                )
        self.log_activity(owner_user_id, "campaign", campaign_id, "campaign_deleted", {})

    # ── Immutable Runs / Versions (owner-scoped) ────────────────────────────

    def save_run_for_plan(
        self,
        owner_user_id: str,
        plan_campaign_id: str,
        plan_id: str,
        run_type: str,
        original_input_snapshot: dict[str, Any],
        complete_result_snapshot: dict[str, Any],
        execution_status: str,
        model_metadata: dict[str, Any] | None = None,
        suggested_title: str | None = None,
        output_schema_version: str = SCHEMA_VERSION,
        idempotency_key: str | None = None,
    ) -> WorkspaceRunDetail:
        """Atomically persist an immutable versioned run linked to owner's workspace campaign."""
        now = utc_now().isoformat()
        meta = model_metadata or {}
        run_id = _new_id("wrun")

        with self._db._connection() as conn:
            if idempotency_key:
                dup = conn.execute(
                    "SELECT * FROM workspace_runs WHERE owner_user_id = ? AND idempotency_key = ?",
                    (owner_user_id, idempotency_key),
                ).fetchone()
                if dup is not None:
                    return _row_to_run_detail(dup)

            # Ensure campaign exists and belongs to THIS owner (never hijack another user's campaign!)
            camp = conn.execute(
                "SELECT * FROM workspace_campaigns WHERE id = ?",
                (plan_campaign_id,),
            ).fetchone()
            if camp is not None and camp["owner_user_id"] != owner_user_id:
                raise DomainError(
                    code="NOT_FOUND",
                    message="Campaign not found.",
                    status_code=404,
                )
            if camp is None:
                title = (suggested_title or _extract_input_preview(original_input_snapshot) or "Untitled campaign").strip()
                if len(title) > 120:
                    title = title[:117] + "..."
                conn.execute(
                    """
                    INSERT INTO workspace_campaigns (
                        id, owner_user_id, title, description, status, latest_version_number, created_at, updated_at
                    ) VALUES (?, ?, ?, NULL, 'active', 0, ?, ?)
                    """,
                    (plan_campaign_id, owner_user_id, title, now, now),
                )
                next_version = 1
            else:
                next_version = int(camp["latest_version_number"]) + 1

            conn.execute(
                """
                INSERT INTO workspace_runs (
                    id, owner_user_id, campaign_id, version_number, plan_id, run_type,
                    original_input_snapshot_json, complete_result_snapshot_json,
                    execution_status, model_metadata_json, output_schema_version,
                    idempotency_key, created_at, completed_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    run_id,
                    owner_user_id,
                    plan_campaign_id,
                    next_version,
                    plan_id,
                    run_type,
                    json.dumps(original_input_snapshot),
                    json.dumps(complete_result_snapshot),
                    execution_status,
                    json.dumps(meta),
                    output_schema_version,
                    idempotency_key,
                    now,
                    now,
                ),
            )

            new_status = "approved" if execution_status == "approved" else (camp["status"] if camp else "active")
            conn.execute(
                """
                UPDATE workspace_campaigns
                SET latest_version_number = ?, status = ?, updated_at = ?
                WHERE id = ? AND owner_user_id = ?
                """,
                (next_version, new_status, now, plan_campaign_id, owner_user_id),
            )

            row = conn.execute(
                "SELECT * FROM workspace_runs WHERE id = ? AND owner_user_id = ?",
                (run_id, owner_user_id),
            ).fetchone()

        self.log_activity(
            owner_user_id,
            "campaign_version",
            plan_campaign_id,
            f"version_{run_type}",
            {"version_number": next_version, "execution_status": execution_status},
        )
        return _row_to_run_detail(row)

    def list_campaign_versions(
        self,
        owner_user_id: str,
        campaign_id: str,
    ) -> list[WorkspaceRunSummary]:
        # Ownership check first
        self.get_campaign(owner_user_id, campaign_id)
        with self._db._connection() as conn:
            rows = conn.execute(
                """
                SELECT * FROM workspace_runs
                WHERE owner_user_id = ? AND campaign_id = ?
                ORDER BY version_number DESC
                """,
                (owner_user_id, campaign_id),
            ).fetchall()
        return [_row_to_run_summary(r) for r in rows]

    def get_campaign_version(
        self,
        owner_user_id: str,
        campaign_id: str,
        version_number: int,
    ) -> WorkspaceRunDetail:
        with self._db._connection() as conn:
            row = conn.execute(
                """
                SELECT * FROM workspace_runs
                WHERE owner_user_id = ? AND campaign_id = ? AND version_number = ?
                """,
                (owner_user_id, campaign_id, version_number),
            ).fetchone()
        if row is None:
            raise DomainError(
                code="NOT_FOUND",
                message="Campaign version not found.",
                status_code=404,
            )
        return _row_to_run_detail(row)

    def compare_campaign_versions(
        self,
        owner_user_id: str,
        campaign_id: str,
        from_version: int,
        to_version: int,
    ) -> WorkspaceVersionDiff:
        from_run = self.get_campaign_version(owner_user_id, campaign_id, from_version)
        to_run = self.get_campaign_version(owner_user_id, campaign_id, to_version)

        from_alloc = from_run.complete_result_snapshot.get("allocation") or {}
        to_alloc = to_run.complete_result_snapshot.get("allocation") or {}

        from_budget = from_alloc.get("budget_inr")
        to_budget = to_alloc.get("budget_inr")
        budget_delta = (
            to_budget - from_budget
            if isinstance(from_budget, int) and isinstance(to_budget, int)
            else None
        )

        from_spend = from_alloc.get("total_spend_inr")
        to_spend = to_alloc.get("total_spend_inr")
        spend_delta = (
            to_spend - from_spend
            if isinstance(from_spend, int) and isinstance(to_spend, int)
            else None
        )

        from_views = (from_alloc.get("total_expected_views") or {}).get("p50")
        to_views = (to_alloc.get("total_expected_views") or {}).get("p50")
        views_delta = (
            float(to_views) - float(from_views)
            if isinstance(from_views, (int, float)) and isinstance(to_views, (int, float))
            else None
        )

        from_cpv = from_alloc.get("expected_cpv_inr")
        to_cpv = to_alloc.get("expected_cpv_inr")
        cpv_delta = (
            float(to_cpv) - float(from_cpv)
            if isinstance(from_cpv, (int, float)) and isinstance(to_cpv, (int, float))
            else None
        )

        from_map = {
            a["creator_id"]: a.get("posts_allocated", 0)
            for a in (from_alloc.get("allocations") or [])
            if isinstance(a, dict) and "creator_id" in a
        }
        to_map = {
            a["creator_id"]: a.get("posts_allocated", 0)
            for a in (to_alloc.get("allocations") or [])
            if isinstance(a, dict) and "creator_id" in a
        }

        added = sorted(set(to_map) - set(from_map))
        removed = sorted(set(from_map) - set(to_map))
        changed = [
            {"creator_id": cid, "from_posts": from_map[cid], "to_posts": to_map[cid]}
            for cid in sorted(set(from_map) & set(to_map))
            if from_map[cid] != to_map[cid]
        ]

        return WorkspaceVersionDiff(
            campaign_id=campaign_id,
            from_version=from_version,
            to_version=to_version,
            from_run=from_run,
            to_run=to_run,
            budget_delta_inr=budget_delta,
            spend_delta_inr=spend_delta,
            expected_views_p50_delta=views_delta,
            cpv_delta_inr=cpv_delta,
            added_creators=added,
            removed_creators=removed,
            changed_post_counts=changed,
            model_metadata_changed=from_run.model_metadata != to_run.model_metadata,
        )

    def list_history(
        self,
        owner_user_id: str,
        limit: int = 30,
        offset: int = 0,
    ) -> tuple[list[WorkspaceRunSummary], int]:
        safe_limit = max(1, min(limit, 100))
        safe_offset = max(0, offset)
        with self._db._connection() as conn:
            total = conn.execute(
                "SELECT COUNT(*) AS cnt FROM workspace_runs WHERE owner_user_id = ?",
                (owner_user_id,),
            ).fetchone()["cnt"]
            rows = conn.execute(
                """
                SELECT * FROM workspace_runs
                WHERE owner_user_id = ?
                ORDER BY created_at DESC, id DESC
                LIMIT ? OFFSET ?
                """,
                (owner_user_id, safe_limit, safe_offset),
            ).fetchall()
        return [_row_to_run_summary(r) for r in rows], int(total)

    def get_run(self, owner_user_id: str, run_id: str) -> WorkspaceRunDetail:
        with self._db._connection() as conn:
            row = conn.execute(
                "SELECT * FROM workspace_runs WHERE id = ? AND owner_user_id = ?",
                (run_id, owner_user_id),
            ).fetchone()
        if row is None:
            raise DomainError(
                code="NOT_FOUND",
                message="Saved run not found.",
                status_code=404,
            )
        return _row_to_run_detail(row)

    # ── Activity Logs (lightweight, zero full snapshots) ────────────────────

    def log_activity(
        self,
        owner_user_id: str,
        entity_type: str,
        entity_id: str | None,
        action: str,
        minimal_metadata: dict[str, Any] | None = None,
    ) -> None:
        now = utc_now().isoformat()
        with self._db._connection() as conn:
            conn.execute(
                """
                INSERT INTO workspace_activity_logs (
                    id, owner_user_id, entity_type, entity_id, action, minimal_metadata_json, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    _new_id("act"),
                    owner_user_id,
                    entity_type,
                    entity_id,
                    action,
                    json.dumps(minimal_metadata or {}),
                    now,
                ),
            )

    def list_activity(
        self,
        owner_user_id: str,
        limit: int = 30,
        offset: int = 0,
    ) -> tuple[list[WorkspaceActivityItem], int]:
        safe_limit = max(1, min(limit, 100))
        safe_offset = max(0, offset)
        with self._db._connection() as conn:
            total = conn.execute(
                "SELECT COUNT(*) AS cnt FROM workspace_activity_logs WHERE owner_user_id = ?",
                (owner_user_id,),
            ).fetchone()["cnt"]
            rows = conn.execute(
                """
                SELECT * FROM workspace_activity_logs
                WHERE owner_user_id = ?
                ORDER BY created_at DESC, id DESC
                LIMIT ? OFFSET ?
                """,
                (owner_user_id, safe_limit, safe_offset),
            ).fetchall()
        items = [
            WorkspaceActivityItem(
                id=r["id"],
                entity_type=r["entity_type"],
                entity_id=r["entity_id"],
                action=r["action"],
                minimal_metadata=json.loads(r["minimal_metadata_json"]),
                created_at=r["created_at"],
            )
            for r in rows
        ]
        return items, int(total)

    # ── Privacy Data Export ─────────────────────────────────────────────────

    def export_user_data(self, owner_user_id: str) -> dict[str, Any]:
        with self._db._connection() as conn:
            user_row = conn.execute(
                "SELECT id, email, display_name, account_status, created_at, updated_at FROM users WHERE id = ?",
                (owner_user_id,),
            ).fetchone()
            campaigns = conn.execute(
                "SELECT * FROM workspace_campaigns WHERE owner_user_id = ? ORDER BY created_at",
                (owner_user_id,),
            ).fetchall()
            runs = conn.execute(
                "SELECT * FROM workspace_runs WHERE owner_user_id = ? ORDER BY created_at",
                (owner_user_id,),
            ).fetchall()
            activity = conn.execute(
                "SELECT * FROM workspace_activity_logs WHERE owner_user_id = ? ORDER BY created_at",
                (owner_user_id,),
            ).fetchall()
        return {
            "exported_at": utc_now().isoformat(),
            "user": dict(user_row) if user_row else None,
            "campaigns": [dict(r) for r in campaigns],
            "runs": [_row_to_run_detail(r).model_dump() for r in runs],
            "activity": [
                {
                    "id": r["id"],
                    "entity_type": r["entity_type"],
                    "entity_id": r["entity_id"],
                    "action": r["action"],
                    "minimal_metadata": json.loads(r["minimal_metadata_json"]),
                    "created_at": r["created_at"],
                }
                for r in activity
            ],
        }
