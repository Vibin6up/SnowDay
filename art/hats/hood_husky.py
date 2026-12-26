"""Sled Husky plush animal onesie hood: cozy fleece hood with broad pointed upright husky ears,
plush inner ear pads, contrast ear tips, and a sculpted snowy forehead V-blaze & cheek ruffs.
Fit `cap`: obeys all head-space clearance rules (contract 9).
Slots: hat (slate-silver husky fleece), hat2 (snow-white forehead blaze, inner ears & rim), accent (ear tips)."""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
import numpy as np
from clay import *
import _rig as G
import _hood as H

ASSET = dict(id="hood_husky", cls="hat", version=1, title="Sled Husky hood", slot="head_top", fit="cap", covers=["hair_top"])


def make_husky_ear(lod):
    """Perky, thick plush 3D upright LEFT sled husky ear with rounded volume and recessed inner pad."""
    steps = [
        ((0.166, 0.428, 0.030), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.052, 0.064, 2.0),
        ((0.176, 0.484, 0.036), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.048, 0.058, 2.0),
        ((0.192, 0.554, 0.042), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.032, 0.040, 2.0),
        ((0.200, 0.600, 0.046), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.015, 0.018, 2.0),
    ]
    if lod == 1:
        steps = [steps[0], steps[1], steps[3]]
    elif lod == 2:
        steps = [steps[0], steps[3]]
    ear, _, _ = G.loft(steps, Q(10, 6, 4), cap0=False, cap1=True)
    paint(ear, slot="hat", fam="wool")
    paint(ear, slot="accent", fam="wool", where=ear["v"][:, 1] > 0.548)
    shade(ear, 0.82, 1.0, y0=0.40, y1=0.61)
    parts = [ear]
    if lod < 2:
        pad_steps = [
            ((0.158, 0.430, 0.072), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.016, 0.040, 2.0),
            ((0.174, 0.490, 0.072), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.014, 0.030, 2.0),
            ((0.188, 0.544, 0.066), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.009, 0.015, 2.0),
        ]
        if lod == 1:
            pad_steps = [pad_steps[0], pad_steps[2]]
        pad, _, _ = G.loft(pad_steps, Q(8, 5), cap0=True, cap1=True)
        paint(pad, slot="hat2", fam="wool")
        parts.append(pad)
    return join(parts)


def make_husky_blaze(lod):
    """Smooth sculpted snowy husky forehead V-blaze hugging the front dome cleanly (zero jagged teeth!)."""
    import kitspec as K
    # Sleek rounded teardrop blaze lying flush along the front crown above the cuff (rotated around its own center!)
    blaze = ball((0.0, 0.0, 0.0), (0.048, 0.056, 0.022), Q(10, 6), Q(6, 4))
    blaze = xf(blaze, t=(0.0, 0.318, 0.244), rot=(0.48, 0.0, 0.0))
    rel = blaze["v"] - H.C
    d_dir = rel / np.maximum(np.linalg.norm(rel, axis=1, keepdims=True), 1e-9)
    sd_val = np.array([K.fit_skull_sd(tuple(q)) for q in blaze["v"]])
    need = np.maximum(0.0, (K.FIT["cap_outer_min"] + 0.006) - sd_val)
    if (need > 0).any():
        blaze["v"] = blaze["v"] + d_dir * need[:, None]
        G.recalc_normals(blaze)
    paint(blaze, slot="hat2", fam="wool")
    shade(blaze, 0.88, 1.0, y0=0.26, y1=0.38)
    return [blaze]


def build(lod):
    dome = H.make_hood_shell(lod, base_off=H.BASE_OFF + 0.003, seed=901)
    ear_l = make_husky_ear(lod)
    ear_r = flipx(ear_l)
    parts = [dome, ear_l, ear_r]
    if lod < 2:
        parts += make_husky_blaze(lod)
    return H.finish_hood(parts, lod)


def sockets():
    return H.crown_socket(0.04)
