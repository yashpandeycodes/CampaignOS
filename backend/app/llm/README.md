# LLM Layer (`backend/app/llm/`)

Owned by **Member 4**. Aligned with the official **`contracts/ml_prediction.schema.json` (v1.0.0)** `CreatorPrediction` object.

Provides a grounded explanation layer that turns structured ML predictions into readable summaries **without inventing numbers**.

## Components

- `interface.py` — `PredictionInput`, `PredictionExplanation`, and `PredictionExplainer` protocol. Validates required fields, `0 <= predicted_views_low <= predicted_views_p50 <= predicted_views_high`, `confidence_level`, `data_source`, and `lift_vs_baseline_pct` null rule when baseline is 0.
- `mock_explainer.py` — `MockPredictionExplainer`: deterministic, API-key-free fallback used when `CAMPAIGNOS_LLM_PROVIDER=mock`. Always sets `is_mock=True`.

## Usage

```python
from backend.app.llm import MockPredictionExplainer, PredictionInput

payload = {
    "item_id": "item_001",
    "creator_id": "cr_001",
    "predicted_views_low": 1300,
    "predicted_views_p50": 1600,
    "predicted_views_high": 1920,
    "baseline_recent_avg_views": 1500,
    "lift_vs_baseline_pct": 6.7,
    "confidence_level": "high",
    "sample_size_posts": 12,
    "data_source": "trained_model",
}

explanation = MockPredictionExplainer().explain(
    PredictionInput.from_dict(payload, model_version="catboost-q-v1")
)
print(explanation.summary)
```
