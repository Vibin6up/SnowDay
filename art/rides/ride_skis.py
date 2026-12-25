"""Sculpted Pixar clay twin winter skis: pair of cambered alpine carving skis with upturned rounded
tips, bright racing edge stripes, top graphic stripes, and sculpted boot bindings, aligned to the
kid's riding stance at x = +/-0.16 facing +Z."""
import math
import numpy as np
from clay import *

ASSET = dict(id="ride_skis", cls="ride", version=1, title="Pixar clay winter skis")


def _ski_plank(x_off, w, h, length, rise, nz, lod):
    """Swept sculpted ski plank with waist taper, cambered arch, and gracefully upturned rounded tip."""
    # Cross-section in XY (6 points at lod0, 4 at lod1/2)
    hx, hy = w * 0.5, h * 0.5
    if lod == 0:
        prof = [(-hx * 0.92, -hy), (hx * 0.92, -hy), (hx, 0.0), (hx * 0.84, hy), (-hx * 0.84, hy), (-hx, 0.0)]
    else:
        prof = [(-hx, -hy), (hx, -hy), (hx * 0.9, hy), (-hx * 0.9, hy)]
    m = len(prof)
    V, N, T = [], [], []
    us = np.linspace(0.0, 1.0, nz + 1)
    for u in us:
        k = max(0.0, (u - 0.76) / 0.24)
        tl = max(0.0, (0.08 - u) / 0.08)
        z = (u - 0.5) * length + 0.26 - 0.28 * rise * k * k
        y_off = hy + 0.015 + rise * k * k + 0.025 * tl + 0.012 * math.sin(u * math.pi)
        w_sc = (1.0 - 0.12 * math.sin(math.pi * u)) * math.sqrt(max(0.08, 1.0 - 0.92 * k * k))
        for px, py in prof:
            V.append([x_off + px * w_sc, y_off + py, z])
            ln = math.hypot(px / max(hx, 1e-4), py / max(hy, 1e-4)) or 1.0
            N.append([(px / max(hx, 1e-4)) / ln, (py / max(hy, 1e-4)) / ln, 0.0])
    for i in range(nz):
        for k in range(m):
            kn = (k + 1) % m
            a, b = i * m + k, i * m + kn
            c, d = (i + 1) * m + k, (i + 1) * m + kn
            T += [(a, c, b), (b, c, d)]
    # End caps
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


def _sbox(c, h):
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
    return xf(fix_winding(part(np.array(V, float), np.array(N, float), np.array(T, np.int64))), c)


def build(lod):
    parts = []
    nz = Q(12, 6, 3)

    for sx in (-1, 1):
        x = sx * 0.165
        if lod < 2:
            # Bright wider racing edge sole underneath
            edge = _ski_plank(x, 0.245, 0.026, 2.34, 0.21, nz, lod)
            parts.append(paint(edge, slot="trim", fam="gloss"))

            # Main sculpted top ski plank (slot main, bright accent tips)
            top = _ski_plank(x, 0.190, 0.036, 2.28, 0.21, nz, lod)
            top["v"][:, 1] += 0.018
            paint(top, slot="main", fam="gloss")
            paint(top, slot="accent", fam="gloss", where=top["v"][:, 2] > 0.85)
            parts.append(top)

            # Sculpted toe & heel boot bindings
            parts.append(paint(_sbox((x, 0.088, 0.42), (0.088, 0.036, 0.075)), "iron", fam="metal"))
            parts.append(paint(_sbox((x, 0.095, -0.04), (0.088, 0.044, 0.070)), "iron", fam="metal"))
            if lod == 0:
                parts.append(paint(_sbox((x, 0.072, 0.19), (0.076, 0.016, 0.22)), slot="metal", fam="metal"))
        else:
            # Far LOD: single clean ski plank + 1 binding block per ski
            sk = _ski_plank(x, 0.230, 0.046, 2.32, 0.21, nz, lod)
            parts.append(paint(sk, slot="main", fam="gloss"))
            parts.append(paint(_sbox((x, 0.088, 0.19), (0.086, 0.038, 0.22)), "iron", fam="metal"))

    p = join(parts)
    lo_y = p["v"][:, 1].min()
    if abs(lo_y) > 1e-4:
        p["v"][:, 1] -= lo_y
    bake_ao(p, ground=0.0, dist=0.28, rays=Q(20, 14, 10), strength=0.55)
    return p


def sockets():
    return {
        "seat": (0.0, 0.85, 0.18),
        "gripL": (0.36, 0.92, 0.24),
        "gripR": (-0.36, 0.92, 0.24),
        "footL": (0.165, 0.075, 0.18),
        "footR": (-0.165, 0.075, 0.18),
        "petSeat": (0.0, 0.08, -0.58),
    }
