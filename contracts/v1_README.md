# CampaignOS Shared Contracts — `v1.0.0` (Draft for Team Sign-Off)

**Owner:** Member 2 (`contracts/`)  
**Status:** Draft `v1.0.0` — ready for parallel frontend (Member 3), ML (Member 1), and LLM (Member 4) development. Changes to field names, types, or invariants require a versioned proposal and team approval.

## Versioning & Change Policy
- All contract payloads carry `schema_version: "1.0.0"` where applicable.
- **Breaking changes** (removing/renaming required fields, changing units, changing enum values) require a major bump (`2.0.0`) and team approval.
- **Additive backward-compatible changes** (new optional fields with defaults) require a minor bump (`1.1.0`).
- **Editorial/doc clarifications** use a patch bump (`1.0.1`).
- **Sign-off status:**
  - `ml_prediction.schema.json` — *pending Member 1 confirmation before freezing.*
  - `LLMClient` protocol (below) — *pending Member 4 confirmation before freezing.*

## Global Conventions
- **Case:** `snake_case` JSON keys.
- **Currency & Units:** Integer Indian Rupees (`INR`) for `budget_inr`, `price_per_post_inr`, `unit_price_inr`, `total_cost_inr`, `total_spend_inr`, `unallocated_budget_inr`. Engagement rates are ratios in `[0.0, 1.0]`.
- **Timestamps & Dates:** ISO-8601 UTC datetimes (`YYYY-MM-DDTHH:MM:SSZ`) and dates (`YYYY-MM-DD`).
- **Anonymization:** Real creator names/handles must **never** appear in submitted payloads or simulated data. Use stable anonymized `creator_id` (e.g., `cr_001`) and `display_alias` (e.g., `Creator A (Skincare Tutorials)`).
- **Provenance & Honesty:** Every number must carry source labeling (`real_dataset`, `trained_model`, `user_input`, `simulated`, or `mock_stub`). Simulated prices, mock predictions, and mock LLM outputs are always explicitly flagged (`is_mock: true`, `price_is_simulated: true`, `data_contains_simulated_fields: true`).
- **Audit Neutrality:** `campaign_auditor` flags unusual patterns *to check* — never as accusations.
- **Temporal Integrity:** All historical features used for prediction at `as_of_date` MUST come only from data available on or before `as_of_date`. Post-hoc snapshots such as `follower_count` collected later MUST set `follower_count_is_post_hoc: true` and MUST NOT be used as historical predictors.

## Clarification Flow & Plan Lifecycle
To support natural plain-language intake without forcing mandatory forms:
- `POST /api/v1/plans` accepts **optional** `goal_text` and **optional** `budget_inr`.
- **Actionable plan requirements:** non-empty `goal_text` (with at least 5 non-whitespace characters) **and** `budget_inr > 0`.
- If either is missing/blank, the API returns `200 OK` with `status: "needs_clarification"`, `allocation: null`, and targeted `clarifying_questions` — **without** running an invalid allocation.
- `POST /api/v1/plans/{plan_id}/clarify` merges manager answers (and optional updated `goal_text` / `budget_inr`) and transitions to `draft` once requirements are met, or stays in `needs_clarification` if still incomplete.

### Allowed State Transitions
| Current State | Endpoint | Allowed? | Next State / Error |
| :--- | :--- | :--- | :--- |
| *(none)* | `POST /api/v1/plans` | Yes | `draft` or `needs_clarification` |
| `needs_clarification` | `POST /api/v1/plans/{plan_id}/clarify` | Yes | `draft` or `needs_clarification` |
| `needs_clarification` | `POST /api/v1/plans/{plan_id}/refine` | No | `409 INVALID_STATE` |
| `needs_clarification` | `POST /api/v1/plans/{plan_id}/approve` | No | `409 INVALID_STATE` |
| `draft` | `POST /api/v1/plans/{plan_id}/clarify` | No | `409 INVALID_STATE` |
| `draft` | `POST /api/v1/plans/{plan_id}/refine` | Yes | New plan revision (`draft`, `parent_plan_id` set) |
| `draft` | `POST /api/v1/plans/{plan_id}/approve` | Yes | `approved` |
| `approved` | `POST /api/v1/plans/{plan_id}/clarify` | No | `409 INVALID_STATE` |
| `approved` | `POST /api/v1/plans/{plan_id}/refine` | No | `409 INVALID_STATE` |
| `approved` | `POST /api/v1/plans/{plan_id}/approve` | No | `409 INVALID_STATE` |

*(For `/clarify`, `/refine`, and `/approve`, the URL path `plan_id` is the single source of truth. Request bodies must not duplicate `plan_id`.)*

## Allocation Invariants
For any `allocation` object returned when `status` is `draft` or `approved`:
- `total_cost_inr == posts_allocated * unit_price_inr` for every item.
- `total_spend_inr == sum(item.total_cost_inr for item in allocations)`.
- `unallocated_budget_inr == budget_inr - total_spend_inr >= 0`.
- `excluded_creator_ids` never appear in `allocations`.
- `pinned_creator_ids` appear with at least `1` post (if infeasible due to budget/conflicts, API returns `409 INFEASIBLE_BUDGET`).
- `max_creators`, `max_posts_per_creator`, and `max_share_per_creator` are respected.
- `scenario_views_estimate` (`low`, `p50`, `high`) sums creator-level predictions and explicitly sets `is_calibrated_campaign_interval: false` — it is a **scenario estimate**, NOT a statistically calibrated campaign-level 80% prediction interval.

