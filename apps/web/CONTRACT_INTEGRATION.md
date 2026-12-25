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
| Service Method | HTTP Method & Path | Timeout (`timeout-policy.ts`) | Request Validator | Response Validator |
| :--- | :--- | :--- | :--- | :--- |
| `getHealth` | `GET /health` | `5s` (`5_000ms`) | — | `validateHealthResponse` (local companion schema) |
| `listCreators` | `GET /api/v1/creators[?topic&platform]` | `15s` (`15_000ms`) | — | `validateCreatorListResponse` (local companion + `creator.schema.json`) |
| `getCreator` | `GET /api/v1/creators/{creator_id}` | `15s` (`15_000ms`) | — | `validateCreatorProfile` (`creator.schema.json`) |
| `createPlan` | `POST /api/v1/plans` | `95s` (`95_000ms`) | `validateCampaignPlanRequest` | `validateCampaignPlanResponse` |
| `getPlan` | `GET /api/v1/plans/{plan_id}` | `15s` (`15_000ms`) | — | `validateCampaignPlanResponse` |
| `clarifyPlan` | `POST /api/v1/plans/{plan_id}/clarify` | `135s` (`135_000ms`) | `validatePlanClarifyRequest` | `validateCampaignPlanResponse` |
| `refinePlan` | `POST /api/v1/plans/{plan_id}/refine` | `135s` (`135_000ms`) | `validatePlanRefineRequest` | `validateCampaignPlanResponse` |
| `approvePlan` | `POST /api/v1/plans/{plan_id}/approve` | `15s` (`15_000ms`) | `validatePlanApproveRequest` | `validateCampaignPlanResponse` |

### Offline Evaluation Artifacts (`lib/validation/evaluation-validator.ts` & `lib/evaluation-adapter.ts`)
- No evaluation HTTP endpoint exists in `backend/app/main.py` (`backend/app/services/evaluation.py` is Python-only).
- Synchronized allowlist via `scripts/sync-ml-evidence.mjs` (`npm run evidence:sync` / `npm run evidence:verify`):
  - `artifacts/ml/evaluation_metrics.json` → `data/ml-evidence/evaluation_metrics.json`
  - `artifacts/ml/backtest_report.json` → `data/ml-evidence/backtest_report.json`
  - `artifacts/ml/model_metadata.json` → `data/ml-evidence/model_metadata.json`
  - `data/processed/split_manifest.json` → `data/ml-evidence/split_manifest.json`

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
    - Unknown creator IDs (`Exclude cr_99999`, `Pin cr_99999`) return `200 OK` with `status: "needs_clarification"`, `question_id: "q_unknown_creator"`, `options: [...]`, keeping the parent draft unchanged. *(Update after team merge: Member 2 updated `PlannerService.clarify_plan` so `q_unknown_creator` selections are now applied cleanly, producing a revised `draft` whose `parent_plan_id` points to the intermediate clarification record rather than directly to the prior draft.)*
    - `_StructuredRefinementPayload` (`llm_client.py:73-84`) omits `max_creators` with `extra="forbid"`, `MockLLMClient.parse_refinement` only parses `cr_\d+` (whereas `_SAFE_CREATOR_ID_RE` allows `cr_[a-zA-Z0-9_-]+`), and `MockLLMClient.explain_plan` (`llm_client.py:269`) says `"Phase 1–5 default uses deterministic mock LLM parsing/explanations."`
11. **Phase 8 — Approval Lifecycle (`POST /api/v1/plans/{plan_id}/approve`) & Discrepancies:**
    - `PlannerService.approve_plan` (`backend/app/services/planner.py:577-612`) validates `status === "draft"`, explicitly deletes/discards `approved_by` and `approval_note` (`del request`), updates the **same** `plan_id` in place (`status: "approved"`, `approved_at`), and does not require `schema_version` in `PlanApproveRequest`.
    - Duplicate `POST /approve` or `POST /refine` on an approved plan returns `409 INVALID_STATE`.
    - Frontend sends `{}` strictly on the latest valid non-infeasible draft, surfaces no unpersisted approval form inputs, blocks blind retry after uncertain transport errors behind `"Check saved status"` (`GET /api/v1/plans/{plan_id}`), and preserves historical session drafts and provenance labels verbatim.
