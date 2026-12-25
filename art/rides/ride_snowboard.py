"""Sculpted Pixar clay freestyle snowboard: twin-tip cambered deck with upturned rounded nose & tail,
bright carved edge rail, bold chevron top stripes, and twin contoured highback bindings with
arched ankle/toe straps and gold buckles."""
import math
import numpy as np
from clay import *

ASSET = dict(id="ride_snowboard", cls="ride", version=1, title="Pixar clay freestyle snowboard")


def _board_plank(w, h, length, nz, lod):
    hx, hy = w * 0.5, h * 0.5
    if lod == 0:
        prof = [(-hx * 0.92, -hy), (hx * 0.92, -hy), (hx, 0.0), (hx * 0.88, hy), (-hx * 0.88, hy), (-hx, 0.0)]
    else:
        prof = [(-hx, -hy), (hx, -hy), (hx * 0.92, hy), (-hx * 0.92, hy)]
    m = len(prof)
    V, N, T = [], [], []
    us = np.linspace(-1.0, 1.0, nz + 1)
    for u in us:
        e = math.sin(u * math.pi * 0.5)
        a = abs(e)
        q = max(0.0, (a - 0.68) / 0.32)
        k = max(0.0, (a - 0.64) / 0.36)
        z = e * (length * 0.5) * (1.0 - 0.03 * k * k)
        y_off = hy + 0.012 + 0.155 * k * k + 0.018 * math.cos(e * math.pi)
        w_sc = (1.0 - 0.08 * math.cos(e * math.pi)) * math.sqrt(max(0.08, 1.0 - 0.92 * q * q))
        for px, py in prof:
            V.append([px * w_sc, y_off + py, z])
            ln = math.hypot(px / max(hx, 1e-4), py / max(hy, 1e-4)) or 1.0
            N.append([(px / max(hx, 1e-4)) / ln, (py / max(hy, 1e-4)) / ln, 0.0])
    for i in range(nz):
        for k in range(m):
            kn = (k + 1) % m
            a, b = i * m + k, i * m + kn
            c, d = (i + 1) * m + k, (i + 1) * m + kn
            T += [(a, c, b), (b, c, d)]
    for end_i, sz in ((0, -1.0), (nz, 1.0)):
        bi = len(V)
        ring = V[end_i * m:(end_i + 1) * m]
        cx = sum(p[0] for p in ring) / m
        cy = sum(p[1] for p in ring) / m
        cz = sum(p[2] for p in ring) / m
        V.append([cx, cy, cz])
        N.append([0.0, 0.0, sz])
        for p in ring:
            V.append(list(p))
            N.append([0.0, 0.0, sz])
        for k in range(m):
            kn = (k + 1) % m
            tri = (bi, bi + 1 + k, bi + 1 + kn)
            T.append(tri if sz > 0 else tri[::-1])
    return fix_winding(part(np.array(V, float), np.array(N, float), np.array(T, np.int64)))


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
    return xf(fix_winding(part(np.array(V, float), np.array(N, float), np.array(T, np.int64))), c, rot=rot)


def build(lod):
    parts = []
    nz = Q(16, 8, 4)

    if lod < 2:
        # 1. Bright outer carved edge rail & sole
        edge = _board_plank(0.64, 0.036, 2.24, nz, lod)
        parts.append(paint(edge, slot="trim", fam="gloss"))

        # 2. Main sculpted snowboard deck with bold chevron bands
        deck = _board_plank(0.56, 0.044, 2.16, nz, lod)
        deck["v"][:, 1] += 0.020
        paint(deck, slot="main", fam="gloss")
        band = (np.abs(np.abs(deck["v"][:, 2]) - 0.72) < 0.14)
        paint(deck, slot="hat", fam="gloss", where=band)
        parts.append(deck)
    else:
        # Far LOD: single clean sculpted twin-tip deck
        deck = _board_plank(0.60, 0.052, 2.20, nz, lod)
        parts.append(paint(deck, slot="main", fam="gloss"))

    # 3. Twin freestyle bindings at z = +/-0.45 (sideways stance)
    for sz in (-0.45, 0.45):
        # Footbed baseplate
        parts.append(paint(_sbox((0.01, 0.095, sz), (0.21, 0.022, 0.13)), slot="hat", fam="clay"))
        # Contoured highback behind heel (-X side)
        parts.append(paint(_sbox((-0.18, 0.21, sz), (0.024, 0.115, 0.115), rot=(0.0, 0.0, 0.15)), "iron", fam="clay"))
        # Arched ankle strap over boot (lod0/1)
        if lod < 2:
            strap_pts = [(-0.08, 0.10, sz - 0.13), (-0.02, 0.22, sz - 0.08), (0.02, 0.24, sz), (-0.02, 0.22, sz + 0.08), (-0.08, 0.10, sz + 0.13)] if lod == 0 else [(-0.06, 0.12, sz - 0.12), (0.02, 0.23, sz), (-0.06, 0.12, sz + 0.12)]
            parts.append(paint(tube(strap_pts, Q(0.026, 0.028), Q(5, 4)), "iron", fam="clay"))
            toe_pts = [(0.12, 0.09, sz - 0.11), (0.14, 0.17, sz), (0.12, 0.09, sz + 0.11)]
            parts.append(paint(tube(toe_pts, 0.020, Q(4, 3)), slot="trim", fam="clay"))
        if lod == 0:
            parts.append(paint(_sbox((0.02, 0.23, sz + 0.11), (0.036, 0.022, 0.024)), "brass", fam="metal"))

    p = join(parts)
    lo_y = p["v"][:, 1].min()
    if abs(lo_y) > 1e-4:
        p["v"][:, 1] -= lo_y
    bake_ao(p, ground=0.0, dist=0.30, rays=Q(20, 14, 10), strength=0.58)
    return p


def sockets():
    return {
        "seat": (0.0, 0.85, 0.0),
        "gripL": (0.0, 0.95, 0.42),
        "gripR": (0.0, 0.95, -0.42),
        "footL": (0.0, 0.105, 0.45),
        "footR": (0.0, 0.105, -0.45),
        "petSeat": (0.0, 0.11, -0.82),
    }
