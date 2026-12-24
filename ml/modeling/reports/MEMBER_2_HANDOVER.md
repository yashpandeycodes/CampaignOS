# Member 2 Handover — Real ML Prediction Interface (`v1.0.0`)

## Exact Import & Callable
```python
from ml.predict import ModelNotReadyError, predict
from ml.modeling.contract_adapter import InvalidPredictionRequest

response = predict(request_dict, mode="real")  # default mode="real"
```

## Required Artifact Files (`artifacts/ml/`)
- `model_q10.cbm` — CatBoost `Quantile:alpha=0.10` (`log1p` target)
- `model_q50.cbm` — CatBoost `Quantile:alpha=0.50` (`log1p` target)
- `model_q90.cbm` — CatBoost `Quantile:alpha=0.90` (`log1p` target)
- `model_metadata.json` — feature order, calibration `q_hat_log1p`, provenance, library versions
- `evaluation_metrics.json` — held-out test metrics (overall, cold-start, warm-history)

## Real Mode Request Example (`contracts/ml_prediction.schema.json`)
```json
{
  "schema_version": "1.0.0",
  "as_of_date": "2018-04-22",
  "target_metric": "views",
  "interval_coverage": 0.8,
  "items": [
    { "item_id": "item_001", "creator_id": "SomeChannel", "topic_tags": ["entertainment"] }
  ]
}
```

## Real Mode Guarantees
- Lazy-loads verified artifacts from `artifacts/ml/`.
- Never silently falls back to mock — raises `ModelNotReadyError` if artifacts are missing/invalid.
- Enforces `as_of_date` cutoff (`target_observed_at <= as_of_date 23:59:59Z`) and excludes matching `item_id`.
- Returns `is_mock: false`, `data_source: "trained_model"`, `model_name: "catboost_quantile_log1p"`, `model_version: "1.0.0"`.
- Guarantees `0 <= predicted_views_low <= predicted_views_p50 <= predicted_views_high`.
- Returns `lift_vs_baseline_pct: null` when `baseline_recent_avg_views == 0`.
- Unknown / cold-start creators return `sample_size_posts: 0`, `baseline_recent_avg_views: 0`, `lift_vs_baseline_pct: null`, `confidence_level: "low"`.

## Dependencies for Member 4 (`requirements.txt`)
In addition to backend deps (`fastapi`, `uvicorn`, `pydantic`, `pytest`, `httpx`, `ortools`), real ML inference inside the backend container needs:
- `catboost>=1.2`
- `numpy>=2.0`
- `pandas>=2.2`
- `pyarrow>=18.0`
- `jsonschema>=4.23`
