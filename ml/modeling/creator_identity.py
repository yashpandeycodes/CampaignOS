"""Exact creator identity validation and cutoff-safe history lookup."""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import date, datetime
from enum import Enum
from typing import Iterable, Mapping, Sequence

import numpy as np
import pandas as pd

from ml.modeling.temporal_validation import (
    TemporalValidationError,
    parse_cutoff,
    validate_historical_feature_cutoff,
    validate_utc_timestamp,
)


_STABLE_ID = re.compile(r"cr_[A-Za-z0-9][A-Za-z0-9_.-]{0,122}\Z")
_OPAQUE_ID = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}\Z")


class CreatorIdentityError(ValueError):
    """Raised when creator identity evidence is malformed or unauthorized."""


class CreatorHistoryDataError(ValueError):
    """Raised when the supplied historical table has an invalid structure."""


class HistoryStatus(str, Enum):
    ELIGIBLE_HISTORY = "eligible_history"
    KNOWN_NO_ELIGIBLE_HISTORY = "known_no_eligible_history"
    UNKNOWN_CREATOR = "unknown_creator"
    INVALID_CREATOR_ID = "invalid_creator_id"
    MISSING_DATASET = "missing_dataset"


@dataclass(frozen=True)
class AuthorizedCreatorMapping:
    """Explicit forward-only links backed by an auditable evidence reference.

    A data steward must set ``record_linkage_verified`` only after reviewing
    genuine corresponding records. The reference must identify that review.
    """

    pairs: tuple[tuple[str, str], ...]
    evidence_reference: str
    record_linkage_verified: bool = False
    reviewer_role: str | None = None


@dataclass(frozen=True)
class CreatorHistoryLookup:
    status: HistoryStatus
    records: pd.DataFrame

    @property
    def eligible_record_count(self) -> int:
        return len(self.records)


@dataclass(frozen=True)
class CreatorCatalogCompatibility:
    backend_creator_count: int
    history_creator_count: int
    matching_creator_count: int
    unmatched_creator_count: int
    unmatched_history_creator_count: int
    unsupported_backend_identifier_count: int
    unsupported_history_identifier_count: int
    identity_match_rate: float | None


def validate_creator_identifier(creator_id: object) -> str:
    """Validate an ID without trimming, case-folding, or otherwise changing it."""
    if not isinstance(creator_id, str) or not creator_id or creator_id != creator_id.strip():
        raise CreatorIdentityError("creator_id must be a non-empty, whitespace-free string")
    if len(creator_id) > 128 or not (
        _STABLE_ID.fullmatch(creator_id) or _OPAQUE_ID.fullmatch(creator_id)
    ):
        raise CreatorIdentityError("creator_id uses an unsupported identifier format")
    return creator_id


def is_stable_anonymized_identifier(creator_id: object) -> bool:
    return isinstance(creator_id, str) and _STABLE_ID.fullmatch(creator_id) is not None


def _catalog_values(catalog: object) -> list[object]:
    if isinstance(catalog, pd.DataFrame):
        if "creator_id" not in catalog.columns:
            return []
        return catalog["creator_id"].tolist()
    if isinstance(catalog, Mapping):
        return [catalog.get("creator_id")]
    if isinstance(catalog, Sequence) and not isinstance(catalog, (str, bytes)):
        return [
            row.get("creator_id") if isinstance(row, Mapping) else row
            for row in catalog
        ]
    if isinstance(catalog, Iterable) and not isinstance(catalog, (str, bytes)):
        return [
            row.get("creator_id") if isinstance(row, Mapping) else row
            for row in catalog
        ]
    return []


def _valid_catalog_ids(catalog: object) -> tuple[set[str], int]:
    identifiers: set[str] = set()
    unsupported_values: set[tuple[str, str]] = set()
    for candidate in _catalog_values(catalog):
        try:
            identifier = validate_creator_identifier(candidate)
        except CreatorIdentityError:
            unsupported_values.add((type(candidate).__qualname__, repr(candidate)))
            continue
        identifiers.add(identifier)
        if not is_stable_anonymized_identifier(identifier):
            unsupported_values.add(("identifier", identifier))
    return identifiers, len(unsupported_values)


