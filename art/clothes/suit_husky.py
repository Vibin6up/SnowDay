"""Sled Husky plush animal onesie body: sleek sled-dog fleece onesie with a snowy belly blaze,
plush winter neck ruff, and a signature curled plumed husky tail arcing boldly up over the hips.
Slots: main (slate husky coat), trim (snowy belly & cuffs), fluff (plush ruff & snowy tail plume)."""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
import numpy as np
from clay import *
import _rig as G
import _suit as S

ASSET = dict(id="suit_husky", cls="coat", version=1, title="Sled Husky onesie", slot="torso", covers=S.COVERS)


def make_husky_tail(lod):
    """Boldly curled plush sled-husky tail arching up and curling forward over the lower back."""
    pts = [
        (0.0, 0.795, -0.155),
        (0.0, 0.820, -0.265),
        (0.0, 0.905, -0.355),
        (0.0, 1.020, -0.375),
        (0.0, 1.115, -0.320),
        (0.0, 1.135, -0.235),
    ]
    rads = [0.048, 0.068, 0.082, 0.076, 0.056, 0.024]
    if lod == 1:
        pts = [pts[0], pts[2], pts[4], pts[5]]
        rads = [0.048, 0.082, 0.056, 0.024]
    elif lod == 2:
        pts = [pts[0], pts[2], pts[5]]
        rads = [0.046, 0.078, 0.024]
    tail = tube(pts, rads, Q(9, 6, 4), closed=False)
    if lod == 0:
        wobble(tail, 0.0045, 0.055, 512)
        G.recalc_normals(tail)
    paint(tail, slot="main", fam="wool")
    # Snowy husky plume along the underside/curled tip
    paint(tail, slot="fluff", fam="wool", where=(tail["v"][:, 1] > 1.015) | (tail["v"][:, 2] > -0.265))
    weights(tail, hips=0.78, spine=0.22)
    return tail


def make_sled_ruff(lod):
    """Fluffy winter sled-dog chest & shoulder mane ruff."""
    if lod == 2:
        return []
    n = Q(12, 8)
    ring = [
        (np.sin(a) * 0.126, 1.325 - 0.032 * np.cos(a), -0.010 + np.cos(a) * 0.118)
        for a in np.linspace(0.0, 2.0 * np.pi, n, endpoint=False)
    ]
    rads = [0.036 + 0.012 * max(0.0, float(np.cos(a))) for a in np.linspace(0.0, 2.0 * np.pi, n, endpoint=False)]
    ruff = tube(ring, rads, Q(5, 4), closed=True)
    paint(ruff, slot="fluff", fam="wool")
    weights(ruff, chest=0.80, neck=0.20)
    return [ruff]


def build(lod):
    parts = S.make_onesie_base(lod, belly=True, plump=1.00, seed=511)
    parts += make_sled_ruff(lod)
    parts.append(make_husky_tail(lod))
    return S.finish_onesie(parts, lod)


def sockets():
    return {"hood": (0.0, 1.33, -0.11)}
