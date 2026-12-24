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

PROVISIONAL_REQUEST_FIELDS = {
    "creator_id",
    "item_id",
    "cutoff_date",
    "history",
}


def _validate_official_schema(payload: dict, section: str) -> None:
    if not CONTRACT_PATH.is_file():
        return

    if jsonschema is None:
        exc = RuntimeError("jsonschema is required to validate the shared contract")
        raise exc

    document = json.loads(CONTRACT_PATH.read_text(encoding="utf-8"))
    resolver = jsonschema.RefResolver(
        base_uri=CONTRACT_PATH.resolve().as_uri(),
        referrer=document,
    )
    schema = document

    if isinstance(document, dict) and section in document:
        schema = document[section]

    validator_cls = jsonschema.validators.validator_for(schema)
    validator_cls.check_schema(schema)
    validator_cls(schema, resolver=resolver).validate(payload)


def validate_request(request: dict) -> dict:
    if not isinstance(request, dict):
        raise InvalidPredictionRequest("Prediction request must be a JSON object")

    official_exists = CONTRACT_PATH.is_file()
    if official_exists:
        try:
            _validate_official_schema(request, "request")
        except jsonschema.ValidationError as exc:
            raise InvalidPredictionRequest(_validation_message(exc)) from exc
        return request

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
        if isinstance(row["views"], bool) or not isinstance(row["views"], int) or row["views"] < 0:
            raise InvalidPredictionRequest(
                "history[" + str(index) + "].views must be a nonnegative integer"
            )

    return request


def validate_response(response: dict) -> dict:
    if not isinstance(response, dict):
        raise ValueError("Prediction response must be a JSON object")

    if CONTRACT_PATH.is_file():
        try:
            _validate_official_schema(response, "response")
        except jsonschema.ValidationError as exc:
            raise ValueError("Official response contract validation failed: " + _validation_message(exc)) from exc
        return response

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

    numeric_fields = ("low_views", "p50_views", "high_views", "historical_baseline")
    for field in numeric_fields:
        value = response[field]
        if isinstance(value, bool) or not isinstance(value, (int, float)) or value < 0:
            raise ValueError(field + " must be a nonnegative number")

    if not (
        response["low_views"] <= response["p50_views"] <= response["high_views"]
    ):
        raise ValueError("Prediction bounds must satisfy low <= p50 <= high")

    if response["confidence"] is not None:
        confidence = response["confidence"]
        if isinstance(confidence, bool) or not isinstance(confidence, (int, float)):
            raise ValueError("confidence must be null or numeric")
        if not 0 <= confidence <= 1:
            raise ValueError("confidence must be between 0 and 1")

    return response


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