def _history_ids(historical_data: pd.DataFrame | None) -> tuple[set[str], int]:
    if historical_data is None or "creator_id" not in historical_data.columns:
        return set(), 0
    values = {
        candidate
        for candidate in historical_data["creator_id"].tolist()
        if isinstance(candidate, str) and candidate
    }
    unsupported = sum(not is_stable_anonymized_identifier(value) for value in values)
    return values, unsupported


def _validated_mapping(
    authorized_mapping: AuthorizedCreatorMapping | None,
    backend_ids: set[str],
    history_ids: set[str],
) -> dict[str, str]:
    if authorized_mapping is None:
        return {}
    if not isinstance(authorized_mapping, AuthorizedCreatorMapping):
        raise CreatorIdentityError("creator mappings require an AuthorizedCreatorMapping")
    if not isinstance(authorized_mapping.evidence_reference, str) or not (
        authorized_mapping.evidence_reference.strip()
    ):
        raise CreatorIdentityError("authorized mapping requires an evidence reference")
    if authorized_mapping.record_linkage_verified is not True:
        raise CreatorIdentityError("authorized mapping requires verified record-level linkage")
    if not isinstance(authorized_mapping.reviewer_role, str) or not (
        authorized_mapping.reviewer_role.strip()
    ):
        raise CreatorIdentityError("authorized mapping requires a reviewer role")

    result: dict[str, str] = {}
    mapped_history_ids: set[str] = set()
    for pair in authorized_mapping.pairs:
        if not isinstance(pair, tuple) or len(pair) != 2:
            raise CreatorIdentityError("authorized mapping pairs must be (backend_id, history_id)")
        backend_id = validate_creator_identifier(pair[0])
        history_id = pair[1]
        if not isinstance(history_id, str) or not history_id:
            raise CreatorIdentityError("authorized mapping history endpoint is invalid")
        if backend_id not in backend_ids or history_id not in history_ids:
            raise CreatorIdentityError("authorized mapping endpoints must exist in their catalogs")
        if (
            backend_id == history_id
            or backend_id in history_ids
            or history_id in backend_ids
            or backend_id in result
            or history_id in mapped_history_ids
        ):
            raise CreatorIdentityError("authorized mappings must be distinct and one-to-one")
        result[backend_id] = history_id
        mapped_history_ids.add(history_id)
    return result


def check_creator_catalog_compatibility(
    backend_catalog: object,
    historical_data: pd.DataFrame | None,
    *,
    authorized_mapping: AuthorizedCreatorMapping | None = None,
) -> CreatorCatalogCompatibility:
    """Compare catalogs without returning or logging any creator identifiers."""
    backend_ids, unsupported_backend = _valid_catalog_ids(backend_catalog)
    history_ids, unsupported_history = _history_ids(historical_data)
    mapping = _validated_mapping(authorized_mapping, backend_ids, history_ids)
    exact_matches = backend_ids & history_ids
    mapped_matches = {
        backend_id: history_id
        for backend_id, history_id in mapping.items()
        if backend_id not in exact_matches and history_id not in exact_matches
    }
    matched_backend_ids = exact_matches | set(mapped_matches)
    matched_history_ids = exact_matches | set(mapped_matches.values())

    catalog_rows = _catalog_values(backend_catalog)
    invalid_backend_values = {
        (type(row).__qualname__, repr(row))
        for row in catalog_rows
        if not isinstance(row, str) or row not in backend_ids
    }
    invalid_backend_rows = len(invalid_backend_values)
    backend_count = len(backend_ids) + invalid_backend_rows
    matching_count = len(matched_backend_ids)
    return CreatorCatalogCompatibility(
        backend_creator_count=backend_count,
        history_creator_count=len(history_ids),
        matching_creator_count=matching_count,
        unmatched_creator_count=max(0, backend_count - matching_count),
        unmatched_history_creator_count=len(history_ids - matched_history_ids),
        unsupported_backend_identifier_count=unsupported_backend,
        unsupported_history_identifier_count=unsupported_history,
        identity_match_rate=(
            matching_count / backend_count if backend_count else None
        ),
    )


