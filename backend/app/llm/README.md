# LLM Layer (`backend/app/llm/`)

Owned by **Member 4**. Provides a grounded explanation layer that turns structured ML prediction payloads into readable summaries **without inventing numbers**.

## Components

- `interface.py` — `PredictionInput`, `PredictionExplanation`, and the `PredictionExplainer` protocol. Validates required fields and enforces `low_views <= p50_views <= high_views`.
- `mock_explainer.py` — `MockPredictionExplainer`: deterministic, API-key-free fallback used when `CAMPAIGNOS_LLM_PROVIDER=mock`. Always sets `is_mock=True`.

## Grounding Guarantee

- Every cited number comes directly from `PredictionInput`.
- Missing `historical_baseline` or `confidence` values are reported honestly as unavailable/omitted rather than guessed.
- If `model_version` starts with `"mock"`, the explanation explicitly warns that the forecast came from a mock fixture.

## Usage

```python
from backend.app.llm import MockPredictionExplainer, PredictionInput

payload = {
    "creator_id": "DEMO_CREATOR_A",
    "item_id": "DEMO_ITEM_001",
    "low_views": 1300,
    "p50_views": 1600,
    "high_views": 1920,
    "historical_baseline": 1610,
    "confidence": "high",
    "model_version": "mock-v0.1.0",
}

explanation = MockPredictionExplainer().explain(PredictionInput.from_dict(payload))
print(explanation.summary)
```
