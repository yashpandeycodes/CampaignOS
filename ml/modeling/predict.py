import pandas as pd
from .train import restore
from .data_loader import features
from .calibrate import bounds

def predict_row(row,dest):
    """Requires features already computed as of the planned publication."""
    model,info = restore(dest)
    z = model.predict(features(pd.DataFrame([row])))
    low,mid,high = [round(float(a[0])) for a in bounds(z,info['calibration_radius'])]
    usual = row['recent_mean_views']
    return dict(synthetic=info['source_manifest']['synthetic'],creator_id=row['creator_id'],
        predicted_views=mid,lower_views=low,upper_views=high,
        usual_views=None if pd.isna(usual) else float(usual),
        predicted_uplift_percent=round(100*(mid/float(usual)-1),2) if pd.notna(usual) and usual>0 else None,
        warnings=['Sparse history'] if row['history_count']<5 else [])
