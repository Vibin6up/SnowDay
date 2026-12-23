"""Shared maker for the study hair (file names that start with _ are helpers, not assets)."""
import numpy as np
from clay import *
import kitspec as K

SK = K.FIT_SKULL


def _sd(p):
    """Distance from points to the contract's fit skull (the same first-order formula the checker uses)."""
    q = p - A(*SK["centre"])
    r = A(*SK["radii"])
    k0 = np.linalg.norm(q / r, axis=1)
    k1 = np.maximum(np.linalg.norm(q / (r * r), axis=1), 1e-9)
    return k0 * (k0 - 1.0) / k1


def make(variant, lod):
    """One honest, simple style: a short side-parted cut. A thin base layer with a clean hairline, and on it a few LARGE
    clay locks: three that sweep across the forehead from the part, one down the other temple, a full back, a small
    tuft at the crown. The grooves between the locks are what makes it read as hair, so they are kept and shaded."""
    cap_ = variant == "cap"
    base = lambda p: _sd(p) - 0.026
    # the face opening: a clean hairline high on the forehead, in front of the ears at the sides
    base = cut(0.012, base, ell((0.0, 0.035, 0.205), (0.182, 0.225, 0.215)))
    top = ell((-0.010, 0.350, -0.030), (0.170, 0.085, 0.185), rot=(0.0, 0.0, 0.06))          # volume on top, a little to one side
    back = ell((0, 0.085, -0.180), (0.172, 0.125, 0.090))
    lockA = path([(-0.070, 0.385, 0.060), (0.010, 0.345, 0.165), (0.085, 0.300, 0.190), (0.150, 0.245, 0.140)], [0.062, 0.058, 0.046, 0.024])
    lockB = path([(-0.085, 0.375, 0.085), (-0.040, 0.320, 0.190), (0.015, 0.272, 0.215), (0.062, 0.236, 0.208)], [0.050, 0.048, 0.036, 0.018])
    lockC = path([(-0.095, 0.370, 0.050), (-0.130, 0.305, 0.130), (-0.168, 0.245, 0.105), (-0.190, 0.190, 0.070)], [0.052, 0.046, 0.034, 0.018])
    lockD = path([(0.120, 0.330, 0.050), (0.178, 0.255, 0.060), (0.196, 0.172, 0.062)], [0.052, 0.040, 0.020])   # over the other ear
    f = U(0.034, base, top, back)
    f = U(0.010, f, lockA)                                          # small blends: the locks stay separate shapes
    f = U(0.010, f, lockB)
    f = U(0.012, f, lockC, lockD)
    if not cap_:
        f = U(0.014, f, cap((-0.030, 0.415, -0.070), (0.020, 0.468, -0.118), 0.036, 0.010))    # the tuft: the silhouette's signature
    f = cut(0.012, f, sym(ell((0.232, 0.080, -0.018), (0.050, 0.064, 0.050))))          # the ears stay free
    f = cut(0.020, f, plane((0, 1, -0.25), -0.012))                                       # trimmed at the nape
    if cap_:
        # under a hat: everything above the hat line is pressed flat (contract: at most cap_hair_max outside the skull)
        press = K.FIT["cap_hair_max"] - 0.006
        below = lambda p: p[:, 1] - (K.HAT_LINE_Y0 + K.HAT_LINE_SLOPE * p[:, 2] - 0.012)    # < 0 below the hat line
        f0 = f
        f = lambda p: np.maximum(f0(p), np.minimum(_sd(p) - press, below(p)))
    f = handmade(f, 0.0025, 0.12, 11)
    p = mesh(f, (-0.30, -0.08, -0.32), (0.30, 0.52, 0.30), Q(1380, 640, 185), vox=Q(0.0060, 0.0072, 0.009))
    p = fix_winding(compact(drop_hidden(p, lambda v: _sd(v) - 0.002, 0.004)))
    d = _sd(p["v"])                                                # nothing may sink into the head (contract: hair_min outside the skull)
    g = grad(_sd, p["v"], 0.002)
    p["v"] = p["v"] + g * np.maximum(K.FIT["hair_min"] + 0.001 - d, 0.0)[:, None]
    if cap_:                                                       # and under a cap nothing above the hat line may stand proud
        d = _sd(p["v"])
        over = np.maximum(d - (K.FIT["cap_hair_max"] - 0.002), 0.0) * (p["v"][:, 1] > K.HAT_LINE_Y0 + K.HAT_LINE_SLOPE * p["v"][:, 2])
        p["v"] = p["v"] - g * over[:, None]
    lightness = sstep(0.10, 0.42, p["v"][:, 1]) * np.clip(p["n"][:, 1] * 0.7 + 0.5, 0, 1)   # lighter where a lock turns up to the light
    paint(p, slot="hair", slot2="hair_light", mix=lightness * 0.55, fam="hair")
    bake_ao(p, dist=0.07, rays=Q(32, 24, 16), strength=0.60)                               # the grooves between the locks
    smooth_ao(p, 1)
    return fix_winding(p)
