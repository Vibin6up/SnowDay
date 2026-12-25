"""Sculpted Storybook Clay Giant Holiday Present backpack (A-24): soft-beveled evergreen wrapped gift box with an
overhanging festive crimson lid, gleaming golden cross-ribbons, a lush 4-loop puffy golden bow crowning the top,
and contoured evergreen shoulder straps hugging the coat shoulders.
Origin is the `chest` bone frame (contract 2 & 9: wear_slots.back.frame = 'chest')."""
import math
import numpy as np
from clay import *
import _rig as G

ASSET = dict(id="pack_present", cls="pack", version=1, title="Giant present pack", slot="back")


def make_straps(lod):
    st_pts = [
        (0.098,  0.130, -0.165),
        (0.118,  0.184, -0.060),
        (0.130,  0.162,  0.062),
        (0.140,  0.060,  0.148),
        (0.166, -0.095,  0.072),
        (0.148, -0.155, -0.165),
    ]
    if lod == 1:
        st_pts = [st_pts[i] for i in (0, 1, 3, 4, 5)]
    elif lod == 2:
        st_pts = [st_pts[i] for i in (0, 2, 5)]
    s_l = tube(st_pts, Q(0.017, 0.016, 0.015), Q(5, 4, 3), closed=False)
    paint(s_l, colour="#1B5E3A", fam="wool")
    return [s_l, flipx(s_l)]


def build(lod):
    parts = []
    GREEN = "#1F7A48"
    RED = "#C93B42"

    # 1. Soft-beveled evergreen gift box body
    box_rows = [
        (-0.215, 0.142, 0.088, -0.258),
        (-0.195, 0.158, 0.100, -0.262),
        ( 0.068, 0.160, 0.102, -0.262),
        ( 0.086, 0.145, 0.090, -0.258),
    ]
    if lod == 2:
        box_rows = [box_rows[0], box_rows[3]]
    b_rings = [((0.0, y, zc), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), hd, hw, 4.4) for y, hw, hd, zc in box_rows]
    gift, _, _ = G.loft(b_rings, Q(12, 8, 4), cap0=True, cap1=True)
    paint(gift, colour=GREEN, fam="clay")
    parts.append(gift)

    # 2. Overhanging festive crimson gift lid
    lid_rows = [
        (0.062, 0.162, 0.104, -0.262),
        (0.076, 0.174, 0.114, -0.264),
        (0.132, 0.174, 0.114, -0.264),
        (0.146, 0.156, 0.100, -0.260),
    ]
    if lod == 2:
        lid_rows = [lid_rows[0], lid_rows[3]]
    l_rings = [((0.0, y, zc), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), hd, hw, 4.4) for y, hw, hd, zc in lid_rows]
    lid, _, _ = G.loft(l_rings, Q(12, 8, 4), cap0=True, cap1=True)
    paint(lid, colour=RED, fam="clay")
    parts.append(lid)

    # 3. Gleaming golden vertical & horizontal ribbon bands hugging the gift box and lid
    vr_rows = [
        (-0.220, 0.034, 0.108, -0.264),
        ( 0.068, 0.036, 0.112, -0.264),
        ( 0.152, 0.036, 0.119, -0.264),
    ]
    if lod == 2:
        vr_rows = [vr_rows[0], vr_rows[2]]
    vr_rings = [((0.0, y, zc), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), hd, hw, 4.0) for y, hw, hd, zc in vr_rows]
    v_rib, _, _ = G.loft(vr_rings, Q(8, 6, 4), cap0=True, cap1=True)
    paint(v_rib, colour="gold", fam="metal")
    parts.append(v_rib)

    if lod < 2:
        hr_rows = [
            (-0.095, 0.166, 0.107, -0.262),
            (-0.032, 0.166, 0.107, -0.262),
        ]
        hr_rings = [((0.0, y, zc), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), hd, hw, 4.4) for y, hw, hd, zc in hr_rows]
        h_rib, _, _ = G.loft(hr_rings, Q(10, 6), cap0=True, cap1=True)
        paint(h_rib, colour="gold", fam="metal")
        parts.append(h_rib)

    # 4. Sculpted puffy 4-loop golden gift bow + central knot crowning the lid
    knot = ball((0.0, 0.168, -0.262), (0.034, 0.028, 0.034), Q(8, 6, 4), Q(4, 3, 3))
    paint(knot, colour="gold", fam="metal")
    parts.append(knot)

    if lod < 2:
        bow_angles = (0.65, -0.65, 2.49, -2.49) if lod == 0 else (0.78, -0.78)
        for ang in bow_angles:
            dx, dz = math.sin(ang), math.cos(ang)
            lp = [
                (0.0,          0.168, -0.262),
                (dx * 0.068,   0.232, -0.262 + dz * 0.068),
                (dx * 0.106,   0.212, -0.262 + dz * 0.106),
                (dx * 0.072,   0.162, -0.262 + dz * 0.072),
                (0.0,          0.162, -0.262),
            ]
            if lod == 1:
                lp = [lp[0], lp[1], lp[2], lp[4]]
            loop = tube(lp, Q(0.017, 0.016), Q(6, 4), closed=False)
            paint(loop, colour="gold", fam="metal")
            parts.append(loop)
    else:
        puff_l = ball((0.065, 0.195, -0.262), (0.045, 0.032, 0.032), 4, 3)
        paint(puff_l, colour="gold", fam="metal")
        parts += [puff_l, flipx(puff_l)]

    # 5. Contoured evergreen shoulder straps
    parts += make_straps(lod)

    p = join(parts)
    bake_ao(p, dist=0.14, rays=Q(28, 18, 10), strength=0.42)
    smooth_ao(p, 1)
    shade(p, 0.82, 1.0, y0=-0.22, y1=0.24)
    return p


def sockets():
    return {"charm": (0.175, -0.095, -0.262)}
