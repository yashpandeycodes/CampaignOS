"""ML client protocol and deterministic Phase 1 mock implementation."""

from __future__ import annotations

from typing import Protocol

from backend.app.schemas.ml_prediction import (
    CreatorPrediction,
    MLPredictionRequest,
    MLPredictionResponse,
)
from backend.app.storage.memory_store import MemoryStore


class MLClientProtocol(Protocol):
    model_name: str
    model_version: str
    is_mock: bool

    def predict(self, request: MLPredictionRequest) -> MLPredictionResponse: ...


class MockMLClient:
    """Deterministic stub anchored strictly to creator summary stats (no randomness)."""

    model_name = "mock_stub"
    model_version = "0.1.0-stub"
    is_mock = True

    def __init__(self, store: MemoryStore) -> None:
        self._store = store

    def predict(self, request: MLPredictionRequest) -> MLPredictionResponse:
        predictions: list[CreatorPrediction] = []
        for item in request.items:
            creator = self._store.get_creator(item.creator_id)
            if creator is None:
                baseline = 0
                sample_size = 0
                eng_rate = None
            else:
                baseline = creator.history_summary.avg_views_recent_k
                sample_size = creator.history_summary.post_count
                eng_rate = creator.history_summary.median_engagement_rate

            # Deterministic repeat-post decay for multi-post items from same creator.
            post_idx = item.post_index or 1
            decay = max(0.82, 1.0 - 0.05 * (post_idx - 1))
            topic_bonus = 1.06 if (creator and item.topic_tags and set(t.lower() for t in item.topic_tags) & set(t.lower() for t in creator.primary_topics)) else 1.0

            if baseline == 0:
                p50 = 12000 if sample_size == 0 else 0
                low = int(p50 * 0.5)
                high = int(p50 * 1.6)
                lift = None
                confidence = "low"
                reason = "Zero historical baseline; mock stub cannot compute relative lift."
            else:
                p50 = int(round(baseline * topic_bonus * decay))
                spread = 0.28 if sample_size >= 15 else 0.40
                low = max(0, int(round(p50 * (1.0 - spread))))
                high = max(p50, int(round(p50 * (1.0 + spread))))
                lift = round(((p50 - baseline) / baseline) * 100.0, 2)
                confidence = "medium" if sample_size >= 15 else "low"
                reason = "Mock stub estimate — pending Member 1 trained model."

            predictions.append(
                CreatorPrediction(
                    item_id=item.item_id,
                    creator_id=item.creator_id,
                    predicted_views_low=low,
                    predicted_views_p50=p50,
                    predicted_views_high=high,
                    predicted_engagement_rate=eng_rate,
                    baseline_recent_avg_views=baseline,
                    lift_vs_baseline_pct=lift,
                    confidence_level=confidence,
                    sample_size_posts=sample_size,
                    uncertainty_reason=reason,
                    key_drivers=["mock_recent_avg_anchor", "mock_repeat_post_decay"],
                    data_source="mock_stub",
                )
            )

        return MLPredictionResponse(
            schema_version="1.0.0",
            model_name=self.model_name,
            model_version=self.model_version,
            is_mock=True,
            interval_coverage=request.interval_coverage,
            predictions=predictions,
        )
