"""UTC cutoff parsing and model data-availability validation."""

from __future__ import annotations

import re
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import date, datetime, time, timezone
import math
from typing import Any


UTC = timezone.utc
FEATURE_SCHEMA_VERSION = "campaignos-ml-features-v1"
_DATE_ONLY = re.compile(r"\d{4}-\d{2}-\d{2}\Z")
_TEMPORAL_METADATA_FIELDS = (
    "training_data_start",
    "training_data_end",
    "training_outcome_cutoff",
    "validation_outcome_cutoff",
    "calibration_outcome_cutoff",
    "model_data_cutoff",
)


class TemporalValidationError(ValueError):
    """Raised when timestamp or chronological dataset invariants fail."""


class ModelMetadataCompatibilityError(TemporalValidationError):
    """Raised when existing model metadata cannot establish safe availability."""


class ModelUnavailableAtCutoffError(RuntimeError):
    """Raised when an artifact uses outcomes unavailable at a requested cutoff."""

    def __init__(self, request_cutoff: datetime, model_data_cutoff: datetime) -> None:
        self.request_cutoff = request_cutoff
        self.model_data_cutoff = model_data_cutoff
        super().__init__(
            "Model unavailable at requested cutoff "
            f"{format_utc_timestamp(request_cutoff)}; model data cutoff is "
            f"{format_utc_timestamp(model_data_cutoff)}."
        )


@dataclass(frozen=True)
class ModelDataAvailability:
    training_data_start: datetime
    training_data_end: datetime
    training_outcome_cutoff: datetime
    validation_outcome_cutoff: datetime
    calibration_outcome_cutoff: datetime
    model_data_cutoff: datetime
    artifact_created_at: datetime | None
    target_definition: str
    feature_schema_version: str | None
    dataset_fingerprint: str
    quantile_levels: tuple[float, ...] | None
    calibration_method: str | None
    synthetic_status: bool
    compatibility_issues: tuple[str, ...] = ()


def parse_iso8601_timestamp(
    value: object,
    *,
    field_name: str = "timestamp",
    allow_date_only: bool = False,
) -> datetime:
    """Parse an ISO timestamp with an explicit timezone and normalize it to UTC."""
    if isinstance(value, datetime):
        parsed = value
    elif isinstance(value, str):
        if _DATE_ONLY.fullmatch(value):
            if not allow_date_only:
                raise TemporalValidationError(
                    f"{field_name} must include a timezone-aware time"
                )
            try:
                as_date = date.fromisoformat(value)
            except ValueError as exc:
                raise TemporalValidationError(f"{field_name} is not a valid ISO date") from exc
            return datetime.combine(as_date, time.max, tzinfo=UTC)
        text = value[:-1] + "+00:00" if value.endswith("Z") else value
        try:
            parsed = datetime.fromisoformat(text)
        except ValueError as exc:
            raise TemporalValidationError(f"{field_name} is not valid ISO 8601") from exc
    else:
        raise TemporalValidationError(f"{field_name} must be an ISO 8601 string or datetime")

    if parsed.tzinfo is None or parsed.utcoffset() is None:
        raise TemporalValidationError(f"{field_name} must include an explicit timezone")
    return parsed.astimezone(UTC)


def validate_utc_timestamp(value: object, *, field_name: str = "timestamp") -> datetime:
    """Validate a timezone-aware timestamp and return its UTC representation."""
    return parse_iso8601_timestamp(value, field_name=field_name)


def parse_as_of_date(value: object) -> datetime:
    """Interpret contract YYYY-MM-DD dates as the end of that UTC calendar day."""
    if not isinstance(value, str) or not _DATE_ONLY.fullmatch(value):
        raise TemporalValidationError("as_of_date must be a YYYY-MM-DD date")
    return parse_iso8601_timestamp(
        value,
        field_name="as_of_date",
        allow_date_only=True,
    )


def parse_cutoff(value: object, *, field_name: str = "cutoff") -> datetime:
    """Parse a date-only UTC end-of-day cutoff or an offset-aware timestamp."""
    if isinstance(value, date) and not isinstance(value, datetime):
        return datetime.combine(value, time.max, tzinfo=UTC)
    return parse_iso8601_timestamp(
        value,
        field_name=field_name,
        allow_date_only=True,
    )


def format_utc_timestamp(value: datetime) -> str:
    return value.astimezone(UTC).isoformat(timespec="microseconds").replace("+00:00", "Z")


