# Contract Compatibility Report (Updated — Phase A & E)

**Official schema inspected:** `contracts/ml_prediction.schema.json` (`v1.0.0`)  
**Public ML entry point:** `from ml.predict import predict`  
**Signature:** `predict(request: dict, *, mode: str = "real") -> dict`

## Field-by-Field Reconciliation

| Requirement | Official Contract (`v1.0.0`) | Updated `ml/predict.py` | Status |
|---|---|---|---|
| Input wrapper | `{ schema_version, as_of_date, target_metric, interval_coverage, items }` | Supported directly (plus legacy `cutoff_date` for existing Member 1B unit tests) | **COMPATIBLE** |
| Output wrapper | `{ schema_version, model_name, model_version, is_mock, interval_coverage, predictions }` | Exact match | **COMPATIBLE** |
| `item_id` / `creator_id` | Preserved 1:1; duplicate `item_id` rejected | Preserved in input order; duplicates raise `InvalidPredictionRequest` | **COMPATIBLE** |
| Quantile fields | `predicted_views_low`, `predicted_views_p50`, `predicted_views_high` (`0 <= low <= p50 <= high`) | Non-crossing + split conformal + `expm1` + nonnegative clamp | **COMPATIBLE** |
| Baseline & lift | `baseline_recent_avg_views` (`int >= 0`), `lift_vs_baseline_pct` (`null` if baseline == 0) | Exact match | **COMPATIBLE** |
| Confidence | `confidence_level`: `"low" \| "medium" \| "high"` | Categorical sample-sufficiency rule (`>=5` high, `1..4` medium, `0` low) — distinct from 80% conformal coverage | **COMPATIBLE** |
| Sample size & reason | `sample_size_posts`, `uncertainty_reason` | Exact match | **COMPATIBLE** |
| Provenance | `data_source`: `"trained_model" \| "mock_stub"`, `is_mock`: `bool` | Real mode: `trained_model`, `is_mock=False`; mock mode: `mock_stub`, `is_mock=True` | **COMPATIBLE** |
| Real fallback safety | Must never silently fall back to mock | Raises `ModelNotReadyError` when `artifacts/ml/` is missing or invalid | **COMPATIBLE** |
| Validation bug fixed | Single-item legacy dicts previously validated against batch wrapper schema | Split into `validate_official_request/response` vs legacy `validate_request/response` | **FIXED** |

## Remaining Alignment Note
- `predicted_engagement_rate` is returned as `null` by the trained CatBoost model because the `USvideos.csv` `1b-v1` feature pipeline predicts views only.
- Official `interval_coverage` represents calibrated marginal split-conformal coverage (`0.80` nominal; actual held-out test coverage `0.7588` overall / `0.7811` warm history).
