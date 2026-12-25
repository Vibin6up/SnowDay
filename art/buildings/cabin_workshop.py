"""Snowman Workshop violet craft chalet: storybook lavender-violet atelier cabin with
cobblestone plinth, glowing twin atelier windows, sunny golden doorway, steep snowy eaves,
tall cobblestone chimney, cozy porch lanterns, and a sculpted 3D snowman craft crest."""
import math
import numpy as np
from clay import *
from _house import *

ASSET = dict(id="cabin_workshop", cls="building", version=1, title="Snowman Workshop craft chalet")

HW, HD, H_WALL, H_ROOF = 2.85, 2.05, 3.05, 1.85


def _wk_roof_y(z):
    t = np.clip(np.abs(z) / (HD + 0.55), 0.0, 1.0)
    return H_WALL + H_ROOF * (1.0 - t) ** 1.20 - 0.22


def build(lod):
    parts = []
    wall_col = mixrole("plum", "night_violet", 0.24)
    roof_col = mixrole("night_violet", "roof_slate", 0.38)

    # 1. Cobblestone foundation plinth & welcome front stone stoop (grounded at y = 0.0)
    parts.append(paint(box((0, 0.24, 0), (HW + 0.16, 0.24, HD + 0.16), 0.06, "y-"), "stone"))
    parts.append(paint(sbox((0, 0.18, HD + 0.42), (0.98, 0.18, 0.42), "y- z-"), "stone"))
    if lod < 2:
        parts.append(paint(sbox((0, 0.08, HD + 0.90), (0.86, 0.08, 0.22), "y- z-"), mixrole("stone", "timber_dark", 0.22)))

    # 2. Violet craft chalet walls & warm cream corner timber beams
    parts.append(paint(box((0, 0.46 + (H_WALL - 0.46) * 0.5, 0), (HW, (H_WALL - 0.46) * 0.5, HD), 0.05, "y- y+"),
                       wall_col, fam="wood"))
    for sx in (-1, 1):
        for sz in (-1, 1):
            if lod == 2 and sz < 0:
                continue
            parts.append(paint(sbox((sx * HW, H_WALL * 0.5 + 0.18, sz * HD), (0.18, H_WALL * 0.5, 0.18), "y-"), "cream", fam="wood"))
    if lod < 2:
        parts.append(paint(sbox((0, 0.62, HD + 0.03), (HW + 0.04, 0.08, 0.05), "z-"), "cream", fam="wood"))

    # Side gable triangles
    for side in (-1, 1):
        top = H_WALL + H_ROOF - 0.26
        V = [(side * HW, H_WALL - 0.04, -HD), (side * HW, H_WALL - 0.04, HD), (side * HW, top, 0.0)]
        g = fix_winding(part(np.array(V), np.tile(A(side, 0, 0), (3, 1)), [(0, 1, 2)]))
        parts.append(paint(g, wall_col, fam="wood"))

    # 3. Steep snowy roof with thick plush snow eaves
    r_run, r_over = HD + 0.55, HW + 0.40
    for s in (1, -1):
        rs = roof_slope(courses=Q(4, 2, 1), x0=-r_over, x1=r_over, nx=Q(2, 1, 1),
                        lip=Q(0.05, 0.03, 0.0), thick=0.19, side=s, yfn=_wk_roof_y, run=r_run, under=(lod < 2))
        parts.append(paint(rs, roof_col, fam="clay"))
    parts.append(mound((0, H_WALL + H_ROOF - 0.12, 0), (r_over * 0.95, 0.34, 0.78), Q(9, 6, 4), Q(2, 2, 1), 13, 0.04))
    if lod < 2:
        for sx in (-1.65, 1.65):
            parts.append(mound((sx, H_WALL - 0.02, HD + 0.38), (1.35, 0.25, 0.52), Q(6, 4), Q(2, 1), 21 + int(sx > 0), 0.03))
        parts.append(mound((0, H_WALL - 0.04, -HD - 0.36), (2.40, 0.26, 0.50), Q(6, 4), Q(2, 1), 27, 0.03))

    # 4. Sunny golden craft door + twin glowing atelier windows
    parts.append(paint(sbox((0, 1.48, HD + 0.05), (0.64, 1.08, 0.06), "z-"), "cream", fam="wood"))
    parts.append(paint(sbox((0, 1.48, HD + 0.09), (0.54, 0.98, 0.04), "z-"), "gold", fam="wood"))
    parts.append(xf(glow_pane(0.52, 0.48, 0.04), (0, 1.92, HD + 0.10)))
    if lod < 2:
        parts.append(paint(ball((0.36, 1.42, HD + 0.15), 0.06, Q(6, 4), 3), "brass", fam="metal"))

    for sx in (-1, 1):
        wx = sx * 1.72
        w_parts = window(1.12, 1.08, shutters=(lod == 0), sill=(lod < 2), snow=(lod < 2), cross=(lod == 0), seed=30 + sx, rich=(lod == 0))
        parts.append(xf(join(flat(w_parts)), (wx, 1.76, HD + 0.02)))
        if lod == 0:
            sw = window(1.05, 1.00, shutters=False, sill=True, snow=False, cross=False, seed=40 + sx, rich=False)
            parts.append(turn(join(flat(sw)), sx * math.pi / 2, (sx * (HW + 0.02), 1.76, 0.0)))

    # 5. Charming 3D Snowman Craft Crest mounted above the front eave!
    sy, sz = H_WALL + 0.58, HD + 0.36
    parts.append(paint(box((0, sy, sz), (1.34, 0.48, 0.08), 0.04), "cream", fam="wood"))
    parts.append(paint(sbox((0, sy, sz + 0.05), (1.22, 0.38, 0.04), "z-"), mixrole("sky_blue", "night_blue", 0.30), fam="clay"))
    # Sculpted mini snowman relief on left of signboard + violet craft stripes on right
    sm_seg = Q(8, 6, 4)
    parts.append(paint(ball((-0.50, sy - 0.12, sz + 0.15), 0.24, sm_seg, Q(5, 4, 3)), "snow_lit", fam="snow"))
    parts.append(paint(ball((-0.50, sy + 0.16, sz + 0.15), 0.17, sm_seg, Q(5, 4, 3)), "snow_lit", fam="snow"))
    parts.append(paint(xf(lathe([(0.05, 0.0), (0.0, 0.22)], Q(6, 4, 4)), (-0.50, sy + 0.16, sz + 0.28), rot=(math.pi / 2, 0, 0)), "carrot", fam="clay"))
    if lod < 2:
        parts.append(paint(cyl((-0.50, sy + 0.30, sz + 0.15), 0.14, 0.16, Q(7, 5)), "plum", fam="wool"))
        parts.append(paint(sbox((-0.50, sy + 0.02, sz + 0.26), (0.16, 0.05, 0.06)), "barn_red", fam="wool"))
    parts.append(paint(sbox((0.42, sy + 0.12, sz + 0.10), (0.48, 0.065, 0.04)), "gold", fam="clay"))
    parts.append(paint(sbox((0.32, sy - 0.12, sz + 0.10), (0.36, 0.065, 0.04)), "plum", fam="clay"))

    # 6. Flanking glowing porch lanterns & cobblestone atelier chimney
    for sx in (-1, 1):
        lx, ly, lz = sx * 0.88, 2.46, HD + 0.16
        parts.append(paint(ball((lx, ly, lz), (0.12, 0.16, 0.12), Q(7, 5, 4), Q(4, 3, 3)), "window_glow", fam="glow"))
        if lod == 0:
            parts.append(paint(sbox((lx, ly + 0.18, lz), (0.15, 0.04, 0.15)), "iron", fam="metal"))

    ch, _ = chimney(x=1.92, z=-0.55, top=H_WALL + H_ROOF + 0.72, w=0.44, seed=47)
    parts += ch

    # Ground snow drifts & icicles
    if lod < 2:
        for dx, dz, rx, ry, rz in ((-3.08, 0.0, 0.56, 0.38, 1.50), (3.08, 0.0, 0.56, 0.38, 1.50), (0.0, -HD - 0.42, 2.45, 0.42, 0.62)):
            parts.append(mound((dx, -0.02, dz), (rx, ry, rz), Q(6, 4), Q(2, 1), int(abs(dx) * 3 + 11), 0.03))
    if lod == 0:
        parts += icicles([(-2.4, H_WALL - 0.26, HD + 0.50), (-1.1, H_WALL - 0.26, HD + 0.50),
                          (1.1, H_WALL - 0.26, HD + 0.50), (2.4, H_WALL - 0.26, HD + 0.50)], seed=29, lo=0.20, hi=0.40, r=0.055)

    return finish(parts, ao_dist=1.2, ao_rays=Q(20, 14, 10), strength=0.60, ground=0.0, lean_amount=0.026, seed=53)


def sockets():
    return {
        "door": (0.0, 0.36, HD + 0.02),
        "mat": (0.0, 0.36, HD + 0.48),
        "wreath": (0.0, H_WALL + 0.58, HD + 0.48),
        "lanternL": (-0.88, 2.46, HD + 0.16),
        "lanternR": (0.88, 2.46, HD + 0.16),
        "roof": (0.0, H_WALL + H_ROOF - 0.12, 0.0),
        "ramp": (0.0, 0.0, HD + 0.95),
        "landRoof": (-1.1, H_WALL + H_ROOF - 0.15, 0.0),
        "landYard": (0.0, 0.0, HD + 2.1),
        "chimney": (1.92, H_WALL + H_ROOF + 0.72, -0.55),
        "smoke": (1.92, H_WALL + H_ROOF + 1.12, -0.55),
        "window_0": (-1.72, 1.76, HD + 0.02),
        "window_1": (1.72, 1.76, HD + 0.02),
    }
