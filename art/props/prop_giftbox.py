"""Festive wrapped giftbox with sculpted bow: plump Storybook Clay holiday present with beveled body,
snug overhanging lid, criss-crossing plush winter ribbons, and a 4-loop festive bow with curled tails.
Palette slots: `main` (wrapping paper), `hat` (lid tint), `accent` (ribbon & bow), `trim` (ribbon shimmer/tag)."""
import math
import numpy as np
from clay import *

ASSET = dict(id="prop_giftbox", cls="prop_small", version=1, title="Festive wrapped giftbox")


def _sq_lathe(prof, seg, n=6.0):
    p = lathe(prof, seg)
    a = np.arctan2(p["v"][:, 0], p["v"][:, 2])
    k = (np.abs(np.cos(a)) ** n + np.abs(np.sin(a)) ** n) ** (-1.0 / n)
    p["v"][:, 0] *= k
    p["v"][:, 2] *= k
    return p


def build(lod):
    parts = []
    W = 0.275   # half-width (~0.55 wide box, ~0.76 tall with bow)
    H = 0.440   # box body height
    LH = 0.560  # lid top height

    # 1. Softly beveled plump gift box body grounded at y = 0.0
    seg = Q(12, 8, 4)
    b_prof = [
        (0.0, 0.0), (W * 0.94, 0.0), (W * 1.00, 0.025),
        (W * 1.02, H * 0.50), (W * 0.99, H), (0.0, H),
    ] if lod == 0 else [(0.0, 0.0), (W * 1.0, 0.01), (W * 1.0, H), (0.0, H)]
    body = wobble(_sq_lathe(b_prof, seg, n=6.5), 0.004, 0.25, 3)
    body["v"][:, 1] = np.maximum(body["v"][:, 1], 0.0)
    parts.append(shade(paint(body, slot="main", fam="clay"), 0.86, 1.0))

    # 2. Snug slightly overhanging lid (`main` mixed softly with `hat` for contrast)
    LW = W * 1.08
    l_prof = [
        (W * 0.96, H - 0.03), (LW * 0.98, H - 0.03), (LW * 1.01, H + 0.005),
        (LW * 1.01, LH - 0.022), (LW * 0.95, LH), (0.0, LH + 0.008),
    ] if lod == 0 else [(LW, H - 0.02), (LW, LH), (0.0, LH + 0.006)]
    lid = wobble(_sq_lathe(l_prof, seg, n=6.2), 0.004, 0.25, 7)
    paint(lid, slot="main", slot2="hat", mix=0.22, fam="clay")
    parts.append(shade(lid, 0.90, 1.0))

    # 3. Criss-crossing plush winter ribbons wrapping all 4 sides and over the lid
    rw = 0.056   # half ribbon width
    rt = 0.014   # ribbon proud thickness
    for axis in (0, 1):
        # Swept ribbon band around the box along X=0 or Z=0
        r_pts = [
            (0.0, 0.012, -(W + rt)),
            (0.0, H - 0.03, -(W + rt)),
            (0.0, H - 0.02, -(LW + rt)),
            (0.0, LH + rt, -(LW + rt)),
            (0.0, LH + rt * 1.2, 0.0),
            (0.0, LH + rt, (LW + rt)),
            (0.0, H - 0.02, (LW + rt)),
            (0.0, H - 0.03, (W + rt)),
            (0.0, 0.012, (W + rt)),
        ] if lod == 0 else [
            (0.0, 0.012, -(LW + rt)),
            (0.0, LH + rt, -(LW + rt)),
            (0.0, LH + rt, (LW + rt)),
            (0.0, 0.012, (LW + rt)),
        ]
        rib = tube(r_pts, rw * 0.72, Q(4, 3, 3))
        # Flatten the ribbon against the box faces
        if axis == 0:
            rib["v"][:, 0] *= 1.45
        else:
            rib = xf(rib, (0.0, 0.0, 0.0), rot=(0.0, math.pi * 0.5, 0.0))
            rib["v"][:, 2] *= 1.45
        parts.append(paint(rib, slot="accent", fam="wool"))

    # 4. Sculpted festive 4-loop ribbon bow + center knot perched on top of the lid
    knot = ball((0.0, LH + 0.048, 0.0), (0.062, 0.046, 0.062), Q(8, 6, 4), Q(5, 3, 2))
    parts.append(paint(knot, slot="accent", slot2="trim", mix=0.18, fam="wool"))

    n_loops = 4 if lod < 2 else 2
    for i in range(n_loops):
        ang = i * (2.0 * math.pi / n_loops) + math.pi * 0.25
        ca, sa = math.cos(ang), math.sin(ang)
        lp = [
            (0.0, LH + 0.048, 0.0),
            (ca * 0.11, LH + 0.165, sa * 0.11),
            (ca * 0.21, LH + 0.135, sa * 0.21),
            (ca * 0.16, LH + 0.055, sa * 0.16),
            (0.0, LH + 0.045, 0.0),
        ] if lod == 0 else [
            (0.0, LH + 0.048, 0.0),
            (ca * 0.18, LH + 0.155, sa * 0.18),
            (ca * 0.14, LH + 0.055, sa * 0.14),
            (0.0, LH + 0.045, 0.0),
        ]
        loop = tube(lp, [0.024, 0.042, 0.044, 0.034, 0.022] if lod == 0 else [0.026, 0.046, 0.036, 0.024], Q(4, 3, 3))
        parts.append(paint(loop, slot="accent", slot2="trim", mix=0.12 if i % 2 else 0.0, fam="wool"))

    if lod == 0:
        # Two jaunty curled ribbon tails resting on the lid
        for sx in (1, -1):
            tp = [
                (0.0, LH + 0.044, 0.0),
                (sx * 0.11, LH + 0.035, 0.10),
                (sx * 0.19, LH + 0.022, 0.19),
            ]
            tail = tube(tp, [0.022, 0.028, 0.018], 4)
            tail["v"][:, 1] = np.maximum(tail["v"][:, 1], LH + 0.008)
            parts.append(paint(tail, slot="accent", fam="wool"))

    p = join(parts)
    lo_y = p["v"][:, 1].min()
    if abs(lo_y) > 1e-4:
        p["v"][:, 1] -= lo_y
    bake_ao(p, ground=0.0, dist=0.28, rays=Q(28, 18, 12), strength=0.66)
    return p


def sockets():
    return {"top": (0.0, 0.74, 0.0)}
