"""Sculpted snowy pine-garland village arch (A-42): Storybook Clay walk-through path archway
(~3.9u wide, ~3.55u tall, clear walk-through span >= 2.8u and headroom >= 2.85u) framing village
paths and Snowball Meadow. Features grounded stone plinths nestled in snow drifts, chunky carved
timber posts with angled knee braces, lush sweeping evergreen pine-garland arch tufts, thick
asymmetric sculpted snow pillows, a plump festive crimson ribbon bow (`accent` slot), bright
glossy holly berries, and warm glowing lantern/fairy bulbs.

Grounded cleanly at y = 0.0. Class: building (walk-through archway > 2.6u; carries all building sockets)."""
import math
import numpy as np
from clay import *

ASSET = dict(id="prop_snow_arch", cls="building", version=1, title="Snowy pine-garland village arch")

SPAN_X = 1.66


def _soft_box(c, h, rot=None):
    """Lightweight 12-triangle soft-normal box."""
    hx, hy, hz = h
    V, N = [], []
    inv = 1.0 / math.sqrt(3.0)
    for sx in (-1, 1):
        for sy in (-1, 1):
            for sz in (-1, 1):
                V.append([sx * hx, sy * hy, sz * hz])
                N.append([sx * inv, sy * inv, sz * inv])
    T = [
        (4, 6, 7), (4, 7, 5),
        (0, 1, 3), (0, 3, 2),
        (2, 3, 7), (2, 7, 6),
        (0, 4, 5), (0, 5, 1),
        (1, 5, 7), (1, 7, 3),
        (0, 2, 6), (0, 6, 4),
    ]
    p = fix_winding(part(np.array(V, float), np.array(N, float), np.array(T, np.int64)))
    return xf(p, c, rot=rot)


def _arch_point(t):
    """Sweeping storybook archway curve for t in [0, 1] from left post top to right post top."""
    x = -SPAN_X + t * (2.0 * SPAN_X)
    y = 2.28 + math.sin(t * math.pi) * 0.98
    return (x, y, 0.0)


