import numpy as np
def compare(df,point):
    mask = df[['recent_mean_views','recent_median_views']].notna().all(axis=1).to_numpy()
    if not mask.any():
        raise ValueError('No common baseline rows')
    y = df.target_views.to_numpy()[mask]
    result = {'common_rows':len(y)}
    for name,pred in [('catboost',point),('mean',df.recent_mean_views),('median',df.recent_median_views)]:
        error = np.abs(y-np.asarray(pred)[mask])
        result[name] = dict(mae=float(error.mean()),rmse=float(np.sqrt((error**2).mean())),
            wape_pct=float(100*error.sum()/y.sum()) if y.sum() else None)
    return result
