# Member 1B Phase Status

## Phase 0 — Repository and project instruction inspection

Status: complete

### Work completed

- Checked the repository branch and working-tree status.
- Inspected all existing files under `ml/modeling/`.
- Verified the owned ML entry points are zero-byte placeholders.
- Read the existing synthetic data loader, baseline, CatBoost trainer,
  interval calibrator, prediction module, runner, tests, and fixture.
- Confirmed the shared ML prediction schema is missing.
- Recorded environment and Git discipline instructions in package docs.

### Files created

- `ml/modeling/CONTRACT_NOTES.md`
- `ml/modeling/PHASE_STATUS.md`
- `ml/modeling/examples/prediction.example.json`

### Files modified

- `ml/modeling/AGENTS.md`
- `ml/modeling/README.md`

No files outside Member 1B ownership were modified.

### Mathematical methods

No model was trained. Existing implementation contains:

- Historical mean and median baselines.
- CatBoost trained on `log(1 + views)`.
- Nominal 80% absolute-log-residual calibration.
- MAE, RMSE, WAPE, quantile coverage, and median interval width metrics.

These are inspection findings, not new measurements.

### Commands executed

- `git branch --show-current`
- `git status --short --branch`
- Repository globs and file reads.
- Contract and backend usage searches.
- `python -m pip show ...`

The first pip command returned an oversized output and was not used to
calculate any metrics. No test or model-training command was run.

### Actual test results

Not run. This phase was inspection and documentation only.

### Outstanding issues

- Git branch is `MLdev`, not the requested `feat/ml-modeling`.
- `ml/modeling/` is currently untracked.
- `contracts/ml_prediction.schema.json` does not exist.
- No processed real dataset or `split_manifest.json` was found in
  `data/processed/`.
- The current CatBoost model output is an internal log-scale point estimate;
  a public P50 contract is still to be defined and mathematically justified.

### Information required from teammates

- Member 1A: real processed split files and reviewed manifest.
- Member 2: shared ML prediction request/response contract and exact JSON
  field names.
- Member 4: LLM baseline interface and deployment artifact conventions.

### Suggested Git commit message

`docs(ml): establish phase zero modeling instructions`

### Beginner-friendly explanation

Phase 0 is a safety and planning phase. It checks what already exists,
which files are owned by Member 1B, and which shared information is missing.
No predictions or performance claims were produced, and no model was trained.

## Phase 1 — Repository audit and implementation architecture

Status: complete

### Environment readiness

The existing system Python environment is ready:

- Python: 3.13.7
- pip: 26.3.1
- pip check: no broken requirements
- numpy: 2.3.5
- pandas: 2.2.3
- scikit-learn: 1.10.0
- CatBoost: 1.2.10
- scipy: 1.18.1
- pyarrow: 25.0.1
- pytest: 9.2.0
- jsonschema: 4.26.0

jsonschema was already installed, so no package installation was needed.
Its pinned version and the other installed ML dependencies are now recorded
in `ml/modeling/requirements.txt`. Root `requirements.txt` was not changed.

No virtual environment was created or activated.

### Repository readiness

- Current branch: `MLdev`
- Requested branch `feat/ml-modeling` was not switched automatically.
- Working tree before Phase 1 changes: `ml/modeling/` untracked.
- `ml/train.py`, `ml/calibrate.py`, `ml/evaluate.py`, `ml/predict.py`, and
  `ml/backtest.py` are zero-byte placeholders.
- The root entry points should remain untouched until their shared interface
  and adapter requirements are confirmed.
- `data/processed/.gitkeep` is present but no real data or manifest exists.
- `artifacts/.gitkeep` is present; no real `artifacts/ml/` model exists.
- `contracts/.gitkeep` is present; no schema exists.

### Contract availability

`contracts/ml_prediction.schema.json` is missing, along with all referenced
JSON schemas and matching example payloads. No exact request or response
structure is available. `CONTRACT_NOTES.md` now records the missing contract
questions and explicitly labels all example JSON assumptions as provisional.

### Existing feature inventory

Existing modules:

- `data_loader.py`: chronological split loading and basic boundary validation.
- `baseline.py`: mean and median historical baselines, plus MAE/RMSE/WAPE.
- `train.py`: CatBoost RMSE on `log1p(target_views)`, validation early
  stopping, calibration-radius calculation, metadata, and model reload check.
