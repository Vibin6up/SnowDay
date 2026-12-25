"""Cute warm cream plaster bandage resting neatly across the nose bridge.
Head space: nose bridge around y = 0.051 is z = 0.247; falls off smoothly toward cheeks.
Slots: trim (cream gauze pad), fluff (soft outer bandage tape)."""
import math
import numpy as np
from clay import *

ASSET = dict(id="dev_bandage", cls="device", version=1, title="Nose bandage", slot="face_fun")


def strip_band(half_w, half_h, thick, nx, col_fn):
    xs = np.linspace(-half_w, half_w, nx)
    V, N, F = [], [], []
    # Curved strip wrapping nose bridge contour
    def surf_z(x):
        return 0.252 - 0.036 * (abs(x) / max(half_w, 1e-4)) ** 1.35

    for face_sgn in (1.0, -1.0):
        base = len(V)
        for i, x in enumerate(xs):
            z = surf_z(x) + (thick if face_sgn > 0 else 0.0)
            y_off = 0.052 - 0.008 * (abs(x) / max(half_w, 1e-4)) ** 1.4
            ang = 0.08 * (x / max(half_w, 1e-4))
            nz = face_sgn
            nx_ = face_sgn * math.sin(ang) * 0.4
            nlen = math.hypot(nx_, nz)
            V.append((float(x), float(y_off - half_h), float(z)))
            V.append((float(x), float(y_off + half_h), float(z)))
            N.append((nx_ / nlen, 0.08, nz / nlen))
            N.append((nx_ / nlen, 0.08, nz / nlen))
        for i in range(nx - 1):
            a = base + i * 2
            b = base + (i + 1) * 2
            if face_sgn > 0:
                F += [(a, b, a + 1), (b, b + 1, a + 1)]
            else:
                F += [(a, a + 1, b), (b, a + 1, b + 1)]
    p = fix_winding(part(V, N, F))
    col_fn(p)
    return p


def build(lod):
    nx = Q(9, 6, 4)
    def col_strip(p):
        paint(p, slot="hat2", fam="clay")
    band = strip_band(0.058, 0.015, 0.007, nx, col_strip)
    if lod == 2:
        return band
    # Slight raised cotton gauze center pad
    def col_pad(p):
        paint(p, slot="fluff", fam="wool")
    pad = strip_band(0.022, 0.012, 0.010, Q(5, 3), col_pad)
    p = join(band, pad)
    shade(p, 0.90, 1.0, y0=0.032, y1=0.072)
    return p


def sockets():
    return {}
