"""Cozy Puppy plush animal onesie body: warm fleece onesie with soft belly patch and cheerful
wagging curved puppy tail rigged to hips (also pairs cleanly with Husky and Reindeer suits).
Slots: main (puppy fleece), trim (belly & cuffs), fluff (tail tip)."""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
import numpy as np
from clay import *
import _rig as G
import _suit as S

ASSET = dict(id="suit_dog", cls="coat", version=1, title="Cozy Puppy onesie", slot="torso", covers=S.COVERS)


def make_dog_tail(lod):
    """Perky upturned plush puppy tail curving cheerfully behind the hips."""
    pts = [
        (0.0, 0.790, -0.155),
        (0.0, 0.805, -0.255),
        (0.0, 0.870, -0.335),
        (0.0, 0.960, -0.350),
    ]
    rads = [0.048, 0.050, 0.044, 0.022]
    if lod == 1:
        pts = [pts[0], pts[1], pts[3]]
        rads = [0.048, 0.050, 0.022]
    elif lod == 2:
        pts = [pts[0], pts[3]]
        rads = [0.046, 0.024]
    tail = tube(pts, rads, Q(8, 6, 4), closed=False)
    paint(tail, slot="main", fam="wool")
    paint(tail, slot="fluff", fam="wool", where=tail["v"][:, 1] > 0.90)
    weights(tail, hips=0.88, spine=0.12)
    return tail


def build(lod):
    parts = S.make_onesie_base(lod, belly=True, seed=211)
    parts.append(make_dog_tail(lod))
    return S.finish_onesie(parts, lod)


def sockets():
    return {"hood": (0.0, 1.33, -0.11)}
