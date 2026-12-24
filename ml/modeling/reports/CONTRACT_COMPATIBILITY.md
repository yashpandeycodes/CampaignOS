# Contract Compatibility Report

## Summary

`contracts/ml_prediction.schema.json` is not present. Official JSON Schema
validation is therefore unavailable. The statuses below describe the
provisional implementation only and must not be interpreted as shared-contract
PASS evidence.

| Requirement | Shared contract expectation | Current implementation | Compatibility status | Required action |
|---|---|---|---|---|
| Input structure | Member 2 schema | Provisional single dict and `items` batch dict | PENDING | Publish and inspect `ml_prediction.schema.json` |
| Output structure | Member 2 schema | Provisional single dict and `predictions` batch dict | PENDING | Reconcile exact field names and nesting |
| Required fields | Member 2 schema | `creator_id`, `item_id`, `cutoff_date`, history for provisional input | PENDING | Validate official required fields |
| Types | Member 2 schema | Strings for IDs/dates, nonnegative numeric history/views | PENDING | Run official JSON Schema validation |
| Confidence | `low`, `medium`, `high` | Mock returns categorical fixture-derived confidence | PENDING | Confirm schema enum and real semantics |
| Quantile names | P10/P50/P90 nominal interval | Mock uses NumPy P10/P50/P90 | PENDING | Confirm official names and rounding |
| Identifier preservation | Preserve creator and item IDs exactly | Copies input dictionaries and preserves strings | PENDING | Validate official types and uniqueness rules |
| Batch handling | Batch-capable campaign prediction | `{"items":[...]}` returns ordered `{"predictions":[...]}` | PENDING | Reconcile official batch envelope |
| Baseline availability | Arithmetic mean of latest five; null unavailable | Internal baseline returns count and null; mock response exposes null | PENDING | Confirm baseline field and nullability |
| Baseline count | Document eligible post count | Internal count retained; mock metadata exposes count provisionally | PENDING | Confirm whether count is official |
| Cutoff date | Information availability by cutoff | Timezone-aware ISO; published and observed <= cutoff | PENDING | Confirm timezone and inclusive semantics |
| Model version | Schema requirement | `mock-v0.1.0` in mock output | PENDING | Add approved real model version metadata |
| Mock identification | Contract-supported mechanism | `mode="mock"` and provisional `mock_metadata` | PENDING | Confirm whether metadata is allowed |
| Error handling | Member 2 protocol | Typed invalid request and model-not-ready exceptions | PENDING | Reconcile status codes and error JSON |

## Implementation evidence

- 38 ML tests pass.
- Single and batch duplicate item IDs are rejected.
- Mock output is deterministic.
- Mock and real modes are separate.
- Real mode raises `ModelNotReadyError`.
- Synthetic demo artifacts are not used by real mode.
- Future publication and future observation are excluded.