12. **Phase 9 — ML Evaluation Artifact Provenance & Missing Baselines:**
    - Held-out regression/calibration `wape` and `coverage` values in `artifacts/ml/evaluation_metrics.json` and `backtest_report.json` are `0..1` decimal rates (`0.728379`, `0.7588`), formatted as percentages without coercing missing values to `0`.
    - Simulated backtest CPV (`0.0116`, `0.0149`) requires 4-decimal formatting (`formatNullableCpvInr(val, 4)`) so distinct values do not collide at `₹0.01`.
    - `model_metadata.json` omits explicit `model_data_cutoff` / `artifact_created_at`; frontend derives `2018-04-22T23:59:59+00:00` chronologically across `train`/`validation`/`calibration` and rejects chronological overlap.
    - No LLM-only forecasting baseline or follower-first backtest baseline exists in authoritative artifacts (`CREATOR_ALIGNMENT.md` also documents `0 / 7` catalog ID match against `1,969` historical channel-title IDs at cutoff `2018-04-22`); frontend surfaces these explicitly as unavailable/pending without fabrication.
13. **Phase 10 — Runtime Capability, Mixed Provenance & Fallback Observations:**
    - `backend/app/main.py` activates real ML via `CAMPAIGNOS_ML_MODE=real` (or fallback `CAMPAIGNOS_PREDICTION_MODE=real`) and Gemini via `CAMPAIGNOS_LLM_PROVIDER=gemini` + `CAMPAIGNOS_LLM_API_KEY` (default model `gemini-3.1-flash-lite`), defaulting `CAMPAIGNOS_*_ALLOW_MOCK_FALLBACK` to `false`. `.env.example` still references `CAMPAIGNOS_ARTIFACTS_DIR` (unused by `ml/predict.py`, which reads `artifacts/ml/`).
    - When `allow_mock_fallback=true` triggers in `RealMLClient` or `GroundedLLMClient`, backend sets `ml_model_name="mock_stub_fallback"` or `llm_provider="mock_stub_fallback"` (`is_mock=true`).
    - Refining budget below minimum post price (`₹100` < `₹40,000`) yields `200 OK` with `optimizer_status="optimal"`, `total_spend_inr=0`, and `allocations=[]`, whereas conflicting constraints (`pinned` + `excluded` same creator) return `409 INFEASIBLE_BUDGET`.
    - Live sunscreen campaign (`plan_7451ed4e2780`) returned `disagreements=[]` (`campaign_auditor` back/neutral across selected creators); UI renders `"0 disagreements"` honestly without fabricating conflicts.
14. **Phase 10B — Post-Merge Real-ML Integration & Fallback Recovery Observations (`8fac841`):**
    - Verified merged `origin/main` fix (`84edca4`) in `backend/app/services/llm_client.py`: `GroundedLLMClient` stores `_base_provider_name` and `_base_is_mock` and restores them plus clears `last_fallback_warning` on subsequent successful `parse_goal`, `parse_refinement`, and `explain_plan` calls.
    - Verified live Real ML + Mock LLM (`ml_mode: "live"`, `llm_mode: "mock"`, `catboost_quantile_log1p` `1.0.0`) on `http://localhost:8000`:
      - ₹10L sunscreen brief returned `plan_5f4cfb0da631` (`spend: 990000`, `unalloc: 10000`, `5` creators / `9` posts, `scenario_views_estimate: 57,780 / 668,790 / 6,814,089`, `expected_cpv_inr: 1.48`, `expected_engagement_rate: null` across all items, identical per-post cold-start views due to `0/7` catalog ID match in `USvideos.csv` -> `sample_size_posts: 0`).
      - Live `objective: "engagement"` (`plan_21aab32b9d56`) returned `objective_used: "maximize_engagement"`, `optimizer_status: "optimal"`, `total_spend_inr: 0`, `expected_cpv_inr: null`, `allocations: []` because the views-only CatBoost model yields `predicted_engagement_rate: null` (handled as `0.0` in optimizer scoring).
      - Empty-allocation refinement (`Cut budget to INR 100` → `plan_0d0f8f1db70c`, `status: "optimal"`, `total_spend_inr: 0`, `allocations: []`) and recovery (`Cut budget to 6 lakh, exclude cr_003` → `plan_388734648261`, `budget_inr: 600000`, `total_spend_inr: 540000`, `3` creators, `expected_cpv_inr: 1.21`).
    - Backend copy note for Member 2/4: in mixed runtime (`ml_is_mock: false`, `llm_is_mock: true`), `MockLLMClient.explain_plan` (`backend/app/services/llm_client.py:243,264,269`) still emits `"Mock draft plan..."`, `"using deterministic mock heuristic"`, and `"Phase 1–5 default..."` regardless of active `RealMLClient` and OR-Tools. Frontend preserves backend text verbatim while adding explicit per-layer attribution labels.
