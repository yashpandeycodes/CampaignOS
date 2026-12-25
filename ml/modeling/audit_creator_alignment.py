"""Privacy-safe diagnostic for backend-to-history creator identity alignment."""

from __future__ import annotations

import argparse
import json
from datetime import date
from pathlib import Path
from typing import Any

import pandas as pd

from ml.modeling.creator_identity import (
    check_creator_catalog_compatibility,
    count_eligible_historical_records,
    get_creator_history,
)


ROOT = Path(__file__).resolve().parents[2]
BACKEND_CATALOG_PATH = ROOT / "data" / "simulated" / "creators.json"
DEFAULT_AS_OF_DATE = "2018-04-22"
REQUIRED_ARTIFACTS = (
    "model_q10.cbm",
    "model_q50.cbm",
    "model_q90.cbm",
    "model_metadata.json",
)


def _read_backend_catalog() -> list[dict[str, Any]]:
    document = json.loads(BACKEND_CATALOG_PATH.read_text(encoding="utf-8"))
    if not isinstance(document, list):
        raise ValueError("Backend creator catalog must be a JSON array")
    return document


def _eligible_history_count(history: pd.DataFrame, as_of_date: str) -> int:
    result = count_eligible_historical_records(history, as_of_date)
    return result or 0


def _feature_signatures(
    backend_catalog: list[dict[str, Any]],
    history: pd.DataFrame,
    as_of_date: str,
) -> set[tuple[object, ...]]:
    cutoff_day = date.fromisoformat(as_of_date)
    signatures: set[tuple[object, ...]] = set()
    catalog_ids = [
        row.get("creator_id")
        for row in backend_catalog
        if isinstance(row, dict) and isinstance(row.get("creator_id"), str)
    ]
    for row in backend_catalog:
        creator_id = row.get("creator_id")
        if not isinstance(creator_id, str):
            continue
        lookup = get_creator_history(
            creator_id,
            as_of_date,
            history,
            creator_catalog=catalog_ids,
        )
        posts = lookup.records
        if posts.empty:
            mean_views = median_views = None
            history_count = 0
            topic = content_format = "unknown"
        else:
            recent = posts["target_views"].head(5).to_numpy(dtype=float)
            mean_views = float(recent.mean())
            median_views = float(pd.Series(recent).median())
            history_count = len(posts)
            topic_value = posts.iloc[0]["topic"]
            format_value = posts.iloc[0]["format"]
            topic = str(topic_value) if pd.notna(topic_value) and str(topic_value) else "unknown"
            content_format = (
                str(format_value)
                if pd.notna(format_value) and str(format_value)
                else "unknown"
            )
        signatures.add(
            (
                mean_views,
                median_views,
                history_count,
                cutoff_day.weekday(),
                topic,
                content_format,
            )
        )
    return signatures


def run_audit(as_of_date: str = DEFAULT_AS_OF_DATE) -> dict[str, object]:
    date.fromisoformat(as_of_date)
    backend_catalog = _read_backend_catalog()

    from ml.predict import ARTIFACTS_DIR, _load_history_table, predict

    history = _load_history_table()
    compatibility = check_creator_catalog_compatibility(backend_catalog, history)
    backend_ids = [
        row.get("creator_id")
        for row in backend_catalog
        if isinstance(row, dict) and isinstance(row.get("creator_id"), str)
    ]

    creator_history_counts = [
        get_creator_history(
            creator_id,
            as_of_date,
            history,
            creator_catalog=backend_ids,
        ).eligible_record_count
        for creator_id in backend_ids
    ]
    warm_start_count = sum(count > 0 for count in creator_history_counts)
    cold_start_count = compatibility.backend_creator_count - warm_start_count
    backend_eligible_records = sum(creator_history_counts)
    total_eligible_records = _eligible_history_count(history, as_of_date)

    result: dict[str, object] = {
        "as_of_date": as_of_date,
        "backend_catalog_creator_count": compatibility.backend_creator_count,
        "ml_history_creator_count": compatibility.history_creator_count,
        "matching_creator_count": compatibility.matching_creator_count,
        "unmatched_creator_count": compatibility.unmatched_creator_count,
        "unmatched_history_creator_count": compatibility.unmatched_history_creator_count,
        "eligible_historical_record_count": total_eligible_records,
        "eligible_records_for_backend_creators": backend_eligible_records,
        "warm_start_creator_count": warm_start_count,
        "cold_start_creator_count": cold_start_count,
        "unsupported_backend_identifier_count": (
            compatibility.unsupported_backend_identifier_count
        ),
        "history_identifiers_outside_stable_anonymized_format": (
            compatibility.unsupported_history_identifier_count
        ),
        "identity_match_rate": compatibility.identity_match_rate,
        "history_coverage_rate": (
            warm_start_count / compatibility.backend_creator_count
            if compatibility.backend_creator_count
            else None
        ),
    }

    artifacts_available = all((ARTIFACTS_DIR / name).is_file() for name in REQUIRED_ARTIFACTS)
    if not artifacts_available:
        result["real_prediction_diversity"] = "unavailable: required model artifacts are missing"
        return result

    request_items = [
        {
            "creator_id": creator_id,
            "item_id": f"creator_alignment_audit_{index:04d}",
            "topic_tags": [],
            "content_format": None,
        }
        for index, creator_id in enumerate(backend_ids, start=1)
    ]
    predictions = predict(
        {
            "schema_version": "1.0.0",
            "as_of_date": as_of_date,
            "target_metric": "views",
            "interval_coverage": 0.80,
            "items": request_items,
        },
        mode="real",
    )["predictions"]
    prediction_vectors = {
        (
            item["predicted_views_low"],
            item["predicted_views_p50"],
            item["predicted_views_high"],
        )
        for item in predictions
    }
    feature_vectors = _feature_signatures(backend_catalog, history, as_of_date)
    result["real_prediction_count"] = len(predictions)
    result["distinct_prediction_triplet_count"] = len(prediction_vectors)
    result["distinct_model_feature_vector_count"] = len(feature_vectors)

    if len(prediction_vectors) > 1:
        cause = "predictions differ across the audited creators"
    elif len(feature_vectors) == 1 and cold_start_count:
        cause = "missing creator history and identical model feature vectors"
    elif len(feature_vectors) == 1:
        cause = "identical model feature vectors"
    else:
        cause = "distinct features produced identical rounded outputs; model behavior or rounding"
    result["identical_prediction_cause"] = cause
    return result


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--as-of-date",
        default=DEFAULT_AS_OF_DATE,
        help=f"Explicit UTC calendar-date cutoff (default: {DEFAULT_AS_OF_DATE})",
    )
    args = parser.parse_args()
    report = run_audit(args.as_of_date)
    for key, value in report.items():
        if key.endswith("_rate") and value is not None:
            print(f"{key}={value:.6%}")
        else:
            print(f"{key}={value}")


if __name__ == "__main__":
    main()
