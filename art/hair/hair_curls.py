"""Curly hair: short sides and a full mop of big round curls on top and over the forehead."""
import numpy as np
from clay import *
import _hair as H

ASSET = H.asset("curls", "Curly top", "curly")
CURLS = [(0.0, 0.405, 0.050, 0.064), (0.092, 0.388, 0.085, 0.058), (0.156, 0.332, 0.060, 0.054), (0.0, 0.345, 0.172, 0.056), (0.082, 0.318, 0.176, 0.046),
         (0.166, 0.362, -0.050, 0.060), (0.0, 0.428, -0.060, 0.066), (0.100, 0.372, -0.150, 0.062), (0.0, 0.315, -0.212, 0.062), (0.172, 0.262, -0.112, 0.052),
         (0.050, 0.420, 0.000, 0.050), (0.120, 0.290, 0.150, 0.040)]


def build(lod, variant):
    base = H.shell(0.018)
    f = base
    for i, (x, y, z, r) in enumerate(CURLS):
        k = 0.92 + 0.16 * ((i * 7) % 5) / 4                        # no two curls the same size
        b = ell((x, y, z), (r * k, r * k * 0.94, r * k))
        if x:
            b = (lambda p, a=b, c=ell((-x, y + 0.006, z - 0.008), (r / k, r / k * 0.94, r / k)): np.minimum(a(p), c(p)))
        f = U(0.014, f, b)
    f = cut(0.020, cut(0.012, f, H.EARS), H.NAPE)
    return H.make(f, variant, lod, seed=31, bumpy=0.0045, grain=0.07)
