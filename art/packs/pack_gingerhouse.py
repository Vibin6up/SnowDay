"""Sculpted Storybook Clay Frosted Gingerbread Cottage backpack (A-24): warm cookie-brown cottage walls seated
flush against the coat spine, steep chocolate pitched roof capped with crisp sculpted snow-white icing eaves,
candy-red chimney, warm glowing golden cottage window with frosting mullions, arched wood door, glossy gumdrops
seated flush directly INTO the icing eaves (zero floating dots!), and fitted ergonomic straps.
Origin is the `chest` bone frame (contract 2 & 9: wear_slots.back.frame = 'chest')."""
import os
import sys
import numpy as np
from clay import *
import _rig as G

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _pack as PK

ASSET = dict(id="pack_gingerhouse", cls="pack", version=2, title="Gingerbread house pack", slot="back")


def build(lod):
    parts = []
    COOKIE = "#9B5B2E"
    CHOC = "#6E3A1B"
    ICING = "#FFF3E4"
    ZC = -0.232

    # Subtle flush backing anchor behind lower cottage walls so puffer & parka stay 100% gap-free while clearing parka hood
    parts.append(PK.backing_plate(lod, hw=0.112, y0=-0.145, y1=0.055, depth=0.036, colour=COOKIE, fam="clay", sink=0.018))

    # 1. Chunky soft-beveled gingerbread cottage walls seated flush against coat spine
    wall_rows = [
        (-0.205, 0.136, 0.080, ZC + 0.004),
        (-0.185, 0.150, 0.092, ZC),
        ( 0.018, 0.150, 0.092, ZC),
        ( 0.040, 0.138, 0.082, ZC + 0.004),
    ]
    if lod == 2:
        wall_rows = [wall_rows[0], wall_rows[2], wall_rows[3]]
    w_rings = [((0.0, y, zc), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), hd, hw, 4.4) for y, hw, hd, zc in wall_rows]
    walls, _, _ = G.loft(w_rings, Q(12, 8, 5), cap0=True, cap1=True)
    paint(walls, colour=COOKIE, fam="clay")
    parts.append(walls)

    # 2. Steep pitched gingerbread gable roof tapering cleanly to a cozy ridge peak (shifted slightly aft to clear parka hood)
    roof_rows = [
        (0.022, 0.180, 0.098, ZC - 0.008),
        (0.090, 0.124, 0.096, ZC - 0.008),
        (0.158, 0.062, 0.092, ZC - 0.008),
        (0.202, 0.016, 0.086, ZC - 0.008),
    ]
    if lod == 1:
        roof_rows = [roof_rows[0], roof_rows[2], roof_rows[3]]
    elif lod == 2:
        roof_rows = [roof_rows[0], roof_rows[3]]
    r_rings = [((0.0, y, zc), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), hd, hw, 4.2) for y, hw, hd, zc in roof_rows]
    roof, _, _ = G.loft(r_rings, Q(10, 7, 5), cap0=True, cap1=True)
    paint(roof, colour=CHOC, fam="clay")
    parts.append(roof)

    # 3. Thick pillowy snow-white frosting roof cap & crisp piped gable icing trim
    ice_rows = [
        (0.044, 0.184, 0.102, ZC - 0.008),
        (0.112, 0.120, 0.100, ZC - 0.008),
        (0.176, 0.054, 0.096, ZC - 0.008),
        (0.218, 0.018, 0.090, ZC - 0.008),
    ]
    if lod == 1:
        ice_rows = [ice_rows[0], ice_rows[2], ice_rows[3]]
    elif lod == 2:
        ice_rows = [ice_rows[0], ice_rows[3]]
    i_rings = [((0.0, y, zc), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), hd, hw, 3.8) for y, hw, hd, zc in ice_rows]
    icing, _, _ = G.loft(i_rings, Q(10, 7, 5), cap0=True, cap1=True)
    paint(icing, colour=ICING, fam="snow")
    parts.append(icing)

    # Crisp piped royal-icing fascia ridge framing the rear gable edge (lod0)
    if lod == 0:
        fascia_pts = [
            (-0.180, 0.046, ZC - 0.110),
            (-0.102, 0.132, ZC - 0.110),
            ( 0.000, 0.214, ZC - 0.108),
            ( 0.102, 0.132, ZC - 0.110),
            ( 0.180, 0.046, ZC - 0.110),
        ]
        fascia = tube(fascia_pts, 0.013, 5, closed=False)
        paint(fascia, colour=ICING, fam="snow")
        parts.append(fascia)

    # 4. Crimson candy chimney perched on the upper-right roof slope (lod0 & lod1)
    if lod < 2:
        ch_rows = [
            (0.125, 0.030, 0.030, ZC + 0.006),
            (0.226, 0.032, 0.032, ZC + 0.006),
            (0.238, 0.026, 0.026, ZC + 0.006),
        ]
        ch_rings = [((0.088, y, zc), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), hd, hw, 4.0) for y, hw, hd, zc in ch_rows]
        chimney, _, _ = G.loft(ch_rings, Q(7, 5), cap0=True, cap1=True)
        paint(chimney, colour="barn_red", fam="clay")
        parts.append(chimney)

    # 5. Warm glowing golden cottage window on rear face
    win_rings = [
        ((0.0, -0.026, ZC - 0.088), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.042, 0.048, 4.2),
        ((0.0, -0.026, ZC - 0.102), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.040, 0.046, 4.2),
    ]
    win, _, _ = G.loft(win_rings, Q(8, 6, 4), cap0=True, cap1=True)
    paint(win, colour="window_glow", fam="glow")
    parts.append(win)

    if lod < 2:
        mull_h = tube([(-0.046, -0.026, ZC - 0.105), (0.046, -0.026, ZC - 0.105)], 0.007, Q(5, 4), closed=False)
        mull_v = tube([(0.0, -0.068, ZC - 0.105), (0.0, 0.016, ZC - 0.105)], 0.007, Q(5, 4), closed=False)
        paint(mull_h, colour=ICING, fam="snow")
        paint(mull_v, colour=ICING, fam="snow")
        door_rings = [
            ((0.0, -0.148, ZC - 0.090), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.046, 0.036, 3.0),
            ((0.0, -0.148, ZC - 0.108), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.044, 0.034, 3.0),
        ]
        door, _, _ = G.loft(door_rings, Q(8, 5), cap0=True, cap1=True)
        paint(door, colour="timber_dark", fam="wood")
        parts += [mull_h, mull_v, door]

    # 6. Crisp glossy gumdrop candies seated cleanly on the rear face of the icing fascia (zero floating or flattening!)
    if lod == 0:
        for gx, gy, gc in (
            (-0.114, 0.118, "berry"),
            (-0.056, 0.168, "leaf"),
            ( 0.056, 0.168, "gold"),
            ( 0.114, 0.118, "rose"),
        ):
            gum = ball((gx, gy, ZC - 0.118), (0.018, 0.018, 0.015), 6, 4)
            paint(gum, colour=gc, fam="gloss")
            parts.append(gum)

    # 7. Ergonomic gingerbread shoulder straps anchored straight inside cottage back
    parts += PK.make_straps(lod, top_anchor=(0.070, 0.048), bot_anchor=(0.086, -0.102), colour="#7A421E", fam="wool")

    p = join(parts)
    bake_ao(p, dist=0.14, rays=Q(28, 18, 10), strength=0.40)
    smooth_ao(p, 1)
    is_glow = p["sd"][:, 3] == 6
    shade(p, 0.84, 1.0, y0=-0.22, y1=0.24)
    p["ao"][is_glow] = 1.0
    return p


def sockets():
    return {"charm": (0.165, -0.095, -0.222)}
