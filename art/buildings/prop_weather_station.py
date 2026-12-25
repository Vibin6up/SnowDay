"""Alpine Weather Station kiosk: cobblestone base plinth with flanking snow mounds,
warm honey-timber cabinet with cream louvered instrument vents & brass thermometer,
round cream barometer dial in a turned brass bezel with crimson needle & glowing
forecast lamp, snow-capped alpine gable roof with warm fairy bulbs & crystal icicles,
and an iconic rooftop brass wind-vane arrow + 3-cup spinning anemometer silhouette."""
import math
import numpy as np
from clay import *
from _house import *

ASSET = dict(id="prop_weather_station", cls="building", version=1, title="Alpine Weather Station kiosk")

HW = 0.92
HD = 0.66
H_BASE = 0.32
H_CAB = 2.38
H_RIDGE = 3.34


def build(lod):
    parts = []
    roof_col = mixrole("pine", "roof_slate", 0.38)
    wood_mid = mixrole("timber", "timber_light", 0.35)

    # 1. Grounded cobblestone plinth + snow skirt (y = 0.0 .. H_BASE)
    parts.append(paint(box((0, H_BASE * 0.5, 0), (HW + 0.16, H_BASE * 0.5, HD + 0.16), 0.05, "y-"), "stone", fam="clay"))
    if lod < 2:
        parts.append(paint(sbox((0, H_BASE + 0.035, 0), (HW + 0.08, 0.04, HD + 0.08), "y-"), "timber_dark", fam="wood"))
        for sx in (-1, 1):
            parts.append(mound((sx * (HW + 0.24), -0.01, 0.08), (0.36, 0.22, 0.58), Q(6, 4), Q(2, 1), 21 + sx, 0.025))

    # 2. Warm alpine timber cabinet body + dark timber corner posts
    cab_h = H_CAB - H_BASE
    cab_cy = H_BASE + cab_h * 0.5
    parts.append(paint(box((0, cab_cy, 0), (HW, cab_h * 0.5, HD), 0.04, "y-"), wood_mid, fam="wood"))
    # Four sturdy corner posts
    for sx in (-1, 1):
        for sz in (-1, 1):
            parts.append(paint(sbox((sx * (HW - 0.04), cab_cy, sz * (HD - 0.04)), (0.11, cab_h * 0.5 + 0.02, 0.11), "y-"),
                               "timber_dark", fam="wood"))

    # Lower wooden chart drawer front (+Z) with brass pulls
    parts.append(paint(sbox((0, H_BASE + 0.34, HD + 0.03), (HW - 0.18, 0.24, 0.045), "z-"), "timber", fam="wood"))
    if lod < 2:
        parts.append(paint(sbox((0, H_BASE + 0.62, HD + 0.05), (HW - 0.08, 0.048, 0.065), "z-"), "cream", fam="wood"))
        for dx in (-0.32, 0.32):
            parts.append(paint(ball((dx, H_BASE + 0.34, HD + 0.095), 0.055, Q(6, 4), 3), "brass", fam="metal"))

    # Cream louvered Stevenson-screen vents on left & right walls
    if lod < 2:
        n_slats = Q(5, 3)
        for sx in (-1, 1):
            parts.append(paint(sbox((sx * (HW + 0.025), 1.54, 0), (0.03, 0.56, 0.44)), "cream", fam="wood"))
            if lod == 0:
                for k in range(n_slats):
                    sy = 1.16 + k * 0.19
                    slat = sbox((0, 0, 0), (0.035, 0.04, 0.36))
                    parts.append(paint(xf(slat, (sx * (HW + 0.055), sy, 0), rot=(0, 0, sx * 0.32)), "plaster", fam="wood"))

    # 3. Hero Front Instrument Face (+Z): Round Cream Barometer Dial in Brass Bezel
    dial_y = 1.72
    dial_z = HD + 0.025
    # Turned brass bezel ring facing +Z
    bezel = lathe([(0.44, 0.0), (0.54, 0.02), (0.55, 0.11), (0.46, 0.13), (0.43, 0.07)], Q(16, 10, 6))
    parts.append(paint(xf(bezel, (0, dial_y, dial_z), rot=(math.pi * 0.5, 0, 0)), "brass", fam="metal"))
    # Round cream barometer face disc
    parts.append(paint(disc((0, dial_y, dial_z + 0.075), 0.45, Q(14, 10, 6), (0, 0, 1)), "cream", fam="clay"))

    # Barometer dial tick marks, crimson-tipped pointer needle, & gold center pivot
    if lod < 2:
        n_ticks = Q(9, 5)
        for i in range(n_ticks):
            a = math.radians(-120 + i * (240.0 / (n_ticks - 1)))
            tx = math.sin(a) * 0.34
            ty = dial_y + math.cos(a) * 0.34
            tk = sbox((0, 0, 0), (0.022 if i % 2 == 0 else 0.015, 0.052 if i % 2 == 0 else 0.036, 0.014), "z-")
            parts.append(paint(xf(tk, (tx, ty, dial_z + 0.09), rot=(0, 0, -a)), "ink", fam="clay"))
        # Forecast colour arc pips at top-left (flurry ice) & top-right (sunny gold)
        if lod == 0:
            parts.append(paint(ball((-0.24, dial_y + 0.17, dial_z + 0.09), 0.042, 6, 3), "sky_blue", fam="gloss"))
            parts.append(paint(ball((0.24, dial_y + 0.17, dial_z + 0.09), 0.042, 6, 3), "gold", fam="glow"))
    # Bold barometer needle pointing briskly up-right toward fair winter skies
    needle = sbox((0, 0.12, 0), (0.028, 0.19, 0.016), "z-")
    parts.append(paint(xf(needle, (0, dial_y, dial_z + 0.105), rot=(0, 0, -0.58)), "barn_red", fam="gloss"))
    parts.append(paint(ball((0, dial_y, dial_z + 0.125), 0.068, Q(7, 5, 4), Q(4, 3, 3)), "gold", fam="metal"))

    # Warm glowing forecast indicator lantern inset cleanly below the barometer dial
    lamp_y = 1.12
    parts.append(paint(xf(lathe([(0.12, 0.0), (0.16, 0.055), (0.12, 0.075)], Q(10, 6, 5)), (0, lamp_y, dial_z), rot=(math.pi * 0.5, 0, 0)),
                       "brass", fam="metal"))
    parts.append(paint(ball((0, lamp_y, dial_z + 0.055), (0.115, 0.115, 0.065), Q(8, 6, 4), Q(4, 3, 3)), "window_glow", fam="glow"))

    # Vertical brass alpine thermometer mounted on right front trim post
    if lod < 2:
        th_x = HW - 0.18
        parts.append(paint(sbox((th_x, 1.56, HD + 0.05), (0.075, 0.38, 0.03), "z-"), "cream", fam="wood"))
        parts.append(paint(cyl((th_x, 1.32, HD + 0.075), 0.024, 0.46, Q(6, 4)), "barn_red", fam="gloss"))
        parts.append(paint(ball((th_x, 1.28, HD + 0.08), 0.055, Q(6, 4), 3), "barn_red", fam="gloss"))

    # 4. Steep Snow-Capped Alpine Gable Roof (ridge along Z, eaves on -X / +X)
    # Front & back triangular gable end walls
    g_h = H_RIDGE - H_CAB
    g_pts_z = [(HD - 0.04, 1), (-(HD - 0.04), -1)]
    for gz, sgn in g_pts_z:
        V = np.array([
            (-HW - 0.04, H_CAB - 0.04, gz),
            (HW + 0.04, H_CAB - 0.04, gz),
            (0.0, H_RIDGE - 0.05, gz),
        ])
        N = np.tile(A(0.0, 0.0, float(sgn)), (3, 1))
        T = [(0, 1, 2)] if sgn > 0 else [(0, 2, 1)]
        parts.append(paint(fix_winding(part(V, N, T)), "plaster", fam="wood"))

    # Two pitched roof slabs (sloping down left -X and right +X)
    slope_len = math.hypot(HW + 0.36, g_h + 0.16)
    slope_ang = math.atan2(g_h + 0.16, HW + 0.36)
    for sx in (-1, 1):
        slab = box((0, 0, 0), (slope_len * 0.52, 0.09, HD + 0.38), 0.03)
        rx_c = sx * (HW + 0.36) * 0.5
        ry_c = H_RIDGE - (g_h + 0.16) * 0.5 + 0.04
        parts.append(paint(xf(slab, (rx_c, ry_c, 0), rot=(0, 0, -sx * slope_ang)), roof_col, fam="clay"))
        # Cream front gable bargeboard trim
        if lod < 2:
            barge = sbox((0, 0, 0), (slope_len * 0.53, 0.085, 0.05))
            parts.append(paint(xf(barge, (rx_c, ry_c - 0.03, HD + 0.36), rot=(0, 0, -sx * slope_ang)), "cream", fam="wood"))

    # Thick plush snow cap blanketing both alpine slopes + ridge drift
    for sx in (-1, 1):
        sn = sbox((0, 0, 0), (slope_len * 0.50, 0.12, HD + 0.36))
        rx_c = sx * (HW + 0.34) * 0.49
        ry_c = H_RIDGE - (g_h + 0.16) * 0.48 + 0.17
        parts.append(paint(wobble(xf(sn, (rx_c, ry_c, 0), rot=(0, 0, -sx * slope_ang)), 0.025, 0.45, 31 + sx), "snow_lit", fam="snow"))
    # Ridge snow cushion
    parts.append(mound((0, H_RIDGE + 0.09, 0.0), (0.36, 0.22, HD + 0.38), Q(8, 6, 4), Q(3, 2, 1), 17, 0.025))
    if lod == 0:
        # Soft snow rolls & sparkling icicles on eaves
        for sx in (-1, 1):
            parts.append(mound((sx * (HW + 0.32), H_CAB - 0.04, 0.0), (0.20, 0.15, HD + 0.34), 6, 2, 41 + sx, 0.02))
        parts += icicles([(-(HW + 0.34), H_CAB - 0.08, z) for z in (-0.48, 0.0, 0.48)], seed=12, lo=0.14, hi=0.30, r=0.04)
        parts += icicles([(HW + 0.34, H_CAB - 0.08, z) for z in (-0.42, 0.12, 0.52)], seed=19, lo=0.14, hi=0.28, r=0.04)

    # Cozy glowing fairy bulbs under front gable eaves
    for idx, (bx, by) in enumerate(((-0.74, H_CAB + 0.04), (0.0, H_RIDGE - 0.18), (0.74, H_CAB + 0.04))):
        if lod == 2 and idx == 1:
            continue
        parts.append(bulb((bx, by, HD + 0.33), idx + 1, r=0.085))

    # 5. Hero Rooftop Brass Wind-Vane & 3-Cup Spinning Anemometer Mast (y = H_RIDGE .. 4.42)
    mast_y0 = H_RIDGE + 0.14
    # Ornate turned brass base collar + central spire pole
    parts.append(paint(lathe([(0.20, 0.0), (0.14, 0.11), (0.09, 0.22)], Q(10, 6, 5), (0, mast_y0, 0)), "brass", fam="metal"))
    parts.append(paint(cyl((0, mast_y0 + 0.16, 0), 0.048, 0.86, Q(8, 6, 4), r1=0.036), "brass", fam="metal"))

    # Cardinal crossbar rods (N/S/E/W) at y = mast_y0 + 0.30
    cb_y = mast_y0 + 0.30
    parts.append(paint(xf(cyl((0, -0.34, 0), 0.022, 0.68, Q(6, 4, 4)), (0, cb_y, 0), rot=(0, 0, math.pi * 0.5)), "brass", fam="metal"))
    parts.append(paint(xf(cyl((0, -0.34, 0), 0.022, 0.68, Q(6, 4, 4)), (0, cb_y, 0), rot=(math.pi * 0.5, 0, 0)), "brass", fam="metal"))
    if lod < 2:
        for cx, cz in ((-0.36, 0), (0.36, 0), (0, -0.36), (0, 0.36)):
            parts.append(paint(ball((cx, cb_y, cz), 0.045, Q(6, 4), 3), "gold", fam="metal"))

    # Iconic Brass Wind-Vane Arrow at y = mast_y0 + 0.54 (angled slightly for dramatic 3/4 silhouette)
    vane_y = mast_y0 + 0.54
    vane_rot = (0, 0.38, 0)
    # Arrow shaft
    parts.append(paint(xf(sbox((0, 0, 0), (0.56, 0.032, 0.032)), (0, vane_y, 0), rot=vane_rot), "brass", fam="metal"))
    # Bold triangular arrowhead (+X tip)
    arrow_head = lathe([(0.0, 0.0), (0.14, 0.0), (0.0, 0.30)], Q(6, 4, 4))
    parts.append(paint(xf(arrow_head, (0.52 * math.cos(0.38), vane_y, -0.52 * math.sin(0.38)),
                          rot=(0, 0.38, -math.pi * 0.5)), "gold", fam="metal"))
    # Sculpted tail fin (-X tail)
    tail_fin = sbox((-0.56, 0.02, 0), (0.20, 0.14, 0.024))
    parts.append(paint(xf(tail_fin, (0, vane_y, 0), rot=vane_rot), "brass", fam="metal"))

    # Crowning 3-Cup Spinning Anemometer at y = mast_y0 + 0.96
    anem_y = mast_y0 + 0.96
    parts.append(paint(ball((0, anem_y, 0), 0.095, Q(8, 6, 4), Q(5, 4, 3)), "gold", fam="metal"))
    for k in range(3):
        ang = k * (math.pi * 2.0 / 3.0) + 0.25
        arm_len = 0.44
        ax = math.sin(ang) * (arm_len * 0.5)
        az = math.cos(ang) * (arm_len * 0.5)
        arm = sbox((0, 0, 0), (0.022, 0.022, arm_len * 0.5))
        parts.append(paint(xf(arm, (ax, anem_y, az), rot=(0, ang, 0)), "brass", fam="metal"))
        # Cupped anemometer bowl at tip (facing tangent so it reads like a real spinning anemometer!)
        cx = math.sin(ang) * arm_len
        cz = math.cos(ang) * arm_len
        cup_prof = [(0.0, 0.0), (0.115, 0.03), (0.135, 0.12), (0.11, 0.13), (0.08, 0.05), (0.0, 0.03)] if lod < 2 else [(0.0, 0.0), (0.125, 0.08), (0.0, 0.12)]
        cup = lathe(cup_prof, Q(10, 6, 4))
        parts.append(paint(xf(cup, (cx, anem_y, cz), rot=(math.pi * 0.5, ang + math.pi * 0.5, 0)),
                           "gold" if k % 2 == 0 else "carrot", fam="metal"))

    return finish(parts, ao_dist=0.95, ao_rays=Q(20, 14, 10), strength=0.56, ground=0.0, lean_amount=0.015, seed=83)


def sockets():
    return {
        "door": (0.0, H_BASE, HD + 0.08),
        "mat": (0.0, 0.0, HD + 0.65),
        "wreath": (0.0, H_CAB + 0.35, HD + 0.12),
        "lanternL": (-0.74, H_CAB + 0.04, HD + 0.33),
        "lanternR": (0.74, H_CAB + 0.04, HD + 0.33),
        "roof": (0.0, H_RIDGE + 0.14, 0.0),
        "ramp": (0.0, 0.0, HD + 0.55),
        "landRoof": (0.0, H_RIDGE + 0.25, 0.0),
        "landYard": (0.0, 0.0, HD + 1.45),
        "lamp": (0.0, 1.07, HD + 0.12),
        "sign": (0.0, 1.72, HD + 0.14),
    }