def validate_historical_feature_cutoff(
    published_at: object,
    target_observed_at: object,
    prediction_cutoff: object,
    *,
    outcome_valid: bool = True,
    target_compatible: bool = True,
    post_id: object = None,
    current_target_post_id: object = None,
) -> bool:
    """Return whether a historical observation is safe for a prediction feature."""
    published = validate_utc_timestamp(published_at, field_name="published_at")
    observed = validate_utc_timestamp(
        target_observed_at,
        field_name="target_observed_at",
    )
    cutoff = parse_cutoff(prediction_cutoff, field_name="prediction_cutoff")
    if not outcome_valid or not target_compatible:
        return False
    if post_id is not None and post_id == current_target_post_id:
        return False
    return published < cutoff and published < observed and observed <= cutoff


def _dataframe_timestamp_values(frame: Any, field: str, split_name: str) -> list[datetime]:
    if field not in frame.columns or frame.empty:
        raise TemporalValidationError(
            f"{split_name} split must contain non-empty {field} values"
        )
    return [
        validate_utc_timestamp(value, field_name=f"{split_name}.{field}")
        for value in frame[field].tolist()
    ]


def validate_chronological_split_boundaries(
    splits: Mapping[str, Any],
    *,
    split_order: tuple[str, ...] = ("train", "validation", "calibration", "test"),
) -> None:
    """Require each prior split's latest outcome to precede the next split's predictions."""
    available = [(name, splits[name]) for name in split_order if name in splits]
    if not available:
        raise TemporalValidationError("No chronological splits were provided")

    ranges: list[tuple[str, datetime, datetime]] = []
    for split_name, frame in available:
        prediction_field = "prediction_at" if "prediction_at" in frame.columns else "published_at"
        prediction_times = _dataframe_timestamp_values(frame, prediction_field, split_name)
        outcome_times = _dataframe_timestamp_values(frame, "target_observed_at", split_name)
        ranges.append((split_name, min(prediction_times), max(outcome_times)))

    for previous, current in zip(ranges, ranges[1:]):
        previous_name, _previous_start, previous_outcome_end = previous
        current_name, current_prediction_start, _current_outcome_end = current
        if previous_outcome_end >= current_prediction_start:
            raise TemporalValidationError(
                f"Chronological split overlap: {previous_name} outcomes reach "
                f"{format_utc_timestamp(previous_outcome_end)} at or after "
                f"{current_name} predictions begin "
                f"{format_utc_timestamp(current_prediction_start)}"
            )


def _frame_cutoff(frame: Any, field: str, name: str, *, minimum: bool = False) -> datetime:
    values = _dataframe_timestamp_values(frame, field, name)
    return min(values) if minimum else max(values)


def build_temporal_metadata(
    training_data: Any,
    validation_data: Any,
    calibration_data: Any,
    *,
    model_version: str,
    artifact_created_at: object,
    target_definition: str,
    dataset_fingerprint: str,
    quantile_levels: tuple[float, ...],
    calibration_method: str,
    synthetic_status: bool,
    feature_schema_version: str = FEATURE_SCHEMA_VERSION,
) -> dict[str, object]:
    """Build future model temporal metadata from train/validation/calibration only."""
    if not model_version or not target_definition or not dataset_fingerprint:
        raise TemporalValidationError("Model version, target definition, and fingerprint are required")
    if not isinstance(synthetic_status, bool):
        raise TemporalValidationError("synthetic_status must be a boolean")

    training_data_start = _frame_cutoff(
        training_data, "published_at", "train", minimum=True
    )
    training_outcome_cutoff = _frame_cutoff(
        training_data, "target_observed_at", "train"
    )
    validation_outcome_cutoff = _frame_cutoff(
        validation_data, "target_observed_at", "validation"
    )
    calibration_outcome_cutoff = _frame_cutoff(
        calibration_data, "target_observed_at", "calibration"
    )
    model_data_cutoff = calculate_model_data_cutoff(
        training_outcome_cutoff,
        validation_outcome_cutoff,
        calibration_outcome_cutoff,
    )
    created_at = validate_utc_timestamp(
        artifact_created_at,
        field_name="artifact_created_at",
    )
    return {
        "model_version": model_version,
        "training_data_start": format_utc_timestamp(training_data_start),
        "training_data_end": format_utc_timestamp(training_outcome_cutoff),
        "training_outcome_cutoff": format_utc_timestamp(training_outcome_cutoff),
        "validation_outcome_cutoff": format_utc_timestamp(validation_outcome_cutoff),
        "calibration_outcome_cutoff": format_utc_timestamp(calibration_outcome_cutoff),
        "model_data_cutoff": format_utc_timestamp(model_data_cutoff),
        "artifact_created_at": format_utc_timestamp(created_at),
        "target_definition": target_definition,
        "feature_schema_version": feature_schema_version,
        "dataset_fingerprint": dataset_fingerprint,
        "quantile_levels": list(quantile_levels),
        "calibration_method": calibration_method,
        "synthetic_status": synthetic_status,
    }


