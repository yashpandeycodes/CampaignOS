# Data Sources (Member 1A)

## Active Dataset: Trending YouTube Video Statistics (`USvideos.csv`)

- **Local raw path:** `data/raw/USvideos.csv` (kept unmodified)
- **Origin:** Originally published on Kaggle (*Trending YouTube Video Statistics*, datasnaek/youtube-new).
- **Download mirror used:** `https://raw.githubusercontent.com/bfeldhau/CS620Project/master/USvideos.csv`
- **License / Terms:** Public dataset originally distributed on Kaggle (CC0 / Public Domain on Kaggle; verify terms before commercial redistribution).
- **Key raw columns:** `video_id`, `trending_date`, `title`, `channel_title`, `category_id`, `publish_time`, `tags`, `views`, `likes`, `dislikes`, `comment_count`, `thumbnail_link`, `comments_disabled`, `ratings_disabled`, `video_error_or_removed`, `description`.

## Rejected Candidate

- `luminati-io/YouTube-dataset-sample` (`Youtube-dataset-sample.csv`, 1,000 rows): Verified to contain **comments** (`comment_id`, `comment_text`, `username`, etc.), not video view histories. Removed from `data/raw/`.

## Target Definition & Schema Mapping (`1b-v1`)

| `1b-v1` column | Mapping from `USvideos.csv` |
|---|---|
| `post_id` | `video_id` (deduplicated, earliest valid snapshot kept) |
| `creator_id` | `channel_title` (any leading `DEMO_` normalized to `CH_`) |
| `prediction_at` | `publish_time` (UTC) |
| `published_at` | `publish_time` (UTC) |
| `target_observed_at` | `trending_date` at `23:59:59Z` (UTC) |
| `target_views` | `views` at earliest observed `trending_date` (non-negative integer) |
| `topic` | `category_id` mapped to category name (`unknown` if missing/unmapped) |
| `format` | `"video"` (dataset does not distinguish Shorts vs. long-form) |
| `recent_mean_views` | Mean of up to 5 latest strictly past observed videos (`target_observed_at <= prediction_at`) |
| `recent_median_views` | Median of up to 5 latest strictly past observed videos |
| `history_count` | Count of strictly past observed videos for the creator |
| `day_of_week` | `published_at.dt.dayofweek` (0 = Monday, 6 = Sunday) |

## Honest Limitations

1. **Trending selection bias:** Only videos that reached YouTube's US Trending tab appear in this dataset. It does not represent average/non-trending uploads.
2. **Variable observation horizon:** `trending_date - publish_time` is not a fixed 7-day window; we keep snapshots within `(0, 30]` days after publication so chronological splits have clean, non-overlapping outcome windows.
3. **Single format:** All entries are labeled `"video"` because the dataset lacks a Shorts vs. long-form indicator.
4. **Channel title as creator ID:** `channel_title` is used as `creator_id` because `channel_id` is not present in `USvideos.csv`.
5. **Cold-start rows:** Videos without an earlier observed trending video from the same channel get `history_count = 0`, `recent_mean_views = 0.0`, `recent_median_views = 0.0`.
