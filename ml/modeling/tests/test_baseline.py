from ml.modeling.baseline import calculate_historical_baseline


CUTOFF = "2026-01-10T00:00:00Z"


def post(post_id, views, published, observed):
    return {
        "post_id": post_id,
        "creator_id": "CREATOR_A",
        "published_at": published,
        "observed_at": observed,
        "views": views,
    }


def test_five_post_baseline():
    history = [post(str(i), 1000 + i * 100, f"2025-12-{i + 1:02d}T00:00:00Z", f"2025-12-{i + 8:02d}T00:00:00Z") for i in range(5)]
    result = calculate_historical_baseline("CREATOR_A", CUTOFF, history)
    assert result["baseline_post_count"] == 5
    assert result["baseline_views"] == 1200.0


def test_three_post_baseline():
    history = [post(str(i), 100 + i * 100, f"2025-12-{i + 1:02d}T00:00:00Z", f"2025-12-{i + 8:02d}T00:00:00Z") for i in range(3)]
    result = calculate_historical_baseline("CREATOR_A", CUTOFF, history)
    assert result["baseline_post_count"] == 3
    assert result["baseline_views"] == 200.0


def test_missing_baseline():
    result = calculate_historical_baseline("CREATOR_A", CUTOFF, [])
    assert result["baseline_views"] is None
    assert result["baseline_post_count"] == 0
    assert not result["baseline_available"]


def test_zero_views_are_available_baseline():
    history = [post("1", 0, "2025-12-01T00:00:00Z", "2025-12-08T00:00:00Z")]
    result = calculate_historical_baseline("CREATOR_A", CUTOFF, history)
    assert result["baseline_views"] == 0.0
    assert result["baseline_available"]


def test_future_post_and_unavailable_outcome_excluded():
    history = [
        post("future-published", 500, "2026-02-01T00:00:00Z", "2026-02-08T00:00:00Z"),
        post("future-outcome", 700, "2025-12-01T00:00:00Z", "2026-02-08T00:00:00Z"),
        post("eligible", 300, "2025-12-01T00:00:00Z", "2025-12-08T00:00:00Z"),
    ]
    result = calculate_historical_baseline("CREATOR_A", CUTOFF, history)
    assert result["baseline_post_count"] == 1
    assert result["baseline_views"] == 300.0
