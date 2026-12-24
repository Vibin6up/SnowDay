"""Short hair: a neat close crop, a little fuller on top, with a rounded hairline and a small lifted front edge."""
from clay import *
import _hair as H

ASSET = H.asset("crop", "Close crop (short)", "short")


def build(lod, variant):
    base = H.shell(0.020, face=ell((0.0, 0.040, 0.210), (0.176, 0.212, 0.212)))
    top = I(0.030, lambda p: H.sd(p) - 0.034, ell((0, 0.330, 0.000), (0.190, 0.150, 0.230)))      # fuller on top
    front = cap((-0.075, 0.292, 0.158), (0.075, 0.292, 0.158), 0.036)                              # the lifted front edge
    f = U(0.030, base, top)
    f = U(0.022, f, front)
    f = cut(0.020, cut(0.012, f, H.EARS), H.NAPE)
    return H.make(f, variant, lod, tris=(900, 440, 96), seed=5, bumpy=0.0035, grain=0.06, light=0.40)
