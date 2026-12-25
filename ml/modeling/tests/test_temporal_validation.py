from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

from ml.modeling.creator_identity import get_creator_history
from ml.modeling.temporal_validation import (
    ModelDataAvailability,
    ModelMetadataCompatibilityError,
    ModelUnavailableAtCutoffError,
    TemporalValidationError,
    build_temporal_metadata,
    calculate_model_data_cutoff,
    load_model_data_availability,
    parse_as_of_date,
    parse_iso8601_timestamp,
    validate_chronological_split_boundaries,
    validate_historical_feature_cutoff,
    validate_model_eligibility_for_inference,
    validate_utc_timestamp,
)


ROOT = Path(__file__).resolve().parents[3]
MODEL_METADATA_PATH = ROOT / "artifacts" / "ml" / "model_metadata.json"
MANIFEST_PATH = ROOT / "data" / "processed" / "split_manifest.json"


def fixture_availability(
    cutoff: datetime = datetime(2018, 4, 22, 23, 59, 59, tzinfo=timezone.utc),
) -> ModelDataAvailability:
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


def frame(prediction_at: str, observed_at: str) -> pd.DataFrame:
    return pd.DataFrame(
        {
            "prediction_at": [prediction_at],
            "published_at": [prediction_at],
            "target_observed_at": [observed_at],
        }
    )


def test_prediction_before_model_cutoff_is_rejected():
    with pytest.raises(ModelUnavailableAtCutoffError):
        validate_model_eligibility_for_inference("2018-04-21", fixture_availability())


def test_prediction_after_model_cutoff_is_accepted():
    cutoff = validate_model_eligibility_for_inference(
        "2018-04-23",
        fixture_availability(),
    )

    assert cutoff == datetime(2018, 4, 23, 23, 59, 59, 999999, tzinfo=timezone.utc)


def test_exact_cutoff_boundary_and_date_only_semantics():
    availability = fixture_availability()

    assert validate_model_eligibility_for_inference(
        "2018-04-22T23:59:59Z",
        availability,
    ) == availability.model_data_cutoff
    assert parse_as_of_date("2018-04-22") == datetime(
        2018, 4, 22, 23, 59, 59, 999999, tzinfo=timezone.utc
    )
    assert validate_model_eligibility_for_inference("2018-04-22", availability) >= (
        availability.model_data_cutoff
    )


def test_invalid_naive_and_malformed_timestamps_are_rejected():
    with pytest.raises(TemporalValidationError, match="explicit timezone"):
        validate_utc_timestamp("2018-04-22T23:59:59")
    with pytest.raises(TemporalValidationError, match="valid ISO 8601"):
        validate_utc_timestamp("not-a-timestamp")
    with pytest.raises(TemporalValidationError, match="YYYY-MM-DD"):
        parse_as_of_date("2018-04-22T00:00:00Z")


def test_utc_timestamp_offsets_are_normalized():
    parsed = validate_utc_timestamp("2018-04-23T05:30:00+05:30")

    assert parsed == datetime(2018, 4, 23, 0, 0, tzinfo=timezone.utc)
    assert parsed.utcoffset().total_seconds() == 0


def test_equivalent_offsets_produce_identical_instants():
    first = parse_iso8601_timestamp("2018-04-23T00:00:00Z")
    second = parse_iso8601_timestamp("2018-04-23T05:30:00+05:30")

    assert first == second


def test_date_only_request_uses_end_of_day_utc_not_local_time():
    actual = parse_as_of_date("2018-04-22")

    assert actual.tzinfo is timezone.utc
    assert actual.hour == 23
    assert actual.minute == 59
    assert actual.second == 59
    assert actual.microsecond == 999999


def test_published_post_with_later_observation_is_not_eligible_yet():
    assert not validate_historical_feature_cutoff(
        "2018-04-20T00:00:00Z",
        "2018-04-24T00:00:00Z",
        "2018-04-22",
        outcome_valid=True,
        target_compatible=True,
    )


def test_missing_model_metadata_is_an_explicit_compatibility_error():
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))

    with pytest.raises(ModelMetadataCompatibilityError, match="source_manifest"):
        load_model_data_availability({}, manifest)


def test_invalid_chronological_split_boundaries_are_rejected():
    splits = {
        "train": frame("2018-01-01T00:00:00Z", "2018-01-04T00:00:00Z"),
        "validation": frame("2018-01-04T00:00:00Z", "2018-01-05T00:00:00Z"),
    }

    with pytest.raises(TemporalValidationError, match="overlap"):
        validate_chronological_split_boundaries(splits)


def test_calibration_outcome_is_included_in_model_data_cutoff():
    cutoff = calculate_model_data_cutoff(
        "2018-02-07T23:59:59Z",
        "2018-03-15T23:59:59Z",
        "2018-04-22T23:59:59Z",
    )

    assert cutoff == datetime(2018, 4, 22, 23, 59, 59, tzinfo=timezone.utc)


def test_future_observation_cannot_change_cutoff_safe_history():
    base = {
        "creator_id": "cr_001",
        "post_id": "post-1",
        "published_at": "2018-04-20T00:00:00Z",
        "target_observed_at": "2018-04-21T00:00:00Z",
        "target_views": 100,
        "topic": "education",
        "format": "video",
    }
    future = dict(base, target_observed_at="2018-04-24T00:00:00Z", target_views=999999)
    first = get_creator_history(
        "cr_001",
        "2018-04-22",
        pd.DataFrame([base]),
        creator_catalog=["cr_001"],
    )
    second = get_creator_history(
        "cr_001",
        "2018-04-22",
        pd.DataFrame([base, future]),
        creator_catalog=["cr_001"],
    )

    pd.testing.assert_frame_equal(first.records, second.records)


