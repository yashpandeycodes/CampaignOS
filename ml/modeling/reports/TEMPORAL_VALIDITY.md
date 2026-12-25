# Member 1B Phase 5B — Temporal Validity

## Status

Temporal cutoff checks are implemented for real inference and historical
backtests. Existing artifacts were not retrained or modified. Their complete
end-to-end historical provenance is still limited by legacy metadata; see
Metadata limitations below.

## Risks found and changes

- An artifact could previously be applied to a request dated before outcomes
  used for training, validation-based selection, or calibration were known.
- History lookup must not treat a publication date as an outcome observation
  date. Inference now requires publication before the request cutoff and a
  valid, target-compatible outcome observed by that cutoff.
- History uses the earliest valid observation snapshot per post, matching the
  current training preprocessing rule. It filters eligible posts before
  selecting recent history, excludes the current target post, and orders by
  publication time with a deterministic post-ID tie-break.
- Historical backtests check model eligibility against prediction timestamps
  before loading target outcomes for evaluation.
- Real mode remains fail-fast; a cutoff or artifact error never switches to
  mock predictions.

## Model data cutoff and supported dates

The model availability cutoff is:

```text
max(
    latest training outcome observation used,
    latest validation outcome used for model selection,
    latest calibration outcome observation used
)
```

For the currently verified artifact and split manifest:

| Data used | Latest outcome observation |
| --- | --- |
| Training | 2018-02-07T23:59:59Z |
| Validation/model selection | 2018-03-15T23:59:59Z |
| Calibration | 2018-04-22T23:59:59Z |
| **Model data cutoff** | **2018-04-22T23:59:59Z** |

Calibrated inference is supported only when its request cutoff is greater than
or equal to the model data cutoff. Thus `2018-04-22` is accepted under the
shared date-only convention, while earlier dates such as `2015-01-01` are
rejected. This threshold describes when the model's information became
available; it is not the artifact creation time.

The target is cumulative views at the earliest observed trending-date snapshot,
within 30 days after publication (UTC). This is not a fixed 30-day observation
horizon.

## Timestamp and observation rules

- Timestamps must be ISO 8601 and timezone-aware; values are normalized to
  UTC. Naive timestamps are rejected rather than interpreted using local time.
- The shared `as_of_date` form is `YYYY-MM-DD` and means the end of that UTC
  calendar day.
- A historical feature row must have a valid publication timestamp before the
  request cutoff, a valid views outcome, and an outcome observation timestamp
  at or before the cutoff.
- Posts must belong to the exact requested creator, be target-compatible,
  unique by post, and not be the current prediction target.
- The same earliest-snapshot selection used in current training preprocessing
  is applied before the cutoff filter. Eligible posts are sorted by
  publication timestamp, then post ID, before selecting the most recent five.

## Historical backtesting restrictions

A model trained or calibrated using information later than a campaign
prediction date cannot simulate that historical decision. Backtesting now
rejects such a request before reading the final test outcomes. Retrospective
replay is valid only when training, model selection, and calibration all use
information available by the replay cutoff. Final evaluation outcomes do not
contribute to `model_data_cutoff`.

## Metadata limitations

The existing artifact has matching reviewed-manifest and split-range evidence,
so its training, validation, and calibration cutoffs can be derived and
checked. The legacy metadata does not contain explicit values for several new
fields. In particular, `trained_at` is not treated as `artifact_created_at`,
and no missing feature-schema version, quantile-level metadata, or calibration
method is invented. These limitations are surfaced as compatibility warnings
during model loading.

For the inspected artifact, metadata reports `trained_at` as
`2026-12-24T19:28:19.651323Z`, while Windows reports file creation and
modification times as `2026-12-25T02:19:28Z`. The metadata has no
`artifact_created_at`. Filesystem timestamps are recorded as observations,
not substituted into model metadata or used as model data availability.

Future training metadata generation records model version, training data
start/end, the three outcome cutoffs, model data cutoff, artifact creation
time, target definition, feature schema version, dataset fingerprint, quantile
levels, calibration method, and synthetic status. Training and validation
outcomes are used only for fitting/model selection; calibration outcomes are
included because they determine the calibrated model.

## Verification

- `python -m pytest ml -q` — **83 passed**, with 4 existing
  `jsonschema.RefResolver` deprecation warnings.
- `python -m pytest backend -q` — **46 passed**.
- The focused temporal/history/pipeline tests — **42 passed**.
- No shared contract, existing model artifact, processed data, or other
  members' source files were changed.
