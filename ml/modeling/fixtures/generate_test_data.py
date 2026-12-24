"""Entirely fictional posts. Never used for hackathon results."""
import json
import numpy as np
import pandas as pd
from ..data_loader import DEMO, SPLITS

def generate(folder=DEMO):
    folder.mkdir(parents=True,exist_ok=True)
    rng = np.random.default_rng(42)
    rows = []
    for i in range(12):
        history = []
        base = rng.integers(2000,40000)
        for j in range(30):
            date = pd.Timestamp('2024-01-01',tz='UTC')+pd.Timedelta(days=10*j,hours=i)
            recent = history[-5:]
            topic = rng.choice(['tutorial','review','routine'])
            views = int(base*(1.3 if topic=='review' else 1)*rng.lognormal(0,.25))
            rows.append(dict(creator_id=f'DEMO_{i}',post_id=f'DEMO_{i}_{j}',synthetic=True,
                published_at=date,prediction_at=date-pd.Timedelta(hours=1),
                target_observed_at=date+pd.Timedelta(days=7),
                recent_mean_views=np.mean(recent) if recent else np.nan,
                recent_median_views=np.median(recent) if recent else np.nan,
                history_count=len(history),day_of_week=date.dayofweek,topic=topic,
                format=rng.choice(['short','long']),target_views=views))
            history.append(views)
    df = pd.DataFrame(rows).sort_values('prediction_at')
    for name,a,b in zip(SPLITS,[0,216,252,312],[216,252,312,360]):
        df.iloc[a:b].to_parquet(folder/(name+'.parquet'),index=False)
    (folder/'split_manifest.json').write_text(json.dumps(dict(synthetic=True,schema_version='1b-v1',
        target_definition='Fictional seven-day views')),encoding='utf-8')
