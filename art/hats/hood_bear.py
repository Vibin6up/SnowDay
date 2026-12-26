"""Polar Cub / Bear plush animal onesie hood: thick cozy fleece hood with chunky round teddy bear
ears and warm recessed inner ear cushions.
Fit `cap`: obeys all head-space clearance rules (contract 9).
Slots: hat (polar fleece hood & ears), hat2 (cozy hood cuff), accent (inner ear cushions)."""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
import numpy as np
from clay import *
import _hood as H

ASSET = dict(id="hood_bear", cls="hat", version=1, title="Polar Cub hood", slot="head_top", fit="cap", covers=["hair_top"])


def make_bear_ear(lod):
    """Chunky plush 3D round LEFT polar bear ear with recessed inner cushion."""
    outer = ball((0.208, 0.452, 0.024), (0.070, 0.068, 0.052), Q(12, 8, 5), Q(7, 5, 3))
    paint(outer, slot="hat", fam="wool")
    shade(outer, 0.82, 1.0, y0=0.36, y1=0.52)
    parts = [outer]
    if lod < 2:
        inner = ball((0.199, 0.436, 0.066), (0.044, 0.042, 0.018), Q(9, 6), Q(5, 4))
        paint(inner, slot="accent", fam="wool")
        parts.append(inner)
    return join(parts)


def build(lod):
    dome = H.make_hood_shell(lod, base_off=H.BASE_OFF + 0.005, seed=601)
    ear_l = make_bear_ear(lod)
    ear_r = flipx(ear_l)
    return H.finish_hood([dome, ear_l, ear_r], lod)


def sockets():
    return H.crown_socket(0.04)
