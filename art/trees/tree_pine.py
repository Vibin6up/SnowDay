"""A snow-laden pine for the street between two lots: four skirts of boughs, each with its own cap of snow, on a
short trunk. Dressing for the home pictures and a first tree for the town (art/DIRECTION.md 20)."""
import math
import numpy as np
import clay
from clay import *

ASSET = dict(id="tree_pine", cls="tree", version=1, title="Snowy pine")
H = 6.6


def build(lod):
    seg = Q(10, 6, 5)
    parts = []
    trunk = lathe([(0.34, 0.0), (0.26, 0.5), (0.20, 1.5)], Q(6, 5, 4))
    parts.append(paint(trunk, "bark", fam="wood"))
    tiers = [(1.0, 2.25, 2.3), (2.1, 1.85, 2.1), (3.2, 1.42, 1.9), (4.3, 0.98, 1.7), (5.2, 0.55, 1.4)]
    if lod == 2:
        tiers = [(1.0, 2.2, 3.0), (2.9, 1.5, 2.4), (4.6, 0.85, 2.0)]
    for i, (y, r, h) in enumerate(tiers):
        sk = lathe([(r * 0.55, y - 0.02), (r, y + 0.10), (r * 0.80, y + 0.42), (r * 0.30, y + h * 0.72), (0.0, y + h)] if lod < 2 else [(r, y), (0.0, y + h)], seg)
        ang = np.arctan2(sk["v"][:, 0], sk["v"][:, 2])
        rr = np.hypot(sk["v"][:, 0], sk["v"][:, 2])
        k = 1 + 0.13 * np.sin(ang * (5 + i % 2) + i * 1.7) * (rr > r * 0.5)      # boughs: the skirt's rim goes in and out
        sk["v"][:, 0] *= k
        sk["v"][:, 2] *= k
        sk["v"][:, 1] += 0.10 * np.sin(ang * 3 + i) * (rr > r * 0.5)
        wobble(sk, 0.03, 0.6, 3 + i)
        t = np.clip((sk["v"][:, 1] - y) / h, 0, 1)[:, None]
        lo_c, hi_c = A(*P.ROLE_RGB["pine"]), A(*P.ROLE_RGB["pine_light"])
        paint(sk, lambda v: lerp(lo_c, hi_c, t * 0.8), fam="wool")
        parts.append(shade(sk, 0.72, 1.0))
        if lod < 2:                                              # snow lies on the upper side of each skirt, thicker toward the sun side
            sn = lathe([(r * 0.86, y + 0.36), (r * 0.80, y + 0.50), (r * 0.42, y + h * 0.60), (r * 0.16, y + h * 0.82)], seg)
            a2 = np.arctan2(sn["v"][:, 0], sn["v"][:, 2])
            sn["v"][:, 0] *= 1 + 0.12 * np.sin(a2 * (5 + i % 2) + i * 1.7)
            sn["v"][:, 2] *= 1 + 0.12 * np.sin(a2 * (5 + i % 2) + i * 1.7)
            sn["v"][:, 1] += 0.09 * np.sin(a2 * 3 + i) - 0.10 * (np.sin(a2 * 2 + i * 2.1) > 0.3) * (sn["v"][:, 1] < y + 0.6)
            wobble(sn, 0.04, 0.5, 9 + i)
            parts.append(paint(sn, "snow_lit", fam="snow"))
    cap = lathe([(0.42, H - 1.0), (0.30, H - 0.6), (0.0, H + 0.05)], Q(6, 5, 4))
    parts.append(paint(wobble(cap, 0.03, 0.4, 2), "snow_lit", fam="snow"))
    if lod < 2:
        base = lathe([(1.25, 0.0), (0.9, 0.16), (0.36, 0.24)], seg)
        parts.append(paint(wobble(base, 0.05, 0.6, 5), "snow_lit", fam="snow"))
    p = join(parts)
    p["v"][:, 1] = np.maximum(p["v"][:, 1], 0.0)
    bake_ao(p, ground=0.0, dist=1.2, rays=Q(20, 14, 10), strength=0.6)
    return p


def sockets():
    return {"top": (0.0, H, 0.0)}
