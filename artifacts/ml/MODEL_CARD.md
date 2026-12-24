# CampaignOS Model Card — `catboost_quantile_log1p` `v1.0.0`

- **Type:** 3 CatBoost Quantile Regressors (`alpha = 0.10, 0.50, 0.90`) on `log1p(target_views)` + split conformal interval adjustment (`q_hat_log1p = 0.108091`)
- **Dataset:** Real public *Trending YouTube Video Statistics* (`USvideos.csv` mirror, Kaggle origin) — `train=3,437`, `validation=682`, `calibration=576`, `test=821`
- **Fingerprint:** `09b4eb71295752705e472ebefeac9d2afab4177b7a818af795dea62744a48eb2`
- **Features (cutoff-safe, zero post-hoc follower counts):** `recent_mean_views`, `recent_median_views`, `history_count`, `day_of_week`, `topic`, `format`
- **Target:** Cumulative views at earliest observed `trending_date` snapshot within `(0, 30]` days after `publish_time` (UTC)

## Held-Out Test Metrics (`n = 821`, `2018-04-23` to `2018-06-14`)

| Segment | Model | MAE | RMSE | WAPE | Coverage (80% nom.) | Median Width |
|---|---|---:|---:|---:|---:|---:|
| Overall (`n=821`) | **CatBoost Quantile (calibrated)** | 1,123,116.83 | **2,887,717.24** | 72.84% | 75.88% | 1,386,875 |
| Overall (`n=821`) | Recent Mean Baseline | 1,124,626.38 | 2,966,396.01 | 72.94% | — | — |
| Overall (`n=821`) | Recent Median Baseline | **1,119,751.54** | 2,998,008.15 | **72.62%** | — | — |
| Warm History (`n=708`) | **CatBoost Quantile (calibrated)** | **982,441.07** | **2,569,948.77** | **67.86%** | 78.11% | 1,472,111 |
| Warm History (`n=708`) | Recent Mean Baseline | 989,354.87 | 2,675,394.48 | 68.33% | — | — |
| Warm History (`n=708`) | Recent Median Baseline | 983,701.98 | 2,715,948.49 | 67.94% | — | — |
| Cold Start (`n=113`) | CatBoost Quantile (calibrated) | 2,004,518.94 | 4,382,348.98 | 94.03% | 61.95% | 1,315,226 |
| Cold Start (`n=113`) | Train-Median Fallback (`161,364`) | **1,972,168.25** | **4,368,751.70** | **92.51%** | — | — |

*(Uncalibrated overall coverage: `72.96%`, median width `1,224,917`.)*

## Honest Limitations
1. **Trending selection bias:** Dataset only contains videos that reached YouTube's US Trending tab.
2. **Variable horizon:** Observation lag spans `0.46`–`28.17` days (median ~`2.1` days) — not a fixed 7-day or 30-day window.
3. **Cold-start underperformance:** On creators with zero prior trending history (`n=113`), the model trails the constant train-median fallback and achieves `61.95%` coverage.
4. **Distribution shift:** Overall test coverage (`75.88%`) is slightly below the nominal `80%` target (`78.11%` on warm history).
5. **Channel title proxy:** `creator_id` uses `channel_title` because `channel_id` is absent in `USvideos.csv`.
