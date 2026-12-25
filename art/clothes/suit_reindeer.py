"""Reindeer plush animal onesie body: warm cocoa reindeer fleece onesie with a fluffy cream belly,
festive collar ribbon with a gleaming golden jingle bell, and a cute upturned reindeer stub tail.
Slots: main (cocoa reindeer coat), trim (fluffy cream belly & cuffs), accent (festive collar band),
fluff (tail underside), metal (golden sleigh jingle bell)."""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
import numpy as np
from clay import *
import _rig as G
import _suit as S

ASSET = dict(id="suit_reindeer", cls="coat", version=1, title="Reindeer onesie", slot="torso", covers=S.COVERS)


def make_reindeer_tail(lod):
    """Cute upturned stubby reindeer tail with a snowy-white fluffy underside."""
    steps = [
        ((0.0, 0.790, -0.155), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.044, 0.056, 2.1),
        ((0.0, 0.822, -0.238), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.040, 0.048, 2.1),
        ((0.0, 0.872, -0.278), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.018, 0.022, 2.0),
    ]
    if lod == 2:
        steps = [steps[0], steps[2]]
    tail, _, _ = G.loft(steps, Q(8, 6, 4), cap0=True, cap1=True)
    paint(tail, slot="main", fam="wool")
    paint(tail, slot="fluff", fam="wool", where=tail["v"][:, 1] < 0.818)
    weights(tail, hips=0.90, spine=0.10)
    return tail


def make_jingle_collar(lod):
    """Festive crimson reindeer collar band with a gleaming golden sleigh jingle bell at the chest."""
    if lod == 2:
        return []
    n = Q(12, 8)
    ring = [
        (np.sin(a) * 0.124, 1.318 - 0.026 * np.cos(a), -0.010 + np.cos(a) * 0.114)
        for a in np.linspace(0.0, 2.0 * np.pi, n, endpoint=False)
    ]
    band = tube(ring, 0.022, Q(5, 4), closed=True)
    paint(band, slot="accent", fam="wool")
    weights(band, chest=0.82, neck=0.18)

    bell = ball((0.0, 1.268, 0.132), 0.030, Q(8, 6), Q(5, 4))
    paint(bell, slot="metal", fam="metal")
    weights(bell, chest=0.90, neck=0.10)
    return [band, bell]


def build(lod):
    parts = S.make_onesie_base(lod, belly=True, plump=1.02, seed=540)
    parts += make_jingle_collar(lod)
    parts.append(make_reindeer_tail(lod))
    return S.finish_onesie(parts, lod)


def sockets():
    return {"hood": (0.0, 1.33, -0.11)}
