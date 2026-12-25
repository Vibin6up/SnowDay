"""Snow Post Office kiosk: cozy storybook winter postal booth with cobblestone base,
warm timber & postal-red siding, beveled brass letter slot with sealed envelope,
glowing parcel counter window with wrapped winter parcels, candy-striped parcel canopy
with scalloped valance & fairy bulbs, snow-blanketed gable roof, and a sculpted snowy
owl mail crest perched atop the peak."""
import math
import numpy as np
from clay import *
from _house import *

ASSET = dict(id="prop_post_office", cls="building", version=1, title="Snow Post Office kiosk")

HW = 1.18
HD = 0.72
H_BASE = 0.30
H_WALL = 2.48
H_RIDGE = 3.44


def build(lod):
    parts = []
    roof_col = mixrole("roof_slate", "night_blue", 0.32)
    red_post = mixrole("barn_red", "berry", 0.35)

    # 1. Grounded cobblestone plinth + welcome front step + side snow mounds
    parts.append(paint(box((0, H_BASE * 0.5, 0), (HW + 0.16, H_BASE * 0.5, HD + 0.16), 0.05, "y-"), "stone", fam="clay"))
    parts.append(paint(sbox((0, 0.10, HD + 0.30), (0.86, 0.10, 0.24), "y-"), "stone", fam="clay"))
    if lod < 2:
        for sx in (-1, 1):
            parts.append(mound((sx * (HW + 0.26), -0.01, 0.05), (0.38, 0.24, 0.66), Q(6, 4), Q(2, 1), 51 + sx, 0.025))

    # 2. Cozy Post Office kiosk body (lower warm timber wainscot + upper postal red + cream trim posts)
    body_h = H_WALL - H_BASE
    wain_h = 0.86
    parts.append(paint(box((0, H_BASE + wain_h * 0.5, 0), (HW, wain_h * 0.5, HD), 0.04, "y-"), "timber", fam="wood"))
    upper_h = body_h - wain_h
    parts.append(paint(box((0, H_BASE + wain_h + upper_h * 0.5, 0), (HW - 0.02, upper_h * 0.5, HD - 0.02), 0.04, "y-"), red_post, fam="clay"))
    # Cream corner trim posts & horizontal waist rail
    for sx in (-1, 1):
        for sz in (-1, 1):
            parts.append(paint(sbox((sx * (HW - 0.03), H_BASE + body_h * 0.5, sz * (HD - 0.03)), (0.11, body_h * 0.5 + 0.02, 0.11), "y-"),
                               "cream", fam="wood"))
    parts.append(paint(sbox((0, H_BASE + wain_h, 0), (HW + 0.05, 0.055, HD + 0.05)), "cream", fam="wood"))

    # 3. Brass Letter Slot & Sealed Mail Drop (front left +Z face)
    drop_x = -0.52
    drop_y = 1.48
    # Cream plaque framing the letter drop
    parts.append(paint(sbox((drop_x, drop_y, HD + 0.03), (0.38, 0.34, 0.04), "z-"), "cream", fam="wood"))
    # Gleaming beveled brass letter slot hood + dark recessed slot
    parts.append(paint(sbox((drop_x, drop_y + 0.04, HD + 0.08), (0.28, 0.10, 0.055), "z-"), "brass", fam="metal"))
    parts.append(paint(sbox((drop_x, drop_y + 0.04, HD + 0.115), (0.22, 0.036, 0.025), "z-"), "ink", fam="clay"))
    # Crisp winter envelope with crimson wax seal peeking neatly out of the brass slot!
    if lod < 2:
        env = sbox((0, 0, 0), (0.15, 0.09, 0.018))
        parts.append(paint(xf(env, (drop_x, drop_y + 0.02, HD + 0.16), rot=(-0.38, 0.0, 0.06)), "snow_warm", fam="clay"))
        parts.append(paint(ball((drop_x + 0.01, drop_y + 0.03, HD + 0.19), 0.034, Q(6, 4), 3), "barn_red", fam="gloss"))
        # Brass post-horn badge below slot
        parts.append(paint(ball((drop_x, drop_y - 0.16, HD + 0.075), (0.11, 0.055, 0.035), Q(6, 4), 3), "gold", fam="metal"))

    # 4. Glowing Parcel Counter Window + Wrapped Winter Parcels (front right +Z face)
    win_x = 0.42
    win_y = 1.78
    parts.append(paint(sbox((win_x, win_y, HD + 0.03), (0.46, 0.40, 0.045), "z-"), "cream", fam="wood"))
    parts.append(xf(glow_pane(0.74, 0.64, HD + 0.082), (win_x, win_y, 0)))
    if lod == 0:
        # Cross mullions on glowing parcel window
        parts.append(paint(sbox((win_x, win_y, HD + 0.09), (0.028, 0.34, 0.02), "z-"), "cream", fam="wood"))
        parts.append(paint(sbox((win_x, win_y, HD + 0.09), (0.39, 0.028, 0.02), "z-"), "cream", fam="wood"))
    # Serving parcel shelf below window + two wrapped winter parcels
    parts.append(paint(sbox((win_x, 1.32, HD + 0.22), (0.54, 0.06, 0.24), "z-"), "timber_light", fam="wood"))
    if lod < 2:
        # Sky-blue parcel + gold parcel with ribbon bands
        parts.append(paint(sbox((win_x - 0.18, 1.48, HD + 0.24), (0.14, 0.11, 0.12), "y-"), "sky_blue", fam="clay"))
        parts.append(paint(sbox((win_x - 0.18, 1.49, HD + 0.24), (0.032, 0.118, 0.128), "y-"), "gold", fam="clay"))
        parts.append(paint(sbox((win_x + 0.18, 1.46, HD + 0.22), (0.13, 0.09, 0.11), "y-"), "gold", fam="clay"))
        parts.append(paint(sbox((win_x + 0.18, 1.47, HD + 0.22), (0.136, 0.096, 0.03), "y-"), "barn_red", fam="clay"))

    # Cozy side parcel window (+X and -X)
    if lod < 2:
        for sx in (-1, 1):
            parts.append(paint(sbox((sx * (HW + 0.02), 1.78, 0.0), (0.03, 0.34, 0.34)), "cream", fam="wood"))
            parts.append(paint(sbox((sx * (HW + 0.045), 1.78, 0.0), (0.015, 0.26, 0.26)), "window_glow", fam="glow"))

    # 5. Candy-Striped Parcel Canopy overhanging front (+Z) + scalloped valance + warm fairy bulbs
    can_y = 2.40
    can_z = HD + 0.44
    n_stripes = Q(8, 6, 4)
    can_w = HW * 2.0 + 0.36
    sw = can_w / n_stripes
    for i in range(n_stripes):
        sx_i = -can_w * 0.5 + (i + 0.5) * sw
        sl = sbox((0, 0, 0), (sw * 0.51, 0.055, 0.52))
        parts.append(paint(xf(sl, (sx_i, can_y, can_z), rot=(0.24, 0, 0)),
                           "barn_red" if i % 2 == 0 else "cream", fam="clay"))
    # Front scalloped valance trim bar + warm glowing bulbs
    parts.append(paint(sbox((0, can_y - 0.15, can_z + 0.48), (can_w * 0.5, 0.075, 0.045)), "barn_red", fam="clay"))
    if lod < 2:
        n_sc = Q(8, 5)
        sc_w = can_w / n_sc
        for i in range(n_sc):
            cx = -can_w * 0.5 + (i + 0.5) * sc_w
            parts.append(paint(ball((cx, can_y - 0.24, can_z + 0.48), (sc_w * 0.46, 0.085, 0.04), Q(6, 4), 3),
                               "cream" if i % 2 else "barn_red", fam="clay"))
    # Brass canopy brackets
    for sx in (-1, 1):
        parts.append(paint(span((sx * (HW - 0.06), can_y - 0.42, HD + 0.02),
                                (sx * (HW - 0.06), can_y - 0.12, can_z + 0.34), 0.055, 0.055, 0.01), "brass", fam="metal"))
    # Warm fairy bulbs tucked under canopy lip
    nb = Q(5, 3, 2)
    for i in range(nb):
        bx = -(HW - 0.08) + i * (2.0 * (HW - 0.08)) / max(1, nb - 1)
        parts.append(bulb((bx, can_y - 0.28, can_z + 0.42), i, r=0.08))

    # 6. Snowy Gable Roof (ridge along X, sloped front +Z & back -Z)
    g_h = H_RIDGE - H_WALL
    for sx in (-1, 1):
        V = np.array([
            (sx * (HW - 0.04), H_WALL - 0.04, -HD - 0.04),
            (sx * (HW - 0.04), H_WALL - 0.04, HD + 0.04),
            (sx * (HW - 0.04), H_RIDGE - 0.04, 0.0),
        ])
        N = np.tile(A(float(sx), 0.0, 0.0), (3, 1))
        T = [(0, 2, 1)] if sx > 0 else [(0, 1, 2)]
        parts.append(paint(fix_winding(part(V, N, T)), "cream", fam="wood"))

    slope_len = math.hypot(HD + 0.34, g_h + 0.14)
    slope_ang = math.atan2(g_h + 0.14, HD + 0.34)
    for sz in (-1, 1):
        slab = box((0, 0, 0), (HW + 0.34, 0.09, slope_len * 0.52), 0.03)
        rz_c = sz * (HD + 0.34) * 0.5
        ry_c = H_RIDGE - (g_h + 0.14) * 0.5 + 0.04
        parts.append(paint(xf(slab, (0, ry_c, rz_c), rot=(sz * slope_ang, 0, 0)), roof_col, fam="clay"))
        # Plush snow blanket on each roof slope
        sn = sbox((0, 0, 0), (HW + 0.32, 0.13, slope_len * 0.50))
        parts.append(paint(wobble(xf(sn, (0, ry_c + 0.13, rz_c * 0.96), rot=(sz * slope_ang, 0, 0)), 0.025, 0.45, 61 + sz),
                           "snow_lit", fam="snow"))
    # Ridge snow cushion
    parts.append(mound((0, H_RIDGE + 0.10, 0.0), (HW + 0.34, 0.22, 0.38), Q(8, 6, 4), Q(3, 2, 1), 67, 0.025))

    # 7. Hero Rooftop Crest: Sculpted Snowy Owl Mail Crest! (y = H_RIDGE .. 4.38)
    crest_y = H_RIDGE + 0.22
    crest_z = 0.04
    # Ornate circular brass & cream crest medallion pedestal centered cleanly on the snowy ridge
    parts.append(paint(sbox((0, H_RIDGE + 0.16, crest_z), (0.54, 0.08, 0.24)), "timber_dark", fam="wood"))
    med = lathe([(0.38, 0.0), (0.47, 0.04), (0.45, 0.10), (0.0, 0.10)], Q(12, 8, 5))
    parts.append(paint(xf(med, (0, crest_y + 0.38, crest_z - 0.12), rot=(math.pi * 0.5, 0, 0)), "brass", fam="metal"))
    if lod < 2:
        parts.append(paint(disc((0, crest_y + 0.38, crest_z - 0.01), 0.35, Q(10, 6), (0, 0, 1)), "night_blue", fam="clay"))

    # Sculpted Snowy Owl perched right in front of the brass crest medallion!
    owl_y = crest_y + 0.06
    owl_z = crest_z + 0.06
    # Plump snowy owl body (egg-shaped)
    parts.append(paint(ball((0, owl_y + 0.24, owl_z), (0.24, 0.29, 0.22), Q(12, 8, 5), Q(7, 5, 3)), "snow_lit", fam="wool"))
    # Soft creamy chest belly patch
    if lod < 2:
        parts.append(paint(ball((0, owl_y + 0.21, owl_z + 0.13), (0.16, 0.20, 0.12), Q(8, 6), Q(4, 3)), "snow_warm", fam="wool"))
    # Folded snowy owl wings with soft slate-frost wingtips
    for sx in (-1, 1):
        wing = ball((0, 0, 0), (0.10, 0.23, 0.16), Q(8, 6, 4), Q(5, 4, 3))
        parts.append(paint(xf(wing, (sx * 0.22, owl_y + 0.24, owl_z - 0.02), rot=(0.08, 0, -sx * 0.22)), "snow_shade", fam="wool"))
    # Round adorable owl head + ear tufts
    head_y = owl_y + 0.56
    parts.append(paint(ball((0, head_y, owl_z + 0.02), (0.22, 0.20, 0.20), Q(12, 8, 5), Q(7, 5, 3)), "snow_lit", fam="wool"))
    for sx in (-1, 1):
        tuft = spike((sx * 0.13, head_y + 0.12, owl_z + 0.02), (sx * 0.21, head_y + 0.25, owl_z + 0.01), 0.065, Q(5, 4, 3))
        parts.append(paint(tuft, "snow_lit", fam="wool"))
        # Big expressive golden-amber owl eyes + dark pupils
        parts.append(paint(ball((sx * 0.085, head_y + 0.03, owl_z + 0.18), (0.068, 0.068, 0.042), Q(8, 6, 4), Q(4, 3, 3)),
                           "gold", fam="eye"))
        if lod < 2:
            parts.append(paint(ball((sx * 0.085, head_y + 0.03, owl_z + 0.215), (0.034, 0.034, 0.022), Q(6, 4), 3),
                               "pupil", fam="eye"))
    # Cute little warm orange beak + sealed winter mail letter held right under the beak!
    parts.append(paint(spike((0, head_y - 0.01, owl_z + 0.19), (0, head_y - 0.07, owl_z + 0.30), 0.048, Q(5, 4, 3)),
                       "carrot", fam="gloss"))
    # Mini mail letter held by the snowy owl!
    parts.append(paint(sbox((0, owl_y + 0.34, owl_z + 0.25), (0.16, 0.10, 0.024)), "cream", fam="clay"))
    parts.append(paint(ball((0, owl_y + 0.34, owl_z + 0.28), 0.038, Q(6, 4, 3), 3), "barn_red", fam="gloss"))
    # Little perched owl feet on the crest bar
    if lod < 2:
        for sx in (-1, 1):
            parts.append(paint(ball((sx * 0.09, owl_y - 0.01, owl_z + 0.07), (0.055, 0.035, 0.07), Q(6, 4), 3), "carrot", fam="clay"))

    return finish(parts, ao_dist=0.95, ao_rays=Q(20, 14, 10), strength=0.58, ground=0.0, lean_amount=0.015, seed=97)


def sockets():
    return {
        "door": (0.0, H_BASE, HD + 0.10),
        "mat": (0.0, 0.0, HD + 0.72),
        "wreath": (0.0, H_WALL + 0.35, HD + 0.12),
        "lanternL": (-(HW - 0.08), 2.12, HD + 0.86),
        "lanternR": (HW - 0.08, 2.12, HD + 0.86),
        "roof": (0.0, H_RIDGE + 0.22, 0.26),
        "ramp": (0.0, 0.0, HD + 0.56),
        "landRoof": (0.0, H_RIDGE + 0.30, -0.20),
        "landYard": (0.0, 0.0, HD + 1.50),
        "mailbox": (-0.52, 1.48, HD + 0.16),
        "lamp": (0.42, 1.78, HD + 0.12),
        "sign": (0.0, H_RIDGE + 0.58, 0.32),
    }
