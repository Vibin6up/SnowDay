"""Winter Lodge exterior: grand timber-and-stone alpine resort lodge with cobblestone plinth,
welcome timber steps, steeply pitched snowy gables, glowing hearth windows, cozy porch lanterns,
wreath-framed double doors, and tall stone hearth chimney."""
import math
import numpy as np
from clay import *
from _house import *

ASSET = dict(id="lodge_exterior", cls="building", version=1, title="Winter Lodge exterior")

W, D, H_WALL, H_ROOF = 12.6, 7.2, 4.4, 3.6
HW, HD = W * 0.5, D * 0.5


def _lodge_roof_y(z):
    t = np.clip(np.abs(z) / (HD + 0.65), 0.0, 1.0)
    return H_WALL + H_ROOF * (1.0 - t) ** 1.18 - 0.32


def _gable_tri(x_pos, side, lod):
    top = H_WALL + H_ROOF - 0.42
    ys = np.linspace(H_WALL - 0.05, top, 4)
    V = []
    for y in ys:
        k = np.clip((y - (H_WALL - 0.32)) / H_ROOF, 0.0, 1.0)
        hz = (HD + 0.2) * max(0.0, 1.0 - k ** (1.0 / 1.18))
        hz = min(hz, HD)
        V.append((x_pos, y, -hz))
        V.append((x_pos, y, hz))
    T = []
    for i in range(len(ys) - 1):
        q = i * 2
        T += [(q, q + 1, q + 2), (q + 1, q + 3, q + 2)]
    p = fix_winding(part(np.array(V), np.tile(A(side, 0, 0), (len(V), 1)), T))
    return paint(p, "timber", fam="wood")