- `calibrate.py`: nominal 80% absolute-log-residual interval radius.
- `predict.py`: single-row internal prediction shape and sparse-history warning.
- `run.py`: synthetic demo and real-data schema/check entry points.
- `fixtures/generate_test_data.py`: deterministic 12-creator fictional data.
- `tests/test_pipeline.py`: loader, fixture, radius, and demo smoke tests.

Existing synthetic demo artifacts are local-only and already contain
`SYNTHETIC ONLY` labeling.

### Actual test results

- `python -m pytest ml/modeling/tests -q`: 6 passed, 32.67 seconds.
- `python -m ml.modeling.run demo`: completed successfully.
- Synthetic test split coverage: 0.75.
- Synthetic median interval width: 20,707.29 views.
- Synthetic CatBoost MAE: 5,926.65 views.
- Synthetic CatBoost RMSE: 8,790.27 views.
- Synthetic CatBoost WAPE: 23.45%.

These values describe the existing synthetic fixture only. They are not
submission evidence and must not be reported as real model performance.

### Current issues and scientific decisions

1. The existing CatBoost model predicts `log1p(views)` under RMSE.
   `expm1(model prediction)` is not necessarily a P50 or median.
   Quantile or distributional P50 training is required before calling it P50.
2. The symmetric interval is calibrated on absolute log residuals. It is not
   a confirmed P10/P90 contract interval.
3. Synthetic coverage was 75%, below the nominal 80% interval target.
4. `item_id` is not propagated; the code uses `post_id` internally and
   `creator_id` only in output.
5. The loader checks timestamps and split boundaries but cannot prove feature
   as-of correctness for precomputed real features.
6. There is no explicit `cutoff_date` field or horizon contract.
7. Unknown creators are handled by CatBoost category behavior, but fallback
   behavior for missing real artifacts must remain explicit and fail loudly.
8. Real loading requires a reviewed manifest, but no real manifest is present.
9. The fixture uses deterministic synthetic output and is correctly rejected
   in real mode.
10. Final test data has not been opened for real evaluation.

### Proposed implementation order

1. Add `config.py` for paths, data modes, horizons, seeds, and output rules.
2. Reuse and strengthen `data_loader.py` for real/synthetic validation.
3. Extend `baseline.py` with simple explicit baseline variants.
4. Add `quantile_model.py` for actual low/P50/high CatBoost quantiles.
5. Reuse `train.py` for training orchestration and artifact serialization.
6. Add `tune.py`, using training and validation/calibration data only.
7. Add `calibrate.py` improvements with tested coverage and interval methods.
8. Add `evaluate.py` and `confidence.py` for measured performance and confidence.
9. Add `explain.py` for supported model explainability without identity exposure.
10. Rework `predict.py` with feature alignment and strict artifact validation.
11. Add `contract_adapter.py` once Member 2 publishes the exact schema.
12. Add `mock_predictor.py` for clearly labeled mock responses only.
13. Add `backtest.py` for historical campaign evaluation.
14. Add tests for leakage, schema changes, modes, missing artifacts, and IDs.

No placeholder files should be created for modules that are not yet justified
by an implementation step.

### Required changes from other members

- Member 1A: processed splits, manifest, source/target review, availability
  rules, feature provenance, and horizon definition.
- Member 2: shared ML prediction JSON schema, batch behavior, ID fields,
  cutoff semantics, confidence definition, and error contract.
- Member 4: LLM baseline interface and deployment artifact conventions.

### Blockers

- Shared contract not available.
- Real processed data not available.
- Horizon and cutoff semantics not confirmed.
- P10/P50/P90 naming and quantile requirements not confirmed.
- Git branch still differs from the requested branch.

### Pending scientific decisions

- Whether P50 should use direct quantile regression or a calibrated
  point/quantile method.
- Whether low/high represent P10/P90 or another required interval.
- Whether confidence is interval coverage, sample confidence, or another
  contract-defined measure.
- Whether historical baseline is creator mean, creator median, or another
  approved definition.
- Exact unavailable-feature policy and unknown-creator behavior.

## Phase 2 — Public prediction interface and deterministic mock

Status: complete

### Files created

- `ml/modeling/contract_adapter.py`
- `ml/modeling/mock_predictor.py`
- `ml/modeling/tests/test_contract_adapter.py`
- `ml/modeling/tests/test_mock_predictor.py`
- `ml/modeling/examples/prediction_request.json`
- `ml/modeling/examples/prediction_response.json`
- `ml/modeling/examples/README.md`

### Files modified

