"""Snow Bunny / Polar Cub / Cozy Yeti plush animal onesie body: thick pillowy fleece onesie with
soft contrast tummy patch and an adorable fluffy pom-pom cottontail rigged to hips.
Slots: main (plush fleece), trim (belly & cuffs), fluff (fluffy pom-pom tail)."""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
import numpy as np
from clay import *
import _rig as G
import _suit as S

ASSET = dict(id="suit_bunny", cls="coat", version=1, title="Snow Bunny / Cub onesie", slot="torso", covers=S.COVERS)


def make_pom_tail(lod):
    """Plump pillowy pom-pom bunny/bear tail sitting snugly at the back of the hips."""
    tail = ball((0.0, 0.800, -0.215), (0.088, 0.085, 0.082), Q(12, 8, 5), Q(8, 5, 3))
    if lod == 0:
        wobble(tail, 0.008, 0.045, 712)
        G.recalc_normals(tail)
    paint(tail, slot="fluff", fam="wool")
    weights(tail, hips=0.90, spine=0.10)
    return tail


def build(lod):
    parts = S.make_onesie_base(lod, belly=True, plump=1.03, seed=711)
    parts.append(make_pom_tail(lod))
    return S.finish_onesie(parts, lod)


def sockets():
    return {"hood": (0.0, 1.33, -0.11)}
