"""Snow Bunny plush animal onesie hood: soft rounded fleece hood with tall expressive plush bunny ears
(left ear tall and perky, right ear playfully tilted at the tip for storybook Pixar charm!) and pink inner pads.
Fit `cap`: obeys head_top_max (top <= 1.05, radius <= 0.62) and all cap clearance rules (contract 9).
Slots: hat (snow bunny fleece), accent (inner pink ear pads), hat2 (cozy hood cuff)."""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
import numpy as np
from clay import *
import _rig as G
import _hood as H

ASSET = dict(id="hood_bunny", cls="hat", version=1, title="Snow Bunny hood", slot="head_top", fit="cap", covers=["hair_top"])


def _plush_tube(pts, rx, rz, seg):
    """Smooth parallel-transport loft of plump oval bunny ears (zero flat planks, zero kinks!)."""
    Pt = np.array(pts, float)
    T = np.gradient(Pt, axis=0)
    T /= np.linalg.norm(T, axis=1, keepdims=True)
    rings = []
    ref = A(0.0, 0.0, 1.0)
    for i in range(len(Pt)):
        t_v = T[i]
        e1 = np.cross(ref, t_v)
        if np.linalg.norm(e1) < 1e-4:
            e1 = np.cross(A(1.0, 0.0, 0.0), t_v)
        e1 /= np.linalg.norm(e1)
        e2 = np.cross(t_v, e1)
        e2 /= np.linalg.norm(e2)
        ref = e2
        rings.append((Pt[i], e2, e1, rz[i], rx[i], 2.0))
    return G.loft(rings, seg, cap0=False, cap1=True)[0]


def make_bunny_ear(lod, side=1.0, droop=False):
    """Soft, plump, smoothly curved 3D plush bunny ear with rounded oval cross-section & tapered inner pocket."""
    if not droop:
        pts = [
            (side * 0.130, 0.436, 0.012),
            (side * 0.140, 0.502, 0.008),
            (side * 0.150, 0.576, -0.002),
            (side * 0.156, 0.650, -0.016),
            (side * 0.154, 0.722, -0.026),
            (side * 0.146, 0.778, -0.032),
            (side * 0.136, 0.812, -0.034),
        ]
    else:
        pts = [
            (side * 0.130, 0.436, 0.012),
            (side * 0.144, 0.502, 0.010),
            (side * 0.166, 0.570, 0.008),
            (side * 0.198, 0.630, 0.016),
            (side * 0.236, 0.676, 0.032),
            (side * 0.272, 0.698, 0.048),
            (side * 0.296, 0.700, 0.060),
        ]
    rx = [0.060, 0.067, 0.069, 0.065, 0.055, 0.039, 0.017]
    rz = [0.044, 0.052, 0.053, 0.049, 0.041, 0.029, 0.013]
    if lod == 1:
        idx = (0, 2, 4, 6)
    elif lod == 2:
        idx = (0, 3, 6)
    else:
        idx = tuple(range(len(pts)))
    ear = _plush_tube([pts[i] for i in idx], [rx[i] for i in idx], [rz[i] for i in idx], Q(14, 9, 5))
    paint(ear, slot="hat", fam="wool")
    shade(ear, 0.82, 1.0, y0=0.38, y1=0.82)
    parts = [ear]
    if lod < 2:
        p_idx = (1, 2, 3, 4, 5) if lod == 0 else (1, 3, 5)
        p_pts = [(pts[i][0], pts[i][1], pts[i][2] + rz[i] * 0.78) for i in p_idx]
        p_rx = [rx[i] * 0.50 for i in p_idx]
        p_rz = [0.014, 0.018, 0.018, 0.014, 0.008] if lod == 0 else [0.014, 0.018, 0.008]
        pad = _plush_tube(p_pts, p_rx, p_rz, Q(8, 6))
        paint(pad, slot="accent", fam="wool")
        parts.append(pad)
    return join(parts)


def build(lod):
    dome = H.make_hood_shell(lod, seed=701)
    ear_l = make_bunny_ear(lod, side=1.0, droop=False)
    ear_r = make_bunny_ear(lod, side=-1.0, droop=True)
    return H.finish_hood([dome, ear_l, ear_r], lod)


def sockets():
    return H.crown_socket(0.05)
