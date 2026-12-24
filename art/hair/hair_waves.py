"""Wavy hair: a chin-length bob with a centre parting. Two curtains fall from the parting past the cheeks in soft
waves, the back is full, the ends flick out. It covers the ears (headphone cups sit on top of it, pressed)."""
import numpy as np
from clay import *
import _hair as H

ASSET = H.asset("waves", "Wavy bob", "wavy")


def build(lod, variant):
    base = H.shell(0.028, face=ell((0.0, 0.020, 0.230), (0.150, 0.232, 0.200)), ears=False, nape=False)
    back = ell((0, 0.110, -0.130), (0.218, 0.215, 0.130))
    cur = sym(path([(0.030, 0.405, 0.040), (0.120, 0.360, 0.110), (0.196, 0.265, 0.110), (0.232, 0.150, 0.075), (0.238, 0.040, 0.050), (0.226, -0.045, 0.040)],
                   [0.050, 0.060, 0.062, 0.060, 0.062, 0.046]))
    wave = sym(U(0.012, ell((0.246, 0.200, 0.040), (0.040, 0.050, 0.070)), ell((0.252, 0.075, -0.010), (0.046, 0.052, 0.085)),
                 ell((0.236, -0.045, -0.040), (0.056, 0.042, 0.090))))
    flick = ell((0, -0.050, -0.165), (0.185, 0.045, 0.075))
    f = U(0.040, base, back)
    f = U(0.018, f, cur)
    f = U(0.016, f, wave, flick)
    f = H.part_line(f, z0=0.17, z1=-0.06)
    f = cut(0.015, f, plane((0, 1, 0), -0.092))
    p = H.make(f, variant, lod, seed=23, bumpy=0.004, grain=0.10)
    # the ends of the bob move: the two curtains on the side sway bones, the flick at the back on the tail bone
    return H.sway(p, side=lambda v: 0.55 * sstep(0.070, -0.075, v[:, 1]) * sstep(0.110, 0.170, np.abs(v[:, 0])),
                  back=lambda v: 0.55 * sstep(0.050, -0.075, v[:, 1]) * sstep(-0.060, -0.140, v[:, 2]))
