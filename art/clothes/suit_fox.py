"""Arctic Fox plush animal onesie body: cozy fleece onesie with contrast tummy patch and a big
fluffy snow-tipped Arctic fox brush tail rigged to hips.
Slots: main (fox coat), trim (belly & cuffs), fluff (fluffy snowy tail tip)."""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
import numpy as np
from clay import *
import _rig as G
import _suit as S

ASSET = dict(id="suit_fox", cls="coat", version=1, title="Arctic Fox onesie", slot="torso", covers=S.COVERS)


def make_fox_tail(lod):
    """Big lush pillowy Arctic fox brush tail sweeping gracefully behind the hips."""
    pts = [
        (0.0, 0.785, -0.155),
        (0.0, 0.765, -0.275),
        (0.0, 0.805, -0.405),
        (0.0, 0.885, -0.505),
        (0.0, 0.945, -0.555),
    ]
    rads = [0.048, 0.088, 0.112, 0.082, 0.024]
    if lod == 1:
        pts = [pts[0], pts[2], pts[3], pts[4]]
        rads = [0.048, 0.110, 0.082, 0.024]
    elif lod == 2:
        pts = [pts[0], pts[2], pts[4]]
        rads = [0.048, 0.105, 0.026]
    tail = tube(pts, rads, Q(10, 7, 4), closed=False)
    if lod == 0:
        wobble(tail, 0.005, 0.06, 412)
        G.recalc_normals(tail)
    paint(tail, slot="main", fam="wool")
    paint(tail, slot="fluff", fam="wool", where=tail["v"][:, 2] < -0.415)
    weights(tail, hips=0.86, spine=0.14)
    return tail


def build(lod):
    parts = S.make_onesie_base(lod, belly=True, seed=411)
    parts.append(make_fox_tail(lod))
    return S.finish_onesie(parts, lod)


def sockets():
    return {"hood": (0.0, 1.33, -0.11)}