15. **Phase 10C — Gemini REST Retry Bounds & Operation Timeout Policy (`5bc391d` / `7f94c01`):**
    - `backend/app/services/gemini_client.py` executes REST calls with `responseSchema`, non-`thought` text extraction, fence stripping, `timeout_seconds=20.0`, and up to `1` transient retry (`attempt in range(2)`, `0.5s` delay on HTTP `429`/`500`/`502`/`503`/`504`, `TimeoutError`, or `URLError`), giving a `40.5s` worst-case bound per sequential LLM call.
    - `backend/app/services/planner.py` eliminated duplicate `parse_goal` in `create_plan` (up to `2` sequential LLM calls + CatBoost + `<=5s` OR-Tools -> `~86s` max), whereas `clarify_plan` (`q_budget` path) and `refine_plan` (`parse_refinement` + `_generate_draft` without `pre_parsed_goal`) can still invoke up to `3` sequential LLM calls (`~126.5s` worst case).
    - Frontend [timeout-policy.ts](file:///D:/CampaignOS/apps/web/lib/services/timeout-policy.ts) assigns `createPlan: 95_000ms` and `clarifyPlan`/`refinePlan: 135_000ms` (with zero auto-retries), while `ApiClient` preserves `DEFAULT_TIMEOUT_MS = 15_000` and falls back cleanly on non-positive or non-finite `timeoutMs`.
    - `GroundedLLMClient` (`llm_client.py`) and `build_gemini_llm_client` emit safe structured `ErrorResponse` `details` (`invalid_fields`, `error_type`, `provider`, `model`, `field`), surfaced safely by `formatApiErrorForUser` in [use-campaign-intake.ts](file:///D:/CampaignOS/apps/web/lib/hooks/use-campaign-intake.ts) without assuming quota exhaustion or leaking URLs/keys/stack traces.
16. **Phase 11 — Presentation-Layer UI/UX, Contrast & Accessibility Polish (Zero Contract/Timeout Changes):**
    - All Phase 10C timeout policies (`health: 5_000ms`, `readOnly/approvePlan: 15_000ms`, `createPlan: 95_000ms`, `clarifyPlan/refinePlan: 135_000ms`), zero auto-retries, Zod/runtime validators, and mock/simulated/cold-start provenance disclosures remain unchanged.
    - Presentation updates remained strictly additive (`getCreatorPatternStyle` non-color creator patterns alongside 8-hue `CREATOR_PALETTE_CLASSES`, `bg-border-control` chart tick fix, `headingAs` prop, `<caption className="sr-only">`, responsive layouts, and accessible workspace section ordering).
17. **Final Integration Patch — LLM Baseline Evidence Synchronization (`4f1aeda` / `reports/llm_baseline_results.json`):**
    - `reports/llm_baseline_results.json` (5th synchronized artifact in [sync-ml-evidence.mjs](file:///D:/CampaignOS/apps/web/scripts/sync-ml-evidence.mjs)) delivers an offline `gemini-3.1-flash-lite` forecasting benchmark on a deterministic `100`-row sample of the `821`-row held-out `test` split (`82` evaluated, `18` failed; `creator_names_sent: false`; 6 cutoff-safe features matching `model_metadata.json`).
    - Because `evaluated_rows=82` differs from the full `n=821` CatBoost cohort and omits calibrated prediction intervals (`18` failed rows excluded -> potential selection bias), [evaluation-validator.ts](file:///D:/CampaignOS/apps/web/lib/validation/evaluation-validator.ts), [evaluation-adapter.ts](file:///D:/CampaignOS/apps/web/lib/evaluation-adapter.ts), and [model-evaluation-view.tsx](file:///D:/CampaignOS/apps/web/components/evaluation/model-evaluation-view.tsx) isolate `gemini-3.1-flash-lite` strictly inside a dedicated paired `n=82` comparison against `same_subset_recent_mean_baseline` and `same_subset_recent_median_baseline` without ranking against full-test CatBoost.
    - Note for Member 4: committed `reports/llm_baseline_results.json` carries enriched cohort/same-subset keys beyond the older schema emitted by `scripts/run_llm_baseline.py` (`input_file` / `metrics`); frontend validates strictly against the committed `reports/llm_baseline_results.json` schema and leaves upstream scripts/reports untouched. (`follower-first` backtest baseline remains unavailable because `USvideos.csv` lacks as-of follower counts.)

---

## 7. Live Backend Smoke-Test Results (`http://localhost:8000`)
Executed via [scripts/smoke-live-backend.mjs](file:///D:/CampaignOS/apps/web/scripts/smoke-live-backend.mjs) outside the sandbox against the running Python 3.15 backend and validated against synced `contracts/*.schema.json`:
1. `GET /health` → `200 OK` (`schema_version: "1.0.0"`, `ml_mode: "mock"`, `llm_mode: "mock"`, `optimizer_mode: "ortools"`, `creator_data_source: "simulated"`).
2. `GET /api/v1/creators` → `200 OK` (`total_count=7`, validated against `CreatorListResponse` + `creator.schema.json`).
3. `POST /api/v1/plans` (using `campaign_request.example.json`) → `200 OK` (`plan_id=plan_1beafb996d1d`, `status="draft"`).
4. `GET /api/v1/plans/plan_1beafb996d1d` → `200 OK` (`status="draft"`).
5. `POST /api/v1/plans` (using `campaign_request_incomplete.example.json`) → `200 OK` (`plan_id=plan_a653e38b199f`, `status="needs_clarification"`, `clarifying_questions=1`), followed by `POST /api/v1/plans/plan_a653e38b199f/clarify` → `200 OK` (`plan_id=plan_c03ff94d625f`, `status="draft"`).
6. Phase 8 live lifecycle checks (`http://localhost:8000`, `ml_mode="mock"`, `llm_mode="mock"`, `optimizer_mode="ortools"`, `creator_data_source="simulated"`):
   - ₹10,00,000 brief → `plan_cd5f359fc6dc` (`status="draft"`, `allocations: ['cr_001', 'cr_002', 'cr_005', 'cr_007']`).
   - Unknown-creator refinement `"Exclude cr_99999"` → `plan_6085858b77a7` (`status="needs_clarification"`, `q_unknown_creator`), clarified with `cr_001` → `plan_bd75b78cac57` (`status="draft"`, `parent_plan_id=plan_6085858b77a7`, `cr_001` moved to `skipped_candidates`).
   - Budget reduction `"Reduce the campaign budget to ₹6 lakh."` → `plan_f273d23ae56e` (`status="draft"`, `parent_plan_id=plan_cd5f359fc6dc`, `budget_inr=600000`, `total_spend_inr=600000`).
   - `POST /api/v1/plans/plan_f273d23ae56e/approve` (`{}`) → `200 OK` (`status="approved"`, `approved_at="2026-12-25T11:28:01.895462Z"`).
   - Duplicate `POST /approve` & post-approval `POST /refine` on `plan_f273d23ae56e` → `409 INVALID_STATE`; `GET /api/v1/plans/plan_cd5f359fc6dc` confirmed original `v1` remained untouched in `"draft"` state.
7. Phase 10 full lifecycle verification (`http://localhost:8000`, `ml_mode="mock"`, `llm_mode="mock"`, `optimizer_mode="ortools"`, `creator_data_source="simulated"`):
   - Incomplete brief → `needs_clarification` (`q_budget`) → `/clarify` (`budget_inr: 800000`) → valid `draft`.
   - Complete ₹10L sunscreen brief → `plan_7451ed4e2780` (`draft`, `spend=1000000`, `unalloc=0`, `cpv=2.89`, `cr_001/002/005/007`, `skipped: cr_003/004/006`, `disagreements: 0`, `trend_scout:mock`, `influencer_intel:mock`, `campaign_auditor:deterministic`).
   - Refinements verified: ₹6L budget (`plan_bab942d140d3`), `max_posts_per_creator=2` (`plan_ec7b28d2a040`), exclude allocated `cr_001` (`plan_f30977790b0d`), pin `cr_001` (`plan_be2714c01d98`), engagement objective switch, unknown creator `cr_99999` → `needs_clarification` (`q_unknown_creator`), ₹100 budget → `200` `optimal` 0-spend draft, conflicting pin+exclude → `409 INFEASIBLE_BUDGET`, negative budget → `422 VALIDATION_ERROR`.
   - Approved `plan_bab942d140d3` (`approved_at="2026-12-25T12:47:38.907653Z"`); duplicate approve & post-approve refine → `409`; `GET` original `plan_7451ed4e2780` confirmed preserved `draft` (`1000000`).
