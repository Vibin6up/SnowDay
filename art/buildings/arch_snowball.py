"""Snowball Arena timber archway: grand snow-capped wooden entrance arch with stone plinth bases,
curved overhead timber beam, festive pennant banners (tintable via slot `accent`), glowing trail lanterns,
and stacked snowball pyramids flanking the posts."""
import math
import numpy as np
from clay import *
from _house import *

ASSET = dict(id="arch_snowball", cls="building", version=1, title="Snowball Arena timber archway")

SPAN_X = 2.15


def build(lod):
    parts = []

    # 1. Flanking stone plinths, chunky timber posts, knee braces & snow caps (open walk-through span >= 3.8u!)
    for sx in (-1, 1):
        px = sx * SPAN_X
        parts.append(paint(box((px, 0.34, 0), (0.44, 0.34, 0.44), 0.06, "y-"), "stone"))
        parts.append(paint(box((px, 1.98, 0), (0.24, 1.66, 0.24), 0.05, "y-"), "timber", fam="wood"))
        # Post cap collar + snow pillow crown
        parts.append(paint(sbox((px, 3.68, 0), (0.34, 0.10, 0.34)), "timber_dark", fam="wood"))
        parts.append(mound((px, 3.74, 0), (0.38, 0.22, 0.38), Q(7, 5, 4), Q(2, 1, 1), 10 + sx, 0.025))
        # Angled timber knee brace supporting the arch
        if lod < 2:
            parts.append(paint(span((px - sx * 0.12, 2.55, 0), (px - sx * 0.85, 3.45, 0), 0.16, 0.16, 0.03), "timber_dark", fam="wood"))
        # Hanging trail lantern on inner/front bracket
        parts.append(paint(ball((px - sx * 0.38, 2.68, 0.22), (0.13, 0.18, 0.13), Q(7, 5, 4), Q(4, 3, 3)), "window_glow", fam="glow"))
        if lod < 2:
            parts.append(paint(sbox((px - sx * 0.22, 2.92, 0.22), (0.24, 0.04, 0.04)), "iron", fam="metal"))

    # 2. Curved laminated timber arch beam spanning high overhead (clear headroom > 3.2u)
    n_seg = Q(10, 6, 4)
    arch_pts = []
    for i in range(n_seg + 1):
        t = i / n_seg
        x = -SPAN_X + t * (2.0 * SPAN_X)
        y = 3.35 + math.sin(t * math.pi) * 0.82
        arch_pts.append((x, y, 0.0))
    beam = tube(arch_pts, Q(0.22, 0.22, 0.24), Q(6, 5, 4))
    parts.append(paint(beam, "timber_light", fam="wood"))

    # Thick sculpted snow pillows resting along the curved arch crest
    parts.append(mound((0.0, 4.18, 0.0), (1.35, 0.26, 0.34), Q(8, 6, 4), Q(2, 1, 1), 23, 0.035))
    if lod < 2:
        for sx in (-1, 1):
            parts.append(mound((sx * 1.25, 3.85, 0.0), (0.72, 0.20, 0.30), Q(6, 4), Q(2, 1), 30 + sx, 0.025))

    # 3. Festive triangular pennant banners draped beneath the arch!
    n_pen = Q(7, 5, 3)
    for i in range(n_pen):
        t = (i + 0.5) / n_pen
        px = -SPAN_X * 0.82 + t * (2.0 * SPAN_X * 0.82)
        py = 3.24 + math.sin(t * math.pi) * 0.62 - 0.16 * math.sin(t * math.pi)
        pw, ph = 0.26, 0.42
        # Double-sided pennant wedge (thin pyramid/prism so normals face cleanly outward)
        V = np.array([
            [px - pw, py, 0.05], [px + pw, py, 0.05], [px, py - ph, 0.01],
            [px - pw, py, -0.05], [px + pw, py, -0.05], [px, py - ph, -0.01],
        ])
        N = np.array([[0, 0, 1], [0, 0, 1], [0, 0, 1], [0, 0, -1], [0, 0, -1], [0, 0, -1]], float)
        pen = fix_winding(part(V, N, [(0, 1, 2), (4, 3, 5)]))
        if i % 3 == 0:
            paint(pen, slot="accent", fam="clay")
        elif i % 3 == 1:
            paint(pen, "gold", fam="clay")
        else:
            paint(pen, "cream", fam="clay")
        parts.append(pen)

    # 4. Stacked snowball ammo pyramids beside each post base!
    if lod < 2:
        for sx in (-1, 1):
            bx = sx * (SPAN_X + 0.56)
            sb_pts = [(bx - 0.14, 0.16, 0.16), (bx + 0.14, 0.16, 0.16), (bx, 0.16, -0.10), (bx, 0.38, 0.06)] if lod == 0 else [(bx, 0.18, 0.06)]
            for qx, qy, qz in sb_pts:
                parts.append(paint(ball((qx, qy, qz), 0.17, Q(6, 5), Q(4, 3)), "snow_lit", fam="snow"))

    # Small snow drifts around post bases
    if lod < 2:
        for sx in (-1, 1):
            parts.append(mound((sx * SPAN_X, -0.02, 0.0), (0.68, 0.24, 0.65), Q(6, 4), Q(2, 1), 50 + sx, 0.025))

    return finish(parts, ao_dist=0.9, ao_rays=Q(20, 14, 10), strength=0.58, ground=0.0, lean_amount=0.02, seed=47)


def sockets():
    return {
        "door": (0.0, 0.0, 0.0),
        "mat": (0.0, 0.0, 0.50),
        "wreath": (0.0, 3.85, 0.22),
        "lanternL": (-(SPAN_X - 0.38), 2.68, 0.22),
        "lanternR": (SPAN_X - 0.38, 2.68, 0.22),
        "roof": (0.0, 4.18, 0.0),
        "ramp": (0.0, 0.0, 0.70),
        "landRoof": (0.0, 4.35, 0.0),
        "landYard": (0.0, 0.0, 1.50),
        "sign": (0.0, 3.65, 0.24),
    }
