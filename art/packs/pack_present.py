"""Sculpted Storybook Clay Giant Holiday Present backpack (A-24): soft-beveled evergreen wrapped gift box seated
flush against the coat spine with an overhanging festive crimson lid, gleaming golden cross-ribbons, a lush
4-loop puffy golden bow crowning the top, and ergonomic evergreen shoulder straps.
Origin is the `chest` bone frame (contract 2 & 9: wear_slots.back.frame = 'chest')."""
import math
import os
import sys
import numpy as np
from clay import *
import _rig as G

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _pack as PK

ASSET = dict(id="pack_present", cls="pack", version=2, title="Giant present pack", slot="back")


def build(lod):
    parts = []
    GREEN = "#1F7A48"
    RED = "#C93B42"
    ZC = -0.228

    # 1. Soft-beveled evergreen gift box body pulled flush against coat spine (front face ≈ -0.128!)
    box_rows = [
        (-0.205, 0.142, 0.088, ZC + 0.004),
        (-0.185, 0.158, 0.100, ZC),
        ( 0.064, 0.160, 0.102, ZC),
        ( 0.084, 0.145, 0.090, ZC + 0.004),
    ]
    if lod == 2:
        box_rows = [box_rows[0], box_rows[3]]
    b_rings = [((0.0, y, zc), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), hd, hw, 4.4) for y, hw, hd, zc in box_rows]
    gift, _, _ = G.loft(b_rings, Q(12, 8, 4), cap0=True, cap1=True)
    paint(gift, colour=GREEN, fam="clay")
    parts.append(gift)

    # 2. Overhanging festive crimson gift lid
    lid_rows = [
        (0.058, 0.162, 0.104, ZC),
        (0.072, 0.174, 0.114, ZC - 0.002),
        (0.128, 0.174, 0.114, ZC - 0.002),
        (0.142, 0.156, 0.100, ZC + 0.002),
    ]
    if lod == 2:
        lid_rows = [lid_rows[0], lid_rows[3]]
    l_rings = [((0.0, y, zc), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), hd, hw, 4.4) for y, hw, hd, zc in lid_rows]
    lid, _, _ = G.loft(l_rings, Q(12, 8, 4), cap0=True, cap1=True)
    paint(lid, colour=RED, fam="clay")
    parts.append(lid)

    # 3. Gleaming golden vertical & horizontal ribbon bands hugging the gift box and lid
    vr_rows = [
        (-0.210, 0.034, 0.108, ZC - 0.002),
        ( 0.064, 0.036, 0.112, ZC - 0.002),
        ( 0.148, 0.036, 0.119, ZC - 0.002),
    ]
    if lod == 2:
        vr_rows = [vr_rows[0], vr_rows[2]]
    vr_rings = [((0.0, y, zc), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), hd, hw, 4.0) for y, hw, hd, zc in vr_rows]
    v_rib, _, _ = G.loft(vr_rings, Q(8, 6, 4), cap0=True, cap1=True)
    paint(v_rib, colour="gold", fam="metal")
    parts.append(v_rib)

    if lod < 2:
        hr_rows = [
            (-0.092, 0.166, 0.107, ZC),
            (-0.030, 0.166, 0.107, ZC),
        ]
        hr_rings = [((0.0, y, zc), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), hd, hw, 4.4) for y, hw, hd, zc in hr_rows]
        h_rib, _, _ = G.loft(hr_rings, Q(10, 6), cap0=True, cap1=True)
        paint(h_rib, colour="gold", fam="metal")
        parts.append(h_rib)

    # 4. Sculpted puffy 4-loop golden gift bow + central knot crowning the lid
    knot = ball((0.0, 0.162, ZC - 0.006), (0.034, 0.028, 0.034), Q(8, 6, 4), Q(4, 3, 3))
    paint(knot, colour="gold", fam="metal")
    parts.append(knot)

    if lod < 2:
        bow_angles = (0.65, -0.65, 2.49, -2.49) if lod == 0 else (0.78, -0.78)
        for ang in bow_angles:
            dx, dz = math.sin(ang), math.cos(ang)
            lp = [
                (0.0,        0.162, ZC - 0.006),
                (dx * 0.066, 0.224, ZC - 0.006 + dz * 0.066),
                (dx * 0.102, 0.206, ZC - 0.006 + dz * 0.102),
                (dx * 0.068, 0.158, ZC - 0.006 + dz * 0.068),
                (0.0,        0.158, ZC - 0.006),
            ]
            if lod == 1:
                lp = [lp[0], lp[1], lp[2], lp[4]]
            loop = tube(lp, Q(0.017, 0.016), Q(6, 4), closed=False)
            paint(loop, colour="gold", fam="metal")
            parts.append(loop)
    else:
        puff_l = ball((0.062, 0.190, ZC - 0.006), (0.044, 0.030, 0.030), 4, 3)
        paint(puff_l, colour="gold", fam="metal")
        parts += [puff_l, flipx(puff_l)]

    # 5. Ergonomic evergreen shoulder straps anchored straight inside gift box back
    parts += PK.make_straps(lod, top_anchor=(0.072, 0.095), bot_anchor=(0.088, -0.102), colour="#1B5E3A", fam="wool")

    p = join(parts)
    bake_ao(p, dist=0.14, rays=Q(28, 18, 10), strength=0.42)
    smooth_ao(p, 1)
    shade(p, 0.82, 1.0, y0=-0.22, y1=0.24)
    return p


def sockets():
    return {"charm": (0.170, -0.095, -0.228)}
