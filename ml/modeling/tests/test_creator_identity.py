from __future__ import annotations

import numpy as np
import pandas as pd
import pytest

from datetime import datetime, timezone

from ml.modeling.creator_identity import (
    AuthorizedCreatorMapping,
    CreatorHistoryDataError,
    CreatorIdentityError,
    HistoryStatus,
    check_creator_catalog_compatibility,
    count_eligible_historical_records,
    get_creator_history,
    validate_creator_identifier,
)
from ml.modeling.temporal_validation import ModelDataAvailability


CUTOFF = "2026-01-10"
FEATURES = [
    "recent_mean_views",
    "recent_median_views",
    "history_count",
    "day_of_week",
    "topic",
    "format",
]


def fixture_availability() -> ModelDataAvailability:
    cutoff = datetime(2018, 4, 22, 23, 59, 59, tzinfo=timezone.utc)
    return ModelDataAvailability(
        training_data_start=datetime(2017, 10, 17, tzinfo=timezone.utc),
        training_data_end=datetime(2018, 2, 7, 23, 59, 59, tzinfo=timezone.utc),
        training_outcome_cutoff=datetime(2018, 2, 7, 23, 59, 59, tzinfo=timezone.utc),
        validation_outcome_cutoff=datetime(2018, 3, 15, 23, 59, 59, tzinfo=timezone.utc),
        calibration_outcome_cutoff=cutoff,
        model_data_cutoff=cutoff,
        artifact_created_at=None,
        target_definition="synthetic unit-test target",
        feature_schema_version="test",
        dataset_fingerprint="fixture",
        quantile_levels=(0.1, 0.5, 0.9),
        calibration_method="fixture",
        synthetic_status=True,
    )


def post(
    creator_id: str,
    post_id: str,
    views: int,
    *,
    published_at: str = "2025-12-01T00:00:00Z",
    observed_at: str = "2025-12-08T00:00:00Z",
    topic: str = "education",
    content_format: str = "short",
    target_metric: str = "views",
) -> dict[str, object]:
    return {
        "creator_id": creator_id,
        "post_id": post_id,
        "published_at": published_at,
        "target_observed_at": observed_at,
        "target_views": views,
        "topic": topic,
        "format": content_format,
        "target_metric": target_metric,
    }


def history_frame(*rows: dict[str, object]) -> pd.DataFrame:
    return pd.DataFrame(rows)


def test_exact_identifier_lookup_preserves_identifier_value():
    identifier = "cr_AbC-001"
    assert validate_creator_identifier(identifier) == identifier
    data = history_frame(post(identifier, "post-1", 125))

    lookup = get_creator_history(identifier, CUTOFF, data)

    assert lookup.status is HistoryStatus.ELIGIBLE_HISTORY
    assert lookup.records.iloc[0]["target_views"] == 125
    assert "creator_id" not in lookup.records
    assert "post_id" not in lookup.records


def test_distinct_creators_receive_only_their_own_history():
    data = history_frame(
        post("cr_001", "post-a", 100),
        post("cr_002", "post-b", 900),
    )

    creator_a = get_creator_history("cr_001", CUTOFF, data)
    creator_b = get_creator_history("cr_002", CUTOFF, data)

    assert creator_a.records["target_views"].tolist() == [100]
    assert creator_b.records["target_views"].tolist() == [900]


def test_catalog_audit_detects_unmatched_ids_without_returning_them():
    data = history_frame(post("history-token", "post-1", 100))

    audit = check_creator_catalog_compatibility(["cr_001", "cr_002"], data)

    assert audit.matching_creator_count == 0
    assert audit.history_creator_count == 1
    assert audit.unmatched_creator_count == 2
    assert audit.unmatched_history_creator_count == 1
    assert audit.unsupported_history_identifier_count == 1
    assert audit.identity_match_rate == 0.0
    assert not hasattr(audit, "creator_ids")


