"""OR-Tools CP-SAT mathematical budget optimizer for CampaignOS (Phase 2).

Mathematical formulation per creator i with candidate posts k = 1..L_i:
  Decision variables:
    z_i in {0, 1}            : whether creator i is selected
    y_{i,k} in {0, 1}        : whether creator i's k-th post is allocated
    x_i = sum_k y_{i,k}      : integer number of posts allocated to creator i

  Risk-adjusted views per post:
    R_{i,k} = max(0, v_{i,k,p50} - lambda * (v_{i,k,p50} - v_{i,k,low}))

  Constraints:
    1. Budget:             sum_i c_i * x_i <= B
    2. Selection linkage:  y_{i,k} <= z_i  (implies x_i <= M_i * z_i)
    3. Post bounds:        m_i * z_i <= x_i <= M_i * z_i
    4. Max creators:       sum_i z_i <= K  (when max_creators is set)
    5. Max budget share:   c_i * x_i <= floor(s_max * B)  (when set)
    6. Prefix ordering:    y_{i,k} >= y_{i,k+1}
    7. Excluded creators:  z_i = 0, x_i = 0
    8. Pinned creators:    z_i = 1  (raises INFEASIBLE_BUDGET if impossible)
    9. Confidence floor:   y_{i,k} = 0 if rank(confidence_{i,k}) < rank(min_confidence)
   10. Held-out creators:  z_i = 0 unless explicitly pinned

  Objective modes (all converted to exact scaled integers for CP-SAT):
    - maximize_risk_adjusted_views: maximize sum R_{i,k} * y_{i,k}
    - maximize_engagement:          maximize sum (e_{i,k} / engagement_scale) * y_{i,k}
    - balanced:                     maximize sum (w_v * R_norm + w_e * e_norm) * y_{i,k}
                                    where R_norm = R_{i,k} / max(R), e_norm = e_{i,k} / max(e)
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any, Literal, Protocol

from backend.app.schemas.allocation import (
    AllocationItem,
    AllocationResult,
    ScenarioViewsEstimate,
    SkippedCandidate,
    ViewsRange,
)
from backend.app.schemas.campaign import PlanConstraints
from backend.app.schemas.common import ConfidenceLevel
from backend.app.schemas.creator import CreatorProfile
from backend.app.schemas.errors import DomainError
from backend.app.schemas.ml_prediction import CreatorPrediction

ObjectiveMode = Literal[
    "maximize_risk_adjusted_views",
    "maximize_engagement",
    "balanced",
]

# Deterministic ordering for confidence constraints: low < medium < high.
CONFIDENCE_RANK: dict[ConfidenceLevel, int] = {
    "low": 0,
    "medium": 1,
    "high": 2,
}

OBJECTIVE_ALIASES: dict[str, ObjectiveMode] = {
    "views": "maximize_risk_adjusted_views",
    "maximize_risk_adjusted_views": "maximize_risk_adjusted_views",
    "engagement": "maximize_engagement",
    "maximize_engagement": "maximize_engagement",
    "balanced": "balanced",
}

# Integer scaling constants to avoid floating-point issues inside CP-SAT.
VIEWS_INTEGER_SCALE = 100  # 0.01 view precision
NORM_SCORE_SCALE = 10_000  # 0.0001 normalized unit precision
TIE_BREAK_MULTIPLIER = 1_000  # Strictly dominates deterministic tie rank < 1000

SCENARIO_INTERVAL_NOTE = (
    "Sum of creator-level intervals is a scenario estimate, "
    "not a statistically calibrated campaign-level 80% interval."
)


@dataclass(frozen=True)
class OptimizerConfig:
    """Configurable parameters for the OR-Tools CP-SAT budget optimizer."""

    risk_aversion_lambda: float = 0.5
    balanced_views_weight: float = 0.6
    balanced_engagement_weight: float = 0.4
    engagement_scale: float = 0.05  # 5% engagement rate = 1.0 normalized unit
    default_max_posts_per_creator: int = 2
    default_min_posts_if_selected: int = 1
    max_solve_time_seconds: float = 5.0
    random_seed: int = 42
    num_search_workers: int = 1

    def __post_init__(self) -> None:
        if self.risk_aversion_lambda < 0:
            raise ValueError("risk_aversion_lambda must be >= 0")
        if self.balanced_views_weight < 0 or self.balanced_engagement_weight < 0:
            raise ValueError("Balanced objective weights must be >= 0")
        if self.balanced_views_weight + self.balanced_engagement_weight <= 0:
            raise ValueError("At least one balanced objective weight must be > 0")
        if self.engagement_scale <= 0:
            raise ValueError("engagement_scale must be > 0")
        if self.default_max_posts_per_creator < 1:
            raise ValueError("default_max_posts_per_creator must be >= 1")
        if self.default_min_posts_if_selected < 1:
            raise ValueError("default_min_posts_if_selected must be >= 1")
        if self.max_solve_time_seconds <= 0:
            raise ValueError("max_solve_time_seconds must be > 0")


class BudgetOptimizerProtocol(Protocol):
    """Stable interface between PlannerService and the budget optimizer."""

    @property
    def is_available(self) -> bool: ...

    def optimize(
        self,
        budget_inr: int,
        creators: list[CreatorProfile],
        post_predictions: dict[str, list[CreatorPrediction]],
        constraints: PlanConstraints,
        held_out_creator_ids: set[str],
        objective: str = "maximize_risk_adjusted_views",
        risk_aversion_lambda: float | None = None,
        min_posts_per_creator: dict[str, int] | None = None,
    ) -> AllocationResult: ...


def normalize_objective_mode(objective: str) -> ObjectiveMode:
    mode = OBJECTIVE_ALIASES.get(objective)
    if mode is None:
        raise DomainError(
            code="VALIDATION_ERROR",
            message=f"Unsupported optimizer objective '{objective}'.",
            status_code=422,
            details=[{"objective": objective, "allowed": sorted(OBJECTIVE_ALIASES)}],
        )
    return mode


def compute_risk_adjusted_views(
    pred: CreatorPrediction,
    risk_aversion_lambda: float,
) -> float:
    """R_i = max(0, v_p50 - lambda * (v_p50 - v_low))."""
    if risk_aversion_lambda < 0:
        raise ValueError("risk_aversion_lambda must be >= 0")
    downside = pred.predicted_views_p50 - pred.predicted_views_low
    return max(0.0, pred.predicted_views_p50 - risk_aversion_lambda * downside)


def meets_confidence(
    confidence: ConfidenceLevel,
    min_confidence: ConfidenceLevel | None,
) -> bool:
    if min_confidence is None:
        return True
    return CONFIDENCE_RANK[confidence] >= CONFIDENCE_RANK[min_confidence]


def _load_cp_model() -> Any:
    """Import OR-Tools CP-SAT module, raising structured 503 if unavailable/blocked."""
    try:
        from ortools.sat.python import cp_model
    except Exception as exc:
        raise DomainError(
            code="UPSTREAM_UNAVAILABLE",
            message=(
                "OR-Tools CP-SAT solver is unavailable in this environment. "
                "Ask Member 4 to ensure 'ortools>=9.10' is installed and permitted."
            ),
            status_code=503,
            details=[{"dependency": "ortools", "error": f"{type(exc).__name__}: {exc}"}],
        ) from exc
    return cp_model


def is_ortools_available() -> bool:
    """Return True if ortools.sat.python.cp_model can be imported and loaded."""
    try:
        from ortools.sat.python import cp_model  # noqa: F401
    except Exception:
        return False
    return True


def _compute_scaled_post_scores(
    eligible_posts: list[tuple[str, int, CreatorPrediction]],
    objective_mode: ObjectiveMode,
    risk_aversion_lambda: float,
    config: OptimizerConfig,
) -> dict[tuple[str, int], int]:
    """Convert per-post objective metrics into exact non-negative integers."""
    if not eligible_posts:
        return {}

    risk_views: dict[tuple[str, int], float] = {}
    eng_rates: dict[tuple[str, int], float] = {}
    for cid, k, pred in eligible_posts:
        risk_views[(cid, k)] = compute_risk_adjusted_views(pred, risk_aversion_lambda)
        eng_rates[(cid, k)] = (
            pred.predicted_engagement_rate
            if pred.predicted_engagement_rate is not None
            else 0.0
        )

    scores: dict[tuple[str, int], int] = {}
    if objective_mode == "maximize_risk_adjusted_views":
        for key, rv in risk_views.items():
            scores[key] = int(round(rv * VIEWS_INTEGER_SCALE))
    elif objective_mode == "maximize_engagement":
        for key, er in eng_rates.items():
            scores[key] = int(round((er / config.engagement_scale) * NORM_SCORE_SCALE))
    else:  # balanced
        max_rv = max(risk_views.values(), default=0.0)
        max_er = max(eng_rates.values(), default=0.0)
        rv_denom = max_rv if max_rv > 0.0 else 1.0
        er_denom = max_er if max_er > 0.0 else 1.0
        w_sum = config.balanced_views_weight + config.balanced_engagement_weight
        w_v = config.balanced_views_weight / w_sum
        w_e = config.balanced_engagement_weight / w_sum
        for key in risk_views:
            v_norm = risk_views[key] / rv_denom if max_rv > 0.0 else 0.0
            e_norm = eng_rates[key] / er_denom if max_er > 0.0 else 0.0
            combined = w_v * v_norm + w_e * e_norm
            scores[key] = int(round(combined * NORM_SCORE_SCALE))
    return scores


class OrToolsBudgetOptimizer:
    """Exact integer-programming campaign budget optimizer backed by OR-Tools CP-SAT."""

    def __init__(self, config: OptimizerConfig | None = None) -> None:
        self._config = config or OptimizerConfig()

    @property
    def is_available(self) -> bool:
        return is_ortools_available()

    def _validate_inputs(
        self,
        budget_inr: int,
        creators: list[CreatorProfile],
        constraints: PlanConstraints,
    ) -> None:
        if budget_inr <= 0:
            raise DomainError(
                code="VALIDATION_ERROR",
                message="budget_inr must be a positive integer.",
                status_code=422,
                details=[{"budget_inr": budget_inr}],
            )
        for creator in creators:
            if creator.price_per_post_inr <= 0:
                raise DomainError(
                    code="VALIDATION_ERROR",
                    message=f"Creator '{creator.creator_id}' has invalid non-positive price.",
                    status_code=422,
                    details=[
                        {
                            "creator_id": creator.creator_id,
                            "price_per_post_inr": creator.price_per_post_inr,
                        }
                    ],
                )

        excluded = set(constraints.excluded_creator_ids)
        pinned = set(constraints.pinned_creator_ids)
        overlap = sorted(excluded.intersection(pinned))
        if overlap:
            raise DomainError(
                code="INFEASIBLE_BUDGET",
                message="Creators cannot be both pinned and excluded.",
                status_code=409,
                details=[{"conflicting_creator_ids": overlap}],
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

        if constraints.max_creators is not None and len(pinned) > constraints.max_creators:
            raise DomainError(
                code="INFEASIBLE_BUDGET",
                message="Number of pinned creators exceeds max_creators constraint.",
                status_code=409,
                details=[
                    {
                        "max_creators": constraints.max_creators,
                        "pinned_count": len(pinned),
                    }
                ],
            )

    def _build_result(
        self,
        optimizer_status: Literal["optimal", "feasible"],
        objective_mode: ObjectiveMode,
        budget_inr: int,
        sorted_creators: list[CreatorProfile],
        post_predictions: dict[str, list[CreatorPrediction]],
        posts_by_creator: dict[str, int],
        excluded: set[str],
        pinned: set[str],
        held_out_creator_ids: set[str],
        min_confidence: ConfidenceLevel | None,
        max_share_inr: int,
        risk_aversion_lambda: float,
    ) -> AllocationResult:
        creator_map = {c.creator_id: c for c in sorted_creators}
        items: list[AllocationItem] = []
        total_low = 0
        total_p50 = 0
        total_high = 0
        spend = 0

        for cid in sorted(posts_by_creator):
            count = posts_by_creator[cid]
            if count <= 0:
                continue
            creator = creator_map[cid]
            used_preds = post_predictions[cid][:count]
            low = sum(p.predicted_views_low for p in used_preds)
            p50 = sum(p.predicted_views_p50 for p in used_preds)
            high = sum(p.predicted_views_high for p in used_preds)
            total_low += low
            total_p50 += p50
            total_high += high

            cost = count * creator.price_per_post_inr
            spend += cost
            eng_vals = [
                p.predicted_engagement_rate
                for p in used_preds
                if p.predicted_engagement_rate is not None
            ]
            avg_eng = round(sum(eng_vals) / len(eng_vals), 4) if eng_vals else None
            avg_risk_views = int(
                round(
                    sum(
                        compute_risk_adjusted_views(p, risk_aversion_lambda)
                        for p in used_preds
                    )
                    / count
                )
            )
            if cid in pinned:
                reason = (
                    f"Pinned by manager; {count} post(s) at ₹{creator.price_per_post_inr:,}/post "
                    f"(avg risk-adjusted views {avg_risk_views:,})."
                )
            else:
                reason = (
                    f"Selected by OR-Tools ({objective_mode}); {count} post(s), "
                    f"avg risk-adjusted views {avg_risk_views:,}, "
                    f"cost ₹{cost:,} ({round((cost / budget_inr) * 100.0, 2)}% of budget)."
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

        unallocated = budget_inr - spend
        cpv = round(spend / total_p50, 2) if total_p50 > 0 else None

        skipped: list[SkippedCandidate] = []
        for creator in sorted_creators:
            cid = creator.creator_id
            if posts_by_creator.get(cid, 0) > 0:
                continue
            preds = post_predictions.get(cid, [])
            if cid in excluded:
                reason = "Excluded by manager constraint."
            elif cid in held_out_creator_ids and cid not in pinned:
                reason = "Flagged by campaign_auditor for review before committing budget."
            elif not preds:
                reason = "No prediction available for this creator."
            elif not meets_confidence(preds[0].confidence_level, min_confidence):
                reason = (
                    f"Prediction confidence '{preds[0].confidence_level}' is below "
                    f"required min_confidence '{min_confidence}'."
                )
            elif creator.price_per_post_inr > budget_inr:
                reason = "Unit price exceeds campaign budget."
            elif creator.price_per_post_inr > max_share_inr:
                reason = "Unit price exceeds max_share_per_creator cap."
            elif creator.price_per_post_inr > unallocated:
                reason = "Unit price exceeds remaining unallocated budget."
            else:
                reason = (
                    f"Not selected by OR-Tools under '{objective_mode}' objective "
                    "and active constraints."
                )
            skipped.append(
                SkippedCandidate(
                    creator_id=cid,
                    display_alias=creator.display_alias,
                    reason=reason,
                )
            )

        tradeoffs: list[str] = []
        if unallocated > 0:
            tradeoffs.append(
                f"Left ₹{unallocated:,} unallocated because no additional eligible post "
                "fit active constraints."
            )
        if held_out_creator_ids:
            tradeoffs.append(
                "Held flagged creators out of primary allocation pending review."
            )
        if total_p50 == 0 and items:
            tradeoffs.append(
                "Expected p50 views are zero; expected_cpv_inr is reported as null."
            )

        return AllocationResult(
            optimizer_status=optimizer_status,
            objective_used=objective_mode,
            budget_inr=budget_inr,
            total_spend_inr=spend,
            unallocated_budget_inr=unallocated,
            scenario_views_estimate=ScenarioViewsEstimate(
                low=total_low,
                p50=total_p50,
                high=total_high,
                is_calibrated_campaign_interval=False,
                note=SCENARIO_INTERVAL_NOTE,
            ),
            expected_cpv_inr=cpv,
            allocations=items,
            skipped_candidates=skipped,
            tradeoffs=tradeoffs,
        )

    def optimize(
        self,
        budget_inr: int,
        creators: list[CreatorProfile],
        post_predictions: dict[str, list[CreatorPrediction]],
        constraints: PlanConstraints,
        held_out_creator_ids: set[str],
        objective: str = "maximize_risk_adjusted_views",
        risk_aversion_lambda: float | None = None,
        min_posts_per_creator: dict[str, int] | None = None,
    ) -> AllocationResult:
        objective_mode = normalize_objective_mode(objective)
        lam = (
            self._config.risk_aversion_lambda
            if risk_aversion_lambda is None
            else risk_aversion_lambda
        )
        if lam < 0:
            raise DomainError(
                code="VALIDATION_ERROR",
                message="risk_aversion_lambda must be >= 0.",
                status_code=422,
                details=[{"risk_aversion_lambda": lam}],
            )

        self._validate_inputs(budget_inr, creators, constraints)

        excluded = set(constraints.excluded_creator_ids)
        pinned = set(constraints.pinned_creator_ids)
        min_conf = constraints.min_confidence
        max_posts_global = constraints.max_posts_per_creator or self._config.default_max_posts_per_creator
        max_share_inr = (
            int(math.floor(budget_inr * constraints.max_share_per_creator))
            if constraints.max_share_per_creator is not None
            else budget_inr
        )
        sorted_creators = sorted(creators, key=lambda c: c.creator_id)
        min_posts_map = min_posts_per_creator or {}

        # Fast-path empty creator list (already confirmed no missing pinned creators).
        if not sorted_creators:
            return self._build_result(
                optimizer_status="optimal",
                objective_mode=objective_mode,
                budget_inr=budget_inr,
                sorted_creators=[],
                post_predictions=post_predictions,
                posts_by_creator={},
                excluded=excluded,
                pinned=pinned,
                held_out_creator_ids=held_out_creator_ids,
                min_confidence=min_conf,
                max_share_inr=max_share_inr,
                risk_aversion_lambda=lam,
            )

        # Pre-check eligibility and collect candidate posts for each creator.
        eligible_posts_by_creator: dict[str, list[CreatorPrediction]] = {}
        all_eligible_posts: list[tuple[str, int, CreatorPrediction]] = []
        for creator in sorted_creators:
            cid = creator.creator_id
            if cid in excluded:
                continue
            if cid in held_out_creator_ids and cid not in pinned:
                continue
            raw_preds = post_predictions.get(cid, [])[:max_posts_global]
            valid_prefix: list[CreatorPrediction] = []
            for pred in raw_preds:
                if meets_confidence(pred.confidence_level, min_conf):
                    valid_prefix.append(pred)
                else:
                    # Keep prefix semantics aligned with post ordering.
                    break
            min_required = min_posts_map.get(cid, self._config.default_min_posts_if_selected)
            if cid in pinned:
                if len(valid_prefix) < min_required:
                    raise DomainError(
                        code="INFEASIBLE_BUDGET",
                        message=(
                            f"Pinned creator '{cid}' does not have enough eligible predictions "
                            f"to satisfy min_posts={min_required} and min_confidence='{min_conf}'."
                        ),
                        status_code=409,
                        details=[
                            {
                                "creator_id": cid,
                                "min_posts_required": min_required,
                                "eligible_predictions": len(valid_prefix),
                                "min_confidence": min_conf,
                            }
                        ],
                    )
                if creator.price_per_post_inr * min_required > max_share_inr:
                    raise DomainError(
                        code="INFEASIBLE_BUDGET",
                        message=f"Pinned creator '{cid}' exceeds max_share_per_creator cap.",
                        status_code=409,
                        details=[
                            {
                                "creator_id": cid,
                                "required_cost_inr": creator.price_per_post_inr * min_required,
                                "max_share_inr": max_share_inr,
                            }
                        ],
                    )
            if valid_prefix and min_required <= len(valid_prefix):
                eligible_posts_by_creator[cid] = valid_prefix
                for idx, pred in enumerate(valid_prefix, start=1):
                    all_eligible_posts.append((cid, idx, pred))

        # Check aggregate pinned budget before calling CP-SAT for clearer diagnostics.
        min_pinned_spend = sum(
            next(c for c in sorted_creators if c.creator_id == cid).price_per_post_inr
            * min_posts_map.get(cid, self._config.default_min_posts_if_selected)
            for cid in pinned
        )
        if min_pinned_spend > budget_inr:
            raise DomainError(
                code="INFEASIBLE_BUDGET",
                message="Pinned creators exceed available campaign budget.",
                status_code=409,
                details=[
                    {"budget_inr": budget_inr, "required_pinned_spend_inr": min_pinned_spend}
                ],
            )

        cp_model = _load_cp_model()
        model = cp_model.CpModel()

        z_vars: dict[str, Any] = {}
        x_vars: dict[str, Any] = {}
        y_vars: dict[tuple[str, int], Any] = {}

        creator_spend_terms: list[Any] = []
        for creator in sorted_creators:
            cid = creator.creator_id
            preds = eligible_posts_by_creator.get(cid)
            if not preds:
                continue
            max_i = len(preds)
            min_i = min_posts_map.get(cid, self._config.default_min_posts_if_selected)

            z_i = model.NewBoolVar(f"z_{cid}")
            x_i = model.NewIntVar(0, max_i, f"x_{cid}")
            z_vars[cid] = z_i
            x_vars[cid] = x_i

            post_list = []
            for k in range(1, max_i + 1):
                y_ik = model.NewBoolVar(f"y_{cid}_{k}")
                y_vars[(cid, k)] = y_ik
                post_list.append(y_ik)
                # 2. Selection linkage: y_{i,k} <= z_i
                model.Add(y_ik <= z_i)
                # 6. Prefix ordering: y_{i,k} >= y_{i,k+1}
                if k > 1:
                    model.Add(y_vars[(cid, k - 1)] >= y_ik)

            model.Add(x_i == sum(post_list))
            # 3. Minimum and maximum posts if selected: m_i * z_i <= x_i <= M_i * z_i
            model.Add(x_i >= min_i * z_i)
            model.Add(x_i <= max_i * z_i)

            # 5. Maximum budget share: c_i * x_i <= floor(s_max * B)
            model.Add(creator.price_per_post_inr * x_i <= max_share_inr)

            # 8. Pinned creator constraint
            if cid in pinned:
                model.Add(z_i == 1)

            creator_spend_terms.append(creator.price_per_post_inr * x_i)

        # 1. Total budget constraint: sum(c_i * x_i) <= B
        if creator_spend_terms:
            model.Add(sum(creator_spend_terms) <= budget_inr)

        # 4. Maximum selected creators: sum(z_i) <= K
        if constraints.max_creators is not None and z_vars:
            model.Add(sum(z_vars.values()) <= constraints.max_creators)

        # Objective with integer scaling + deterministic tie-breaking penalty.
        base_scores = _compute_scaled_post_scores(
            eligible_posts=all_eligible_posts,
            objective_mode=objective_mode,
            risk_aversion_lambda=lam,
            config=self._config,
        )
        # Keep tie penalty strictly smaller than TIE_BREAK_MULTIPLIER.
        objective_terms = []
        total_slots = max(1, len(all_eligible_posts))
        tie_mult = TIE_BREAK_MULTIPLIER if total_slots < TIE_BREAK_MULTIPLIER else total_slots + 1
        rank = 0
        for cid, k, _pred in all_eligible_posts:
            rank += 1
            coeff = base_scores[(cid, k)] * tie_mult - rank
            objective_terms.append(coeff * y_vars[(cid, k)])

        if objective_terms:
            model.Maximize(sum(objective_terms))

        solver = cp_model.CpSolver()
        solver.parameters.max_time_in_seconds = self._config.max_solve_time_seconds
        solver.parameters.random_seed = self._config.random_seed
        solver.parameters.num_search_workers = self._config.num_search_workers

        status = solver.Solve(model)
        if status == cp_model.OPTIMAL:
            status_label: Literal["optimal", "feasible"] = "optimal"
        elif status == cp_model.FEASIBLE:
            status_label = "feasible"
        else:
            raise DomainError(
                code="INFEASIBLE_BUDGET",
                message="No feasible campaign allocation satisfies all constraints.",
                status_code=409,
                details=[
                    {
                        "solver_status": solver.StatusName(status),
                        "budget_inr": budget_inr,
                    }
                ],
            )

        posts_by_creator: dict[str, int] = {}
        for cid, x_i in x_vars.items():
            val = int(solver.Value(x_i))
            if val > 0:
                posts_by_creator[cid] = val

        return self._build_result(
            optimizer_status=status_label,
            objective_mode=objective_mode,
            budget_inr=budget_inr,
            sorted_creators=sorted_creators,
            post_predictions=post_predictions,
            posts_by_creator=posts_by_creator,
            excluded=excluded,
            pinned=pinned,
            held_out_creator_ids=held_out_creator_ids,
            min_confidence=min_conf,
            max_share_inr=max_share_inr,
            risk_aversion_lambda=lam,
        )
