import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

try:
    import jsonschema
except ImportError:
    jsonschema = None


class InvalidPredictionRequest(ValueError):
    pass


ROOT = Path(__file__).resolve().parents[2]
CONTRACT_PATH = ROOT / "contracts" / "ml_prediction.schema.json"


def _validation_message(exc: Any) -> str:
    location = ".".join(str(part) for part in exc.absolute_path)
    return (location + ": " if location else "") + exc.message


def _parse_contract_datetime(value: str, field_name: str) -> datetime:
    if not isinstance(value, str) or not value.strip():
        raise ValueError(field_name + " must be a non-empty ISO 8601 string")
    text = value.strip()
    if text.endswith("Z"):
        text = text[:-1] + "+00:00"
    try:
        parsed = datetime.fromisoformat(text)
    except ValueError as exc:
        raise ValueError(field_name + " is not valid ISO 8601") from exc
    if parsed.tzinfo is None:
        raise ValueError(field_name + " must include a timezone")
    return parsed.astimezone(timezone.utc)


def _select_official_schema(document: dict, section: str) -> dict:
    candidates = (
        "request",
        "prediction_request",
        "PredictionRequest",
        "MLPredictionRequest",
    )
    if section == "response":
        candidates = (
            "response",
            "prediction_response",
            "PredictionResponse",
            "MLPredictionResponse",
        )

    for key in candidates:
        if key in document:
            value = document[key]
            if isinstance(value, dict):
                return value

    for container_name in ("definitions", "$defs"):
        container = document.get(container_name)
        if isinstance(container, dict):
            for key in candidates:
                if key in container:
                    value = container[key]
                    if isinstance(value, dict):
                        return value

    return document


def _validate_official_schema(payload: dict, section: str) -> None:
    if not CONTRACT_PATH.is_file():
        return
    if jsonschema is None:
        raise RuntimeError("jsonschema is required to validate the shared contract")

    document = json.loads(CONTRACT_PATH.read_text(encoding="utf-8"))
    schema = _select_official_schema(document, section)
    resolver = jsonschema.RefResolver(
        base_uri=CONTRACT_PATH.resolve().as_uri(),
        referrer=document,
    )
    validator_cls = jsonschema.validators.validator_for(schema)
    validator_cls.check_schema(schema)
    validator_cls(schema, resolver=resolver).validate(payload)


def validate_official_request(request: dict) -> dict:
    if not isinstance(request, dict):
        raise InvalidPredictionRequest("Prediction request must be a JSON object")
    if CONTRACT_PATH.is_file():
        try:
            _validate_official_schema(request, "request")
        except jsonschema.ValidationError as exc:
            raise InvalidPredictionRequest(_validation_message(exc)) from exc
    return request


def validate_official_response(response: dict) -> dict:
    if not isinstance(response, dict):
        raise ValueError("Prediction response must be a JSON object")
    if CONTRACT_PATH.is_file():
        try:
            _validate_official_schema(response, "response")
        except jsonschema.ValidationError as exc:
            raise ValueError(
                "Official response contract validation failed: "
                + _validation_message(exc)
            ) from exc
    return response


def validate_request(request: dict) -> dict:
    if not isinstance(request, dict):
        raise InvalidPredictionRequest("Prediction request must be a JSON object")

    if "as_of_date" in request and "cutoff_date" not in request and CONTRACT_PATH.is_file():
        return validate_official_request(request)

    missing = {"creator_id", "item_id", "cutoff_date"} - request.keys()
    if missing:
        raise InvalidPredictionRequest(
            "Missing required field(s): " + ", ".join(sorted(missing))
        )

    for field in ("creator_id", "item_id", "cutoff_date"):
        if not isinstance(request[field], str) or not request[field].strip():
            raise InvalidPredictionRequest(field + " must be a non-empty string")

    try:
        _parse_contract_datetime(request["cutoff_date"], "cutoff_date")
    except ValueError as exc:
        raise InvalidPredictionRequest(str(exc)) from exc

    history = request.get("history", [])
    if not isinstance(history, list):
        raise InvalidPredictionRequest("history must be an array")

    for index, row in enumerate(history):
        if not isinstance(row, dict):
            raise InvalidPredictionRequest("history[" + str(index) + "] must be an object")
        for field in ("published_at", "observed_at", "views"):
            if field not in row:
                raise InvalidPredictionRequest(
                    "history[" + str(index) + "] missing " + field
                )
        for field in ("published_at", "observed_at"):
            try:
                _parse_contract_datetime(row[field], "history[" + str(index) + "]." + field)
            except ValueError as exc:
                raise InvalidPredictionRequest(str(exc)) from exc
        if (
            isinstance(row["views"], bool)
            or not isinstance(row["views"], (int, float))
            or row["views"] < 0
        ):
            raise InvalidPredictionRequest(
                "history[" + str(index) + "].views must be a nonnegative number"
            )

    return request


def validate_batch_request(request: dict) -> dict:
    if not isinstance(request, dict):
        raise InvalidPredictionRequest("Batch prediction request must be a JSON object")
    if "items" not in request:
        raise InvalidPredictionRequest("Batch prediction request requires an 'items' array")

    items = request["items"]
    if not isinstance(items, list) or not items:
        raise InvalidPredictionRequest("items must be a non-empty array")

    seen_item_ids = set()
    validated_items = []
    for index, item in enumerate(items):
        if not isinstance(item, dict):
            raise InvalidPredictionRequest("items[" + str(index) + "] must be an object")
        item_copy = dict(item)
        if "item_id" not in item_copy:
            raise InvalidPredictionRequest("items[" + str(index) + "] missing item_id")
        item_id = item_copy["item_id"]
        if not isinstance(item_id, str) or not item_id:
            raise InvalidPredictionRequest("items[" + str(index) + "].item_id must be a non-empty string")
        if item_id in seen_item_ids:
            raise InvalidPredictionRequest("Duplicate item_id: " + item_id)
        seen_item_ids.add(item_id)
        validated_items.append(validate_request(item_copy))

    return {"items": validated_items}


def validate_response(response: dict) -> dict:
    if not isinstance(response, dict):
        raise ValueError("Prediction response must be a JSON object")

    if "predictions" in response and "schema_version" in response and CONTRACT_PATH.is_file():
        return validate_official_response(response)

    required = {
        "creator_id",
        "item_id",
        "low_views",
        "p50_views",
        "high_views",
        "historical_baseline",
        "confidence",
        "model_version",
    }
    missing = required - response.keys()
    if missing:
        raise ValueError("Missing response field(s): " + ", ".join(sorted(missing)))

    for field in ("creator_id", "item_id"):
        if not isinstance(response[field], str):
            raise ValueError(field + " must be a string")

    for field in ("low_views", "p50_views", "high_views"):
        value = response[field]
        if isinstance(value, bool) or not isinstance(value, (int, float)) or value < 0:
            raise ValueError(field + " must be a nonnegative number")

    if not response["low_views"] <= response["p50_views"] <= response["high_views"]:
        raise ValueError("Prediction bounds must satisfy low <= p50 <= high")

    baseline = response["historical_baseline"]
    if baseline is not None:
        if isinstance(baseline, bool) or not isinstance(baseline, (int, float)) or baseline < 0:
            raise ValueError("historical_baseline must be null or a nonnegative number")

    if response["confidence"] not in {"low", "medium", "high"}:
        raise ValueError("confidence must be one of: low, medium, high")

    if not isinstance(response["model_version"], str):
        raise ValueError("model_version must be a string")

    return response
