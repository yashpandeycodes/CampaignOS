"""Simple budget-bounded mock heuristic allocator (no full OR-Tools yet)."""

from __future__ import annotations

from backend.app.schemas.allocation import (
    AllocationItem,
    AllocationResult,
    ScenarioViewsEstimate,
    SkippedCandidate,
    ViewsRange,
)
from backend.app.schemas.campaign import PlanConstraints
from backend.app.schemas.creator import CreatorProfile
from backend.app.schemas.errors import DomainError
from backend.app.schemas.ml_prediction import CreatorPrediction


class MockHeuristicOptimizer:
    """Deterministic greedy heuristic enforcing Phase 1 budget & constraint invariants."""

    def optimize(
        self,
        budget_inr: int,
        creators: list[CreatorProfile],
        post_predictions: dict[str, list[CreatorPrediction]],
        constraints: PlanConstraints,
        held_out_creator_ids: set[str],
    ) -> AllocationResult:
        excluded = set(constraints.excluded_creator_ids)
        pinned = set(constraints.pinned_creator_ids)

        overlap = excluded.intersection(pinned)
        if overlap:
            raise DomainError(
                code="INFEASIBLE_BUDGET",
                message="Creators cannot be both pinned and excluded.",
                status_code=409,
                details=[{"conflicting_creator_ids": sorted(overlap)}],
            )

        creator_map = {c.creator_id: c for c in creators}
        missing_pinned = sorted(cid for cid in pinned if cid not in creator_map)
        if missing_pinned:
            raise DomainError(
                code="NOT_FOUND",
                message="One or more pinned creators do not exist.",
                status_code=404,
                details=[{"missing_creator_ids": missing_pinned}],
            )

        max_posts = constraints.max_posts_per_creator or 2
        max_creators = constraints.max_creators
        max_share_inr = (
            int(budget_inr * constraints.max_share_per_creator)
            if constraints.max_share_per_creator is not None
            else budget_inr
        )

        posts_by_creator: dict[str, int] = {}
        spend = 0

        # 1. Satisfy pinned creators first (at least 1 post each).
        for cid in sorted(pinned):
            creator = creator_map[cid]
            if creator.price_per_post_inr > max_share_inr:
                raise DomainError(
                    code="INFEASIBLE_BUDGET",
                    message=f"Pinned creator {cid} exceeds max_share_per_creator cap.",
                    status_code=409,
                    details=[{"creator_id": cid, "unit_price_inr": creator.price_per_post_inr}],
                )
            if spend + creator.price_per_post_inr > budget_inr:
                raise DomainError(
                    code="INFEASIBLE_BUDGET",
                    message="Pinned creators exceed available budget.",
                    status_code=409,
                    details=[{"budget_inr": budget_inr, "required_spend_inr": spend + creator.price_per_post_inr}],
                )
            posts_by_creator[cid] = 1
            spend += creator.price_per_post_inr

        if max_creators is not None and len(posts_by_creator) > max_creators:
            raise DomainError(
                code="INFEASIBLE_BUDGET",
                message="Number of pinned creators exceeds max_creators constraint.",
                status_code=409,
                details=[{"max_creators": max_creators, "pinned_count": len(pinned)}],
            )

        # 2. Rank eligible candidate posts deterministically by expected views per rupee.
        candidates: list[tuple[float, str, int, CreatorProfile]] = []
        for creator in sorted(creators, key=lambda c: c.creator_id):
            if creator.creator_id in excluded:
                continue
            if creator.creator_id in held_out_creator_ids and creator.creator_id not in pinned:
                continue
            preds = post_predictions.get(creator.creator_id, [])
            for idx, pred in enumerate(preds, start=1):
                if idx > max_posts:
                    break
                if creator.creator_id in posts_by_creator and idx <= posts_by_creator[creator.creator_id]:
                    continue
                ratio = pred.predicted_views_p50 / creator.price_per_post_inr
                candidates.append((ratio, creator.creator_id, idx, creator))

        # Higher ratio first; tie-break by creator_id then post_index for determinism.
        candidates.sort(key=lambda row: (-row[0], row[1], row[2]))

        for _ratio, cid, _idx, creator in candidates:
            current_posts = posts_by_creator.get(cid, 0)
            if current_posts >= max_posts:
                continue
            if current_posts == 0 and max_creators is not None and len(posts_by_creator) >= max_creators:
                continue
            next_creator_cost = (current_posts + 1) * creator.price_per_post_inr
            if next_creator_cost > max_share_inr:
                continue
            if spend + creator.price_per_post_inr > budget_inr:
                continue
            posts_by_creator[cid] = current_posts + 1
            spend += creator.price_per_post_inr

        # 3. Build invariant-checked AllocationItem list.
        items: list[AllocationItem] = []
        total_low = 0
        total_p50 = 0
        total_high = 0
        for cid in sorted(posts_by_creator):
            count = posts_by_creator[cid]
            creator = creator_map[cid]
            used_preds = post_predictions[cid][:count]
            low = sum(p.predicted_views_low for p in used_preds)
            p50 = sum(p.predicted_views_p50 for p in used_preds)
            high = sum(p.predicted_views_high for p in used_preds)
            total_low += low
            total_p50 += p50
            total_high += high

            cost = count * creator.price_per_post_inr
            eng_vals = [p.predicted_engagement_rate for p in used_preds if p.predicted_engagement_rate is not None]
            avg_eng = round(sum(eng_vals) / len(eng_vals), 4) if eng_vals else None
            reason = (
                "Pinned by manager request."
                if cid in pinned
                else "Mock heuristic: selected by expected views per rupee within constraints."
            )
            items.append(
                AllocationItem(
                    creator_id=cid,
                    display_alias=creator.display_alias,
                    posts_allocated=count,
                    unit_price_inr=creator.price_per_post_inr,
                    total_cost_inr=cost,
                    price_is_simulated=creator.price_is_simulated,
                    expected_views=ViewsRange(low=low, p50=p50, high=high),
                    expected_engagement_rate=avg_eng,
                    share_of_budget_pct=round((cost / budget_inr) * 100.0, 2),
                    selection_reason=reason,
                )
            )

        # 4. Build skipped candidates list for "Why not this creator?".
        skipped: list[SkippedCandidate] = []
        for creator in sorted(creators, key=lambda c: c.creator_id):
            if creator.creator_id in posts_by_creator:
                continue
            if creator.creator_id in excluded:
                reason = "Excluded by manager constraint."
            elif creator.creator_id in held_out_creator_ids:
                reason = "Flagged by campaign_auditor for review before committing budget."
            elif creator.price_per_post_inr > budget_inr - spend:
                reason = "Unit price exceeds remaining unallocated budget."
            else:
                reason = "Lower mock expected views per rupee than selected creators."
            skipped.append(
                SkippedCandidate(
                    creator_id=creator.creator_id,
                    display_alias=creator.display_alias,
                    reason=reason,
                )
            )

        unallocated = budget_inr - spend
        cpv = round(spend / total_p50, 2) if total_p50 > 0 else None
        tradeoffs = []
        if unallocated > 0:
            tradeoffs.append(
                f"Left ₹{unallocated:,} unallocated because no additional eligible post fit constraints."
            )
        if held_out_creator_ids:
            tradeoffs.append(
                "Held flagged creators out of primary mock allocation pending review."
            )

        return AllocationResult(
            optimizer_status="mock_heuristic",
            objective_used="maximize_mock_views_per_rupee",
            budget_inr=budget_inr,
            total_spend_inr=spend,
            unallocated_budget_inr=unallocated,
            scenario_views_estimate=ScenarioViewsEstimate(
                low=total_low,
                p50=total_p50,
                high=total_high,
                is_calibrated_campaign_interval=False,
                note=(
                    "Sum of creator-level intervals is a scenario estimate, "
                    "not a statistically calibrated campaign-level 80% interval."
                ),
            ),
            expected_cpv_inr=cpv,
            allocations=items,
            skipped_candidates=skipped,
            tradeoffs=tradeoffs,
        )
