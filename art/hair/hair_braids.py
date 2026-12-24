"""Braids: hair drawn back smooth from a centre parting into two plaits that hang behind the ears, each a chain of
plump crossings with a bead at the end, and a soft short fringe."""
import numpy as np
from clay import *
import _hair as H

ASSET = H.asset("braids", "Two braids", "braids")
BEAD = (0.196, -0.128, -0.068)


def build(lod, variant):
    base = H.shell(0.022, face=ell((0.0, 0.030, 0.215), (0.172, 0.222, 0.208)), nape=False)
    back = ell((0, 0.130, -0.165), (0.180, 0.150, 0.090))
    fringe = sym(path([(0.012, 0.330, 0.170), (0.070, 0.290, 0.196), (0.128, 0.252, 0.170)], [0.040, 0.038, 0.022]))
    f = U(0.030, base, back)
    f = U(0.014, f, fringe)
    f = H.part_line(f, z0=0.13, z1=-0.16)
    f = cut(0.020, cut(0.012, f, H.EARS), H.NAPE)
    plait = None
    n = 5
    for i in range(n):
        t = i / (n - 1)
        c = (0.186 + 0.010 * t + (0.010 if i % 2 else -0.010), 0.058 - 0.150 * t, -0.092 + 0.024 * t)
        b = ell(c, (0.036 - 0.004 * t, 0.030, 0.036 - 0.004 * t), rot=(0, 0, 0.5 if i % 2 else -0.5))
        plait = b if plait is None else U(0.008, plait, b)
    plait = U(0.006, plait, ell(BEAD, (0.024, 0.024, 0.024)), ell((BEAD[0], BEAD[1] - 0.034, BEAD[2]), (0.018, 0.026, 0.018)))
    f = U(0.012, f, sym(plait))
    p = H.make(f, variant, lod, seed=53, ties=[(BEAD, 0.027)], light=0.45)
    # each plait hangs from behind the ear and swings on its own sway bone, more toward the bead
    return H.sway(p, side=lambda v: sstep(0.075, -0.075, v[:, 1]) * sstep(0.120, 0.150, np.abs(v[:, 0])) * (v[:, 2] < 0.0) * 0.95)