def test_empty_backend_catalog_has_no_identity_match_rate():
    audit = check_creator_catalog_compatibility([], history_frame())

    assert audit.backend_creator_count == 0
    assert audit.identity_match_rate is None


def test_empty_history_marks_known_creator_cold_start():
    data = history_frame()
    data = data.reindex(
        columns=[
            "creator_id",
            "post_id",
            "published_at",
            "target_observed_at",
            "target_views",
            "topic",
            "format",
        ]
    )

    lookup = get_creator_history("cr_001", CUTOFF, data, creator_catalog=["cr_001"])

    assert lookup.status is HistoryStatus.KNOWN_NO_ELIGIBLE_HISTORY
    assert lookup.eligible_record_count == 0


def test_history_lookup_distinguishes_unknown_invalid_and_missing_dataset():
    data = history_frame(post("cr_001", "post-1", 100))

    assert get_creator_history(
        "cr_002", CUTOFF, data, creator_catalog=["cr_001"]
    ).status is HistoryStatus.UNKNOWN_CREATOR
    assert get_creator_history(
        "cr bad", CUTOFF, data, creator_catalog=["cr bad"]
    ).status is HistoryStatus.INVALID_CREATOR_ID
    assert get_creator_history("cr_001", CUTOFF, None).status is HistoryStatus.MISSING_DATASET


def test_multiple_deliverables_keep_distinct_item_ids_and_creator_history(monkeypatch):
    import ml.predict as prediction_module

    captured: list[pd.DataFrame] = []

    class CaptureModel:
        def predict(self, features: pd.DataFrame) -> np.ndarray:
            captured.append(features.copy())
            return np.full(len(features), 2.0)

    models = {name: CaptureModel() for name in ("q10", "q50", "q90")}
    metadata = {
        "calibration_q_hat_log1p": 0.1,
        "features": FEATURES,
        "model_name": "fixture",
        "model_version": "fixture",
        "nominal_coverage": 0.80,
    }
    data = history_frame(
        post("cr_001", "post-a1", 100),
        post(
            "cr_001",
            "post-a2",
            300,
            published_at="2025-12-10T00:00:00Z",
            observed_at="2025-12-17T00:00:00Z",
        ),
        post("cr_002", "post-b1", 900),
    )
    monkeypatch.setattr(
        prediction_module,
        "_load_real_bundle",
        lambda artifacts_dir: {
            "models": models,
            "metadata": metadata,
            "availability": fixture_availability(),
        },
    )
    monkeypatch.setattr(prediction_module, "_load_history_table", lambda: data)

    response = prediction_module.predict(
        {
            "schema_version": "1.0.0",
            "as_of_date": CUTOFF,
            "target_metric": "views",
            "items": [
                {"creator_id": "cr_001", "item_id": "item-a1"},
                {"creator_id": "cr_001", "item_id": "item-a2"},
                {"creator_id": "cr_002", "item_id": "item-b1"},
            ],
        },
        mode="real",
    )

    assert [row["item_id"] for row in response["predictions"]] == [
        "item-a1",
        "item-a2",
        "item-b1",
    ]
    assert [row["sample_size_posts"] for row in response["predictions"]] == [2, 2, 1]
    model_rows = captured[0]
    assert model_rows.iloc[0]["recent_mean_views"] == model_rows.iloc[1]["recent_mean_views"]
    assert model_rows.iloc[0]["recent_mean_views"] != model_rows.iloc[2]["recent_mean_views"]


def test_unauthorized_or_incorrect_creator_mapping_is_rejected():
    data = history_frame(post("history-token", "post-1", 100))
    mapping = AuthorizedCreatorMapping(
        pairs=(("cr_not-in-catalog", "history-token"),),
        evidence_reference="linkage-review-123",
        record_linkage_verified=True,
        reviewer_role="data_steward",
    )

    with pytest.raises(CreatorIdentityError, match="endpoints"):
        check_creator_catalog_compatibility(
            ["cr_001"],
            data,
            authorized_mapping=mapping,
        )


