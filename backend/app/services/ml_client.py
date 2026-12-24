"""ML client protocol, deterministic mock stub, and validated Member 1 real adapter."""

from __future__ import annotations

from collections.abc import Callable
from typing import Any, Protocol

from pydantic import ValidationError

from backend.app.schemas.errors import DomainError
from backend.app.schemas.ml_prediction import (
    CreatorPrediction,
    MLPredictionRequest,
    MLPredictionResponse,
)
from backend.app.storage.memory_store import MemoryStore

PredictorCallable = Callable[..., dict[str, Any]]


class MLClientProtocol(Protocol):
    model_name: str
    model_version: str
    is_mock: bool

    def predict(self, request: MLPredictionRequest) -> MLPredictionResponse: ...


def _default_member1_predict(request_payload: dict[str, Any], *, mode: str = "real") -> dict[str, Any]:
    """Lazy-load Member 1's delivered public prediction callable (ml.predict.predict)."""
    from ml.predict import predict

    return predict(request_payload, mode=mode)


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

            post_idx = item.post_index or 1
            decay = max(0.82, 1.0 - 0.05 * (post_idx - 1))
            topic_bonus = (
                1.06
                if (
                    creator
                    and item.topic_tags
                    and set(t.lower() for t in item.topic_tags)
                    & set(t.lower() for t in creator.primary_topics)
                )
                else 1.0
            )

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


def validate_ml_response(
    request: MLPredictionRequest,
    raw_response: dict[str, Any],
) -> MLPredictionResponse:
    """Validate response schema, 1:1 item_id matching, creator matching, and provenance."""
    try:
        response = MLPredictionResponse.model_validate(raw_response)
    except ValidationError as exc:
        raise DomainError(
            code="UPSTREAM_UNAVAILABLE",
            message="ML prediction response failed contract validation.",
            status_code=503,
            details=[
                {
                    "field": ".".join(str(p) for p in err.get("loc", [])),
                    "issue": err.get("type", "invalid"),
                    "message": err.get("msg", "Invalid value"),
                }
                for err in exc.errors()
            ],
        ) from exc

    expected_by_item = {item.item_id: item.creator_id for item in request.items}
    seen_items: set[str] = set()
    pred_by_item: dict[str, CreatorPrediction] = {}

    for pred in response.predictions:
        if pred.item_id in seen_items:
            raise DomainError(
                code="UPSTREAM_UNAVAILABLE",
                message=f"ML response contained duplicate item_id '{pred.item_id}'.",
                status_code=503,
                details=[{"item_id": pred.item_id}],
            )
        if pred.item_id not in expected_by_item:
            raise DomainError(
                code="UPSTREAM_UNAVAILABLE",
                message=f"ML response contained unexpected item_id '{pred.item_id}'.",
                status_code=503,
                details=[{"item_id": pred.item_id}],
            )
        expected_creator = expected_by_item[pred.item_id]
        if pred.creator_id != expected_creator:
            raise DomainError(
                code="UPSTREAM_UNAVAILABLE",
                message=(
                    f"ML response creator_id '{pred.creator_id}' does not match "
                    f"requested creator_id '{expected_creator}' for item '{pred.item_id}'."
                ),
                status_code=503,
                details=[
                    {
                        "item_id": pred.item_id,
                        "expected_creator_id": expected_creator,
                        "actual_creator_id": pred.creator_id,
                    }
                ],
            )
        if response.is_mock and pred.data_source != "mock_stub":
            raise DomainError(
                code="UPSTREAM_UNAVAILABLE",
                message="Mock ML response cannot label predictions as trained_model.",
                status_code=503,
                details=[{"item_id": pred.item_id, "data_source": pred.data_source}],
            )
        if not response.is_mock and pred.data_source == "mock_stub":
            raise DomainError(
                code="UPSTREAM_UNAVAILABLE",
                message="Real ML response cannot contain mock_stub predictions.",
                status_code=503,
                details=[{"item_id": pred.item_id, "data_source": pred.data_source}],
            )
        seen_items.add(pred.item_id)
        pred_by_item[pred.item_id] = pred

    missing_items = [item.item_id for item in request.items if item.item_id not in seen_items]
    if missing_items:
        raise DomainError(
            code="UPSTREAM_UNAVAILABLE",
            message="ML response is missing predictions for one or more requested items.",
            status_code=503,
            details=[{"missing_item_ids": missing_items}],
        )

    ordered = [pred_by_item[item.item_id] for item in request.items]
    return response.model_copy(update={"predictions": ordered})


class RealMLClient:
    """Adapter calling Member 1's real ML pipeline through MLClientProtocol."""

    def __init__(
        self,
        predictor: PredictorCallable | None = None,
        fallback_client: MLClientProtocol | None = None,
        allow_mock_fallback: bool = False,
        model_name: str = "catboost_quantile_log1p",
        model_version: str = "pending_load",
    ) -> None:
        self._predictor = predictor or _default_member1_predict
        self._fallback_client = fallback_client
        self._allow_mock_fallback = allow_mock_fallback
        self.model_name = model_name
        self.model_version = model_version
        self.is_mock = False
        self.last_fallback_warning: str | None = None

    def _run_fallback(
        self,
        request: MLPredictionRequest,
        reason: str,
    ) -> MLPredictionResponse:
        if not self._allow_mock_fallback or self._fallback_client is None:
            raise DomainError(
                code="UPSTREAM_UNAVAILABLE",
                message=f"Real ML prediction unavailable: {reason}",
                status_code=503,
                details=[{"reason": reason, "mock_fallback_enabled": self._allow_mock_fallback}],
            )
        fb = self._fallback_client.predict(request)
        sanitized_preds = [
            p.model_copy(
                update={
                    "data_source": "mock_stub",
                    "uncertainty_reason": (
                        f"MOCK FALLBACK ({reason}). {p.uncertainty_reason or ''}".strip()
                    ),
                }
            )
            for p in fb.predictions
        ]
        self.model_name = "mock_stub_fallback"
        self.model_version = fb.model_version
        self.is_mock = True
        self.last_fallback_warning = f"Real ML unavailable ({reason}); explicit mock fallback used."
        return fb.model_copy(
            update={
                "model_name": "mock_stub_fallback",
                "is_mock": True,
                "predictions": sanitized_preds,
            }
        )

    def predict(self, request: MLPredictionRequest) -> MLPredictionResponse:
        payload = request.model_dump(mode="json")
        try:
            raw_response = self._predictor(payload, mode="real")
        except Exception as exc:
            return self._run_fallback(request, f"{type(exc).__name__}: {exc}")

        try:
            validated = validate_ml_response(request, raw_response)
        except DomainError as exc:
            if self._allow_mock_fallback and self._fallback_client is not None:
                return self._run_fallback(request, exc.message)
            raise

        self.model_name = validated.model_name
        self.model_version = validated.model_version
        self.is_mock = validated.is_mock
        self.last_fallback_warning = None
        return validated
