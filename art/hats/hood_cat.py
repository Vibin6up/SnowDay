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
    """Sculpted LEFT pointed kitty ear with soft triangular silhouette and recessed pink inner pad."""
    # Ear rises cleanly from the outer hood surface (fit_skull_sd >= 0.048)
    steps = [
        ((0.168, 0.418, 0.038), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.042, 0.058, 2.2),
        ((0.188, 0.475, 0.044), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.032, 0.048, 2.2),
        ((0.208, 0.535, 0.048), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.020, 0.030, 2.1),
        ((0.220, 0.582, 0.050), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.008, 0.011, 2.0),
    ]
    if lod == 1:
        steps = [steps[0], steps[1], steps[3]]
    elif lod == 2:
        steps = [steps[0], steps[3]]
    ear, _, _ = G.loft(steps, Q(10, 6, 4), cap0=False, cap1=True)
    paint(ear, slot="hat", fam="wool")
    shade(ear, 0.84, 1.0, y0=0.40, y1=0.59)
    parts = [ear]
    if lod < 2:
        # Soft recessed inner pink ear pad sitting cleanly on the front face of the ear
        pad_steps = [
            ((0.172, 0.432, 0.068), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.013, 0.034, 2.2),
            ((0.190, 0.482, 0.068), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.011, 0.026, 2.2),
            ((0.206, 0.530, 0.064), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.007, 0.012, 2.0),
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
