import math
import numpy as np

def radius(actual, estimate, coverage=.80):
    residuals = np.abs(np.log1p(actual)-estimate)
    k = math.ceil((len(residuals)+1)*coverage)
    if not 1<=k<=len(residuals) or not np.isfinite(residuals).all():
        raise ValueError('Insufficient or invalid calibration data')
    return float(np.sort(residuals)[k-1])

def bounds(z,q):
    return tuple(np.maximum(0,np.expm1(z+shift)) for shift in (-q,0,q))