def build(lod):
    parts = []

    # 1. Heavy cobblestone foundation plinth + welcome steps (grounded at y = 0.0)
    parts.append(paint(box((0, 0.32, 0), (HW + 0.24, 0.32, HD + 0.24), 0.08, "y-"), "stone"))
    if lod == 0:
        for i in range(-5, 6):
            parts.append(paint(sbox((i * 1.12, 0.22 + (i % 2) * 0.14, HD + 0.26), (0.48, 0.15, 0.06), "z- y-"),
                               mixrole("stone", "snow_shade", 0.18 + 0.22 * (abs(i) % 3) / 2)))
    # Porch deck & welcome steps in front (+Z)
    parts.append(paint(box((0, 0.26, HD + 0.85), (2.75, 0.26, 0.90), 0.06, "y- z-"), "stone"))
    parts.append(paint(sbox((0, 0.13, HD + 1.88), (2.15, 0.13, 0.28), "y- z-"), mixrole("stone", "timber_dark", 0.25)))
    if lod < 2:
        parts.append(paint(sbox((0, 0.06, HD + 2.26), (1.95, 0.06, 0.22), "y- z-"), "stone"))

    # 2. Main warm timber lodge walls & horizontal log accent beams
    core = box((0, 0.62 + (H_WALL - 0.62) * 0.5, 0), (HW, (H_WALL - 0.62) * 0.5, HD), 0.06, "y- y+")
    parts.append(paint(core, "timber", fam="wood"))
    if lod < 2:
        for y in (1.25, 2.05, 2.85, 3.65):
            parts.append(paint(sbox((0, y, HD + 0.04), (HW + 0.05, 0.07, 0.06), "z-"), "timber_dark", fam="wood"))
        if lod == 0:
            for y in (1.45, 2.65, 3.65):
                parts.append(paint(sbox((0, y, -HD - 0.04), (HW + 0.05, 0.07, 0.06), "z+"), "timber_dark", fam="wood"))

    # Corner timber piers & stone bases
    for sx in (-1, 1):
        for sz in (-1, 1):
            if lod == 2 and sz < 0:
                continue
            parts.append(paint(sbox((sx * HW, H_WALL * 0.5 + 0.25, sz * HD), (0.26, H_WALL * 0.5, 0.26), "y-"), "timber_dark", fam="wood"))
            if lod < 2:
                parts.append(paint(sbox((sx * (HW + 0.06), 0.62, sz * (HD + 0.06)), (0.38, 0.62, 0.38), "y-"), "stone"))

    # Side gable walls
    for side in (-1, 1):
        parts.append(_gable_tri(side * HW, side, lod))

    # 3. Main pitched slate roof + thick plush snow pillows
    r_run = HD + 0.65
    r_over = HW + 0.45
    for s in (1, -1):
        rs = roof_slope(courses=Q(4, 2, 1), x0=-r_over, x1=r_over, nx=Q(3, 2, 1),
                        lip=Q(0.06, 0.04, 0.0), thick=0.22, side=s, yfn=_lodge_roof_y, run=r_run, under=(lod < 2))
        parts.append(paint(rs, "roof_slate", fam="clay"))
    # Ridge timber cap + snow drift along ridge
    ridge_y = H_WALL + H_ROOF - 0.26
    parts.append(paint(sbox((0, ridge_y, 0), (r_over + 0.08, 0.16, 0.24), "y-"), "timber_dark", fam="wood"))
    parts.append(mound((0, ridge_y + 0.06, 0), (r_over * 0.96, 0.34, 0.95), Q(10, 6, 4), Q(3, 2, 1), 17, 0.05))
    if lod < 2:
        for sx in (-4.2, -1.6, 1.8, 4.4):
            parts.append(mound((sx, H_WALL + 0.12, HD + 0.40), (1.45, 0.32, 0.72), Q(7, 5), Q(2, 1), int(abs(sx) * 7), 0.04))
            parts.append(mound((sx, H_WALL + 0.12, -HD - 0.40), (1.45, 0.28, 0.65), Q(6, 4), Q(2, 1), int(abs(sx) * 11), 0.04))

    # 4. Grand central entrance A-frame gable & welcoming double doors
    gw, gd, g_peak = 2.65, 1.90, H_WALL + 2.55
    parts.append(paint(sbox((0, H_WALL + 0.15, HD + gd * 0.5), (gw, 0.16, gd * 0.5), "z-"), "timber_dark", fam="wood"))
    # Porch timber pillars flanking welcome deck
    for sx in (-1, 1):
        px = sx * (gw - 0.28)
        parts.append(paint(sbox((px, 2.25, HD + gd - 0.22), (0.20, 2.00, 0.20), "y-"), "timber_dark", fam="wood"))
        if lod < 2:
            parts.append(paint(sbox((px, 0.78, HD + gd - 0.22), (0.34, 0.52, 0.34), "y-"), "stone"))
        # Sloped front gable roof wings
        ang = math.atan2(g_peak - (H_WALL + 0.10), gw + 0.35)
        slope_l = math.hypot(gw + 0.35, g_peak - (H_WALL + 0.10))
        cx = sx * (gw + 0.35) * 0.5
        cy = (g_peak + H_WALL + 0.10) * 0.5
        wing = box((0, 0, 0), (slope_l * 0.52, 0.14, gd * 0.62), 0.04)
        parts.append(paint(xf(wing, (cx, cy, HD + gd * 0.52), rot=(0, 0, -sx * ang)), "roof_slate", fam="clay"))
        if lod < 2:
            sn_w = sbox((0, 0.14, 0), (slope_l * 0.48, 0.11, gd * 0.54))
            parts.append(paint(xf(sn_w, (cx, cy, HD + gd * 0.52), rot=(0, 0, -sx * ang)), "snow_lit", fam="snow"))
    # Front gable tympanum triangle + glowing gable window
    g_tri = quadpart([(-gw + 0.2, H_WALL + 0.18, HD + gd - 0.24), (gw - 0.2, H_WALL + 0.18, HD + gd - 0.24),
                      (0.05, g_peak - 0.15, HD + gd - 0.24), (-0.05, g_peak - 0.15, HD + gd - 0.24)], (0, 0, 1))
    parts.append(paint(g_tri, "timber_light", fam="wood"))
    parts.append(xf(glow_pane(1.45, 1.05, 0.05), (0, H_WALL + 0.92, HD + gd - 0.22)))
    if lod == 0:
        parts.append(xf(paint(ring_frame(1.45, 1.05, 0.11, 0.12), "timber_dark", fam="wood"), (0, H_WALL + 0.92, HD + gd - 0.24)))
        parts.append(mound((0, g_peak + 0.16, HD + gd * 0.52), (0.65, 0.24, gd * 0.55), 7, 2, 29, 0.03))

    # Grand timber double door + glowing transom + cozy wreath
    parts.append(xf(join(flat(door(w=1.85, h=2.55, knob_side=1, window_h=0.62))), (0, 0.52, HD + 0.02)))
    if lod < 2:
        wreath = lathe([(0.34, -0.05), (0.44, 0.0), (0.34, 0.05), (0.20, 0.0)], Q(10, 6))
        parts.append(paint(xf(wreath, (0, 3.35, HD + 0.18), rot=(math.pi / 2, 0, 0)), "pine_light", fam="clay"))
        if lod == 0:
            parts.append(paint(ball((0, 3.00, HD + 0.24), (0.14, 0.10, 0.08), 6, 4), "berry", fam="clay"))

    # 5. Warm glowing hearth windows (front lower pair + grand side bay windows)
    for sx in (-1, 1):
        wx = sx * 4.25
        w_parts = window(1.65, 1.55, shutters=(lod == 0), sill=(lod < 2), snow=(lod < 2), cross=(lod == 0), seed=10 + sx, rich=(lod == 0))
        parts.append(xf(join(flat(w_parts)), (wx, 2.25, HD + 0.02)))
        if lod < 2:
            sw = window(1.50, 1.45, shutters=False, sill=(lod == 0), snow=(lod == 0), cross=(lod == 0), seed=20 + sx, rich=False)
            parts.append(turn(join(flat(sw)), sx * math.pi / 2, (sx * (HW + 0.02), 2.30, 0.0)))

    # 6. Porch warm glowing lanterns
    for sx in (-1, 1):
        lx, ly, lz = sx * (gw - 0.28), 2.95, HD + gd + 0.04
        parts.append(paint(ball((lx, ly, lz), (0.18, 0.24, 0.18), Q(8, 5, 4), Q(5, 4, 3)), "window_glow", fam="glow"))
        if lod < 2:
            parts.append(paint(sbox((lx, ly + 0.26, lz), (0.24, 0.06, 0.24)), "iron", fam="metal"))
            parts.append(paint(sbox((lx, ly - 0.25, lz), (0.20, 0.05, 0.20)), "iron", fam="metal"))

    # 7. Tall tapered cobblestone hearth chimney on right slope
    ch_x, ch_z, ch_top = 4.35, -0.65, H_WALL + H_ROOF + 1.05
    ch_h = ch_top - 0.4
    parts.append(paint(box((ch_x, 0.4 + ch_h * 0.5, ch_z), (0.72, ch_h * 0.5, 0.72), 0.08, "y-"), "stone"))
    parts.append(paint(box((ch_x, ch_top + 0.10, ch_z), (0.88, 0.12, 0.88), 0.05), mixrole("stone", "timber_dark", 0.35)))
    if lod < 2:
        parts.append(mound((ch_x - 0.10, ch_top + 0.20, ch_z + 0.08), (0.78, 0.26, 0.76), Q(7, 5), Q(2, 1), 41, 0.03))

    # 8. Ground snow drifts tucking the lodge cozily into the snow
    if lod < 2:
        for dx, dz, rx, ry, rz in ((-4.8, HD + 0.42, 1.75, 0.48, 0.72), (4.8, HD + 0.42, 1.65, 0.46, 0.70), (0.0, -HD - 0.45, 4.2, 0.52, 0.80)):
            parts.append(mound((dx, -0.02, dz), (rx, ry, rz), Q(7, 5), Q(2, 1), int(abs(dx) * 3 + 9), 0.04))

    if lod == 0:
        parts += icicles([(-5.2, H_WALL - 0.28, HD + 0.62), (-3.8, H_WALL - 0.28, HD + 0.62),
                          (3.8, H_WALL - 0.28, HD + 0.62), (5.2, H_WALL - 0.28, HD + 0.62)], seed=13, lo=0.22, hi=0.48, r=0.065)

    return finish(parts, ao_dist=1.4, ao_rays=Q(20, 14, 10), strength=0.58, ground=0.0, lean_amount=0.03, seed=19)


def sockets():
    return {
        "door": (0.0, 0.52, HD + 0.02),
        "mat": (0.0, 0.53, HD + 0.95),
        "wreath": (0.0, 3.35, HD + 0.18),
        "lanternL": (-(2.65 - 0.28), 2.95, HD + 1.94),
        "lanternR": (2.65 - 0.28, 2.95, HD + 1.94),
        "roof": (0.0, H_WALL + H_ROOF - 0.26, 0.0),
        "ramp": (0.0, 0.0, HD + 2.40),
        "landRoof": (-2.5, H_WALL + H_ROOF - 0.20, 0.0),
        "landYard": (0.0, 0.0, HD + 3.2),
        "chimney": (4.35, H_WALL + H_ROOF + 1.15, -0.65),
        "smoke": (4.35, H_WALL + H_ROOF + 1.45, -0.65),
        "window_0": (-4.25, 2.25, HD + 0.02),
        "window_1": (4.25, 2.25, HD + 0.02),
    }
