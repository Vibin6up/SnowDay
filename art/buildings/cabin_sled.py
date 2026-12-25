"""Sled Hill red alpine ticket lodge: warm barn-red timber ski chalet with cobblestone plinth,
deep slate-brown snowy eaves, glowing ticket counter window with timber serving ledge,
alpine navy doorway, stone chimney, and a golden-red ski banner with crossed skis."""
import math
import numpy as np
from clay import *
from _house import *

ASSET = dict(id="cabin_sled", cls="building", version=1, title="Sled Hill alpine ticket lodge")

HW, HD, H_WALL, H_ROOF = 2.45, 1.85, 2.75, 1.70


def _sl_roof_y(z):
    t = np.clip(np.abs(z) / (HD + 0.52), 0.0, 1.0)
    return H_WALL + H_ROOF * (1.0 - t) ** 1.20 - 0.20


def build(lod):
    parts = []
    wall_col = mixrole("barn_red", "carrot", 0.10)
    roof_col = mixrole("timber_dark", "roof_slate", 0.35)

    # 1. Cobblestone plinth & left door welcome step (grounded at y = 0.0)
    parts.append(paint(box((0, 0.22, 0), (HW + 0.14, 0.22, HD + 0.14), 0.05, "y-"), "stone"))
    parts.append(paint(sbox((-1.15, 0.16, HD + 0.34), (0.70, 0.16, 0.34), "y- z-"), "stone"))

    # 2. Barn-red alpine timber walls & dark timber corner posts
    parts.append(paint(box((0, 0.44 + (H_WALL - 0.44) * 0.5, 0), (HW, (H_WALL - 0.44) * 0.5, HD), 0.05, "y- y+"),
                       wall_col, fam="wood"))
    for sx in (-1, 1):
        for sz in (-1, 1):
            if lod == 2 and sz < 0:
                continue
            parts.append(paint(sbox((sx * HW, H_WALL * 0.5 + 0.16, sz * HD), (0.17, H_WALL * 0.5, 0.17), "y-"), "timber_dark", fam="wood"))
    if lod < 2:
        for y in (1.15, 2.15):
            parts.append(paint(sbox((0, y, -HD - 0.03), (HW + 0.04, 0.06, 0.05), "z+"), "timber_dark", fam="wood"))

    # Side gable triangles
    for side in (-1, 1):
        top = H_WALL + H_ROOF - 0.24
        V = [(side * HW, H_WALL - 0.04, -HD), (side * HW, H_WALL - 0.04, HD), (side * HW, top, 0.0)]
        g = fix_winding(part(np.array(V), np.tile(A(side, 0, 0), (3, 1)), [(0, 1, 2)]))
        parts.append(paint(g, wall_col, fam="wood"))

    # 3. Steep alpine roof with generous snowy eaves & plush snow pillows
    r_run, r_over = HD + 0.52, HW + 0.38
    for s in (1, -1):
        rs = roof_slope(courses=Q(3, 2, 1), x0=-r_over, x1=r_over, nx=Q(2, 1, 1),
                        lip=Q(0.05, 0.03, 0.0), thick=0.18, side=s, yfn=_sl_roof_y, run=r_run, under=(lod < 2))
        parts.append(paint(rs, roof_col, fam="clay"))
    parts.append(mound((0, H_WALL + H_ROOF - 0.10, 0), (r_over * 0.95, 0.32, 0.72), Q(8, 5, 4), Q(2, 2, 1), 19, 0.04))
    if lod < 2:
        for sx in (-1.30, 1.30):
            parts.append(mound((sx, H_WALL - 0.02, HD + 0.36), (1.18, 0.24, 0.50), Q(6, 4), Q(2, 1), 33 + int(sx > 0), 0.03))
        parts.append(mound((0, H_WALL - 0.04, -HD - 0.34), (2.10, 0.24, 0.48), Q(6, 4), Q(2, 1), 37, 0.03))

    # 4. Alpine navy doorway (left front) + wide glowing ticket window & timber counter ledge (right front)
    parts.append(paint(sbox((-1.15, 1.38, HD + 0.05), (0.58, 1.00, 0.06), "z-"), "cream", fam="wood"))
    parts.append(paint(sbox((-1.15, 1.38, HD + 0.09), (0.48, 0.90, 0.04), "z-"), "night_blue", fam="wood"))
    parts.append(xf(glow_pane(0.42, 0.44, 0.04), (-1.15, 1.80, HD + 0.10)))
    if lod < 2:
        parts.append(paint(ball((-0.82, 1.32, HD + 0.15), 0.055, Q(6, 4), 3), "brass", fam="metal"))

    win = window(1.56, 1.02, shutters=False, sill=(lod < 2), snow=(lod < 2), cross=(lod == 0), seed=61, rich=(lod == 0))
    parts.append(xf(join(flat(win)), (0.94, 1.62, HD + 0.02)))
    # Protruding timber ticket counter ledge under ticket window
    parts.append(paint(box((0.94, 1.02, HD + 0.26), (0.98, 0.075, 0.28), 0.03, "z-"), "timber_light", fam="wood"))
    if lod < 2:
        for sx in (0.32, 1.56):
            parts.append(paint(sbox((sx, 0.84, HD + 0.20), (0.07, 0.14, 0.18), "z-"), "timber_dark", fam="wood"))

    # 5. Golden-and-Red Alpine Ski Banner with crossed miniature skis on front gable!
    by, bz = H_WALL + 0.54, HD + 0.34
    parts.append(paint(box((0, by, bz), (1.46, 0.40, 0.07), 0.035), "gold", fam="clay"))
    parts.append(paint(sbox((0, by + 0.11, bz + 0.05), (1.22, 0.075, 0.04), "z-"), "barn_red", fam="clay"))
    parts.append(paint(sbox((0, by - 0.11, bz + 0.05), (0.94, 0.075, 0.04), "z-"), "barn_red", fam="clay"))
    if lod < 2:
        for s in (-1, 1):
            ski = xf(sbox((0, 0, 0), (0.075, 0.68, 0.035)), (0.0, by, bz + 0.11), rot=(0, 0, s * 0.62))
            parts.append(paint(ski, "teal" if s > 0 else "sky_blue", fam="gloss"))
        parts.append(paint(ball((0, by, bz + 0.15), 0.09, Q(6, 4), 3), "gold", fam="metal"))

    # 6. Glowing alpine porch lantern & stone hearth chimney
    parts.append(paint(ball((-0.24, 2.28, HD + 0.16), (0.12, 0.16, 0.12), Q(7, 5, 4), Q(4, 3, 3)), "window_glow", fam="glow"))
    if lod == 0:
        parts.append(paint(sbox((-0.24, 2.46, HD + 0.16), (0.15, 0.04, 0.15)), "iron", fam="metal"))

    ch, _ = chimney(x=-1.52, z=-0.48, top=H_WALL + H_ROOF + 0.62, w=0.40, seed=59)
    parts += ch

    # Snow drifts & icicles
    if lod < 2:
        for dx, dz, rx, ry, rz in ((-2.68, 0.0, 0.52, 0.36, 1.32), (2.68, 0.0, 0.52, 0.36, 1.32), (0.0, -HD - 0.38, 2.15, 0.40, 0.58)):
            parts.append(mound((dx, -0.02, dz), (rx, ry, rz), Q(6, 4), Q(2, 1), int(abs(dx) * 4 + 9), 0.03))
    if lod == 0:
        parts += icicles([(-2.1, H_WALL - 0.24, HD + 0.48), (0.0, H_WALL - 0.24, HD + 0.48),
                          (2.1, H_WALL - 0.24, HD + 0.48)], seed=41, lo=0.20, hi=0.38, r=0.055)

    return finish(parts, ao_dist=1.1, ao_rays=Q(20, 14, 10), strength=0.60, ground=0.0, lean_amount=0.024, seed=67)


def sockets():
    return {
        "door": (-1.15, 0.32, HD + 0.02),
        "mat": (-1.15, 0.32, HD + 0.42),
        "wreath": (0.0, H_WALL + 0.54, HD + 0.48),
        "lanternL": (-2.00, 2.28, HD + 0.16),
        "lanternR": (-0.24, 2.28, HD + 0.16),
        "roof": (0.0, H_WALL + H_ROOF - 0.10, 0.0),
        "ramp": (-1.15, 0.0, HD + 0.72),
        "landRoof": (1.0, H_WALL + H_ROOF - 0.14, 0.0),
        "landYard": (0.0, 0.0, HD + 1.9),
        "chimney": (-1.52, H_WALL + H_ROOF + 0.62, -0.48),
        "smoke": (-1.52, H_WALL + H_ROOF + 1.00, -0.48),
        "window_0": (0.94, 1.62, HD + 0.02),
    }
