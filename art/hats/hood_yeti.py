"""Cozy Yeti plush animal onesie hood: extra-fluffy shaggy sky-blue fleece dome with cute sculpted
curved yeti horns, playful shaggy crown fur tuft, and cozy rounded ears.
Fit `cap`: obeys all head-space clearance rules (contract 9).
Slots: hat (fluffy yeti fleece), hat2 (snowy crown tuft & hood cuff), accent (warm curved yeti horns)."""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
import numpy as np
from clay import *
import _rig as G
import _hood as H

ASSET = dict(id="hood_yeti", cls="hat", version=1, title="Cozy Yeti hood", slot="head_top", fit="cap", covers=["hair_top"])


def make_yeti_horn(lod):
    """Cute chunky curved LEFT yeti horn arcing outward and upward from the upper temple."""
    import kitspec as K
    pts = [
        (0.184, 0.414, 0.072),
        (0.234, 0.440, 0.080),
        (0.272, 0.488, 0.074),
        (0.284, 0.544, 0.058),
        (0.266, 0.590, 0.044),
    ]
    rads = [0.044, 0.039, 0.031, 0.020, 0.009]
    if lod == 1:
        pts = [pts[0], pts[2], pts[4]]
        rads = [rads[0], rads[2], rads[4]]
    elif lod == 2:
        pts = [pts[0], pts[2], pts[4]]
        rads = [rads[0], rads[2], rads[4]]
    Pt = np.array(pts, float)
    T = np.gradient(Pt, axis=0)
    T /= np.linalg.norm(T, axis=1, keepdims=True)
    rings = []
    for i in range(len(Pt)):
        t_v = T[i]
        e1 = np.cross(A(0.0, 0.0, 1.0), t_v)
        e1 /= np.linalg.norm(e1)
        e2 = np.cross(t_v, e1)
        r_mod = rads[i] * (1.06 if (lod == 0 and i in (1, 3)) else 1.0)
        rings.append((Pt[i], e1, e2, r_mod, r_mod * 0.94, 2.1))
    horn, _, _ = G.loft(rings, Q(10, 6, 4), cap0=False, cap1=True)
    rel = horn["v"] - H.C
    d_dir = rel / np.maximum(np.linalg.norm(rel, axis=1, keepdims=True), 1e-9)
    sd_val = np.array([K.fit_skull_sd(tuple(q)) for q in horn["v"]])
    need = np.maximum(0.0, (K.FIT["cap_outer_min"] + 0.006) - sd_val)
    if (need > 0).any():
        horn["v"] = horn["v"] + d_dir * need[:, None]
        G.recalc_normals(horn)
    paint(horn, slot="accent", fam="clay")
    shade(horn, 0.80, 1.0, y0=0.38, y1=0.60)
    return horn


def _clear_cap(part):
    import kitspec as K
    rel = part["v"] - H.C
    d_dir = rel / np.maximum(np.linalg.norm(rel, axis=1, keepdims=True), 1e-9)
    sd_val = np.array([K.fit_skull_sd(tuple(q)) for q in part["v"]])
    need = np.maximum(0.0, (K.FIT["cap_outer_min"] + 0.006) - sd_val)
    if (need > 0).any():
        part["v"] = part["v"] + d_dir * need[:, None]
        G.recalc_normals(part)
    return part


def make_shaggy_tuft(lod):
    """Playful fluffy yeti hair-swirl tuft perched between the horns at the crown."""
    parts = []
    center = ball((0.0, 0.484, 0.032), (0.056, 0.044, 0.052), Q(8, 6), Q(5, 3))
    if lod == 0:
        wobble(center, 0.005, 0.04, 1103)
    _clear_cap(center)
    paint(center, slot="hat2", fam="wool")
    parts.append(center)
    if lod == 0:
        # Two cute side curls framing the central crown tuft
        curl = ball((0.054, 0.468, 0.052), (0.036, 0.028, 0.034), 6, 4)
        _clear_cap(curl)
        paint(curl, slot="hat2", fam="wool")
        parts += [curl, flipx(curl)]
    return parts


def build(lod):
    dome = H.make_hood_shell(lod, base_off=H.BASE_OFF + 0.007, crown_lift=0.022, seed=1101)
    if lod == 0:
        # Extra-shaggy tactile yeti fleece texture
        wobble(dome, 0.0042, 0.065, 1102)
        G.recalc_normals(dome)
    horn_l = make_yeti_horn(lod)
    horn_r = flipx(horn_l)
    parts = [dome, horn_l, horn_r]
    if lod < 2:
        parts += make_shaggy_tuft(lod)
    return H.finish_hood(parts, lod)


def sockets():
    return H.crown_socket(0.06)