- `ml/predict.py`
- `ml/modeling/README.md`
- `ml/modeling/CONTRACT_NOTES.md`
- `ml/modeling/PHASE_STATUS.md`

No contract, backend, data, root requirements, or entry-point files outside
the allowed public entry point were modified.

### Exact callable interface

```python
from ml.predict import predict

result = predict(request, mode="mock")
```

The default signature behavior is:

```python
predict(request: dict, *, mode: str = "real") -> dict
```

### Mock and real behavior

Mock calls use fixed fictional histories and deterministic empirical 10th,
50th, and 90th percentiles. Baseline is the mean of up to five eligible
historical outcomes. Identical calls return identical output.

Real calls do not fall back to mock. They raise `ModelNotReadyError` when no
real provider is implemented or no model artifact is present.

### Cutoff handling

`cutoff_date`, `published_at`, and `observed_at` must be timezone-aware ISO
8601 strings. A history row is eligible only when both timestamps are at or
before cutoff. A row matching the requested `item_id` is excluded.

### Contract compatibility

The official contract is still absent. The implementation has provisional
request and response validation and clearly marks all sample payloads as
provisional. If `contracts/ml_prediction.schema.json` appears later, the
adapter automatically attempts official validation using `jsonschema`.

`confidence` is `null` for mock output. It is not a calibrated real-world
confidence score.

### Actual test results

- `python -m pytest ml/modeling/tests -q`
- 26 tests passed in 18.77 seconds.
- The suite covers adapter validation, cutoff handling, ID preservation,
  deterministic output, unknown creators, mock metadata, real-mode failure,
  and sample-output consistency.

No real model was trained. No final test outcome was opened.

### Information to send Member 2

- Shared schema location and exact request/response field names.
- Whether low/p50/high use P10/P50/P90 or another quantile definition.
- Whether `confidence` is numeric, enum, or optional.
- Batch support and official additional-property rules.
- Official cutoff-date semantics and forecast horizon.
- Official error response shape.

### Blockers

- Shared contract remains missing.
- Real model artifact remains missing.
- Trained P50 quantile models and measured confidence remain pending.

## Phase 4 — Integration readiness

Status: complete

### Summary

The public interface now supports deterministic mock mode and batch items.
Real mode remains fail-fast and lazy. Historical baseline calculation is
reusable, cutoff filtering excludes future publication and observation, and
mock P10/P50/P90 outputs are fixed fixture values.

No real model was trained. No fixed real forecast horizon was claimed.

### Exact public callable

```python
def predict(request: dict, *, mode: str = "real") -> dict
```

Import:

```python
from ml.predict import predict
```

### Mock and batch behavior

Single and batch mock calls are supported. Batch requests use `items`, preserve
item order, preserve IDs exactly, and reject duplicate item IDs. A creator may
have multiple distinct items.

Mock quantiles are P10/P50/P90 empirical fixture quantiles. Confidence is
categorical fixture metadata: `low`, `medium`, or `high`. It is not
calibrated real-world confidence.

The baseline is the arithmetic mean of the latest five eligible posts, or all
available eligible posts if fewer exist. An empty history returns `null`.

### Actual sample input

```json
{
  "creator_id": "DEMO_CREATOR_A",
  "item_id": "DEMO_ITEM_001",
  "cutoff_date": "2026-01-10T00:00:00Z",
  "history": []
}
```

### Actual sample output

```json
{
  "creator_id": "DEMO_CREATOR_A",
  "item_id": "DEMO_ITEM_001",
  "low_views": 1300,
  "p50_views": 1600,
  "high_views": 1920,
  "historical_baseline": 1610,
  "confidence": "high",
  "model_version": "mock-v0.1.0"
}
```

### Files created

- `ml/modeling/tests/test_baseline.py`
- `ml/modeling/tests/test_batch_prediction.py`
- `ml/modeling/tests/test_cutoff.py`
- `ml/modeling/examples/batch_prediction_request.json`
- `ml/modeling/examples/batch_prediction_response.json`
- `ml/modeling/reports/CONTRACT_COMPATIBILITY.md`
- `ml/modeling/reports/MEMBER_2_HANDOVER.md`

### Files modified

- `ml/predict.py`
- `ml/modeling/baseline.py`
- `ml/modeling/contract_adapter.py`
- `ml/modeling/mock_predictor.py`
- `ml/modeling/tests/test_contract_adapter.py`
- `ml/modeling/tests/test_mock_predictor.py`
- `ml/modeling/tests/test_batch_prediction.py`
- `ml/modeling/examples/prediction_response.json`
- `ml/modeling/examples/prediction.example.json`
- `ml/modeling/README.md`
- `ml/modeling/CONTRACT_NOTES.md`
- `ml/modeling/PHASE_STATUS.md`

