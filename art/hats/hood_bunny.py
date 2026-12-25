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


def make_bunny_ear(lod, side=1.0, droop=False):
    """Tall plush bunny ear; droop=True tilts the upper half playfully for asymmetry."""
    if not droop:
        pts = [
            ((side * 0.130, 0.428, 0.016), 0.034, 0.048),
            ((side * 0.142, 0.535, 0.020), 0.036, 0.054),
            ((side * 0.150, 0.660, 0.026), 0.033, 0.050),
            ((side * 0.146, 0.770, 0.032), 0.025, 0.038),
            ((side * 0.136, 0.842, 0.036), 0.012, 0.018),
        ]
    else:
        pts = [
            ((side * 0.130, 0.428, 0.016), 0.034, 0.048),
            ((side * 0.148, 0.530, 0.020), 0.036, 0.054),
            ((side * 0.182, 0.630, 0.032), 0.033, 0.050),
            ((side * 0.238, 0.692, 0.056), 0.025, 0.038),
            ((side * 0.280, 0.710, 0.072), 0.012, 0.018),
        ]
    if lod == 1:
        pts = [pts[0], pts[2], pts[4]]
    elif lod == 2:
        pts = [pts[0], pts[2], pts[4]]
    steps = [(c, (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), r_z, r_x, 2.2) for c, r_z, r_x in pts]
    ear, _, _ = G.loft(steps, Q(10, 6, 4), cap0=True, cap1=True)
    paint(ear, slot="hat", fam="wool")
    shade(ear, 0.84, 1.0, y0=0.38, y1=0.84)
    parts = [ear]
    if lod < 2:
        p_pts = pts[1:4] if lod == 0 else [pts[1], pts[2]]
        p_steps = [((c[0], c[1], c[2] + r_z * 0.78), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.012, r_x * 0.56, 2.2) for c, r_z, r_x in p_pts]
        pad, _, _ = G.loft(p_steps, Q(8, 5), cap0=True, cap1=True)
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
