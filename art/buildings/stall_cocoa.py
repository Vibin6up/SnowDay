"""Hot Cocoa booth: charming village cocoa stall with candy-striped sloped awning,
candy-cane front posts, warm timber counter, glowing fairy bulbs & chalkboard menu,
and a sculpted steaming giant cocoa mug rooftop sign."""
import math
import numpy as np
from clay import *
from _house import *

ASSET = dict(id="stall_cocoa", cls="building", version=1, title="Hot Cocoa booth")


def build(lod):
    parts = []
    HW, HD = 2.45, 1.35

    # 1. Grounded timber floor deck & snow banks at y = 0
    parts.append(paint(box((0, 0.14, 0), (HW + 0.10, 0.14, HD + 0.10), 0.04, "y-"), "timber_dark", fam="wood"))

    # 2. Warm wooden counter front (+Z), red festive trim band, and wide serving slab
    parts.append(paint(box((0, 0.62, 0.92), (HW - 0.05, 0.48, 0.50), 0.05, "y-"), "timber_light", fam="wood"))
    parts.append(paint(sbox((0, 0.96, 1.43), (HW + 0.02, 0.11, 0.06), "z-"), "barn_red", fam="clay"))
    parts.append(paint(box((0, 1.16, 0.95), (HW + 0.14, 0.08, 0.66), 0.04), "cream", fam="wood"))

    # 3. Back boarded wall + side wing walls + chalkboard menu panel
    parts.append(paint(box((0, 1.65, -HD + 0.12), (HW, 1.50, 0.12), 0.04, "y-"), "timber", fam="wood"))
    for sx in (-1, 1):
        parts.append(paint(sbox((sx * HW, 1.40, -0.08), (0.11, 1.25, HD - 0.12), "y-"), "timber", fam="wood"))
        # Rear corner posts
        parts.append(paint(sbox((sx * HW, 1.80, -HD + 0.12), (0.14, 1.68, 0.14), "y-"), "timber_dark", fam="wood"))

    # Chalkboard menu frame inside back wall
    parts.append(paint(sbox((0, 2.22, -HD + 0.27), (0.86, 0.54, 0.04), "z-"), "cream", fam="wood"))
    parts.append(paint(sbox((0, 2.22, -HD + 0.30), (0.76, 0.45, 0.03), "z-"), "iron", fam="clay"))
    if lod < 2:
        # Counter mini cocoa mugs & cocoa urn
        parts.append(paint(cyl((0.0, 1.24, 0.92), 0.22, 0.38, Q(8, 6)), "tin", fam="metal"))
        for mx, col in ((-1.35, "barn_red"), (-0.85, "sky_blue"), (0.95, "gold"), (1.42, "teal")):
            parts.append(paint(cyl((mx, 1.24, 1.02), 0.10, 0.20, Q(7, 5)), col, fam="clay"))
            if lod == 0:
                parts.append(paint(ball((mx, 1.45, 1.02), (0.08, 0.05, 0.08), 6, 3), "snow_warm", fam="clay"))

    # 4. Candy-cane front posts with brass finials
    for sx in (-1, 1):
        px = sx * (HW - 0.04)
        nseg = Q(7, 4, 2)
        hseg = 3.05 / nseg
        for k in range(nseg):
            parts.append(paint(cyl((px, 0.16 + k * hseg, 1.38), 0.105, hseg + 0.01, Q(8, 6, 4), cap=(k == nseg - 1)),
                               "barn_red" if k % 2 == 0 else "snow_warm", fam="clay"))
        parts.append(paint(ball((px, 3.28, 1.38), 0.14, Q(7, 5, 4), Q(4, 3, 3)), "brass", fam="metal"))

    # 5. Candy-striped sloped awning & scalloped valance
    n_stripes = Q(8, 6, 4)
    sw = (2 * (HW + 0.36)) / n_stripes
    for i in range(n_stripes):
        sx = -(HW + 0.36) + (i + 0.5) * sw
        sl = sbox((0, 0, 0), (sw * 0.51, 0.075, 1.72))
        parts.append(paint(xf(sl, (sx, 3.48, 0.18), rot=(0.17, 0, 0)),
                           "barn_red" if i % 2 == 0 else "cream", fam="clay"))
    # Front scalloped valance bar
    parts.append(paint(sbox((0, 3.16, 1.88), (HW + 0.38, 0.11, 0.06)), "barn_red", fam="clay"))
    if lod < 2:
        n_sc = Q(10, 6)
        sc_w = (2 * (HW + 0.34)) / n_sc
        for i in range(n_sc):
            cx = -(HW + 0.34) + (i + 0.5) * sc_w
            parts.append(paint(ball((cx, 3.02, 1.88), (sc_w * 0.48, 0.12, 0.055), Q(6, 4), 3),
                               "cream" if i % 2 else "barn_red", fam="clay"))
    # Warm glowing fairy bulbs under front valance
    nb = Q(7, 5, 3)
    for i in range(nb):
        bx = -(HW + 0.10) + i * (2 * (HW + 0.10)) / max(1, nb - 1)
        by = 2.88 - math.sin(i / max(1, nb - 1) * math.pi) * 0.12
        parts.append(bulb((bx, by, 1.84), i, r=0.10))

    # Snow pillows atop back ridge of awning
    parts.append(mound((-1.2, 3.80, -1.02), (1.45, 0.28, 0.58), Q(7, 5, 4), Q(2, 1, 1), 7, 0.03))
    parts.append(mound((1.2, 3.78, -1.02), (1.38, 0.26, 0.56), Q(7, 5, 4), Q(2, 1, 1), 13, 0.03))

    # 6. Hero rooftop sign: sculpted steaming oversized cocoa mug!
    parts.append(paint(sbox((0, 3.88, 0.36), (0.85, 0.07, 0.32)), "timber_dark", fam="wood"))
    mug = lathe([(0.34, 0.0), (0.42, 0.58), (0.37, 0.62), (0.0, 0.59)], Q(12, 8, 5), c=(0, 3.94, 0.36))
    parts.append(paint(mug, "cream", fam="gloss"))
    band = lathe([(0.39, 0.20), (0.415, 0.38)], Q(12, 8, 5), c=(0, 3.94, 0.36))
    parts.append(paint(band, "barn_red", fam="clay"))
    # Mug handle loop
    h_pts = [(0.38, 4.42, 0.36), (0.58, 4.38, 0.36), (0.60, 4.18, 0.36), (0.37, 4.08, 0.36)]
    parts.append(paint(tube(h_pts, 0.065, Q(6, 4, 3)), "cream", fam="gloss"))
    # Cocoa surface + marshmallow puffs + steam curl
    parts.append(paint(disc((0, 4.55, 0.36), 0.35, Q(10, 6, 5), (0, 1, 0)), "timber_dark", fam="gloss"))
    if lod < 2:
        for mx, mz in ((-0.12, 0.30), (0.11, 0.42), (0.02, 0.26)):
            parts.append(paint(ball((mx, 4.59, mz), (0.10, 0.07, 0.10), Q(6, 4), 3), "snow_warm", fam="clay"))
        if lod == 0:
            st = tube([(0.0, 4.66, 0.36), (-0.08, 4.86, 0.36), (0.09, 5.06, 0.36), (0.0, 5.24, 0.36)], [0.05, 0.065, 0.055, 0.025], 5)
            parts.append(paint(st, "snow_lit", fam="snow"))

    # 7. Ground snow mounds flanking the booth
    if lod < 2:
        for sx in (-1, 1):
            parts.append(mound((sx * (HW + 0.35), -0.02, 0.20), (0.55, 0.34, 1.15), Q(6, 4), Q(2, 1), 30 + sx, 0.03))

    return finish(parts, ao_dist=1.0, ao_rays=Q(20, 14, 10), strength=0.60, ground=0.0, lean_amount=0.022, seed=23)


def sockets():
    return {
        "door": (0.0, 0.14, 1.42),
        "mat": (0.0, 0.0, 1.95),
        "wreath": (0.0, 3.16, 1.94),
        "lanternL": (-2.41, 2.88, 1.84),
        "lanternR": (2.41, 2.88, 1.84),
        "roof": (0.0, 3.94, 0.36),
        "ramp": (0.0, 0.0, 1.75),
        "landRoof": (0.0, 4.65, 0.36),
        "landYard": (0.0, 0.0, 2.50),
        "smoke": (0.0, 5.0, 0.36),
        "sign": (0.0, 4.30, 0.36),
    }