### Contract compatibility

Official compatibility is PENDING. `contracts/ml_prediction.schema.json` is
missing, so no official schema PASS claim is made.

The compatibility report and Member 2 handover are in
`ml/modeling/reports/`.

### Test results

- `python -m pytest ml/modeling/tests -q`: 38 passed.
- `python -m ml.modeling.run demo`: completed successfully.
- `python -m pip check`: no broken requirements.
- No test failures or skipped tests.

### Remaining dependencies

- Member 2 must provide the shared schema and official protocol.
- Member 1A must verify the real target measurement window.
- A real trained artifact and validated real provider are pending.

Real prediction target pending verification with Member 1A. No fixed forecast
horizon has been claimed.

## Phase 5A — Creator identity and historical lookup

Status: implementation and regression verification complete; end-to-end
identity resolution is **pending verified Member 1A catalog delivery**.

### Work completed

- Read `ml/modeling/AGENTS.md` and this phase history. The requested
  `ml/modeling/DEVELOPMENT_PLAN.md` does not exist in this checkout.
- Inspected backend creator loading and ML request construction in read-only
  mode. Both use `creator_id`; backend requests preserve the catalog ID.
- Audited identity alignment without printing creator IDs or names, using the
  model-tested cutoff `2018-04-22`.
- Added exact-ID validation, count-only catalog comparison, authorized
  mapping gating, and cutoff-safe unique-post lookup.
- Integrated the lookup in real prediction. Missing history produces missing
  numeric history features, no lift, zero sample count, and an explicit
  uncertainty reason. The integer-only Member 2 response contract requires a
  `0` baseline placeholder, explicitly marked as not observed performance.
- Added the runnable creator-alignment diagnostic and focused synthetic tests.
- No Member 1A or Member 2 source files, processed data, or model artifacts
  were modified. No model was retrained.

### Verified audit results

At `2018-04-22`:

- Backend catalog: 7 creators.
- ML history: 1,969 creators.
- Exact ID overlap: 0; unmatched backend IDs: 7; unmatched history IDs: 1,969.
- Eligible unique historical posts: 4,695; eligible posts for backend
  creators: 0.
- Warm starts: 0; cold starts: 7.
- Identity match rate: 0.0%; historical coverage rate: 0.0%.
- Real model inference returned 7 rows; one distinct prediction triplet and
  one distinct feature vector. The identical vectors are explained by absent
  creator history plus the same audit inputs, not forced prediction values.

The history field is populated from a source title column in the current
preparation pipeline. None of its source values are included in this file or
the diagnostic output. The currently available backend profiles are
simulated, so their IDs cannot be arbitrarily joined to this history.

### Files created

- `ml/modeling/creator_identity.py`
- `ml/modeling/audit_creator_alignment.py`
- `ml/modeling/tests/test_creator_identity.py`
- `ml/modeling/reports/CREATOR_ALIGNMENT.md`

### Files modified

- `ml/predict.py`
- `ml/modeling/PHASE_STATUS.md`

### Verification commands and actual results

- `python -m pytest ml -q` — **66 passed**, 4 deprecation warnings from the
  existing `jsonschema.RefResolver` usage.
- `python -m pytest backend -q` — **46 passed**.
- `python -m ml.modeling.audit_creator_alignment` — completed; its
  count-only results are recorded in `reports/CREATOR_ALIGNMENT.md`.

### Remaining blockers and teammate input

- **Member 1A:** deliver a reviewed, anonymized historical catalog with
  stable `creator_id` values matching backend IDs exactly. The current
  processed IDs are not in the backend's stable anonymized format.
- **Member 2:** use those same exact IDs for genuinely corresponding creators;
  keep unmatched simulated catalog entries marked as simulated. Consider
  making the baseline nullable or adding explicit availability to remove the
  integer-contract cold-start placeholder.
- Do not claim end-to-end identity resolution until a subsequent audit
  verifies actual catalog-history overlap.

### Recommended commit

`fix(ml): validate creator identity and gate historical lookups`

### Beginner-friendly explanation

The backend and model were both calling the identifier `creator_id`, but the
values came from different catalogs. The ML lookup now requires an exact match
and keeps missing history distinct from a measured zero. The audit found no
matching IDs, so real creator-specific history is still unavailable; the
remaining work is to provide a genuinely linked anonymized catalog, not to
invent a mapping.

