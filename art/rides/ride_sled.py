"""Sculpted Pixar clay winter sled: classic curved-runner wooden toboggan / coaster sled
with steel-runner scrolls, chamfered timber deck slats, painted crimson side rails,
steering crossbar, and cozy padded seat cushion."""
import math
import numpy as np
from clay import *

ASSET = dict(id="ride_sled", cls="ride", version=1, title="Pixar clay winter sled")


def _sbox(c, h, rot=None):
    hx, hy, hz = h
    V, N = [], []
    for sx in (-1, 1):
        for sy in (-1, 1):
            for sz in (-1, 1):
                V.append([sx * hx, sy * hy, sz * hz])
                ln = math.sqrt(3.0)
                N.append([sx / ln, sy / ln, sz / ln])
    T = [
        (4, 6, 7), (4, 7, 5), (0, 1, 3), (0, 3, 2),
        (2, 3, 7), (2, 7, 6), (0, 4, 5), (0, 5, 1),
        (1, 5, 7), (1, 7, 3), (0, 2, 6), (0, 6, 4),
    ]
    p = fix_winding(part(np.array(V, float), np.array(N, float), np.array(T, np.int64)))
    return xf(p, c, rot=rot)


def build(lod):
    parts = []

    # 1. Dual curved metal runners with sweeping front curls (grounded at y = 0.0)
    for sx in (-1, 1):
        rx = sx * 0.34
        r_pts = [
            (rx, 0.032, -0.92), (rx, 0.032, -0.20), (rx, 0.032, 0.56),
            (rx, 0.14, 0.90), (rx, 0.34, 1.04), (rx, 0.44, 0.92),
        ] if lod == 0 else ([(rx, 0.034, -0.90), (rx, 0.034, 0.56), (rx, 0.22, 0.96), (rx, 0.42, 0.96)] if lod == 1 else [(rx, 0.035, -0.90), (rx, 0.035, 0.58), (rx, 0.38, 1.02)])
        rn = tube(r_pts, Q(0.032, 0.034, 0.038), Q(8, 4, 3))
        rn["v"][:, 1] = np.maximum(rn["v"][:, 1], 0.0)
        parts.append(paint(rn, slot="metal", fam="metal"))

        # Vertical runner struts supporting the deck
        if lod < 2:
            for sz in ((-0.62, 0.02, 0.62) if lod == 0 else (-0.54, 0.54)):
                parts.append(paint(_sbox((rx, 0.15, sz), (0.028, 0.12, 0.032)), slot="metal", fam="metal"))

        # Painted side handrail beams running along deck edges
        if lod < 2:
            rail_pts = [(rx * 1.12, 0.33, -0.82), (rx * 1.12, 0.33, 0.58), (rx * 0.96, 0.42, 0.88)]
            parts.append(paint(tube(rail_pts, Q(0.032, 0.032), Q(6, 4)), slot="main", fam="clay"))

    # 2. Cross-braces & slatted warm timber deck
    if lod < 2:
        for sz in ((-0.62, 0.02, 0.62) if lod == 0 else (-0.55, 0.55)):
            parts.append(paint(_sbox((0.0, 0.24, sz), (0.40, 0.028, 0.045)), "timber_dark", fam="wood"))

    n_slats = Q(5, 3, 1)
    total_w = 0.66
    slat_w = total_w / n_slats
    for i in range(n_slats):
        sx = -total_w * 0.5 + (i + 0.5) * slat_w
        pl = _sbox((sx, 0.285, -0.02), (slat_w * 0.44, 0.026, 0.88))
        parts.append(paint(pl, "timber_light" if i % 2 == 0 else "timber", fam="wood"))

    # Rounded front nose bumper bar connecting runners & steering bar
    if lod < 2:
        front_arc = [(-0.34, 0.44, 0.92), (-0.18, 0.46, 1.00), (0.0, 0.46, 1.02), (0.18, 0.46, 1.00), (0.34, 0.44, 0.92)] if lod == 0 else [(-0.34, 0.42, 0.96), (0.0, 0.44, 1.02), (0.34, 0.42, 0.96)]
        parts.append(paint(tube(front_arc, Q(0.034, 0.036), Q(6, 4)), slot="main", fam="clay"))

    # Front steering crossbar & grips
    parts.append(paint(tube([(-0.42, 0.44, 0.72), (0.42, 0.44, 0.72)], Q(0.028, 0.028, 0.032), Q(6, 4, 3)), slot="trim", fam="clay"))
    if lod == 0:
        for sx in (-1, 1):
            parts.append(paint(ball((sx * 0.42, 0.44, 0.72), 0.044, 6, 4), "timber_dark", fam="wood"))

    # 3. Cozy padded seat cushion on the sled deck
    seat = ball((0.0, 0.33, -0.22), (0.28, 0.065, 0.38), Q(10, 6, 4), Q(5, 4, 3))
    parts.append(paint(seat, slot="boot", fam="wool"))

    p = join(parts)
    lo_y = p["v"][:, 1].min()
    if abs(lo_y) > 1e-4:
        p["v"][:, 1] -= lo_y
    bake_ao(p, ground=0.0, dist=0.40, rays=Q(22, 16, 10), strength=0.62)
    return p


def sockets():
    return {
        "seat": (0.0, 0.38, -0.22),
        "gripL": (0.36, 0.44, 0.72),
        "gripR": (-0.36, 0.44, 0.72),
        "footL": (0.20, 0.31, 0.56),
        "footR": (-0.20, 0.31, 0.56),
        "petSeat": (0.0, 0.36, -0.68),
    }
