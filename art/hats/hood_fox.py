"""Arctic Fox plush animal onesie hood: cozy fleece hood with tall perky triangular fox ears,
contrast ear tips, fluffy inner ear pads, and playful forehead cheek tufts.
Fit `cap`: obeys all head-space clearance rules (contract 9).
Slots: hat (fox coat fleece), hat2 (inner ear fluff & hood rim), accent (ear tips)."""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
import numpy as np
from clay import *
import _rig as G
import _hood as H

ASSET = dict(id="hood_fox", cls="hat", version=1, title="Arctic Fox hood", slot="head_top", fit="cap", covers=["hair_top"])


def make_fox_ear(lod):
    """Tall thick plush 3D LEFT Arctic fox ear with rounded volume, crisp contrast tip, and inner fluff pad."""
    steps = [
        ((0.164, 0.416, 0.028), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.056, 0.064, 2.0),
        ((0.192, 0.490, 0.034), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.046, 0.056, 2.0),
        ((0.216, 0.568, 0.040), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.030, 0.038, 2.0),
        ((0.232, 0.628, 0.044), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.014, 0.016, 2.0),
    ]
    if lod == 1:
        steps = [steps[0], steps[1], steps[3]]
    elif lod == 2:
        steps = [steps[0], steps[3]]
    ear, _, _ = G.loft(steps, Q(10, 6, 4), cap0=True, cap1=True)
    paint(ear, slot="hat", fam="wool")
    paint(ear, slot="accent", fam="wool", where=ear["v"][:, 1] > 0.545)
    shade(ear, 0.82, 1.0, y0=0.40, y1=0.64)
    parts = [ear]
    if lod < 2:
        pad_steps = [
            ((0.168, 0.432, 0.068), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.016, 0.038, 2.0),
            ((0.192, 0.496, 0.068), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.014, 0.030, 2.0),
            ((0.210, 0.556, 0.064), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.009, 0.015, 2.0),
        ]
        if lod == 1:
            pad_steps = [pad_steps[0], pad_steps[2]]
        pad, _, _ = G.loft(pad_steps, Q(8, 5), cap0=True, cap1=True)
        paint(pad, slot="hat2", fam="wool")
        parts.append(pad)
    return join(parts)


def build(lod):
    dome = H.make_hood_shell(lod, seed=401)
    ear_l = make_fox_ear(lod)
    ear_r = flipx(ear_l)
    return H.finish_hood([dome, ear_l, ear_r], lod)


def sockets():
    return H.crown_socket(0.04)
