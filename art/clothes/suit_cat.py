"""Snow Kitty plush animal onesie body: cozy fleece onesie with oval tummy patch and playful
S-curved upturned kitty tail rigged to hips.
Slots: main (kitty coat), trim (belly & wrist cuffs), fluff (tail tip)."""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
import numpy as np
from clay import *
import _rig as G
import _suit as S

ASSET = dict(id="suit_cat", cls="coat", version=1, title="Snow Kitty onesie", slot="torso", covers=S.COVERS)


def make_cat_tail(lod):
    """Graceful S-curved upturned plush kitty tail anchored cleanly at lower back."""
    pts = [
        (0.0, 0.785, -0.150),
        (0.0, 0.740, -0.255),
        (0.0, 0.775, -0.365),
        (0.0, 0.885, -0.435),
        (0.0, 1.015, -0.420),
        (0.0, 1.095, -0.355),
    ]
    rads = [0.042, 0.038, 0.036, 0.035, 0.033, 0.024]
    if lod == 1:
        pts = [pts[0], pts[2], pts[4], pts[5]]
        rads = [0.042, 0.036, 0.033, 0.024]
    elif lod == 2:
        pts = [pts[0], pts[2], pts[5]]
        rads = [0.040, 0.035, 0.024]
    tail = tube(pts, rads, Q(8, 6, 4), closed=False)
    paint(tail, slot="main", fam="wool")
    paint(tail, slot="fluff", fam="wool", where=tail["v"][:, 1] > 1.01)
    weights(tail, hips=0.85, spine=0.15)
    return tail


def build(lod):
    parts = S.make_onesie_base(lod, belly=True, seed=111)
    parts.append(make_cat_tail(lod))
    return S.finish_onesie(parts, lod)


def sockets():
    return {"hood": (0.0, 1.33, -0.11)}