## API Routes (v1)
| Method | Path | Request Schema | Response Schema | Notes |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/health` | — | `HealthResponse` | Live status, `schema_version`, `ml_mode`, `llm_mode` |
| `GET` | `/api/v1/creators` | Query: `topic?`, `platform?` | `CreatorListResponse` | Anonymized creators (`data/simulated/creators.json` in Phase 1) |
| `GET` | `/api/v1/creators/{creator_id}` | — | `CreatorProfile` | `404 NOT_FOUND` if missing |
| `POST` | `/api/v1/plans` | `CampaignPlanRequest` | `CampaignPlanResponse` | Returns `draft` or `needs_clarification` |
| `GET` | `/api/v1/plans/{plan_id}` | — | `CampaignPlanResponse` | `404 NOT_FOUND` if missing |
| `POST` | `/api/v1/plans/{plan_id}/clarify` | `PlanClarifyRequest` | `CampaignPlanResponse` | Merges answers into incomplete plan |
| `POST` | `/api/v1/plans/{plan_id}/refine` | `PlanRefineRequest` | `CampaignPlanResponse` | Creates new `draft` revision with `parent_plan_id` |
| `POST` | `/api/v1/plans/{plan_id}/approve` | `PlanApproveRequest` | `CampaignPlanResponse` | Marks plan `approved` |
| `POST` | `/api/v1/ml/predict` | `MLPredictionRequest` | `MLPredictionResponse` | Internal/debug endpoint validating ML contract |

## Integration Interfaces

### ML Interface (Member 1 → Member 2)
Member 1's `ml/predict.py` should implement a callable matching:
```python
from typing import Protocol
from backend.app.schemas.ml_prediction import MLPredictionRequest, MLPredictionResponse

class MLClientProtocol(Protocol):
    model_name: str
    model_version: str
    is_mock: bool

    def predict(self, request: MLPredictionRequest) -> MLPredictionResponse:
        """Return 1 prediction per request item matched by item_id.

        Invariants:
        - Every item_id in request.items appears exactly once in response.predictions.
        - 0.0 < interval_coverage < 1.0 (default 0.80).
        - 0 <= predicted_views_low <= predicted_views_p50 <= predicted_views_high.
        - lift_vs_baseline_pct is None when baseline_recent_avg_views == 0.
        - No features sourced after request.as_of_date.
        """
        ...
```

### LLM Interface (Member 4 → Member 2)
Member 4's `backend/app/llm/` adapter should implement:
```python
from dataclasses import dataclass
from typing import Any, Protocol
from backend.app.schemas.allocation import AllocationResult
from backend.app.schemas.agents import AgentRecommendation, DisagreementRecord
from backend.app.schemas.plan import InterpretedGoal, PlanExplanation

@dataclass(frozen=True)
class ParsedGoalResult:
    interpreted_goal: InterpretedGoal
    inferred_budget_inr: int | None
    is_mock: bool

@dataclass(frozen=True)
class ParsedRefinementResult:
    budget_inr: int | None
    excluded_creator_ids: list[str]
    pinned_creator_ids: list[str]
    ask_about_creator_id: str | None
    max_posts_per_creator: int | None
    notes: str
    is_mock: bool

class LLMClientProtocol(Protocol):
    provider_name: str
    is_mock: bool

    def parse_goal(self, goal_text: str, budget_inr: int | None) -> ParsedGoalResult: ...
    def parse_refinement(self, instruction_text: str, current_budget_inr: int) -> ParsedRefinementResult: ...
    def explain_plan(
        self,
        interpreted_goal: InterpretedGoal,
        allocation: AllocationResult,
        recommendations: list[AgentRecommendation],
        disagreements: list[DisagreementRecord],
        asked_about_creator_id: str | None = None,
    ) -> PlanExplanation: ...
```

> **LLM grounding rule:** The LLM must **never** invent numbers. Every numeric figure in `PlanExplanation` must come from models, data, or the manager's input.

## Required Python Dependencies (For Member 4's `requirements.txt`)
Member 2 does not edit root `requirements.txt`. Phase 1 backend requires:
- `fastapi>=0.115`
- `uvicorn[standard]>=0.30`
- `pydantic>=2.7`
- `pytest>=8.0`
- `httpx>=0.27` *(for FastAPI `TestClient`)*

*(Later phase for Member 2 optimizer: `ortools>=9.10`.)*

## Contract Files
- `campaign_request.schema.json`
- `creator.schema.json`
- `ml_prediction.schema.json`
- `allocation.schema.json`
- `agent_evidence.schema.json`
- `campaign_plan.schema.json`
- `error.schema.json`
- `examples/` (sample payloads for Member 1 & Member 3 integration)