def detect_unmatched_identifiers(
    backend_catalog: object,
    historical_data: pd.DataFrame | None,
    *,
    authorized_mapping: AuthorizedCreatorMapping | None = None,
) -> CreatorCatalogCompatibility:
    """Return count-only unmatched-identity diagnostics."""
    return check_creator_catalog_compatibility(
        backend_catalog,
        historical_data,
        authorized_mapping=authorized_mapping,
    )


def _parse_cutoff(value: object) -> pd.Timestamp:
    try:
        return pd.Timestamp(parse_cutoff(value, field_name="as_of_date"))
    except TemporalValidationError as exc:
        raise ValueError(str(exc)) from exc


def _parse_history_timestamp(value: object) -> pd.Timestamp | None:
    try:
        return pd.Timestamp(validate_utc_timestamp(value, field_name="history timestamp"))
    except TemporalValidationError:
        return None


def _empty_records() -> pd.DataFrame:
    return pd.DataFrame(
        columns=["published_at", "target_observed_at", "target_views", "topic", "format"]
    )


def _eligible_rows(
    source_rows: Iterable[Mapping[str, object]],
    cutoff: pd.Timestamp,
    *,
    current_target_post_id: str | None = None,
) -> pd.DataFrame:
    valid_rows: list[dict[str, object]] = []
    for row in source_rows:
        try:
            creator_id = row["creator_id"]
            post_id = row["post_id"]
            if not isinstance(creator_id, str) or not creator_id:
                continue
            if not isinstance(post_id, str) or not post_id or post_id != post_id.strip():
                continue
            published = _parse_history_timestamp(row["published_at"])
            observed = _parse_history_timestamp(row["target_observed_at"])
            if published is None or observed is None:
                continue
            if observed <= published:
                continue
            if "target_metric" in row and row["target_metric"] != "views":
                continue
            views = row["target_views"]
            if isinstance(views, (bool, np.bool_)) or not isinstance(
                views, (int, float, np.number)
            ):
                continue
            views = float(views)
            if not np.isfinite(views) or views < 0:
                continue
            if post_id == current_target_post_id:
                continue
        except (KeyError, TypeError, ValueError, OverflowError):
            continue
        valid_rows.append(
            {
                "creator_id": creator_id,
                "post_id": post_id,
                "published_at": published,
                "target_observed_at": observed,
                "target_views": views,
                "topic": row.get("topic"),
                "format": row.get("format"),
            }
        )

    if not valid_rows:
        return pd.DataFrame(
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

    eligible = pd.DataFrame(valid_rows)
    duplicate_versions = eligible.duplicated(
        ["creator_id", "post_id", "target_observed_at"], keep=False
    )
    if duplicate_versions.any():
        conflicts = eligible.loc[duplicate_versions].groupby(
            ["creator_id", "post_id", "target_observed_at"], dropna=False
        )
        if any(
            group[["published_at", "target_views", "topic", "format"]]
            .drop_duplicates()
            .shape[0]
            > 1
            for _, group in conflicts
        ):
            raise CreatorHistoryDataError(
                "duplicate post observations conflict at the same timestamp"
            )

    selected_snapshots = (
        eligible.sort_values(
            ["target_observed_at", "creator_id", "post_id"],
            ascending=[True, True, True],
            kind="mergesort",
        )
        .drop_duplicates(["creator_id", "post_id"], keep="first")
    )
    cutoff_safe = []
    for row in selected_snapshots.to_dict(orient="records"):
        if validate_historical_feature_cutoff(
            row["published_at"],
            row["target_observed_at"],
            cutoff,
            outcome_valid=True,
            target_compatible=True,
            post_id=row["post_id"],
            current_target_post_id=current_target_post_id,
        ):
            cutoff_safe.append(row)
    if not cutoff_safe:
        return selected_snapshots.iloc[0:0].reset_index(drop=True)

    return pd.DataFrame(cutoff_safe).sort_values(
        ["published_at", "post_id"],
        ascending=[False, True],
        kind="mergesort",
    ).reset_index(drop=True)


def count_eligible_historical_records(
    historical_data: pd.DataFrame | None,
    as_of_date: date | datetime | str,
) -> int | None:
    """Count eligible unique posts without returning or logging creator identifiers."""
    if historical_data is None:
        return None
    if not isinstance(historical_data, pd.DataFrame):
        raise CreatorHistoryDataError("historical_data must be a pandas DataFrame or None")
    required = {
        "creator_id",
        "post_id",
        "published_at",
        "target_observed_at",
        "target_views",
    }
    if required - set(historical_data.columns):
        raise CreatorHistoryDataError("historical_data is missing required columns")
    eligible = _eligible_rows(
        historical_data.to_dict(orient="records"),
        _parse_cutoff(as_of_date),
    )
    return len(eligible)


def get_creator_history(
    creator_id: str,
    as_of_date: date | datetime | str,
    historical_data: pd.DataFrame | None,
    *,
    creator_catalog: object = None,
    authorized_mapping: AuthorizedCreatorMapping | None = None,
    current_target_post_id: str | None = None,
) -> CreatorHistoryLookup:
    """Return exact-identity, target-compatible, cutoff-safe unique post history.

    A date-only cutoff includes that UTC date through its final nanosecond.
    When an authoritative creator catalog is supplied, non-members are unknown;
    otherwise presence in the history table establishes only that the ID is known.
    Returned rows omit creator and post identifiers after the exact lookup.
    """
    try:
        requested_id = validate_creator_identifier(creator_id)
    except CreatorIdentityError:
        return CreatorHistoryLookup(HistoryStatus.INVALID_CREATOR_ID, _empty_records())

    if historical_data is None:
        return CreatorHistoryLookup(HistoryStatus.MISSING_DATASET, _empty_records())
    if not isinstance(historical_data, pd.DataFrame):
        raise CreatorHistoryDataError("historical_data must be a pandas DataFrame or None")
    required = {
        "creator_id",
        "post_id",
        "published_at",
        "target_observed_at",
        "target_views",
    }
    missing_columns = required - set(historical_data.columns)
    if missing_columns:
        raise CreatorHistoryDataError("historical_data is missing required columns")

    cutoff = _parse_cutoff(as_of_date)
    backend_ids, _ = _valid_catalog_ids(creator_catalog) if creator_catalog is not None else (set(), 0)
    history_ids, _ = _history_ids(historical_data)

    mapping: dict[str, str] = {}
    if authorized_mapping is not None:
        if creator_catalog is None:
            raise CreatorIdentityError("authorized mappings require an authoritative creator catalog")
        mapping = _validated_mapping(authorized_mapping, backend_ids, history_ids)

    if creator_catalog is not None and requested_id not in backend_ids:
        return CreatorHistoryLookup(HistoryStatus.UNKNOWN_CREATOR, _empty_records())

    known = requested_id in backend_ids if creator_catalog is not None else requested_id in history_ids
    history_id = mapping.get(requested_id, requested_id)
    raw_creator_ids = historical_data["creator_id"]
    exact_rows = historical_data.loc[raw_creator_ids == history_id].copy()

    if not known:
        return CreatorHistoryLookup(HistoryStatus.UNKNOWN_CREATOR, _empty_records())

    eligible = _eligible_rows(
        exact_rows.to_dict(orient="records"),
        cutoff,
        current_target_post_id=current_target_post_id,
    )
    if eligible.empty:
        return CreatorHistoryLookup(HistoryStatus.KNOWN_NO_ELIGIBLE_HISTORY, _empty_records())

    return CreatorHistoryLookup(
        HistoryStatus.ELIGIBLE_HISTORY,
        eligible.drop(columns=["creator_id", "post_id"]).reset_index(drop=True),
    )