def calculate_model_data_cutoff(
    training_outcome_cutoff: object,
    validation_outcome_cutoff: object,
    calibration_outcome_cutoff: object,
) -> datetime:
    """Return the latest outcome that influenced fitting, selection, or calibration."""
    return max(
        validate_utc_timestamp(training_outcome_cutoff, field_name="training_outcome_cutoff"),
        validate_utc_timestamp(validation_outcome_cutoff, field_name="validation_outcome_cutoff"),
        validate_utc_timestamp(calibration_outcome_cutoff, field_name="calibration_outcome_cutoff"),
    )


def load_model_data_availability(
    metadata: Mapping[str, Any],
    manifest: Mapping[str, Any],
) -> ModelDataAvailability:
    """Load verified availability; derive legacy cutoffs only from matching split metadata."""
    if not isinstance(metadata, Mapping) or not isinstance(manifest, Mapping):
        raise ModelMetadataCompatibilityError("Model metadata and dataset manifest are required")
    source_manifest = metadata.get("source_manifest")
    if not isinstance(source_manifest, Mapping):
        raise ModelMetadataCompatibilityError("Model metadata has no source_manifest")
    for field in (
        "schema_version",
        "dataset_fingerprint",
        "target_definition",
        "synthetic",
        "reviewed",
    ):
        if field not in manifest or source_manifest.get(field) != manifest.get(field):
            raise ModelMetadataCompatibilityError(
                f"Model source_manifest does not match the dataset manifest ({field})"
            )
    if manifest.get("reviewed") is not True:
        raise ModelMetadataCompatibilityError("Dataset manifest is not marked reviewed")
    if not isinstance(metadata.get("model_version"), str) or not metadata.get("model_version"):
        raise ModelMetadataCompatibilityError("Model version cannot be established from metadata")
    for field in ("synthetic", "synthetic_status"):
        if field in metadata and metadata[field] != manifest.get("synthetic"):
            raise ModelMetadataCompatibilityError(
                f"Model metadata {field} differs from the dataset manifest"
            )

    ranges = metadata.get("split_date_ranges")
    if not isinstance(ranges, Mapping):
        raise ModelMetadataCompatibilityError(
            "Cannot establish model_data_cutoff: split_date_ranges are missing"
        )

    def range_value(split_name: str, field: str) -> datetime:
        split_range = ranges.get(split_name)
        if not isinstance(split_range, Mapping) or field not in split_range:
            raise ModelMetadataCompatibilityError(
                f"Cannot establish model_data_cutoff: {split_name}.{field} is missing"
            )
        return validate_utc_timestamp(
            split_range[field],
            field_name=f"split_date_ranges.{split_name}.{field}",
        )

    derived = {
        "training_data_start": range_value("train", "prediction_at_min"),
        "training_data_end": range_value("train", "target_observed_at_max"),
        "training_outcome_cutoff": range_value("train", "target_observed_at_max"),
        "validation_outcome_cutoff": range_value("validation", "target_observed_at_max"),
        "calibration_outcome_cutoff": range_value("calibration", "target_observed_at_max"),
    }
    calculated_cutoff = calculate_model_data_cutoff(
        derived["training_outcome_cutoff"],
        derived["validation_outcome_cutoff"],
        derived["calibration_outcome_cutoff"],
    )

    temporal_values: dict[str, datetime] = {}
    for field, derived_value in derived.items():
        value = metadata.get(field)
        parsed = (
            validate_utc_timestamp(value, field_name=field)
            if value is not None
            else derived_value
        )
        if parsed != derived_value:
            raise ModelMetadataCompatibilityError(
                f"Model metadata {field} disagrees with verified split_date_ranges"
            )
        temporal_values[field] = parsed

    explicit_model_cutoff = metadata.get("model_data_cutoff")
    model_data_cutoff = (
        validate_utc_timestamp(explicit_model_cutoff, field_name="model_data_cutoff")
        if explicit_model_cutoff is not None
        else calculated_cutoff
    )
    if model_data_cutoff != calculated_cutoff:
        raise ModelMetadataCompatibilityError(
            "Model metadata model_data_cutoff disagrees with train/validation/calibration outcomes"
        )
    if temporal_values["training_data_start"] > temporal_values["training_data_end"]:
        raise ModelMetadataCompatibilityError("Training data start is after its outcome cutoff")

    target_definition = metadata.get("target_definition") or manifest.get("target_definition")
    if target_definition != manifest.get("target_definition"):
        raise ModelMetadataCompatibilityError("Model target_definition differs from the manifest")
    dataset_fingerprint = metadata.get("dataset_fingerprint") or manifest.get("dataset_fingerprint")
    if dataset_fingerprint != manifest.get("dataset_fingerprint"):
        raise ModelMetadataCompatibilityError("Model dataset_fingerprint differs from the manifest")

    compatibility_issues: list[str] = []
    if "target_definition" not in metadata:
        compatibility_issues.append("target_definition derived from the verified dataset manifest")
    if "dataset_fingerprint" not in metadata:
        compatibility_issues.append("dataset_fingerprint derived from the verified source_manifest")
    if "synthetic_status" not in metadata:
        compatibility_issues.append("synthetic_status derived from the verified synthetic flag")
    missing_temporal_fields = [
        field for field in _TEMPORAL_METADATA_FIELDS if field not in metadata
    ]
    if missing_temporal_fields:
        compatibility_issues.append(
            "Legacy temporal fields derived from verified split_date_ranges: "
            + ", ".join(missing_temporal_fields)
        )
    artifact_created_at = None
    if metadata.get("artifact_created_at") is not None:
        artifact_created_at = validate_utc_timestamp(
            metadata["artifact_created_at"],
            field_name="artifact_created_at",
        )
    else:
        compatibility_issues.append(
            "artifact_created_at is absent; trained_at is not treated as artifact creation time"
        )

    feature_schema_version = metadata.get("feature_schema_version")
    if not isinstance(feature_schema_version, str) or not feature_schema_version:
        feature_schema_version = None
        compatibility_issues.append("feature_schema_version is absent from legacy metadata")
    quantile_values = metadata.get("quantile_levels")
    try:
        quantile_levels = (
            tuple(float(value) for value in quantile_values)
            if isinstance(quantile_values, list)
            else None
        )
    except (TypeError, ValueError, OverflowError) as exc:
        raise ModelMetadataCompatibilityError("quantile_levels are malformed") from exc
    if quantile_levels is not None and (
        not all(math.isfinite(value) and 0.0 < value < 1.0 for value in quantile_levels)
        or tuple(sorted(set(quantile_levels))) != quantile_levels
    ):
        raise ModelMetadataCompatibilityError("quantile_levels must be unique and increasing in (0, 1)")
    if quantile_levels is None:
        compatibility_issues.append("quantile_levels are absent from legacy metadata")
    calibration_method = metadata.get("calibration_method")
    if not isinstance(calibration_method, str) or not calibration_method:
        calibration_method = None
        compatibility_issues.append("calibration_method is absent from legacy metadata")
    synthetic_status = metadata.get(
        "synthetic_status",
        metadata.get("synthetic", manifest.get("synthetic")),
    )
    if not isinstance(synthetic_status, bool):
        raise ModelMetadataCompatibilityError("synthetic_status cannot be established")

    return ModelDataAvailability(
        training_data_start=temporal_values["training_data_start"],
        training_data_end=temporal_values["training_data_end"],
        training_outcome_cutoff=temporal_values["training_outcome_cutoff"],
        validation_outcome_cutoff=temporal_values["validation_outcome_cutoff"],
        calibration_outcome_cutoff=temporal_values["calibration_outcome_cutoff"],
        model_data_cutoff=model_data_cutoff,
        artifact_created_at=artifact_created_at,
        target_definition=str(target_definition),
        feature_schema_version=feature_schema_version,
        dataset_fingerprint=str(dataset_fingerprint),
        quantile_levels=quantile_levels,
        calibration_method=calibration_method,
        synthetic_status=synthetic_status,
        compatibility_issues=tuple(compatibility_issues),
    )


def validate_model_eligibility_for_inference(
    request_cutoff: object,
    availability: ModelDataAvailability,
) -> datetime:
    """Reject model artifacts whose training or calibration outcomes postdate a request."""
    parsed_cutoff = parse_cutoff(request_cutoff, field_name="request_cutoff")
    if parsed_cutoff < availability.model_data_cutoff:
        raise ModelUnavailableAtCutoffError(
            parsed_cutoff,
            availability.model_data_cutoff,
        )
    return parsed_cutoff
