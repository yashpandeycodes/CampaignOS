from ml.predict import predict


def test_future_history_does_not_change_prediction():
    request = {
        "creator_id": "CREATOR_CUSTOM",
        "item_id": "ITEM_1",
        "cutoff_date": "2026-01-10T00:00:00Z",
        "history": [
            {"post_id": "OLD", "creator_id": "CREATOR_CUSTOM", "published_at": "2025-12-01T00:00:00Z", "observed_at": "2025-12-08T00:00:00Z", "views": 100},
        ],
    }
    first = predict(request, mode="mock")

    changed = {
        "post_id": "FUTURE",
        "creator_id": "CREATOR_CUSTOM",
        "published_at": "2026-02-01T00:00:00Z",
        "observed_at": "2026-03-01T00:00:00Z",
        "views": 999999,
    }
    request["history"].append(changed)
    second = predict(request, mode="mock")
    assert first == second
