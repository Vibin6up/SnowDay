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
    """Tall perky LEFT Arctic fox ear with distinct contrast tip and inner fluff pad."""
    steps = [
        ((0.168, 0.422, 0.034), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.042, 0.058, 2.2),
        ((0.194, 0.496, 0.038), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.034, 0.052, 2.2),
        ((0.220, 0.578, 0.044), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.021, 0.034, 2.1),
        ((0.240, 0.648, 0.048), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.009, 0.012, 2.0),
    ]
    if lod == 1:
        steps = [steps[0], steps[1], steps[3]]
    elif lod == 2:
        steps = [steps[0], steps[3]]
    ear, _, _ = G.loft(steps, Q(10, 6, 4), cap0=False, cap1=True)
    paint(ear, slot="hat", fam="wool")
    # Distinct fox ear tip coloring!
    paint(ear, slot="accent", fam="wool", where=ear["v"][:, 1] > 0.545)
    shade(ear, 0.84, 1.0, y0=0.40, y1=0.65)
    parts = [ear]
    if lod < 2:
        pad_steps = [
            ((0.172, 0.436, 0.064), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.013, 0.036, 2.2),
            ((0.194, 0.502, 0.065), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.011, 0.028, 2.2),
            ((0.214, 0.562, 0.060), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.007, 0.013, 2.0),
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
