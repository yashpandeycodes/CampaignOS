# Member 1B Phase 5A — Creator Alignment

## Status

**End-to-end identity alignment is pending.** The current backend catalog and
processed history have no verified exact-ID overlap. No fuzzy match, row-order
assignment, or inferred mapping was created.

The requested `ml/modeling/DEVELOPMENT_PLAN.md` was not present in this
checkout. The existing `ml/modeling/AGENTS.md` and `PHASE_STATUS.md` were read.

## Verified identity audit

The diagnostic uses the model-tested cutoff `2018-04-22` (UTC date; the existing
real-inference contract test uses the same cutoff).

| Measure | Result |
| --- | ---: |
| Backend catalog creators | 7 |
| ML history creators | 1,969 |
| Exact matching creator IDs | 0 |
| Backend IDs unmatched to history | 7 |
| History IDs unmatched to backend | 1,969 |
| Eligible unique historical posts by cutoff | 4,695 |
| Eligible historical posts for backend creators | 0 |
| Warm-start backend creators | 0 |
| Cold-start backend creators | 7 |
| Identity match rate | 0.0% |
| Historical coverage rate | 0.0% |

Both components use a field named `creator_id`. The backend loads that key from
its creator catalog and passes the same value on each ML request item. The
backend identifiers use the stable `cr_...` convention. The processed history
also names its field `creator_id`, but the current preparation code derives it
from a source title field. All 1,969 distinct historical IDs are outside the
backend's stable anonymized-ID convention. This report and the diagnostic do
not include any of those values.

The backend catalog currently contains simulated creator profiles. Their
identifiers cannot be assumed to correspond to the real historical records.
Consequently, the current 0% overlap is a real integration blocker, not a
lookup bug that can be repaired by assigning IDs.

## Prediction diversity

Real model artifacts were available. With seven audit items, one shared
campaign context, and cutoff `2018-04-22`, inference produced:

- 7 prediction records;
- 1 distinct low/P50/high prediction triplet;
- 1 distinct model feature vector.

All seven creators lack eligible creator-specific history, and their audited
feature vectors are identical: no numeric historical mean/median, zero
history count, and explicit unknown topic/format. The repeated predictions
therefore follow from missing history plus identical model inputs. Identical
predictions alone are not evidence of an implementation error, nor evidence
that these creators have equal real-world performance.

## Implementation

- Added reusable exact-ID validation, count-only catalog comparison, and
  cutoff-safe unique-post history lookup in `ml/modeling/creator_identity.py`.
- Lookup distinguishes eligible history, known cold-start, unknown creator,
  invalid ID, and absent dataset. It filters by exact identity, timezone-aware
  publication and observation timestamps, the views target, and the cutoff.
  Duplicate post observations resolve to the latest eligible observation;
  conflicting outcomes at the same observation time are rejected.
- Mapping is opt-in and forward-only. It requires exact endpoints in both
  catalogs, one-to-one pairs, an evidence reference, and an explicit
  record-linkage verification attestation. No mapping was supplied or used.
- Updated real inference in `ml/predict.py` to use the verified lookup. Missing
  historical means/medians are model-missing values, not zeros; cold-start
  outputs report zero sample size, no lift, and an explicit uncertainty
  message. The current Member 2 response contract requires an integer baseline,
  so the response uses its required `0` placeholder only with an explicit
  statement that it is not observed performance.
- Added the count-only runnable diagnostic
  `python -m ml.modeling.audit_creator_alignment`.
- Added synthetic unit and integration tests in
  `ml/modeling/tests/test_creator_identity.py`.

No Member 1A data/preparation files, Member 2 backend files, processed data, or
model artifacts were modified. No model was retrained.

## Required team handover

### Member 1A

- Provide a reviewed, anonymized historical creator catalog whose stable
  `creator_id` values are the same exact identifiers used by the backend.
  Current backend IDs follow `cr_<token>` (the present catalog uses
  `cr_<digits>`).
- Stop writing source title values into the processed `creator_id` field.
- If a genuine corresponding-record linkage exists, retain its evidence under
  the data owner's controlled process; do not commit a reverse mapping or
  expose source identities in reports.
- Until that catalog is delivered and overlap is verified, history matching
  remains pending.

### Member 2

- Ensure the catalog used by planner requests carries the exact stable,
  anonymized IDs from the reviewed Member 1A catalog for corresponding
  creators. Keep simulated creators explicitly simulated and do not claim a
  historical match for them.
- Consider making `baseline_recent_avg_views` nullable or adding an explicit
  baseline-availability field. The current integer-only contract forces a
  zero placeholder for cold starts; ML marks that placeholder explicitly,
  but a nullable contract would remove the ambiguity.

## Verification

- `python -m pytest ml -q` — **66 passed**, 4 existing `jsonschema.RefResolver`
  deprecation warnings.
- `python -m pytest backend -q` — **46 passed**.
- `python -m ml.modeling.audit_creator_alignment` — completed with the counts
  above; the report contains counts only, not creator identities.

## Recommended commit

`fix(ml): validate creator identity and gate historical lookups`
