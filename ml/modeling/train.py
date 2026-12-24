import json
import numpy as np
from catboost import CatBoostRegressor
from .data_loader import FEATURES, CATS, features, DEMO, REAL, ROOT, load
from .calibrate import radius

def train(real=False):
    frames,meta = load(REAL if real else DEMO,real=real)
    tr,val,cal = (frames[k] for k in ('train','validation','calibration'))
    model = CatBoostRegressor(iterations=500,depth=6,learning_rate=.05,loss_function='RMSE',
        random_seed=42,verbose=False,thread_count=2,allow_writing_files=False)
    model.fit(features(tr),np.log1p(tr.target_views),cat_features=CATS,
        eval_set=(features(val),np.log1p(val.target_views)),early_stopping_rounds=40)
    q = radius(cal.target_views.to_numpy(),model.predict(features(cal)))
    dest = ROOT/'artifacts'/'ml' if real else DEMO/'run'
    dest.mkdir(parents=True,exist_ok=True)
    if real and any(dest.iterdir()):
        raise FileExistsError('Archive previous real run before training again')
    model.save_model(str(dest/'model.cbm'))
    info = dict(source_manifest=meta,features=FEATURES,calibration_radius=q,nominal_coverage=.8,
                trees=model.tree_count_,rows={k:len(v) for k,v in frames.items()},
                importance=dict(zip(FEATURES,model.feature_importances_.tolist())))
    (dest/'model_metadata.json').write_text(json.dumps(info,indent=2),encoding='utf-8')
    np.testing.assert_allclose(model.predict(features(val)),restore(dest)[0].predict(features(val)))
    return dest

def restore(dest):
    info = json.loads((dest/'model_metadata.json').read_text(encoding='utf-8'))
    model = CatBoostRegressor()
    model.load_model(str(dest/'model.cbm'))
    if model.feature_names_!=FEATURES or info['features']!=FEATURES:
        raise ValueError('Incompatible model schema')
    return model,info
