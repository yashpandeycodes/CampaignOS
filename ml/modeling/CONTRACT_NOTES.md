# Contract Notes

## Phase 0 status

`contracts/ml_prediction.schema.json` is missing. The only file currently
present in `contracts/` is `.gitkeep`. No matching prediction JSON usage was
found in `backend/` or `apps/`.

## Required team information

Member 2 must provide or confirm:

1. The exact location and name of `contracts/ml_prediction.schema.json`.
2. Request and response field names for creator and item identifiers.
3. Exact names and types for low, p50, and high view predictions.
4. Exact historical baseline field name and units.
5. Confidence representation and allowed range or enum.
6. Model-version format.
7. Required versus optional properties, nested objects, and additional
   property rules.
8. Whether INR spend or currency fields belong in this schema.

## Implementation rule

Until the schema exists, no public prediction contract is claimed as final.
Internal Python fields may remain separate from JSON. Member 1B will add a
single adapter module that maps internal predictions to the shared contract
when Member 2 supplies it.

No prediction, calibration, or backtest command was run during repository
inspection.

## Phase 1 contract audit

### Availability

No `contracts/ml_prediction.schema.json` file exists. There are no referenced
JSON schemas or example payloads in `contracts/`. No matching prediction
request or response usage was found in `backend/` or `apps/`.

Consequently, the exact shared JSON contract is unavailable and cannot be
audited more precisely during this phase.

### Provisional internal specification

The existing internal output currently has these Python fields:

- `synthetic`: boolean
- `creator_id`: anonymized creator identifier
- `predicted_views`: integer point estimate
- `lower_views`: integer lower interval value
- `upper_views`: integer upper interval value
- `usual_views`: nullable historical mean
- `predicted_uplift_percent`: nullable float
- `warnings`: array of strings

This is a software-internal shape, not a contract for Member 2 or the
frontend. The example under `ml/modeling/examples/` is explicitly
PROVISIONAL.

### Contract questions for Member 2

1. Exact prediction request structure, including whether one or many items
   are submitted.
2. Exact prediction response structure and required versus optional fields.
3. JSON type for `creator_id` and `item_id`, including length or format
   constraints.
4. Whether `cutoff_date` is required and whether it means feature availability
   or prediction creation time.
5. Exact low, p50, and high field names and whether low/high are P10/P90 or
   a different confidence level.
6. Exact historical baseline field name and whether it is a mean, median,
   creator-level series, or campaign-level value.
7. Confidence field type, allowed range or enum, and scientific definition.
8. Model version format and whether the public value is a hash, semantic
   version, or metadata string.
9. Required forecast horizon and whether it is measured in days or a fixed
   observation window.
10. Optional fields and allowed `additionalProperties`.
11. Mock/synthetic/simulation metadata support and the allowed mode values.
12. Batch request/response shape and maximum batch size.
13. Error response status, field names, and machine-readable error codes.

### Explicit assumptions

- `post_id` is currently used internally as a row identifier; it must not be
  exposed as `item_id` until Member 2 confirms field semantics.
- The existing interval is a nominal 80% absolute-log-residual interval, not
  a contract-confirmed P10/P90 interval.
- The existing `predicted_views` value is not validated as a P50.
- Confidence is not represented numerically in the current internal output.
- Synthetic mode is represented separately and must never be relabeled as real.
- No guaranteed future-performance language is supported.

## Phase 2 implementation audit

The public interface is implemented in `ml/predict.py` as:

```python
predict(request: dict, *, mode: str = "real") -> dict
```

It supports `mode="mock"` and defaults to real mode. Real mode currently
raises `ModelNotReadyError`; it never substitutes a mock response.

The contract adapter performs a provisional request/response shape and numeric
validation. It also detects `contracts/ml_prediction.schema.json` and uses
`jsonschema` when that official file is published. It resolves repository-local
references through the contract file URI and does not make network requests.

The mock predictor is deterministic and uses fixed fictional histories for
`DEMO_CREATOR_A` and `DEMO_CREATOR_B`. Unknown creators have a zero-value
mock fallback and a warning.

The provisional response field names remain:

- `creator_id`
- `item_id`
- `low_views`
- `p50_views`
- `high_views`
- `historical_baseline`
- `confidence`
- `model_version`
- `mock_metadata`
- `warnings`

These names are not official and must be reconciled with Member 2.
The mock confidence field is categorical. Mock values are fixture-derived
labels and are not calibrated real-world confidence estimates.

## Phase 4 integration readiness

The public callable is now:

```python
predict(request: dict, *, mode: str = "real") -> dict
```

Provisional single requests use `creator_id`, `item_id`, `cutoff_date`, and
`history`. Provisional batch requests use `{"items":[...]}` and return
`{"predictions":[...], "mode":"mock", "model_version":"mock-v0.1.0"}`.

The historical baseline is the arithmetic mean of at most five latest eligible
posts. Zero eligible posts return `null`, not zero.

The mock P10/P50/P90 quantiles are empirical fixture values. Mock confidence
is categorical fixture metadata: `low`, `medium`, or `high`.

Official compatibility remains PENDING because
`contracts/ml_prediction.schema.json` is absent. There is no official
schema-validation PASS result.
