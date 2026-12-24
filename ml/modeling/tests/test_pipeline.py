import numpy as np
import pytest
from ml.modeling.data_loader import load,features
from ml.modeling.fixtures.generate_test_data import generate
from ml.modeling.calibrate import radius
from ml.modeling.run import demo

def test_demo():
    r=demo()
    assert r['comparison']['common_rows']==48
    e=r['example']
    assert e['synthetic'] and 0<=e['lower_views']<=e['predicted_views']<=e['upper_views']

def test_reject_synthetic(tmp_path):
    generate(tmp_path)
    with pytest.raises(ValueError): load(tmp_path,real=True)

def test_overlap(tmp_path):
    generate(tmp_path)
    d=load(tmp_path)[0]['train']
    d.loc[d.index[-1],'target_observed_at']+=__import__('pandas').Timedelta(days=14)
    d.to_parquet(tmp_path/'train.parquet',index=False)
    with pytest.raises(ValueError,match='overlap'): load(tmp_path)

def test_no_target(tmp_path):
    generate(tmp_path)
    frames,_=load(tmp_path)
    assert 'test' not in frames
    d=frames['train']
    assert features(d).equals(features(d.assign(target_views=0)))

def test_small_calibration():
    with pytest.raises(ValueError): radius(np.zeros(2),np.zeros(2))

def test_quantile():
    assert radius(np.zeros(5),np.arange(5))==4