def test_authorized_mapping_requires_review_and_exact_existing_endpoints():
    data = history_frame(post("source token", "post-1", 100))
    mapping = AuthorizedCreatorMapping(
        pairs=(("cr_001", "source token"),),
        evidence_reference="linkage-review-123",
        record_linkage_verified=True,
        reviewer_role="data_steward",
    )

    lookup = get_creator_history(
        "cr_001",
        CUTOFF,
        data,
        creator_catalog=["cr_001"],
        authorized_mapping=mapping,
    )
    compatibility = check_creator_catalog_compatibility(
        ["cr_001"],
        data,
        authorized_mapping=mapping,
    )

    assert lookup.status is HistoryStatus.ELIGIBLE_HISTORY
    assert lookup.records.iloc[0]["target_views"] == 100
    assert compatibility.matching_creator_count == 1


def test_mapping_without_genuine_linkage_attestation_is_rejected():
    data = history_frame(post("history-token", "post-1", 100))
    mapping = AuthorizedCreatorMapping(
        pairs=(("cr_001", "history-token"),),
        evidence_reference="unverified-reference",
    )

    with pytest.raises(CreatorIdentityError, match="verified record-level linkage"):
        check_creator_catalog_compatibility(
            ["cr_001"],
            data,
            authorized_mapping=mapping,
        )


def test_duplicate_posts_use_earliest_observation_snapshot():
    data = history_frame(
        post("cr_001", "post-1", 100, observed_at="2025-12-08T00:00:00Z"),
        post("cr_001", "post-1", 150, observed_at="2025-12-09T00:00:00Z"),
    )

    lookup = get_creator_history("cr_001", CUTOFF, data)

    assert lookup.eligible_record_count == 1
    assert lookup.records.iloc[0]["target_views"] == 100
    assert count_eligible_historical_records(data, CUTOFF) == 1


def test_conflicting_duplicate_observations_at_same_time_are_rejected():
    data = history_frame(
        post("cr_001", "post-1", 100),
        post("cr_001", "post-1", 200),
    )

    with pytest.raises(CreatorHistoryDataError, match="conflict"):
        get_creator_history("cr_001", CUTOFF, data)


def test_future_invalid_and_incompatible_observations_are_excluded():
    data = history_frame(
        post("cr_001", "eligible", 100),
        post("cr_001", "future-publish", 999, published_at="2026-02-01T00:00:00Z"),
        post("cr_001", "future-outcome", 888, observed_at="2026-02-01T00:00:00Z"),
        post("cr_001", "bad-clock-order", 777, observed_at="2025-11-01T00:00:00Z"),
        post("cr_001", "wrong-target", 666, target_metric="likes"),
        post("cr_001", "naive-time", 555, observed_at="2025-12-08T00:00:00"),
    )

    lookup = get_creator_history("cr_001", CUTOFF, data)

    assert lookup.eligible_record_count == 1
    assert lookup.records.iloc[0]["target_views"] == 100


def test_changing_creator_a_history_cannot_change_creator_b_history():
    data = history_frame(
        post("cr_001", "post-a", 100),
        post("cr_002", "post-b", 500),
    )
    before = get_creator_history("cr_002", CUTOFF, data).records
    data.loc[data["creator_id"] == "cr_001", "target_views"] = 999999
    after = get_creator_history("cr_002", CUTOFF, data).records

    pd.testing.assert_frame_equal(before, after)


def test_real_history_lookup_never_uses_mock_fixture_history():
    real_data = history_frame(post("cr_001", "real-post", 321))

    real_result = get_creator_history(
        "DEMO_CREATOR_A",
        CUTOFF,
        real_data,
        creator_catalog=["DEMO_CREATOR_A"],
    )

    assert real_result.status is HistoryStatus.KNOWN_NO_ELIGIBLE_HISTORY
    assert real_result.eligible_record_count == 0


