# CampaignOS • Member 1B
Run in PowerShell from the repository root using the existing system Python:

    python -m pip show catboost pandas numpy pyarrow scikit-learn scipy pytest
    python -m pytest ml/modeling/tests -q
    python -m ml.modeling.run demo

Do not create or activate a virtual environment.

## Read the code in this order
1. fixtures/generate_test_data.py builds 12 fictional creators with 30 posts each, spaced ten days apart. Only previous posts inform the last-five mean and median. The fictional target is cumulative seven-day views.
2. data_loader.py checks ID uniqueness, timestamps and split boundaries and selects six permitted fields. This cannot establish the provenance or as-of correctness of precomputed features.
3. baseline.py compares predictions on the same rows. MAE is average absolute error in views. RMSE gives larger misses more weight. WAPE is total absolute error as a percentage of total views.
4. train.py learns log(1 + views) with CatBoost, stops using validation, calibrates on a later period and verifies model reload. Exponentiating the prediction gives a point estimate. Validate arithmetic mean bias before using for budget forecasts.
5. calibrate.py uses the ceil(0.8*(n+1))th smallest absolute log residual for nominal 80% per-post intervals. Check actual coverage and width. No portfolio guarantee.
6. predict.py takes a prepared row. run.py writes a demo report, model and metadata in ml/modeling/_local/synthetic/run. Demo reruns replace these local outputs.

## Proposed handoff to Member 1A
Use data/processed/{train,validation,calibration,test}.parquet and split_manifest.json. UTC timestamps. Required columns:
- Unique anonymized post_id, creator_id, prediction_at, published_at, target_observed_at, target_views (whole nonnegative number).
- recent_mean_views, recent_median_views from up to five outcomes observed before prediction, nullable for new creators. history_count counts all eligible prior outcomes. day_of_week is Monday 0 through Sunday 6. topic and format are prepublication strings, null allowed.
- No synthetic column in real files. Outcomes in each split must be observed before the next split starts. Leave a time gap if needed. Document unavailable fields and revise the agreement together before fitting.
- Manifest keys: schema_version string 1b-v1, synthetic boolean false, reviewed boolean true only after actual review, source, target_definition and dataset_fingerprint as nonempty strings. These are declarations, not automatic verification.
- Separately request as-of subscriber counts for follower-first comparison, a reproducible feature builder for planned posts, and the complete availability rules. Subscriber counts are not used as model inputs here.

## After real data arrives
Review source rights, public status, timing and privacy with 1A. Run:
    
    & $python -m ml.modeling.run check-real
    & $python -m ml.modeling.run fit-real

Both leave test.parquet closed. Only fit after agreeing on the contract and reviewing data. The second command writes artifacts/ml and refuses a nonempty destination. Keep generated files local. Do not overwrite work or push artifacts. Never relabel fixture data as real.

## Remaining milestones
Agree the real schema with 1A. Tune using training and validation only before final calibration. Freeze the model and feature list. Coordinate a blinded same-row LLM baseline with M4. Implement a one-time real test evaluation with per-group failures and interval coverage. Implement predict_creator with the shared feature builder and M2's agreed API. Backtest M2's optimizer vs follower-first under identical budgets, simulated costs, availability and predeclared later-post matching. Report proxy views and spend, not causal sales. Document dataset, model and limits. These steps are outside this starter.
