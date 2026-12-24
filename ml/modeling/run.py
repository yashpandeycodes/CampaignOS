import argparse,json
import numpy as np
from .data_loader import load,DEMO,REAL,features
from .fixtures.generate_test_data import generate
from .train import train,restore
from .calibrate import bounds
from .baseline import compare
from .predict import predict_row

def demo():
    generate()
    dest=train()
    frames,_=load(DEMO,include_test=True)
    test=frames['test']
    model,info=restore(dest)
    low,mid,high=bounds(model.predict(features(test)),info['calibration_radius'])
    y=test.target_views.to_numpy()
    result=dict(label='SYNTHETIC ONLY - software check, never submission evidence',
        split_rows={k:len(v) for k,v in frames.items()},comparison=compare(test,mid),
        coverage=float(np.mean((low<=y)&(y<=high))),median_width=float(np.median(high-low)),
        example=predict_row(test.iloc[0].to_dict(),dest))
    (dest/'demo.json').write_text(json.dumps(result,indent=2),encoding='utf-8')
    return result

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('action',choices=['demo','check-real','fit-real'])
    action=p.parse_args().action
    if action=='demo':
        print(json.dumps(demo(),indent=2))
    elif action=='check-real':
        frames,_=load(REAL,real=True)
        print('Schema and boundary checks passed. Final test unopened.',{k:len(v) for k,v in frames.items()})
    else:
        print('Saved model and calibration. Final test unopened.',train(real=True))