def test_future_trained_model_is_rejected_for_historical_backtest_cutoff():
    metadata = json.loads(MODEL_METADATA_PATH.read_text(encoding="utf-8"))
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    availability = load_model_data_availability(metadata, manifest)

    with pytest.raises(ModelUnavailableAtCutoffError):
        validate_model_eligibility_for_inference("2015-01-01", availability)


def test_real_prediction_never_silently_falls_back_to_mock(monkeypatch):
    import ml.predict as prediction_module

    monkeypatch.setattr(
        prediction_module,
        "_load_real_bundle",
        lambda artifacts_dir: {
            "models": {},
            "metadata": {},
            "availability": fixture_availability(),
        },
    )
    monkeypatch.setattr(
        prediction_module,
        "predict_mock",
        lambda request: pytest.fail("real prediction must not call the mock predictor"),
    )
    monkeypatch.setattr(
        prediction_module,
        "_load_history_table",
        lambda: pytest.fail("cutoff rejection must happen before history lookup"),
    )

    with pytest.raises(ModelUnavailableAtCutoffError):
        prediction_module.predict(
            {
                "schema_version": "1.0.0",
                "as_of_date": "2015-01-01",
                "items": [{"creator_id": "cr_001", "item_id": "historical-item"}],
            },
            mode="real",
        )


def test_training_metadata_uses_train_validation_and_calibration_only():
    def outcome_frame(published: str, observed: str) -> pd.DataFrame:
        return pd.DataFrame(
            {
                "published_at": [pd.Timestamp(published)],
                "target_observed_at": [pd.Timestamp(observed)],
            }
        )

    metadata = build_temporal_metadata(
        outcome_frame("2018-01-01T00:00:00Z", "2018-01-05T00:00:00Z"),
        outcome_frame("2018-02-01T00:00:00Z", "2018-02-05T00:00:00Z"),
        outcome_frame("2018-03-01T00:00:00Z", "2018-03-05T00:00:00Z"),
        model_version="test",
        artifact_created_at="2026-01-01T00:00:00Z",
        target_definition="test target",
        dataset_fingerprint="test-fingerprint",
        quantile_levels=(0.1, 0.5, 0.9),
        calibration_method="test-calibration",
        synthetic_status=True,
    )

    assert metadata["training_outcome_cutoff"] == "2018-01-05T00:00:00.000000Z"
    assert metadata["validation_outcome_cutoff"] == "2018-02-05T00:00:00.000000Z"
    assert metadata["calibration_outcome_cutoff"] == "2018-03-05T00:00:00.000000Z"
    assert metadata["model_data_cutoff"] == metadata["calibration_outcome_cutoff"]
    assert metadata["artifact_created_at"] == "2026-01-01T00:00:00.000000Z"
    assert metadata["synthetic_status"] is True


def test_historical_posts_order_by_publication_and_exclude_current_target():
    data = pd.DataFrame(
        [
            {
                "creator_id": "cr_001",
                "post_id": "post-b",
                "published_at": "2018-04-18T00:00:00Z",
                "target_observed_at": "2018-04-19T00:00:00Z",
                "target_views": 200,
                "topic": "education",
                "format": "video",
            },
            {
                "creator_id": "cr_001",
                "post_id": "post-a",
                "published_at": "2018-04-19T00:00:00Z",
                "target_observed_at": "2018-04-20T00:00:00Z",
                "target_views": 300,
                "topic": "education",
                "format": "video",
            },
            {
                "creator_id": "cr_001",
                "post_id": "current",
                "published_at": "2018-04-20T00:00:00Z",
                "target_observed_at": "2018-04-21T00:00:00Z",
                "target_views": 999,
                "topic": "education",
                "format": "video",
            },
        ]
    )

    lookup = get_creator_history(
        "cr_001",
        "2018-04-22",
        data,
        creator_catalog=["cr_001"],
        current_target_post_id="current",
    )

    assert lookup.records["target_views"].tolist() == [300, 200]


def test_training_and_inference_share_historical_eligibility_rules():
    from ml.features import build_asof_features

    data = pd.DataFrame(
        [
            {
                "creator_id": "cr_001",
                "post_id": "prior",
                "prediction_at": pd.Timestamp("2018-04-20T00:00:00Z"),
                "published_at": pd.Timestamp("2018-04-20T00:00:00Z"),
                "target_observed_at": pd.Timestamp("2018-04-21T00:00:00Z"),
                "target_views": 100,
                "topic": "education",
                "format": "video",
            },
            {
                "creator_id": "cr_001",
                "post_id": "target",
                "prediction_at": pd.Timestamp("2018-04-22T00:00:00Z"),
                "published_at": pd.Timestamp("2018-04-22T00:00:00Z"),
                "target_observed_at": pd.Timestamp("2018-04-24T00:00:00Z"),
                "target_views": 999,
                "topic": "education",
                "format": "video",
            },
        ]
    )
    training_features = build_asof_features(data)
    inference_history = get_creator_history(
        "cr_001",
        "2018-04-22T00:00:00Z",
        data,
        creator_catalog=["cr_001"],
        current_target_post_id="target",
    )

    assert training_features.loc[1, "history_count"] == inference_history.eligible_record_count == 1
