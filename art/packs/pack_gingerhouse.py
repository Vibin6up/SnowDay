"""Sculpted Storybook Clay Frosted Gingerbread Cottage backpack (A-24): warm cookie-brown cottage walls, steep
chocolate pitched roof capped with thick pillowy snow-white icing eaves, candy-red chimney, warm glowing golden
cottage window with frosting cross-mullions, arched wood door, glossy colorful gumdrops, and gingerbread straps.
Origin is the `chest` bone frame (contract 2 & 9: wear_slots.back.frame = 'chest')."""
import numpy as np
from clay import *
import _rig as G

ASSET = dict(id="pack_gingerhouse", cls="pack", version=1, title="Gingerbread house pack", slot="back")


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
    paint(s_l, colour="#7A421E", fam="wool")
    return [s_l, flipx(s_l)]


def build(lod):
    parts = []
    COOKIE = "#9B5B2E"
    CHOC = "#6E3A1B"
    ICING = "#FFF3E4"

    # 1. Chunky soft-beveled gingerbread cottage walls
    wall_rows = [
        (-0.215, 0.136, 0.080, -0.248),
        (-0.195, 0.150, 0.092, -0.252),
        ( 0.020, 0.150, 0.092, -0.252),
        ( 0.042, 0.138, 0.082, -0.248),
    ]
    if lod == 2:
        wall_rows = [wall_rows[0], wall_rows[2], wall_rows[3]]
    w_rings = [((0.0, y, zc), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), hd, hw, 4.4) for y, hw, hd, zc in wall_rows]
    walls, _, _ = G.loft(w_rings, Q(12, 8, 5), cap0=True, cap1=True)
    paint(walls, colour=COOKIE, fam="clay")
    parts.append(walls)

    # 2. Steep pitched gingerbread gable roof tapering cleanly to a cozy ridge peak
    roof_rows = [
        (0.025, 0.184, 0.106, -0.254),
        (0.095, 0.128, 0.104, -0.254),
        (0.165, 0.064, 0.100, -0.254),
        (0.212, 0.016, 0.094, -0.254),
    ]
    if lod == 1:
        roof_rows = [roof_rows[0], roof_rows[2], roof_rows[3]]
    elif lod == 2:
        roof_rows = [roof_rows[0], roof_rows[3]]
    r_rings = [((0.0, y, zc), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), hd, hw, 4.2) for y, hw, hd, zc in roof_rows]
    roof, _, _ = G.loft(r_rings, Q(10, 7, 5), cap0=True, cap1=True)
    paint(roof, colour=CHOC, fam="clay")
    parts.append(roof)

    # 3. Thick pillowy snow-white frosting roof cap & wavy icing eaves!
    ice_rows = [
        (0.048, 0.188, 0.110, -0.254),
        (0.118, 0.124, 0.108, -0.254),
        (0.184, 0.056, 0.104, -0.254),
        (0.228, 0.018, 0.098, -0.254),
    ]
    if lod == 1:
        ice_rows = [ice_rows[0], ice_rows[2], ice_rows[3]]
    elif lod == 2:
        ice_rows = [ice_rows[0], ice_rows[3]]
    i_rings = [((0.0, y, zc), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), hd, hw, 3.8) for y, hw, hd, zc in ice_rows]
    icing, _, _ = G.loft(i_rings, Q(10, 7, 5), cap0=True, cap1=True)
    paint(icing, colour=ICING, fam="snow")
    parts.append(icing)

    # 4. Crimson candy chimney perched on the upper-right roof slope (lod0 & lod1)
    if lod < 2:
        ch_rows = [
            (0.130, 0.032, 0.032, -0.244),
            (0.236, 0.034, 0.034, -0.244),
            (0.248, 0.028, 0.028, -0.244),
        ]
        ch_rings = [((0.092, y, zc), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), hd, hw, 4.0) for y, hw, hd, zc in ch_rows]
        chimney, _, _ = G.loft(ch_rings, Q(8, 5), cap0=True, cap1=True)
        paint(chimney, colour="barn_red", fam="clay")
        parts.append(chimney)

    # 5. Warm glowing golden cottage window on the rear face (fam="glow" shines day & night!)
    win_rings = [
        ((0.0, -0.028, -0.340), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.044, 0.050, 4.2),
        ((0.0, -0.028, -0.354), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.042, 0.048, 4.2),
    ]
    win, _, _ = G.loft(win_rings, Q(8, 6, 4), cap0=True, cap1=True)
    paint(win, colour="window_glow", fam="glow")
    parts.append(win)

    # Cream icing window cross-mullions & cozy arched chocolate door (lod0 & lod1)
    if lod < 2:
        mull_h = tube([(-0.048, -0.028, -0.358), (0.048, -0.028, -0.358)], 0.008, Q(5, 4), closed=False)
        mull_v = tube([(0.0, -0.072, -0.358), (0.0, 0.016, -0.358)], 0.008, Q(5, 4), closed=False)
        paint(mull_h, colour=ICING, fam="snow")
        paint(mull_v, colour=ICING, fam="snow")
        door_rings = [
            ((0.0, -0.152, -0.340), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.048, 0.036, 3.0),
            ((0.0, -0.152, -0.354), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.045, 0.034, 3.0),
        ]
        door, _, _ = G.loft(door_rings, Q(8, 5), cap0=True, cap1=True)
        paint(door, colour="timber_dark", fam="wood")
        parts += [mull_h, mull_v, door]

    # 6. Colorful glossy gumdrop candies studding the frosted gable eaves (lod0)
    if lod == 0:
        for gx, gy, gc in (
            (-0.115, 0.068, "berry"),
            (-0.052, 0.145, "leaf"),
            ( 0.052, 0.145, "gold"),
            ( 0.115, 0.068, "rose"),
        ):
            gum = ball((gx, gy, -0.362), (0.020, 0.020, 0.016), 6, 3)
            paint(gum, colour=gc, fam="gloss")
            parts.append(gum)

    # 7. Contoured gingerbread shoulder straps
    parts += make_straps(lod)

    p = join(parts)
    bake_ao(p, dist=0.14, rays=Q(28, 18, 10), strength=0.40)
    smooth_ao(p, 1)
    is_glow = p["sd"][:, 3] == 6  # FAMILY_ID["glow"]
    shade(p, 0.84, 1.0, y0=-0.22, y1=0.25)
    p["ao"][is_glow] = 1.0
    return p


def sockets():
    return {"charm": (0.170, -0.095, -0.252)}
