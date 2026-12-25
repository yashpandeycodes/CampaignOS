# CampaignOS Frontend Contract Integration (`apps/web/`)

## 1. Schema Version & Source Contracts
- **Contract version:** `1.0.0` (`CONTRACT_SCHEMA_VERSION` in [types/contracts.ts](file:///D:/CampaignOS/apps/web/types/contracts.ts))
- **Authoritative upstream source (read-only):** `D:\CampaignOS\contracts\`
  - [contracts/v1_README.md](file:///D:/CampaignOS/contracts/v1_README.md)
  - `agent_evidence.schema.json`
  - `allocation.schema.json`
  - `campaign_plan.schema.json`
  - `campaign_request.schema.json`
  - `creator.schema.json`
  - `error.schema.json`
  - `ml_prediction.schema.json`
  - Examples under `contracts/examples/*.json`

---

## 2. Type Synchronization & Alignment Process
- Upstream `contracts/*.schema.json` files are reproducibly synced into `apps/web/contracts/*.schema.json` via [scripts/sync-contracts.mjs](file:///D:/CampaignOS/apps/web/scripts/sync-contracts.mjs) so Next.js and Vitest bundle them cleanly without reading outside `apps/web/` at runtime.
- Commands in `apps/web/package.json`:
  - `npm run contracts:sync` — copies `../../contracts/*.schema.json` into `apps/web/contracts/`
  - `npm run contracts:verify` — verifies byte-for-byte SHA-256 parity between `apps/web/contracts/` and `../../contracts/`
- TypeScript types in [types/contracts.ts](file:///D:/CampaignOS/apps/web/types/contracts.ts) mirror `snake_case` field names, required/optional/nullable modifiers, enums, and provenance flags 1:1. Provisional `QuantileRange` / `ProvisionalQuantileRange` in [types/api.ts](file:///D:/CampaignOS/apps/web/types/api.ts) are marked `@deprecated` aliases to `ViewsRange`.

---

## 3. Runtime Validation Strategy
- Uses **Ajv Draft 2020-12** (`ajv/dist/2020` + `ajv-formats`) in [lib/validation/contract-validator.ts](file:///D:/CampaignOS/apps/web/lib/validation/contract-validator.ts).
- Why Ajv: all 7 schemas declare JSON Schema Draft `2020-12` (`$schema: "https://json-schema.org/draft/2020-12/schema"`), union nullability (`["string", "null"]`), ISO `date`/`date-time` formats, `exclusiveMinimum`, `const`, and cross-file `$ref` links (`allocation.schema.json`, `agent_evidence.schema.json#/$defs/...`).
- Beyond structural JSON Schema checks, `contract-validator.ts` enforces semantic invariants:
  - `low <= p50 <= high` on `expected_views`, `scenario_views_estimate`, and `CreatorPrediction`
  - `total_cost_inr === posts_allocated * unit_price_inr`
  - `total_spend_inr === sum(allocations[*].total_cost_inr)`
  - `unallocated_budget_inr === budget_inr - total_spend_inr >= 0`
  - `total_count === creators.length`
  - `baseline_recent_avg_views === 0 => lift_vs_baseline_pct === null`
- Malformed or version-mismatched payloads fail explicitly with `SCHEMA_VALIDATION_ERROR` or `UNSUPPORTED_SCHEMA_VERSION`; fallback data is never fabricated.

---

## 4. Supported vs Unsupported API Operations

### Supported Centralized Services (`lib/services/`)
| Service Method | HTTP Method & Path | Request Validator | Response Validator |
| :--- | :--- | :--- | :--- |
| `getHealth` | `GET /health` | — | `validateHealthResponse` (local companion schema) |
| `listCreators` | `GET /api/v1/creators[?topic&platform]` | — | `validateCreatorListResponse` (local companion + `creator.schema.json`) |
| `getCreator` | `GET /api/v1/creators/{creator_id}` | — | `validateCreatorProfile` (`creator.schema.json`) |
| `createPlan` | `POST /api/v1/plans` | `validateCampaignPlanRequest` | `validateCampaignPlanResponse` |
| `getPlan` | `GET /api/v1/plans/{plan_id}` | — | `validateCampaignPlanResponse` |
| `clarifyPlan` | `POST /api/v1/plans/{plan_id}/clarify` | `validatePlanClarifyRequest` | `validateCampaignPlanResponse` |
| `refinePlan` | `POST /api/v1/plans/{plan_id}/refine` | `validatePlanRefineRequest` | `validateCampaignPlanResponse` |
| `approvePlan` | `POST /api/v1/plans/{plan_id}/approve` | `validatePlanApproveRequest` | `validateCampaignPlanResponse` |

### Not Exposed in Product Services
- `POST /api/v1/ml/predict` — Internal/debug endpoint (`backend/app/api/ml_debug.py`). Frontend receives predictions via `CampaignPlanResponse` (`allocation` and `agent_recommendations`), though `MLPredictionRequest`/`MLPredictionResponse` types and validators are included for contract parity.

---

## 5. Environment Configuration & Provenance Rules
- **Base URL env var:** `NEXT_PUBLIC_API_BASE_URL` (read statically in [lib/env.ts](file:///D:/CampaignOS/apps/web/lib/env.ts), never hardcoded in source files).
- **Provenance rules ([lib/formatters.ts](file:///D:/CampaignOS/apps/web/lib/formatters.ts) & UI):**
  - `expected_views` `p50` is median, never guaranteed or mean.
  - `confidence_level` (`low | medium | high`) is categorical, never formatted as a percentage probability.
  - `null` metrics (`expected_engagement_rate`, `expected_cpv_inr`, `lift_vs_baseline_pct`, `follower_count`) display `"Unavailable"` and are never coerced to `0`.
  - `scenario_views_estimate.is_calibrated_campaign_interval` is `false`; summed ranges must not be presented as calibrated 80% campaign intervals.
  - `price_is_simulated`, `metadata.ml_is_mock`, `metadata.llm_is_mock`, `metadata.data_contains_simulated_fields`, and `follower_count_is_post_hoc` are preserved verbatim.

---

## 6. Observed Contract Discrepancies & CORS Status
1. **Missing standalone JSON schemas for `HealthResponse` & `CreatorListResponse`:** Documented in `contracts/v1_README.md` and defined in `backend/app/schemas/{plan,creator}.py`, but absent as `.schema.json` files in `contracts/`. Local companion Draft 2020-12 schemas in [local-route-schemas.ts](file:///D:/CampaignOS/apps/web/lib/validation/local-route-schemas.ts) bridge this without modifying `contracts/`.
2. **`HealthResponse` documentation mismatch:** `contracts/v1_README.md` lists 4 fields (`status`, `schema_version`, `ml_mode`, `llm_mode`), whereas live `/health` and `backend/app/schemas/plan.py` return 6 fields (adding `optimizer_mode` and `creator_data_source`).
3. **Pydantic-accepted fields ignored by `PlannerService`:** `create_plan` does not consume `clarification_answers`, `request_metadata`, or `brand_context` fields beyond `topics_avoid`; `approve_plan` ignores `approved_by` and `approval_note`.
4. **`clarify_plan` short `goal_text` edge case:** Resolved in `backend/app/services/planner.py` (`ans.question_id == "q_goal" and request.goal_text is None and (not goal_text or len(goal_text.strip()) < 5)`), and frontend `clarifyPlan` additionally populates top-level `goal_text` / `budget_inr` when clarifying those fields.
5. **Natural-language intake alignment:** Confirmed `CampaignPlanRequest` makes both `goal_text` and `budget_inr` optional/nullable, and the backend extracts budget from natural language or returns `200 OK` with `status: "needs_clarification"`.
6. **HTTP `422` `VALIDATION_ERROR`:** Returned by `backend/app/main.py` on FastAPI `RequestValidationError` using `ErrorResponse`, though `v1_README.md` only calls out `404` and `409`.
7. **CORS Status (Resolved):** Member 2 enabled `CORSMiddleware` in `backend/app/main.py` (`allow_origins=["*"]`, `allow_methods=["GET", "POST", "OPTIONS"]`, `allow_headers=["Content-Type", "X-Request-ID"]`, `expose_headers=["X-Request-ID"]`). Verified `GET /health` with `Origin: http://localhost:3099` returns `200 OK` and `Access-Control-Allow-Origin: *`.
8. **Phase 5 — `CampaignPlanResponse` vs `MLPredictionResponse` Granularity & Missing Fields:** `PlannerService._generate_draft` calls `ml_client.predict` per allocated post (`post_1..max_posts`, `interval_coverage=0.80`) and aggregates `expected_views` (`low`/`p50`/`high`) onto `AllocationItem` for the creator's `posts_allocated` total, but does **not** embed `MLPredictionResponse.predictions[]` in `CampaignPlanResponse`. Consequently, `item_id`, per-post `predicted_views_*`, `lift_vs_baseline_pct`, `uncertainty_reason`, `key_drivers`, and `interval_coverage` are absent from the plan contract, whereas `influencer_intel` `evidence[]` (`historical_recent_avg_views`, `historical_median_views`, `predicted_cpv_inr`) and `CreatorProfile.history_summary` are 1-post figures. The frontend strictly separates allocated `N`-post forecasts from 1-post historical baselines without calling `/api/v1/ml/predict`.
9. **Phase 5 — Live Backend Explanation & Zero-History Observations:** In live `POST /api/v1/plans` responses (`plan_1eb4b543edb7`), `MockLLMClient.explain_plan` continues emitting `"using deterministic mock heuristic."` and `"Phase 1 uses deterministic mock predictions"` even when `/health` reports `optimizer_mode: "ortools"`. In addition, zero-history creator `cr_007` returns `expected_engagement_rate: 0` on `AllocationItem` alongside `historical_engagement_rate: "missing"`, `sample_size_posts: 0`, and `historical_recent_avg_views: 0` in `influencer_intel` evidence. The UI renders all backend outputs verbatim without concealing upstream mock copy.
10. **Phase 7 — Refinement Lifecycle & Parser Findings (`backend/app/services/planner.py`, `llm_client.py`):**
    - `PlanRefineRequest` (`additionalProperties: false`) accepts `instruction_text` (`minLength: 1`) and optional `parsed_overrides` (`budget_inr`, `excluded_creator_ids`, `pinned_creator_ids`, `ask_about_creator_id`, `max_posts_per_creator`, `max_creators`). Objective switches are not in `ParsedRefinementOverrides` and instead use `_infer_objective_from_instruction(instruction_text)`.
    - `refine_plan` merges `excluded_creator_ids` / `pinned_creator_ids` via **set union** with prior draft constraints (no unpin/unexclude override exists; conflicting pin+exclude yields `409 INFEASIBLE_BUDGET`).
    - Unknown creator IDs (`Exclude cr_99999`, `Pin cr_99999`) return `200 OK` with `status: "needs_clarification"`, `question_id: "q_unknown_creator"`, `options: [...]`, keeping the parent draft unchanged; however, `PlannerService.clarify_plan` (`planner.py:345-360`) currently processes only `q_goal` and `q_budget` answers and ignores `q_unknown_creator`, so answering via `/clarify` regenerates a draft without applying the unknown-creator correction.
    - `_StructuredRefinementPayload` (`llm_client.py:73-84`) omits `max_creators` with `extra="forbid"`, `MockLLMClient.parse_refinement` only parses `cr_\d+` (whereas `_SAFE_CREATOR_ID_RE` allows `cr_[a-zA-Z0-9_-]+`), and `MockLLMClient.explain_plan` (`llm_client.py:269`) says `"Phase 1–5 default uses deterministic mock LLM parsing/explanations."`

---

## 7. Live Backend Smoke-Test Results (`http://localhost:8000`)
Executed via [scripts/smoke-live-backend.mjs](file:///D:/CampaignOS/apps/web/scripts/smoke-live-backend.mjs) outside the sandbox against the running Python 3.15 backend and validated against synced `contracts/*.schema.json`:
1. `GET /health` → `200 OK` (`schema_version: "1.0.0"`, `ml_mode: "mock"`, `llm_mode: "mock"`, `optimizer_mode: "ortools"`, `creator_data_source: "simulated"`).
2. `GET /api/v1/creators` → `200 OK` (`total_count=7`, validated against `CreatorListResponse` + `creator.schema.json`).
3. `POST /api/v1/plans` (using `campaign_request.example.json`) → `200 OK` (`plan_id=plan_1beafb996d1d`, `status="draft"`).
4. `GET /api/v1/plans/plan_1beafb996d1d` → `200 OK` (`status="draft"`).
5. `POST /api/v1/plans` (using `campaign_request_incomplete.example.json`) → `200 OK` (`plan_id=plan_a653e38b199f`, `status="needs_clarification"`, `clarifying_questions=1`), followed by `POST /api/v1/plans/plan_a653e38b199f/clarify` → `200 OK` (`plan_id=plan_c03ff94d625f`, `status="draft"`).
