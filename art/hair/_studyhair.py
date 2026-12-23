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
    cap_ = variant == "cap"
    thick = 0.036
    shell = lambda p: _sd(p) - thick
    # a side-swept fringe and a lifted crown: the silhouette must not be a helmet
    fringe = ell((0.055, 0.262, 0.150), (0.135, 0.050, 0.085), rot=(0.25, 0.0, -0.22))
    crown = ell((-0.030, 0.375, -0.050), (0.120, 0.060, 0.130), rot=(0.0, 0.3, 0.10))
    tuft = cap((-0.070, 0.400, -0.020), (-0.130, 0.455, -0.050), 0.040, 0.012)
    back = ell((0, 0.070, -0.185), (0.165, 0.110, 0.085))
    f = U(0.030, shell, fringe)
    f = U(0.040, f, crown, back)
    if not cap_:
        f = U(0.022, f, tuft)
    # the face opening: hairline high on the forehead, in front of the ears at the sides, short at the nape
    face = ell((0.0, 0.040, 0.200), (0.178, 0.212, 0.215))
    f = cut(0.016, f, face)
    f = cut(0.012, f, sym(ell((0.232, 0.080, -0.018), (0.050, 0.064, 0.050))))          # the ears stay free
    f = cut(0.020, f, plane((0, 1, -0.25), -0.012))                                       # trimmed at the nape
    if cap_:
        # under a hat: everything above the hat line is pressed flat (contract: at most cap_hair_max outside the skull)
        press = K.FIT["cap_hair_max"] - 0.006
        below = lambda p: p[:, 1] - (K.HAT_LINE_Y0 + K.HAT_LINE_SLOPE * p[:, 2] - 0.012)    # < 0 below the hat line
        f0 = f
        f = lambda p: np.maximum(f0(p), np.minimum(_sd(p) - press, below(p)))
    f = handmade(f, 0.0045, 0.10, 11)
    p = mesh(f, (-0.30, -0.08, -0.32), (0.30, 0.50, 0.30), Q(1050, 480, 150), vox=Q(0.0065, 0.0075, 0.009))
    p = fix_winding(compact(drop_hidden(p, lambda v: _sd(v) - 0.002, 0.004)))
    d = _sd(p["v"])                                                # nothing may sink into the head (contract: hair_min outside the skull)
    g = grad(_sd, p["v"], 0.002)
    p["v"] = p["v"] + g * np.maximum(K.FIT["hair_min"] + 0.001 - d, 0.0)[:, None]
    if cap_:                                                       # and under a cap nothing above the hat line may stand proud
        d = _sd(p["v"])
        over = np.maximum(d - (K.FIT["cap_hair_max"] - 0.002), 0.0) * (p["v"][:, 1] > K.HAT_LINE_Y0 + K.HAT_LINE_SLOPE * p["v"][:, 2])
        p["v"] = p["v"] - g * over[:, None]
    streak = noise(p["v"] * A(7.0, 0.9, 1.2), 0.085, 5)                                     # long soft streaks: lighter locks
    paint(p, slot="hair", slot2="hair_light", mix=sstep(0.40, 0.80, streak) * 0.60, fam="hair")
    shade(p, 0.86, 1.0)
    return fix_winding(p)
