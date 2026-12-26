"""Snow Kitty plush animal onesie hood: rounded fleece hood dome with perky triangular cat ears,
soft recessed pink inner ear pads, and cute forehead stitch accent.
Fit `cap`: obeys all head-space clearance rules (contract 9).
Slots: hat (fleece hood & outer ears), accent (inner ear pink pads), hat2 (cozy hood rim)."""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
import numpy as np
from clay import *
import _rig as G
import _hood as H

ASSET = dict(id="hood_cat", cls="hat", version=1, title="Snow Kitty hood", slot="head_top", fit="cap", covers=["hair_top"])


def make_ear(lod):
    """Sculpted thick plush 3D LEFT kitty ear with rounded profile and recessed pink inner pocket."""
    steps = [
        ((0.164, 0.412, 0.032), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.056, 0.064, 2.0),
        ((0.186, 0.470, 0.038), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.044, 0.054, 2.0),
        ((0.204, 0.528, 0.042), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.028, 0.034, 2.0),
        ((0.214, 0.568, 0.045), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.013, 0.015, 2.0),
    ]
    if lod == 1:
        steps = [steps[0], steps[1], steps[3]]
    elif lod == 2:
        steps = [steps[0], steps[3]]
    ear, _, _ = G.loft(steps, Q(10, 6, 4), cap0=True, cap1=True)
    paint(ear, slot="hat", fam="wool")
    shade(ear, 0.82, 1.0, y0=0.40, y1=0.58)
    parts = [ear]
    if lod < 2:
        pad_steps = [
            ((0.168, 0.428, 0.072), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.016, 0.036, 2.0),
            ((0.188, 0.478, 0.072), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.014, 0.028, 2.0),
            ((0.202, 0.522, 0.066), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.009, 0.014, 2.0),
        ]
        if lod == 1:
            pad_steps = [pad_steps[0], pad_steps[2]]
        pad, _, _ = G.loft(pad_steps, Q(8, 5), cap0=True, cap1=True)
        paint(pad, slot="accent", fam="wool")
        parts.append(pad)
    return join(parts)


def build(lod):
    dome = H.make_hood_shell(lod, seed=101)
    ear_l = make_ear(lod)
    ear_r = flipx(ear_l)
    return H.finish_hood([dome, ear_l, ear_r], lod)


def sockets():
    return H.crown_socket(0.03)
