"""Polar Cub plush animal onesie body: extra-plush polar bear cub fleece onesie with a cozy oval
belly patch, soft snowy chest ruff, and a big plump fluffy round bear cub tail rigged to hips.
Slots: main (polar cub fleece), trim (belly & cuffs), fluff (fluffy cub tail & chest ruff)."""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
import numpy as np
from clay import *
import _rig as G
import _suit as S

ASSET = dict(id="suit_bear", cls="coat", version=1, title="Polar Cub onesie", slot="torso", covers=S.COVERS)


def make_bear_tail(lod):
    """Big plump round polar cub tail perched snugly at the back of the hips."""
    tail = ball((0.0, 0.808, -0.220), (0.094, 0.088, 0.084), Q(10, 7, 5), Q(7, 5, 3))
    if lod == 0:
        wobble(tail, 0.007, 0.042, 612)
        G.recalc_normals(tail)
    paint(tail, slot="fluff", fam="wool")
    weights(tail, hips=0.90, spine=0.10)
    return tail


def make_cub_ruff(lod):
    """Cozy plush polar-cub neck & upper-chest fleece ruff."""
    if lod == 2:
        return []
    n = Q(12, 8)
    ring = [
        (np.sin(a) * 0.132, 1.320 - 0.036 * np.cos(a), -0.008 + np.cos(a) * 0.122)
        for a in np.linspace(0.0, 2.0 * np.pi, n, endpoint=False)
    ]
    rads = [0.038 + 0.014 * max(0.0, float(np.cos(a))) for a in np.linspace(0.0, 2.0 * np.pi, n, endpoint=False)]
    ruff = tube(ring, rads, Q(6, 4), closed=True)
    if lod == 0:
        wobble(ruff, 0.0045, 0.050, 615)
        G.recalc_normals(ruff)
    paint(ruff, slot="fluff", fam="wool")
    weights(ruff, chest=0.82, neck=0.18)
    return [ruff]


def build(lod):
    parts = S.make_onesie_base(lod, belly=True, plump=1.06, seed=611)
    parts += make_cub_ruff(lod)
    parts.append(make_bear_tail(lod))
    return S.finish_onesie(parts, lod)


def sockets():
    return {"hood": (0.0, 1.33, -0.11)}
