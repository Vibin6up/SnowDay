"""Cookie Bakery storefront: cozy gingerbread-timber bakery cabin with cream scallop icing trim,
rose-and-cream snowy awning, glowing pastry display window, teal door, stone chimney,
and a giant frosted cookie emblem above the eaves."""
import math
import numpy as np
from clay import *
from _house import *

ASSET = dict(id="stall_bakery", cls="building", version=1, title="Cookie Bakery storefront")

HW, HD, H_WALL, H_ROOF = 2.55, 1.85, 2.85, 1.75


def _bk_roof_y(z):
    t = np.clip(np.abs(z) / (HD + 0.50), 0.0, 1.0)
    return H_WALL + H_ROOF * (1.0 - t) ** 1.25 - 0.20


def build(lod):
    parts = []

    # 1. Cobblestone plinth
    parts.append(paint(box((0, 0.22, 0), (HW + 0.14, 0.22, HD + 0.14), 0.05, "y-"), "stone"))

    # 2. Warm gingerbread-brown timber walls & cream corner icing trim
    parts.append(paint(box((0, 0.44 + (H_WALL - 0.44) * 0.5, 0), (HW, (H_WALL - 0.44) * 0.5, HD), 0.05, "y- y+"),
                       mixrole("timber", "carrot", 0.28), fam="wood"))
    for sx in (-1, 1):
        for sz in (-1, 1):
            if lod == 2 and sz < 0:
                continue
            parts.append(paint(sbox((sx * HW, H_WALL * 0.5 + 0.18, sz * HD), (0.16, H_WALL * 0.5, 0.16), "y-"), "cream", fam="clay"))

    # Side gable triangles
    for side in (-1, 1):
        top = H_WALL + H_ROOF - 0.24
        V = [(side * HW, H_WALL - 0.04, -HD), (side * HW, H_WALL - 0.04, HD), (side * HW, top, 0.0)]
        g = fix_winding(part(np.array(V), np.tile(A(side, 0, 0), (3, 1)), [(0, 1, 2)]))
        parts.append(paint(g, mixrole("timber", "carrot", 0.28), fam="wood"))

    # 3. Steep cocoa-brown bakery roof + thick snow pillows
    r_run, r_over = HD + 0.50, HW + 0.35
    for s in (1, -1):
        rs = roof_slope(courses=Q(3, 2, 1), x0=-r_over, x1=r_over, nx=Q(2, 1, 1),
                        lip=Q(0.05, 0.03, 0.0), thick=0.18, side=s, yfn=_bk_roof_y, run=r_run, under=(lod < 2))
        parts.append(paint(rs, "timber_dark", fam="clay"))
    parts.append(mound((0, H_WALL + H_ROOF - 0.10, 0), (r_over * 0.95, 0.30, 0.72), Q(8, 6, 4), Q(2, 2, 1), 11, 0.04))
    if lod < 2:
        for sx in (-1.35, 1.35):
            parts.append(mound((sx, H_WALL - 0.04, HD + 0.34), (1.15, 0.24, 0.50), Q(6, 4), Q(2, 1), 15 + int(sx > 0), 0.03))

    # 4. Gingerbread cream scallop icing trim along front eave
    if lod < 2:
        n_sc = Q(11, 6)
        sc_w = (2 * (HW + 0.24)) / n_sc
        for i in range(n_sc):
            cx = -(HW + 0.24) + (i + 0.5) * sc_w
            parts.append(paint(ball((cx, H_WALL - 0.22, HD + 0.42), (sc_w * 0.48, 0.14, 0.10), Q(6, 4), 3), "cream", fam="clay"))
    else:
        parts.append(paint(sbox((0, H_WALL - 0.18, HD + 0.40), (HW + 0.25, 0.10, 0.08)), "cream", fam="clay"))

    # 5. Cozy striped bakery awning over the display window (right front)
    n_aw = Q(6, 4, 2)
    aw_w = 2.40 / n_aw
    for i in range(n_aw):
        ax = 0.95 - 1.20 + (i + 0.5) * aw_w
        parts.append(paint(xf(sbox((0, 0, 0), (aw_w * 0.51, 0.055, 0.52)), (ax, 2.38, HD + 0.42), rot=(0.28, 0, 0)),
                           "rose" if i % 2 == 0 else "cream", fam="clay"))
    if lod < 2:
        parts.append(mound((0.95, 2.54, HD + 0.30), (1.15, 0.15, 0.38), Q(6, 4), 2, 27, 0.02))

    # 6. Glowing pastry display window (right front) + cozy teal door (left front)
    win = window(1.70, 1.15, shutters=False, sill=(lod < 2), snow=(lod < 2), cross=(lod == 0), seed=31, rich=(lod == 0))
    parts.append(xf(join(flat(win)), (0.95, 1.48, HD + 0.02)))
    if lod == 0:
        # Little pastry cookie silhouettes glowing behind display sill
        for cx in (0.48, 0.95, 1.42):
            parts.append(paint(cyl((cx, 1.02, HD + 0.22), 0.11, 0.06, 6), "gold", fam="clay"))

    d_parts = door(w=1.10, h=2.08, knob_side=1, window_h=0.52)
    d_mesh = xf(join(flat(d_parts)), (-1.18, 0.36, HD + 0.02))
    parts.append(d_mesh)
    # Cozy welcome step under door
    parts.append(paint(sbox((-1.18, 0.18, HD + 0.34), (0.72, 0.18, 0.34), "y- z-"), "stone"))

    # 7. Giant frosted cookie rooftop emblem!
    cy_e = H_WALL + 0.48
    cookie = xf(cyl((0, 0, 0), 0.62, 0.14, Q(10, 7, 5)), (0, cy_e, HD + 0.36), rot=(math.pi / 2, 0, 0))
    parts.append(paint(cookie, "timber_light", fam="clay"))
    icing = xf(cyl((0, 0, 0), 0.48, 0.16, Q(10, 7, 5)), (0, cy_e, HD + 0.39), rot=(math.pi / 2, 0, 0))
    parts.append(paint(icing, "rose", fam="gloss"))
    if lod == 0:
        for sx, sy, col in ((-0.18, 0.14, "gold"), (0.18, 0.12, "teal"), (0.0, -0.16, "cream"), (-0.16, -0.12, "sky_blue"), (0.16, -0.10, "gold")):
            parts.append(paint(ball((sx, cy_e + sy, HD + 0.48), 0.055, 5, 3), col, fam="clay"))

    # 8. Warm bakery oven chimney + flanking glowing lantern
    ch, _ = chimney(x=-1.55, z=-0.45, top=H_WALL + H_ROOF + 0.65, w=0.40, seed=19)
    parts += ch
    parts.append(paint(ball((-0.25, 2.28, HD + 0.16), (0.12, 0.16, 0.12), Q(7, 5, 4), Q(4, 3, 3)), "window_glow", fam="glow"))

    # Snow drifts around base
    if lod < 2:
        for dx, dz, rx, ry, rz in ((-2.75, 0.1, 0.55, 0.36, 1.35), (2.75, 0.1, 0.55, 0.36, 1.35), (0.0, -HD - 0.38, 2.2, 0.40, 0.60)):
            parts.append(mound((dx, -0.02, dz), (rx, ry, rz), Q(6, 4), Q(2, 1), int(abs(dx) * 4 + 5), 0.03))

    return finish(parts, ao_dist=1.1, ao_rays=Q(20, 14, 10), strength=0.60, ground=0.0, lean_amount=0.025, seed=37)


def sockets():
    return {
        "door": (-1.18, 0.36, HD + 0.02),
        "mat": (-1.18, 0.36, HD + 0.42),
        "wreath": (0.0, H_WALL + 0.48, HD + 0.48),
        "lanternL": (-2.05, 2.28, HD + 0.16),
        "lanternR": (-0.25, 2.28, HD + 0.16),
        "roof": (0.0, H_WALL + H_ROOF - 0.10, 0.0),
        "ramp": (-1.18, 0.0, HD + 0.72),
        "landRoof": (1.0, H_WALL + H_ROOF - 0.15, 0.0),
        "landYard": (0.0, 0.0, HD + 1.8),
        "chimney": (-1.55, H_WALL + H_ROOF + 0.65, -0.45),
        "smoke": (-1.55, H_WALL + H_ROOF + 1.05, -0.45),
        "window_0": (0.95, 1.48, HD + 0.02),
    }
