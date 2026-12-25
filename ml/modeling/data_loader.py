"""Provisional input agreement. Only explicitly named features reach CatBoost."""
from pathlib import Path
import json
import numpy as np
import pandas as pd
from ml.modeling.temporal_validation import (
    validate_chronological_split_boundaries,
    validate_utc_timestamp,
)

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
REAL = ROOT/'data'/'processed'
DEMO = HERE/'_local'/'synthetic'
SPLITS = ['train','validation','calibration','test']
CATS = ['topic','format']
NUM = ['recent_mean_views','recent_median_views','history_count','day_of_week']
FEATURES = NUM + CATS
DATES = ['prediction_at','published_at','target_observed_at']

def features(df):
    x = df[FEATURES].copy()
    for col in CATS:
        x[col] = x[col].astype('string').fillna('unknown').astype(str)
    for col in NUM:
        x[col] = pd.to_numeric(x[col],errors='raise').astype(float)
        if np.isinf(x[col]).any() or (x[col]<0).any():
            raise ValueError('Invalid '+col)
    if x.history_count.isna().any() or not x.day_of_week.isin(range(7)).all():
        raise ValueError('Check history_count and day_of_week')
    return x

def load(folder, real=False, include_test=False):
    folder = Path(folder)
    meta = json.loads((folder/'split_manifest.json').read_text(encoding='utf-8-sig'))
    if meta.get('synthetic') is not (not real) or meta.get('schema_version')!='1b-v1':
        raise ValueError('Wrong data mode or schema version')
    if real and (folder.resolve()!=REAL.resolve() or not all(meta.get(k) for k in
                  ['source','target_definition','dataset_fingerprint']) or meta.get('reviewed') is not True):
        raise ValueError('Real inputs require reviewed source, target and fingerprint in data/processed')
    frames = {}
    seen = set()
    for name in SPLITS if include_test else SPLITS[:-1]:
        d = pd.read_parquet(folder/(name+'.parquet'))
        if d.empty or d[['post_id','creator_id']].isna().any().any():
            raise ValueError('Missing rows or IDs in '+name)
        if real and ('synthetic' in d or d.creator_id.astype(str).str.startswith('DEMO_').any()):
            raise ValueError('Fixture marker in real input')
        ids = set(d.post_id)
        if len(ids)!=len(d) or ids & seen:
            raise ValueError('Repeated post')
        seen.update(ids)
        for c in DATES:
            d[c] = pd.to_datetime(
                [
                    validate_utc_timestamp(value, field_name=f'{name}.{c}')
                    for value in d[c].tolist()
                ],
                utc=True,
            )
        if d[DATES].isna().any().any() or (d.prediction_at>d.published_at).any() or (d.published_at>=d.target_observed_at).any():
            raise ValueError('Invalid timestamps')
        y = pd.to_numeric(d.target_views,errors='raise').astype(float)
        if not np.isfinite(y).all() or (y<0).any() or (y%1!=0).any():
            raise ValueError('Invalid target')
        d['target_views'] = y
        features(d)
        frames[name] = d
    validate_chronological_split_boundaries(frames)
    return frames,meta
