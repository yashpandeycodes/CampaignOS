/**
 * Centralized, finite HTTP timeout budgets (milliseconds) per backend operation.
 *
 * Derived from inspected backend execution bounds (backend/app/services/gemini_client.py,
 * backend/app/services/planner.py, and backend/app/services/optimizer.py):
 * - Gemini REST calls use a 20s per-attempt timeout with up to 1 transient retry (0.5s delay),
 *   giving a 40.5s worst-case ceiling per sequential LLM call.
 * - `createPlan` makes up to 2 sequential LLM calls (goal parse + explanation, duplicate goal
 *   parse removed) plus ML inference and OR-Tools optimization (<=5s) -> ~86s ceiling (95_000ms).
 * - `clarifyPlan` (q_budget path) and `refinePlan` (planner.py:468 + 565 -> _generate_draft
 *   without pre_parsed_goal) can issue up to 3 sequential LLM calls plus inference/OR-Tools
 *   -> ~126.5s worst-case ceiling, covered by 135_000ms with headroom.
 * - Read-only lookups, health checks, and in-place DB approvals execute locally with no LLM calls.
 */
export const API_TIMEOUT_MS = {
  health: 5_000,
  readOnly: 15_000,
  createPlan: 95_000,
  clarifyPlan: 135_000,
  refinePlan: 135_000,
  approvePlan: 15_000,
} as const;

export type ApiOperationTimeoutKey = keyof typeof API_TIMEOUT_MS;