def build(lod):
    parts = []
    pine_a = A(*P.ROLE_RGB["pine"])
    pine_b = A(*P.ROLE_RGB["pine_light"])
    pine_f = A(*P.ROLE_RGB["pine_frost"])

    # 1. Flanking stone plinths, snow drifts, chunky timber posts, knee braces & warm hanging lanterns
    for sx in (-1, 1):
        px = sx * SPAN_X
        # Grounded cobblestone plinth
        plinth = lathe([
            (0.0, 0.0), (0.38, 0.0), (0.36, 0.34), (0.30, 0.42), (0.0, 0.42),
        ], Q(8, 6, 4), c=(px, 0.0, 0.0))
        parts.append(shade(paint(plinth, "stone", fam="clay"), 0.84, 1.0))

        # Soft snow drift hugging the plinth base
        if lod < 2:
            dr = wobble(ball((px + sx * 0.14, 0.08, 0.12), (0.46, 0.18, 0.42), Q(6, 4), Q(3, 2)), 0.012, 0.20, 11 + sx)
            dr["v"][:, 1] = np.maximum(dr["v"][:, 1], 0.0)
            parts.append(shade(paint(dr, "snow_lit", fam="snow"), 0.88, 1.0))

        # Sturdy carved timber upright post (y = 0.36 .. 2.38)
        post = lathe([
            (0.17, 0.36), (0.155, 1.40), (0.168, 2.28), (0.22, 2.36), (0.0, 2.40),
        ], Q(8, 6, 4), c=(px, 0.0, 0.0))
        post = wobble(post, 0.006, 0.30, 23 + sx)
        t_h = sstep(0.36, 2.30, post["v"][:, 1])[:, None]
        parts.append(paint(post, lerp(A(*P.ROLE_RGB["timber_dark"]), A(*P.ROLE_RGB["timber"]), t_h), fam="wood"))

        # Angled timber knee brace supporting the arch shoulder
        if lod < 2:
            brace = tube([(px - sx * 0.10, 1.88, 0.0), (px - sx * 0.54, 2.56, 0.0)], 0.075, Q(5, 4))
            parts.append(paint(brace, "timber_dark", fam="wood"))

        # Cozy glowing lantern nestled on an iron bracket inside each post
        lx = px - sx * 0.30
        if lod < 2:
            arm = tube([(px - sx * 0.12, 2.20, 0.16), (lx, 2.20, 0.16), (lx, 2.10, 0.16)], 0.022, Q(4, 3))
            parts.append(paint(arm, "iron", fam="metal"))
            cap_l = lathe([(0.12, 2.07), (0.05, 2.13), (0.0, 2.15)], Q(6, 4), c=(lx, 0.0, 0.16))
            parts.append(paint(cap_l, "iron", fam="metal"))
        bulb = ball((lx, 1.97, 0.16), (0.088, 0.115, 0.088), Q(6, 5, 4), Q(4, 3, 2))
        parts.append(paint(bulb, "window_glow", fam="glow"))

    # 2. Inner curved structural timber arch spine
    n_arc = Q(12, 8, 5)
    arc_pts = [_arch_point(i / n_arc) for i in range(n_arc + 1)]
    spine = tube(arc_pts, Q(0.115, 0.120, 0.130), Q(6, 5, 4))
    parts.append(paint(spine, "timber_light", fam="wood"))

    # 3. Lush sculpted evergreen pine-garland wrapping the entire archway!
    n_puffs = Q(13, 9, 5)
    for i in range(n_puffs):
        t = i / (n_puffs - 1)
        ax, ay, az = _arch_point(t)
        # Plump evergreen pine bough clusters swelling gently toward the arch shoulders & crown
        rad = 0.255 + 0.055 * math.sin(t * math.pi)
        puff = wobble(
            ball((ax, ay + 0.02, az), (rad * 1.12, rad * 0.94, rad * 1.04), Q(6, 5, 4), Q(4, 3, 2)),
            0.020, 0.18, 40 + i,
        )
        pv = puff["v"]
        k1 = noise(pv, 0.28, 70 + i)[:, None]
        frost = sstep(ay + 0.06, ay + rad * 0.95, pv[:, 1])[:, None]
        col = lerp(lerp(pine_a, pine_b, k1), pine_f, frost * 0.28)
        parts.append(shade(paint(puff, col, fam="wool"), 0.82, 1.0))

    # Vertical evergreen garland tails trailing warmly down the upper timber posts (lod 0/1)
    if lod < 2:
        for sx in (-1, 1):
            px = sx * SPAN_X
            for j, gy in enumerate((2.05, 1.72, 1.40) if lod == 0 else (1.98, 1.56)):
                r_g = 0.205 - j * 0.025
                gp = wobble(ball((px + sx * 0.04, gy, 0.06), (r_g, r_g * 0.92, r_g), Q(5, 4), Q(3, 2)), 0.014, 0.16, 90 + j * 5 + sx)
                parts.append(shade(paint(gp, lerp(pine_a, pine_b, 0.45), fam="wool"), 0.84, 1.0))

    # 4. Thick sculpted snow pillows blanketing the pine arch crest & shoulders
    snow_specs = [
        (0.50, 0.58, 0.17, 0.28),
        (0.28, 0.44, 0.14, 0.24),
        (0.72, 0.44, 0.14, 0.24),
        (0.10, 0.30, 0.12, 0.22),
        (0.90, 0.30, 0.12, 0.22),
    ] if lod == 0 else [
        (0.50, 0.62, 0.17, 0.28),
        (0.24, 0.46, 0.14, 0.24),
        (0.76, 0.46, 0.14, 0.24),
    ] if lod == 1 else [
        (0.50, 0.72, 0.18, 0.28),
    ]
    for idx, (t, rx, ry, rz) in enumerate(snow_specs):
        ax, ay, _ = _arch_point(t)
        slope = math.cos(t * math.pi) * 0.56
        sn = wobble(
            xf(ball((0.0, 0.0, 0.0), (rx, ry, rz), Q(6, 5, 4), Q(3, 2, 2)), (ax, ay + 0.23, 0.0), rot=(0.0, 0.0, slope)),
            0.014, 0.22, 110 + idx,
        )
        parts.append(shade(paint(sn, "snow_lit", fam="snow"), 0.90, 1.0))

    # 5. Plump festive crimson keystone bow (`accent` slot) crowning the center of the arch!
    bow_y = 3.22
    knot = ball((0.0, bow_y, 0.26), (0.11, 0.10, 0.09), Q(5, 4, 3), Q(3, 2, 2))
    parts.append(paint(knot, slot="accent", fam="wool"))
    for sx in (-1, 1):
        loop = xf(ball((0.0, 0.0, 0.0), (0.24, 0.14, 0.10), Q(5, 4, 3), Q(3, 2, 2)), (sx * 0.22, bow_y + 0.04, 0.25), rot=(0.0, -sx * 0.18, sx * 0.22))
        parts.append(paint(loop, slot="accent", fam="wool"))
        if lod < 2:
            tail = tube([(sx * 0.06, bow_y - 0.05, 0.26), (sx * 0.15, bow_y - 0.30, 0.27), (sx * 0.20, bow_y - 0.48, 0.24)], [0.065, 0.072, 0.052], Q(4, 3))
            tail["v"][:, 2] = 0.26 + (tail["v"][:, 2] - 0.26) * 0.45
            parts.append(paint(tail, slot="accent", fam="wool"))

    # 6. Warm glowing fairy bulbs & glossy red holly berries twinkling along the pine garland
    if lod < 2:
        bulb_ts = (0.16, 0.32, 0.68, 0.84) if lod == 0 else (0.22, 0.78)
        for idx, t in enumerate(bulb_ts):
            ax, ay, _ = _arch_point(t)
            for sz in (-1, 1):
                gb = ball((ax, ay - 0.04, sz * 0.26), 0.058, Q(5, 4), Q(3, 2))
                parts.append(paint(gb, "flame" if idx % 2 == 0 else "window_glow", fam="glow"))
    if lod == 0:
        for t in (0.24, 0.40, 0.60, 0.76):
            ax, ay, _ = _arch_point(t)
            for dx, dy in ((-0.04, 0.05), (0.04, 0.02)):
                br = ball((ax + dx, ay + dy, 0.27), 0.042, 4, 2)
                parts.append(paint(br, "berry", fam="gloss"))

    p = join(parts)
    lo_y = p["v"][:, 1].min()
    if abs(lo_y) > 1e-4:
        p["v"][:, 1] -= lo_y
    bake_ao(p, ground=0.0, dist=0.75, rays=Q(20, 14, 10), strength=0.58)
    return p


def sockets():
    return {
        "door": (0.0, 0.0, 0.0),
        "mat": (0.0, 0.0, 0.50),
        "wreath": (0.0, 3.22, 0.26),
        "lanternL": (-(SPAN_X - 0.30), 1.97, 0.16),
        "lanternR": (SPAN_X - 0.30, 1.97, 0.16),
        "roof": (0.0, 3.55, 0.0),
        "ramp": (0.0, 0.0, 0.70),
        "landRoof": (0.0, 3.62, 0.0),
        "landYard": (0.0, 0.0, 1.40),
        "lights_0": (-1.38, 2.66, 0.26),
        "lights_1": (-0.68, 3.16, 0.26),
        "lights_2": (0.0, 3.34, 0.26),
        "lights_3": (0.68, 3.16, 0.26),
        "lights_4": (1.38, 2.66, 0.26),
    }
