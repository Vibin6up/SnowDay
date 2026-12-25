"""Sculpted Storybook Clay Twin Golden Sleigh Bells backpack (A-24): pair of oversized gleaming golden jingle bells
with equatorial chime ridges, keyhole chime cutouts, top suspension loops, a lush crimson holly bow with sculpted
evergreen holly leaves & glossy berries perched above, and contoured burgundy shoulder straps.
Origin is the `chest` bone frame (contract 2 & 9: wear_slots.back.frame = 'chest')."""
import numpy as np
from clay import *
import _rig as G

ASSET = dict(id="pack_sleighbell", cls="pack", version=1, title="Jingle bells pack", slot="back")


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
        st_pts = [st_pts[i] for i in (0, 2, 4, 5)]
    s_l = tube(st_pts, Q(0.017, 0.016, 0.015), Q(5, 4, 3), closed=False)
    paint(s_l, colour="#6E1F2A", fam="wool")
    return [s_l, flipx(s_l)]


def build(lod):
    parts = []
    BURGUNDY = "#6E1F2A"
    CRIMSON = "#C93B42"
    GOLD = "#F2BC3C"
    BRASS = "#D49828"

    # 1. Cozy burgundy velvet harness backing pad
    pad_rows = [
        (-0.045, 0.128, 0.024, -0.195),
        ( 0.055, 0.140, 0.026, -0.198),
        ( 0.125, 0.118, 0.022, -0.192),
    ]
    if lod == 2:
        pad_rows = [pad_rows[0], pad_rows[2]]
    p_rings = [((0.0, y, zc), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), hd, hw, 3.2) for y, hw, hd, zc in pad_rows]
    pad, _, _ = G.loft(p_rings, Q(8, 6, 4), cap0=True, cap1=True)
    paint(pad, colour=BURGUNDY, fam="wool")
    parts.append(pad)

    # 2. Twin gleaming golden sleigh bells with raised equatorial chime ridge
    bell_prof = [
        (0.000, -0.114),
        (0.064, -0.100),
        (0.105, -0.048),
        (0.116, -0.008),
        (0.124,  0.000),
        (0.116,  0.008),
        (0.105,  0.050),
        (0.062,  0.100),
        (0.000,  0.112),
    ]
    if lod == 1:
        bell_prof = [bell_prof[i] for i in (0, 1, 3, 4, 6, 8)]
    elif lod == 2:
        bell_prof = [(0.0, -0.110), (0.095, -0.050), (0.115, 0.0), (0.095, 0.050), (0.0, 0.110)]
    bell_l = lathe(bell_prof, Q(12, 8, 5), c=(0.122, -0.055, -0.268))
    paint(bell_l, colour=GOLD, fam="metal")
    vb = bell_l["v"]
    paint(bell_l, colour=BRASS, fam="metal", where=np.abs(vb[:, 1] + 0.055) < 0.015)
    # Recessed dark cross-slit chime shadow painted on rear face (same metal family -> 0 mixed tris)
    cx = vb[:, 0] - 0.122
    cy = vb[:, 1] + 0.068
    slit = (vb[:, 2] < -0.355) & (((np.abs(cx) < 0.058) & (np.abs(cy) < 0.016)) | ((np.abs(cy) < 0.058) & (np.abs(cx) < 0.016)))
    paint(bell_l, colour="#2D2212", fam="metal", where=slit)
    parts += [bell_l, flipx(bell_l)]

    # Top bell suspension loops (lod0 & lod1)
    if lod < 2:
        lp_pts = [
            (0.096, 0.050, -0.268),
            (0.102, 0.088, -0.268),
            (0.122, 0.100, -0.268),
            (0.142, 0.088, -0.268),
            (0.148, 0.050, -0.268),
        ]
        if lod == 1:
            lp_pts = [lp_pts[0], lp_pts[2], lp_pts[4]]
        ring_l = tube(lp_pts, 0.011, Q(5, 4), closed=False)
        paint(ring_l, colour=BRASS, fam="metal")
        parts += [ring_l, flipx(ring_l)]

    # 3. Festive crimson velvet ribbon bow perched above the twin bells
    knot = ball((0.0, 0.126, -0.264), (0.034, 0.028, 0.028), Q(7, 5, 4), Q(4, 3, 3))
    paint(knot, colour=CRIMSON, fam="wool")
    parts.append(knot)

    if lod < 2:
        bow_l = tube([
            (0.000, 0.128, -0.264),
            (0.065, 0.178, -0.278),
            (0.112, 0.142, -0.282),
            (0.068, 0.098, -0.274),
            (0.000, 0.120, -0.262),
        ] if lod == 0 else [
            (0.000, 0.128, -0.264),
            (0.075, 0.175, -0.278),
            (0.105, 0.120, -0.278),
            (0.000, 0.120, -0.262),
        ], Q(0.018, 0.017), Q(6, 4), closed=False)
        paint(bow_l, colour=CRIMSON, fam="wool")
        parts += [bow_l, flipx(bow_l)]

        # Sculpted evergreen holly leaves fanning above the bow
        lf_rings = [
            ((0.022, 0.145, -0.258), (0.0, 0.0, 1.0), (-0.50, 0.86, 0.0), 0.012, 0.026, 2.2),
            ((0.088, 0.186, -0.262), (0.0, 0.0, 1.0), (-0.50, 0.86, 0.0), 0.010, 0.032, 2.0),
            ((0.142, 0.214, -0.265), (0.0, 0.0, 1.0), (-0.50, 0.86, 0.0), 0.004, 0.008, 2.0),
        ]
        if lod == 1:
            lf_rings = [lf_rings[0], lf_rings[2]]
        leaf_l, _, _ = G.loft(lf_rings, Q(6, 4), cap0=True, cap1=True)
        paint(leaf_l, colour="pine_light", fam="clay")
        parts += [leaf_l, flipx(leaf_l)]

    # Glossy crimson holly berries cluster on LOD0
    if lod == 0:
        for bx, by in ((0.0, 0.155), (-0.022, 0.144), (0.022, 0.144)):
            berry = ball((bx, by, -0.294), 0.014, 5, 3)
            paint(berry, colour="berry", fam="gloss")
            parts.append(berry)

    # 4. Contoured burgundy shoulder straps
    parts += make_straps(lod)

    p = join(parts)
    bake_ao(p, dist=0.14, rays=Q(28, 18, 10), strength=0.40)
    smooth_ao(p, 1)
    shade(p, 0.84, 1.0, y0=-0.18, y1=0.22)
    return p


def sockets():
    return {"charm": (0.215, -0.055, -0.268)}
