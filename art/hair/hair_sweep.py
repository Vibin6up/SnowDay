"""Straight hair: a short side-parted cut. Three large locks sweep across the forehead from the part, one comes down
the other temple, a full back, a small tuft at the crown (the silhouette's signature; it goes under a hat)."""
from clay import *
import _hair as H

ASSET = H.asset("sweep", "Side-swept (straight)", "straight")


def build(lod, variant):
    base = H.shell(0.026, ears=False, nape=False)
    top = ell((-0.010, 0.350, -0.030), (0.170, 0.085, 0.185), rot=(0.0, 0.0, 0.06))
    back = ell((0, 0.085, -0.180), (0.172, 0.125, 0.090))
    lockA = path([(-0.070, 0.385, 0.060), (0.010, 0.345, 0.165), (0.085, 0.300, 0.190), (0.150, 0.245, 0.140)], [0.062, 0.058, 0.046, 0.024])
    lockB = path([(-0.085, 0.375, 0.085), (-0.040, 0.320, 0.190), (0.015, 0.272, 0.215), (0.062, 0.236, 0.208)], [0.050, 0.048, 0.036, 0.018])
    lockC = path([(-0.095, 0.370, 0.050), (-0.130, 0.305, 0.130), (-0.168, 0.245, 0.105), (-0.190, 0.190, 0.070)], [0.052, 0.046, 0.034, 0.018])
    lockD = path([(0.120, 0.330, 0.050), (0.178, 0.255, 0.060), (0.196, 0.172, 0.062)], [0.052, 0.040, 0.020])
    f = U(0.034, base, top, back)
    f = U(0.010, f, lockA)
    f = U(0.010, f, lockB)
    f = U(0.012, f, lockC, lockD)
    if variant in ("open", "band"):
        f = U(0.014, f, cap((-0.030, 0.415, -0.070), (0.020, 0.468, -0.118), 0.036, 0.010))
    f = cut(0.020, cut(0.012, f, H.EARS), H.NAPE)
    return H.make(f, variant, lod, seed=11)