def test_anonymized_ids_are_valid_and_exactly_case_sensitive():
    data = history_frame(
        post("cr_AbC-001", "upper", 111),
        post("cr_abc-001", "lower", 222),
    )

    upper = get_creator_history("cr_AbC-001", CUTOFF, data)
    lower = get_creator_history("cr_abc-001", CUTOFF, data)

    assert upper.records["target_views"].tolist() == [111]
    assert lower.records["target_views"].tolist() == [222]


def test_unknown_creator_keeps_official_mock_response_contract():
    from ml.predict import predict

    response = predict(
        {
            "schema_version": "1.0.0",
            "as_of_date": CUTOFF,
            "target_metric": "views",
            "items": [{"creator_id": "cr_unknown", "item_id": "item-unknown"}],
        },
        mode="mock",
    )

    assert response["is_mock"] is True
    assert response["predictions"][0]["creator_id"] == "cr_unknown"
    assert response["predictions"][0]["item_id"] == "item-unknown"
    assert response["predictions"][0]["sample_size_posts"] == 0


def test_different_valid_history_produces_different_model_feature_vectors(monkeypatch):
    import ml.predict as prediction_module

    captured: list[pd.DataFrame] = []

    class CaptureModel:
        def predict(self, features: pd.DataFrame) -> np.ndarray:
            captured.append(features.copy())
            return np.full(len(features), 2.0)

    bundle = {
        "models": {name: CaptureModel() for name in ("q10", "q50", "q90")},
        "availability": fixture_availability(),
        "metadata": {
            "calibration_q_hat_log1p": 0.1,
            "features": FEATURES,
            "model_name": "fixture",
            "model_version": "fixture",
            "nominal_coverage": 0.80,
        },
    }
    monkeypatch.setattr(prediction_module, "_load_real_bundle", lambda artifacts_dir: bundle)
    monkeypatch.setattr(
        prediction_module,
        "_load_history_table",
        lambda: history_frame(
            post("cr_001", "post-a", 100),
            post("cr_002", "post-b", 900),
        ),
    )

    prediction_module.predict(
        {
            "schema_version": "1.0.0",
            "as_of_date": CUTOFF,
            "items": [
                {"creator_id": "cr_001", "item_id": "item-a"},
                {"creator_id": "cr_002", "item_id": "item-b"},
            ],
        },
        mode="real",
    )

    assert not captured[0].iloc[0].equals(captured[0].iloc[1])


def test_missing_history_uses_missing_features_and_explicit_contract_placeholder(monkeypatch):
    import ml.predict as prediction_module

    captured: list[pd.DataFrame] = []

    class CaptureModel:
        def predict(self, features: pd.DataFrame) -> np.ndarray:
            captured.append(features.copy())
            return np.full(len(features), 2.0)

    monkeypatch.setattr(
        prediction_module,
        "_load_real_bundle",
        lambda artifacts_dir: {
            "models": {name: CaptureModel() for name in ("q10", "q50", "q90")},
            "availability": fixture_availability(),
            "metadata": {
                "calibration_q_hat_log1p": 0.1,
                "features": FEATURES,
                "model_name": "fixture",
                "model_version": "fixture",
                "nominal_coverage": 0.80,
            },
        },
    )
    monkeypatch.setattr(
        prediction_module,
        "_load_history_table",
        lambda: history_frame(post("cr_other", "other-post", 500)),
    )

    prediction = prediction_module.predict(
        {
            "schema_version": "1.0.0",
            "as_of_date": CUTOFF,
            "items": [{"creator_id": "cr_001", "item_id": "cold-start"}],
        },
        mode="real",
    )["predictions"][0]

    assert pd.isna(captured[0].iloc[0]["recent_mean_views"])
    assert pd.isna(captured[0].iloc[0]["recent_median_views"])
    assert captured[0].iloc[0]["history_count"] == 0
    assert prediction["baseline_recent_avg_views"] == 0
    assert prediction["sample_size_posts"] == 0
    assert prediction["lift_vs_baseline_pct"] is None
    assert "placeholder, not observed performance" in prediction["uncertainty_reason"]
