"""Beat Studio music chalet: vibrant berry-plum storybook music cabin with warm timber framing,
steep twilight-violet snowy gables, glowing studio windows with shutters, sunny golden doorway,
glowing fairy bulbs, stone chimney, and a sculpted 3D music-note emblem above the eaves."""
import math
import numpy as np
from clay import *
from _house import *

ASSET = dict(id="cabin_studio", cls="building", version=1, title="Beat Studio music chalet")

HW, HD, H_WALL, H_ROOF = 2.30, 1.75, 2.65, 1.65


def _st_roof_y(z):
    t = np.clip(np.abs(z) / (HD + 0.48), 0.0, 1.0)
    return H_WALL + H_ROOF * (1.0 - t) ** 1.22 - 0.20


def build(lod):
    parts = []
    wall_col = mixrole("plum", "rose", 0.34)
    roof_col = mixrole("night_violet", "ink", 0.35)

    # 1. Cobblestone foundation plinth & cozy welcome step (grounded at y = 0.0)
    parts.append(paint(box((0, 0.22, 0), (HW + 0.14, 0.22, HD + 0.14), 0.05, "y-"), "stone"))
    parts.append(paint(sbox((0, 0.16, HD + 0.34), (0.82, 0.16, 0.34), "y- z-"), "stone"))

    # 2. Berry-plum chalet walls, cream corner posts & horizontal timber accent band
    parts.append(paint(box((0, 0.42 + (H_WALL - 0.42) * 0.5, 0), (HW, (H_WALL - 0.42) * 0.5, HD), 0.05, "y- y+"),
                       wall_col, fam="wood"))
    for sx in (-1, 1):
        for sz in (-1, 1):
            if lod == 2 and sz < 0:
                continue
            parts.append(paint(sbox((sx * HW, H_WALL * 0.5 + 0.16, sz * HD), (0.16, H_WALL * 0.5, 0.16), "y-"), "cream", fam="wood"))
    if lod < 2:
        parts.append(paint(sbox((0, 0.56, HD + 0.03), (HW + 0.04, 0.07, 0.05), "z-"), "cream", fam="wood"))

    # Side gable triangles
    for side in (-1, 1):
        top = H_WALL + H_ROOF - 0.24
        V = [(side * HW, H_WALL - 0.04, -HD), (side * HW, H_WALL - 0.04, HD), (side * HW, top, 0.0)]
        g = fix_winding(part(np.array(V), np.tile(A(side, 0, 0), (3, 1)), [(0, 1, 2)]))
        parts.append(paint(g, wall_col, fam="wood"))

    # 3. Steep twilight-violet roof & plush snow pillows
    r_run, r_over = HD + 0.48, HW + 0.36
    for s in (1, -1):
        rs = roof_slope(courses=Q(3, 2, 1), x0=-r_over, x1=r_over, nx=Q(2, 1, 1),
                        lip=Q(0.05, 0.03, 0.0), thick=0.17, side=s, yfn=_st_roof_y, run=r_run, under=(lod < 2))
        parts.append(paint(rs, roof_col, fam="clay"))
    # Ridge cap + snow crest & front eave snow pillows
    parts.append(mound((0, H_WALL + H_ROOF - 0.10, 0), (r_over * 0.94, 0.30, 0.70), Q(8, 5, 4), Q(2, 2, 1), 17, 0.04))
    if lod < 2:
        for sx in (-1.25, 1.25):
            parts.append(mound((sx, H_WALL - 0.04, HD + 0.32), (1.05, 0.22, 0.46), Q(6, 4), Q(2, 1), 23 + int(sx > 0), 0.03))
        parts.append(mound((0, H_WALL - 0.06, -HD - 0.30), (1.90, 0.22, 0.44), Q(6, 4), Q(2, 1), 29, 0.03))

    # 4. Warm sunny golden door (center) & flanking glowing chalet windows
    parts.append(paint(sbox((0, 1.36, HD + 0.05), (0.58, 0.98, 0.06), "z-"), "cream", fam="wood"))
    parts.append(paint(sbox((0, 1.36, HD + 0.09), (0.48, 0.88, 0.04), "z-"), "gold", fam="wood"))
    parts.append(xf(glow_pane(0.46, 0.44, 0.04), (0, 1.76, HD + 0.10)))
    if lod < 2:
        parts.append(paint(ball((0.32, 1.28, HD + 0.15), 0.055, Q(6, 4), 3), "brass", fam="metal"))

    for sx in (-1, 1):
        wx = sx * 1.38
        w_parts = window(0.96, 0.88, shutters=(lod == 0), sill=(lod < 2), snow=(lod < 2), cross=(lod == 0), seed=50 + sx, rich=(lod == 0))
        parts.append(xf(join(flat(w_parts)), (wx, 1.54, HD + 0.02)))
        if lod == 0:
            sw = window(0.92, 0.85, shutters=False, sill=True, snow=False, cross=False, seed=60 + sx, rich=False)
            parts.append(turn(join(flat(sw)), sx * math.pi / 2, (sx * (HW + 0.02), 1.54, 0.0)))

    # 5. Sculpted 3D Music-Note Emblem mounted proudly above the front eaves!
    ey = H_WALL + 0.56
    ez = HD + 0.34
    parts.append(paint(box((0, ey, ez), (1.16, 0.44, 0.08), 0.04), "cream", fam="wood"))
    parts.append(paint(sbox((0, ey, ez + 0.05), (1.04, 0.34, 0.04), "z-"), mixrole("night_violet", "ink", 0.25), fam="clay"))
    # Beamed eighth notes (♫) in bright rose & gold
    n_seg = Q(8, 6, 4)
    parts.append(paint(ball((-0.34, ey - 0.10, ez + 0.13), (0.16, 0.12, 0.09), n_seg, Q(5, 4, 3)), "rose", fam="gloss"))
    parts.append(paint(ball((0.22, ey - 0.15, ez + 0.13), (0.16, 0.12, 0.09), n_seg, Q(5, 4, 3)), "gold", fam="gloss"))
    parts.append(paint(sbox((-0.22, ey + 0.18, ez + 0.12), (0.045, 0.28, 0.045)), "gold", fam="metal"))
    parts.append(paint(sbox((0.34, ey + 0.13, ez + 0.12), (0.045, 0.28, 0.045)), "gold", fam="metal"))
    parts.append(paint(xf(sbox((0, 0, 0), (0.33, 0.065, 0.05)), (0.06, ey + 0.42, ez + 0.12), rot=(0, 0, -0.09)), "gold", fam="metal"))
    if lod < 2:
        parts.append(paint(xf(sbox((0, 0, 0), (0.31, 0.045, 0.045)), (0.06, ey + 0.29, ez + 0.12), rot=(0, 0, -0.09)), "rose", fam="gloss"))

    # 6. Cozy glowing porch lanterns & eave festival bulbs
    for sx in (-1, 1):
        parts.append(paint(ball((sx * 0.76, 2.22, HD + 0.16), (0.11, 0.15, 0.11), Q(7, 5, 4), Q(4, 3, 3)), "window_glow", fam="glow"))
    if lod < 2:
        nb = Q(7, 5)
        for i in range(nb):
            bx = -(HW + 0.12) + i * (2 * (HW + 0.12)) / max(1, nb - 1)
            parts.append(bulb((bx, H_WALL - 0.18, HD + 0.44), i, r=0.09))

    # 7. Cozy stone chimney & base snow drifts
    ch, _ = chimney(x=-1.48, z=-0.45, top=H_WALL + H_ROOF + 0.58, w=0.38, seed=31)
    parts += ch
    if lod < 2:
        for dx, dz, rx, ry, rz in ((-2.52, 0.0, 0.48, 0.34, 1.25), (2.52, 0.0, 0.48, 0.34, 1.25), (0.0, -HD - 0.36, 2.0, 0.38, 0.56)):
            parts.append(mound((dx, -0.02, dz), (rx, ry, rz), Q(6, 4), Q(2, 1), int(abs(dx) * 5 + 7), 0.03))
    if lod == 0:
        parts += icicles([(-2.0, H_WALL - 0.24, HD + 0.44), (2.0, H_WALL - 0.24, HD + 0.44)], seed=19, lo=0.18, hi=0.36, r=0.05)

    return finish(parts, ao_dist=1.1, ao_rays=Q(20, 14, 10), strength=0.60, ground=0.0, lean_amount=0.024, seed=43)


def sockets():
    return {
        "door": (0.0, 0.32, HD + 0.02),
        "mat": (0.0, 0.32, HD + 0.42),
        "wreath": (0.0, H_WALL + 0.56, HD + 0.46),
        "lanternL": (-0.76, 2.22, HD + 0.16),
        "lanternR": (0.76, 2.22, HD + 0.16),
        "roof": (0.0, H_WALL + H_ROOF - 0.10, 0.0),
        "ramp": (0.0, 0.0, HD + 0.72),
        "landRoof": (0.9, H_WALL + H_ROOF - 0.15, 0.0),
        "landYard": (0.0, 0.0, HD + 1.8),
        "chimney": (-1.48, H_WALL + H_ROOF + 0.58, -0.45),
        "smoke": (-1.48, H_WALL + H_ROOF + 0.95, -0.45),
        "window_0": (-1.38, 1.54, HD + 0.02),
        "window_1": (1.38, 1.54, HD + 0.02),
    }
