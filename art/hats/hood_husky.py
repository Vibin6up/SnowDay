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
    """Perky, thick-rimmed upright LEFT sled husky ear (broader base, slightly more upright than fox)."""
    steps = [
        ((0.158, 0.418, 0.032), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.048, 0.068, 2.4),
        ((0.178, 0.488, 0.040), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.040, 0.058, 2.3),
        ((0.194, 0.560, 0.046), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.025, 0.038, 2.2),
        ((0.204, 0.612, 0.050), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.011, 0.014, 2.0),
    ]
    if lod == 1:
        steps = [steps[0], steps[1], steps[3]]
    elif lod == 2:
        steps = [steps[0], steps[3]]
    ear, _, _ = G.loft(steps, Q(10, 6, 4), cap0=False, cap1=True)
    paint(ear, slot="hat", fam="wool")
    paint(ear, slot="accent", fam="wool", where=ear["v"][:, 1] > 0.555)
    shade(ear, 0.84, 1.0, y0=0.40, y1=0.62)
    parts = [ear]
    if lod < 2:
        pad_steps = [
            ((0.160, 0.432, 0.068), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.015, 0.042, 2.3),
            ((0.176, 0.494, 0.070), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.012, 0.032, 2.2),
            ((0.190, 0.548, 0.064), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.007, 0.014, 2.0),
        ]
        if lod == 1:
            pad_steps = [pad_steps[0], pad_steps[2]]
        pad, _, _ = G.loft(pad_steps, Q(7, 5), cap0=True, cap1=True)
        paint(pad, slot="hat2", fam="wool")
        parts.append(pad)
    return join(parts)


def make_husky_blaze(lod):
    """Iconic snowy husky forehead V-blaze / widow's-peak tuft & fluffy brow tufts (strictly y >= 0.240)."""
    import kitspec as K
    parts = []
    # Center forehead V-tuft pointing gently toward the brow ridge
    tuft_steps = [
        ((0.0, 0.354, 0.236), (0.0, 0.35, 0.94), (1.0, 0.0, 0.0), 0.018, 0.054, 2.3),
        ((0.0, 0.308, 0.262), (0.0, 0.22, 0.97), (1.0, 0.0, 0.0), 0.020, 0.042, 2.2),
        ((0.0, 0.266, 0.274), (0.0, 0.10, 0.99), (1.0, 0.0, 0.0), 0.012, 0.018, 2.0),
    ]
    if lod == 1:
        tuft_steps = [tuft_steps[0], tuft_steps[2]]
    tuft, _, _ = G.loft(tuft_steps, Q(8, 5), cap0=True, cap1=True)
    rel = tuft["v"] - H.C
    d_dir = rel / np.maximum(np.linalg.norm(rel, axis=1, keepdims=True), 1e-9)
    sd_val = np.array([K.fit_skull_sd(tuple(q)) for q in tuft["v"]])
    need = np.maximum(0.0, (K.FIT["cap_outer_min"] + 0.006) - sd_val)
    if (need > 0).any():
        tuft["v"] = tuft["v"] + d_dir * need[:, None]
        G.recalc_normals(tuft)
    paint(tuft, slot="hat2", fam="wool")
    shade(tuft, 0.86, 1.0, y0=0.25, y1=0.36)
    parts.append(tuft)

    if lod == 0:
        # Soft side brow mask tufts framing the husky's iconic sled-dog forehead pattern
        for sx in (1.0, -1.0):
            fluff = ball((sx * 0.138, 0.288, 0.232), (0.046, 0.030, 0.022), 7, 4)
            rel_f = fluff["v"] - H.C
            df = rel_f / np.maximum(np.linalg.norm(rel_f, axis=1, keepdims=True), 1e-9)
            sdf = np.array([K.fit_skull_sd(tuple(q)) for q in fluff["v"]])
            nf = np.maximum(0.0, (K.FIT["cap_outer_min"] + 0.006) - sdf)
            if (nf > 0).any():
                fluff["v"] = fluff["v"] + df * nf[:, None]
                G.recalc_normals(fluff)
            paint(fluff, slot="hat2", fam="wool")
            parts.append(fluff)
    return parts


def build(lod):
    dome = H.make_hood_shell(lod, base_off=H.BASE_OFF + 0.003, seed=901)
    # Paint snowy husky facial mask band along the front forehead rim above the brow
    v = dome["v"]
    mask = (v[:, 2] > 0.14) & (v[:, 1] < 0.34) & (np.abs(v[:, 0]) < 0.16)
    paint(dome, slot="hat2", fam="wool", where=mask)
    ear_l = make_husky_ear(lod)
    ear_r = flipx(ear_l)
    parts = [dome, ear_l, ear_r]
    if lod < 2:
        parts += make_husky_blaze(lod)
    return H.finish_hood(parts, lod)


def sockets():
    return H.crown_socket(0.04)
