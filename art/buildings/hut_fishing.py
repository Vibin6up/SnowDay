"""Lakeside Ice Fishing hut: rustic coastal-teal shanty on heavy timber skids with a steep snowy roof,
wrought-iron lantern hook with glowing oil lamp, warm glowing porthole window, timber plank doorway,
and iron stovepipe chimney."""
import math
import numpy as np
from clay import *
from _house import *

ASSET = dict(id="hut_fishing", cls="building", version=1, title="Lakeside Ice Fishing hut")

HW, HD, H_WALL, H_ROOF = 1.75, 1.50, 2.45, 1.35


def _hut_roof_y(z):
    t = np.clip(np.abs(z) / (HD + 0.42), 0.0, 1.0)
    return H_WALL + H_ROOF * (1.0 - t) ** 1.15 - 0.18


def build(lod):
    parts = []

    # 1. Heavy timber runners/skids seated on y = 0.0 (classic ice-fishing shanty)
    for sz in (-1, 1):
        parts.append(paint(box((0, 0.11, sz * (HD - 0.22)), (HW + 0.38, 0.11, 0.15), 0.04, "y-"), "timber_dark", fam="wood"))
    parts.append(paint(sbox((0, 0.22, 0), (HW + 0.05, 0.08, HD + 0.05), "y-"), "timber", fam="wood"))

    # 2. Coastal-teal boarded walls & warm timber framing
    parts.append(paint(box((0, 0.28 + (H_WALL - 0.28) * 0.5, 0), (HW, (H_WALL - 0.28) * 0.5, HD), 0.05, "y- y+"),
                       mixrole("teal", "sky_blue", 0.32), fam="wood"))
    for sx in (-1, 1):
        for sz in (-1, 1):
            if lod == 2 and sz < 0:
                continue
            parts.append(paint(sbox((sx * HW, H_WALL * 0.5 + 0.14, sz * HD), (0.14, H_WALL * 0.5, 0.14), "y-"), "timber_dark", fam="wood"))

    # Side gable triangles
    for side in (-1, 1):
        top = H_WALL + H_ROOF - 0.22
        V = [(side * HW, H_WALL - 0.04, -HD), (side * HW, H_WALL - 0.04, HD), (side * HW, top, 0.0)]
        g = fix_winding(part(np.array(V), np.tile(A(side, 0, 0), (3, 1)), [(0, 1, 2)]))
        parts.append(paint(g, mixrole("teal", "sky_blue", 0.32), fam="wood"))

    # 3. Steep slate roof & plush snow blanket
    r_run, r_over = HD + 0.42, HW + 0.34
    for s in (1, -1):
        rs = roof_slope(courses=Q(3, 2, 1), x0=-r_over, x1=r_over, nx=Q(2, 1, 1),
                        lip=Q(0.05, 0.03, 0.0), thick=0.16, side=s, yfn=_hut_roof_y, run=r_run, under=(lod < 2))
        parts.append(paint(rs, "roof_slate", fam="clay"))
    parts.append(mound((0, H_WALL + H_ROOF - 0.08, 0), (r_over * 0.94, 0.28, 0.65), Q(8, 5, 4), Q(2, 2, 1), 17, 0.04))
    if lod < 2:
        parts.append(mound((-0.65, H_WALL - 0.06, HD + 0.26), (1.10, 0.22, 0.44), Q(6, 4), Q(2, 1), 21, 0.03))
        parts.append(mound((0.75, H_WALL - 0.04, HD + 0.26), (0.95, 0.20, 0.42), Q(6, 4), Q(2, 1), 25, 0.03))

    # 4. Rustic timber plank doorway (left front) + glowing round porthole window (right front)
    parts.append(paint(sbox((-0.68, 1.24, HD + 0.05), (0.58, 0.98, 0.06), "z-"), "timber_dark", fam="wood"))
    parts.append(paint(sbox((-0.68, 1.24, HD + 0.09), (0.48, 0.88, 0.04), "z-"), "carrot", fam="wood"))
    if lod < 2:
        parts.append(paint(ball((-0.34, 1.18, HD + 0.14), 0.06, Q(6, 4), 3), "brass", fam="metal"))

    # Glowing round brass-rimmed porthole window
    seg = Q(10, 7, 5)
    ring = xf(lathe([(0.34, 0.0), (0.44, 0.02), (0.44, 0.11), (0.34, 0.12)], seg), (0.82, 1.56, HD + 0.01), rot=(math.pi / 2, 0, 0))
    parts.append(paint(ring, "cream", fam="wood"))
    parts.append(paint(disc((0.82, 1.56, HD + 0.09), 0.35, seg, (0, 0, 1)), "window_glow", fam="glow"))

    # 5. Wrought-iron lantern hook & warm glowing hanging oil lamp
    hk = tube([(0.12, 2.38, HD + 0.02), (0.12, 2.46, HD + 0.42), (0.12, 2.30, HD + 0.46)], 0.032, Q(5, 4, 3))
    parts.append(paint(hk, "iron", fam="metal"))
    parts.append(paint(ball((0.12, 2.08, HD + 0.46), (0.13, 0.18, 0.13), Q(8, 5, 4), Q(5, 4, 3)), "flame", fam="glow"))
    if lod < 2:
        parts.append(paint(lathe([(0.18, 2.22), (0.09, 2.30), (0.0, 2.33)], Q(6, 4), (0.12, 0.0, HD + 0.46)), "iron", fam="metal"))
        parts.append(paint(sbox((0.12, 1.88, HD + 0.46), (0.14, 0.04, 0.14)), "iron", fam="metal"))

    # 6. Iron stovepipe chimney + snow cap
    parts.append(paint(cyl((-0.88, H_WALL + 0.35, -0.45), 0.16, 1.45, Q(8, 6, 4)), "iron", fam="metal"))
    if lod < 2:
        parts.append(paint(lathe([(0.26, 0.0), (0.14, 0.14), (0.0, 0.18)], Q(7, 5), (-0.88, H_WALL + 1.78, -0.45)), "iron", fam="metal"))

    # 7. Rustic leaning fishing rod & bait bucket at LOD0
    if lod == 0:
        rod = tube([(HW + 0.28, 0.04, 0.72), (HW + 0.12, 1.45, 0.65), (HW + 0.04, 2.68, 0.56)], [0.028, 0.020, 0.010], 4)
        parts.append(paint(rod, "timber_light", fam="wood"))
        bkt = cyl((HW + 0.34, 0.0, 0.18), 0.22, 0.36, 7, r1=0.25)
        parts.append(paint(bkt, "barn_red", fam="metal"))

    # Ground snow pillows
    if lod < 2:
        for sx in (-1, 1):
            parts.append(mound((sx * (HW + 0.28), -0.02, -0.35), (0.48, 0.30, 0.95), Q(6, 4), Q(2, 1), 40 + sx, 0.03))

    return finish(parts, ao_dist=1.0, ao_rays=Q(20, 14, 10), strength=0.60, ground=0.0, lean_amount=0.024, seed=41)


def sockets():
    return {
        "door": (-0.68, 0.28, HD + 0.02),
        "mat": (-0.68, 0.0, HD + 0.55),
        "wreath": (-0.68, 2.15, HD + 0.12),
        "lanternL": (0.12, 2.08, HD + 0.46),
        "lanternR": (0.82, 1.56, HD + 0.12),
        "roof": (0.0, H_WALL + H_ROOF - 0.08, 0.0),
        "ramp": (-0.68, 0.0, HD + 0.75),
        "landRoof": (0.6, H_WALL + H_ROOF - 0.10, 0.0),
        "landYard": (0.0, 0.0, HD + 1.5),
        "chimney": (-0.88, H_WALL + 1.80, -0.45),
        "smoke": (-0.88, H_WALL + 2.05, -0.45),
        "window_0": (0.82, 1.56, HD + 0.02),
    }
