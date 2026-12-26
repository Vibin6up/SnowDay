"""Sculpted Storybook Clay Festive 3-Bell Jingle Cluster backpack (A-24): staggered trio of gleaming golden
sleigh bells (one larger central hero bell + two smaller flanking bells higher left/right) with crisp equatorial
chime ridges, suspension loops, a lush crimson velvet holly bow with evergreen leaves & glossy berries,
mounted flush on a curved burgundy velvet spine cradle with fitted ergonomic straps.
Origin is the `chest` bone frame (contract 2 & 9: wear_slots.back.frame = 'chest')."""
import os
import sys
import numpy as np
from clay import *
import _rig as G

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _pack as PK

ASSET = dict(id="pack_sleighbell", cls="pack", version=2, title="Jingle bells pack", slot="back")


def _make_bell(lod, cx, cy, cz, r, tilt_z=0.0):
    gold = "#F2BC3C"
    brass = "#D49828"
    prof = [
        (0.000, -0.96 * r),
        (0.56 * r, -0.84 * r),
        (0.91 * r, -0.42 * r),
        (1.00 * r, -0.07 * r),
        (1.08 * r,  0.00 * r),
        (1.00 * r,  0.07 * r),
        (0.90 * r,  0.44 * r),
        (0.54 * r,  0.84 * r),
        (0.000,  0.96 * r),
    ]
    if lod == 1:
        prof = [prof[i] for i in (0, 1, 3, 4, 6, 8)]
    elif lod == 2:
        prof = [(0.0, -0.94 * r), (0.98 * r, -0.32 * r), (0.98 * r, 0.32 * r), (0.0, 0.94 * r)]
    b = lathe(prof, Q(9, 6, 4))
    b = xf(b, t=(cx, cy, cz), rot=(0.0, 0.0, tilt_z))
    paint(b, colour=gold, fam="metal")
    vb = b["v"]
    paint(b, colour=brass, fam="metal", where=np.abs(vb[:, 1] - cy) < 0.14 * r)
    # Subtle dark chime dot/slit low on the bell skirt (clean festive silhouette!)
    dx = vb[:, 0] - cx
    dy = vb[:, 1] - (cy - 0.34 * r)
    slit = (vb[:, 2] < cz - 0.72 * r) & (np.abs(dx) < 0.14 * r) & (np.abs(dy) < 0.24 * r)
    paint(b, colour="#2D2212", fam="metal", where=slit)
    return b


def build(lod):
    parts = []
    BURGUNDY = "#6E1F2A"
    CRIMSON = "#C93B42"
    BRASS = "#D49828"

    # 1. Curved burgundy velvet backing plate sitting flush against coat spine
    parts.append(PK.backing_plate(lod, hw=0.122, y0=-0.125, y1=0.135, depth=0.038, colour=BURGUNDY, fam="wool", sink=0.018))

    # 2. Festive 3-bell staggered cluster (hero center-low + two smaller upper flanking bells!)
    bells = [
        ( 0.000, -0.095, -0.236, 0.094,  0.00),   # larger hero center bell
        ( 0.106,  0.018, -0.226, 0.068, -0.22),   # upper-left accent bell
        (-0.106,  0.018, -0.226, 0.068,  0.22),   # upper-right accent bell
    ]
    for cx, cy, cz, r, tz in bells:
        parts.append(_make_bell(lod, cx, cy, cz, r, tz))

    # Small brass ring cap crowning the hero bell & top cluster (lod0 & lod1)
    if lod < 2:
        cap = ball((0.0, 0.006, -0.236), (0.022, 0.020, 0.020), Q(6, 4), Q(4, 3))
        paint(cap, colour=BRASS, fam="metal")
        parts.append(cap)

    # 3. Plump, pillowy Storybook Clay crimson velvet ribbon bow seated flush onto the backing plate right above the bells!
    knot = ball((0.0, 0.098, -0.194), (0.030, 0.025, 0.024), Q(8, 6, 4), Q(4, 3, 3))
    paint(knot, colour=CRIMSON, fam="wool")
    parts.append(knot)

    if lod < 2:
        teardrop = [
            (0.000, 0.000),
            (0.024, 0.020),
            (0.038, 0.052),
            (0.030, 0.082),
            (0.000, 0.102),
        ] if lod == 0 else [
            (0.000, 0.000),
            (0.034, 0.038),
            (0.034, 0.074),
            (0.000, 0.098),
        ]
        lp_mesh = lathe(teardrop, Q(8, 6), squash=(1.0, 0.62))
        lp_mesh = xf(lp_mesh, t=(0.010, 0.098, -0.194), rot=(0.06, -0.10, -1.24))
        paint(lp_mesh, colour=CRIMSON, fam="wool")
        parts += [lp_mesh, flipx(lp_mesh)]

        # Sculpted evergreen holly leaves fanning gracefully behind/above the plush bow, anchored into backing plate
        lf_rings = [
            ((0.022, 0.114, -0.172), (0.0, 0.0, 1.0), (-0.50, 0.86, 0.0), 0.012, 0.024, 2.2),
            ((0.086, 0.152, -0.176), (0.0, 0.0, 1.0), (-0.50, 0.86, 0.0), 0.010, 0.028, 2.0),
            ((0.138, 0.180, -0.180), (0.0, 0.0, 1.0), (-0.50, 0.86, 0.0), 0.004, 0.008, 2.0),
        ]
        if lod == 1:
            lf_rings = [lf_rings[0], lf_rings[2]]
        leaf_l, _, _ = G.loft(lf_rings, Q(5, 4), cap0=True, cap1=True)
        paint(leaf_l, colour="pine_light", fam="clay")
        parts += [leaf_l, flipx(leaf_l)]

    # Glossy crimson holly berries cluster tucked cleanly against the plush knot on LOD0
    if lod == 0:
        for bx, by in ((0.0, 0.126), (-0.022, 0.114), (0.022, 0.114)):
            berry = ball((bx, by, -0.212), 0.013, 5, 3)
            paint(berry, colour="berry", fam="gloss")
            parts.append(berry)

    # 4. Contoured burgundy straps anchored directly into backing plate
    parts += PK.make_straps(lod, top_anchor=(0.068, 0.095), bot_anchor=(0.072, -0.095), colour=BURGUNDY, fam="wool")

    p = join(parts)
    bake_ao(p, dist=0.14, rays=Q(28, 18, 10), strength=0.40)
    smooth_ao(p, 1)
    shade(p, 0.84, 1.0, y0=-0.19, y1=0.22)
    return p


def sockets():
    return {"charm": (0.165, -0.095, -0.236)}
