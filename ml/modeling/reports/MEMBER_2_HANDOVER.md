# Member 2 Handover

## Callable

```python
def predict(request: dict, *, mode: str = "real") -> dict
```

Import:

```python
from ml.predict import predict
```

Mock usage:

```python
response = predict(request, mode="mock")
```

Real usage:

```python
response = predict(request, mode="real")
```

## Single request

```json
{
  "creator_id": "DEMO_CREATOR_A",
  "item_id": "DEMO_ITEM_001",
  "cutoff_date": "2026-01-10T00:00:00Z",
  "history": []
}
```

Timezone-aware ISO 8601 dates are required. The `history` array is optional in
the provisional interface.

## Single mock response

```json
{
  "creator_id": "DEMO_CREATOR_A",
  "item_id": "DEMO_ITEM_001",
  "low_views": 1300,
  "p50_views": 1600,
  "high_views": 1920,
  "historical_baseline": 1610,
  "confidence": "high",
  "model_version": "mock-v0.1.0",
  "mock_metadata": {
    "mode": "mock",
    "is_synthetic": true,
    "fixture_version": "fixture-v1",
    "eligible_post_count": 5
  },
  "warnings": []
}
```

## Batch behavior

Provisional batch request:

```json
{
  "items": [
    {
      "creator_id": "DEMO_CREATOR_A",
      "item_id": "DEMO_ITEM_001",
      "cutoff_date": "2026-01-10T00:00:00Z",
      "history": []
    }
  ]
}
```

Provisional batch response:

```json
{
  "predictions": [],
  "mode": "mock",
  "model_version": "mock-v0.1.0"
}
```

The implementation preserves item order and rejects duplicate item IDs.
Multiple items may reference the same creator.

## Mock behavior

Mock mode uses fixed fictional histories and NumPy empirical P10/P50/P90.
It is deterministic and never uses real creator identity. Mock confidence
categories are fixture-derived labels, not calibrated estimates.

## Real behavior

Real mode never falls back to mock. It raises `ModelNotReadyError` until an
approved real inference provider is available.

## Historical baseline

The baseline is the arithmetic mean of views from the latest five eligible
distinct historical posts:

`baseline = sum(selected views) / selected post count`

For fewer posts, all eligible posts are used. For zero eligible posts,
`historical_baseline` is `null` and no zero substitution is used.

Eligibility requires:

- Matching creator for creator-specific history.
- `published_at <= cutoff_date`.
- `observed_at <= cutoff_date`.
- Nonnegative views.
- Unique post/item identifier.
- Exclusion of the requested target item.

## Prediction target

Real prediction target pending verification with Member 1A. No fixed forecast
horizon has been claimed.

Mock predictions are provisional empirical fixture quantiles only.

## Confidence

Provisional categorical mock values are `low`, `medium`, or `high`.
Numeric confidence is not returned.

## Model version

Mock model version: `mock-v0.1.0`.

Real model version, provenance, target definition, and quantile metadata will
be validated when the real artifact exists.

## Dependencies

- numpy
- pandas
- pyarrow
- catboost
- scikit-learn
- scipy
- pytest
- jsonschema

All are recorded in `ml/modeling/requirements.txt`. The repository root
requirements file was not changed.

## Test status

- `python -m pytest ml/modeling/tests -q`: 38 passed.
- `python -m ml.modeling.run demo`: completed successfully.
- Demo output remains explicitly labeled synthetic.

## Known contract differences

- `contracts/ml_prediction.schema.json` is missing.
- Provisional single and batch envelopes are not official.
- Official cutoff field semantics, horizon, baseline nullability, and mock
  metadata support require Member 2 confirmation.
- The real provider is not implemented.

## Outstanding blockers

- Publish or provide `contracts/ml_prediction.schema.json`.
- Verify real outcome measurement window with Member 1A.
- Provide approved real model artifact and metadata.