## Phase 5B — Temporal leakage prevention

Status: implementation and regression verification complete. Existing
artifact metadata is compatible for deriving the model data cutoff from the
reviewed manifest and split ranges, but remains incomplete for several newer
metadata fields.

### Work completed

- Added reusable UTC timestamp parsing, date-only `as_of_date` semantics,
  chronological split validation, model-data cutoff calculation, metadata
  compatibility checks, and `ModelUnavailableAtCutoffError`.
- Enforced model availability in real inference and before backtest target
  outcomes are loaded. Real mode never falls back to mock.
- Aligned inference history eligibility and snapshot selection with the
  existing training preprocessing rule; excluded current target posts and
  future observations.
- Added temporal metadata generation for future training artifacts. No model
  was retrained and existing artifacts were not overwritten.
- Documented timestamp conventions, cutoff, eligibility, backtesting
  restrictions, and metadata limitations in
  `ml/modeling/reports/TEMPORAL_VALIDITY.md`.

### Verified temporal audit

| Dataset/model-selection input | Latest outcome observation |
| --- | --- |
| Training | 2018-02-07T23:59:59Z |
| Validation | 2018-03-15T23:59:59Z |
| Calibration | 2018-04-22T23:59:59Z |
| **Model data cutoff** | **2018-04-22T23:59:59Z** |

The target is cumulative views at the earliest observed trending-date
snapshot within 30 days of publication (UTC), not necessarily views at a
fixed 30-day horizon. Date-only requests use end-of-day UTC, so the earliest
supported contract date is `2018-04-22`. Earlier inference/backtest cutoffs
are rejected.

The artifact's `trained_at` value is not substituted for missing
`artifact_created_at`: metadata reports `trained_at` as
`2026-12-24T19:28:19.651323Z`; Windows reports the model files' creation and
modification time as `2026-12-25T02:19:28Z`. The filesystem timestamp is not
used to determine data availability. Missing legacy metadata remains an
explicit compatibility warning rather than fabricated values. Final-test
outcomes are excluded from the model cutoff.

### Files created

- `ml/modeling/temporal_validation.py`
- `ml/modeling/tests/test_temporal_validation.py`
- `ml/modeling/reports/TEMPORAL_VALIDITY.md`

### Files modified

- `ml/modeling/AGENTS.md` — documented the explicit, bounded Phase 5B
  ownership exception.
- `ml/modeling/creator_identity.py`
- `ml/modeling/data_loader.py`
- `ml/modeling/tests/test_creator_identity.py`
- `ml/train.py`
- `ml/predict.py`
- `ml/backtest.py`

No shared contracts, Member 1A files, Member 2 files, processed data, or
existing model artifacts were changed.

### Actual verification

- Focused temporal, creator-history, and pipeline tests — **42 passed**.
- `python -m pytest ml -q` — **83 passed**, 4 existing
  `jsonschema.RefResolver` deprecation warnings.
- `python -m pytest backend -q` — **46 passed**.
- `git diff --check` — passed; only line-ending normalization warnings were
  reported for two edited text files.

No training or standalone backtest was run.

### Remaining limitations

- Legacy model metadata does not explicitly establish artifact creation time,
  feature schema version, quantile levels, or calibration method; those
  omissions are reported during loading.
- The earliest supported date is based on verified train/validation/calibration
  outcome cutoffs, but a historical replay still requires a model whose full
  fitting and selection process was available by that replay date.
- Phase 5A creator identity overlap remains unverified until Member 1A supplies
  a matching stable anonymized catalog; see `reports/CREATOR_ALIGNMENT.md`.

### Recommended commit

`fix(ml): enforce temporal model availability cutoffs`

### Beginner-friendly explanation

The model now refuses to answer questions about dates earlier than the data it
learned from. Historical posts count as evidence only if they were published
before the prediction and their outcome had already been observed. The date
limit is based on outcome availability, not when a model file happened to be
saved. Existing incomplete metadata is surfaced instead of guessed.

### Recommended Git commit

`feat(ml): prepare phase 4 prediction integration interface`

### Beginner-friendly explanation

Mock mode now behaves like a predictable software fixture: the same request,
cutoff, and fixture always produce the same P10/P50/P90 and baseline. Real mode
does not use that fixture; it stops clearly until a genuinely trained model
artifact is approved and available. The public interface also supports several
campaign items while keeping each creator and item ID separate.
