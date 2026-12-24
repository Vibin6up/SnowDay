"""Wool hat with a turned-up cuff and a pom: the first wearable. Fit `cap`: it covers the skull down to the hat line
and presses the hair under it flat (the game shows the hair's `cap` variant with it).
Made as an offset of the contract's fit skull, so it sits right on every head that keeps the contract."""
import math
import numpy as np
from clay import *
import kitspec as K

ASSET = dict(id="hat_wool", cls="hat", version=2, title="Wool hat", slot="head_top", fit="cap", covers=["hair_top"])
C, R = A(*K.FIT_SKULL["centre"]), A(*K.FIT_SKULL["radii"])
AX = A(0.0, 1.0, -K.HAT_LINE_SLOPE); AX /= np.linalg.norm(AX)       # the hat's own up: square to the hat line
SIDE = A(1.0, 0.0, 0.0)
FWD = np.cross(SIDE, AX)
RIBS = 12


def ray(d, off):
    """Point at `off` outside the fit skull along direction d from its centre."""
    t = 1.0 / np.linalg.norm(d / R, axis=1)
    return C + d * (t + off)[:, None]


def line_gap(p):
    return p[:, 1] - (K.HAT_LINE_Y0 + K.HAT_LINE_SLOPE * p[:, 2])


def build(lod):
    seg = Q(24, 16, 8)
    base_off, cuff_off = K.FIT["cap_outer_min"] + 0.006, 0.020
    dome = Q([0.0, 0.17, 0.34, 0.50, 0.58, 0.66, 0.76], [0.0, 0.30, 0.56, 0.66, 0.76], [0.0, 0.45, 0.76])
    cuff = Q([0.82, 0.88, 0.94, 1.0], [0.82, 0.91, 1.0], [0.84, 1.0])
    rows = [(h, 0.0) for h in dome] + [(h, 1.0) for h in cuff]
    if lod < 2:
        rows.append((1.0, 2.0))                                                # the cuff's underside turns in to the hair

    def fn(u, v):
        a = u * 2 * np.pi
        j = np.clip(np.round(v * (len(rows) - 1)).astype(int), 0, len(rows) - 1)
        h = np.array([r[0] for r in rows])[j]
        kind = np.array([r[1] for r in rows])[j]
        ring = np.cos(a)[:, None] * SIDE + np.sin(a)[:, None] * FWD
        lo, hi = np.full(len(a), 0.3), np.full(len(a), 2.4)                     # find the angle where this meridian meets the hat line
        for _ in range(30):
            mid = (lo + hi) / 2
            g = line_gap(ray(np.cos(mid)[:, None] * AX + np.sin(mid)[:, None] * ring, np.full(len(a), base_off)))
            lo, hi = np.where(g > 0, mid, lo), np.where(g > 0, hi, mid)
        phi = np.maximum(h, 0.02 if lod == 2 else 0.0) * lo
        k = np.clip((h - 0.80) / 0.20, 0, 1)
        rib = (0.5 + 0.5 * np.cos(a * RIBS)) * (0.006 if lod == 0 else 0.0)
        off = base_off + np.where(kind >= 1.0, cuff_off * np.sin(np.pi * np.clip(k * 0.86 + 0.14, 0, 1)) ** 0.55 + rib * np.sin(np.pi * k), 0.0)
        off = np.where(kind == 2.0, K.FIT["cap_hair_max"] + 0.002, off)
        slouch = (1 - h) ** 2 * 0.030                                           # a little extra height: knitted, not a swim cap
        return ray(np.cos(phi)[:, None] * AX + np.sin(phi)[:, None] * ring, off) + AX * slouch[:, None] + AX * np.where(kind == 2.0, 0.004, 0.0)[:, None]
    hat = surf(seg, len(rows) - 1, fn, wrap_u=True)
    ctr = C + AX * 0.10
    n = hat["v"] - ctr
    hat["n"] = n / np.linalg.norm(n, axis=1, keepdims=True)
    hat = fix_winding(hat)
    row = np.repeat(np.arange(len(rows)), seg)
    kind = np.array([r[1] for r in rows])[row]
    h = np.array([r[0] for r in rows])[row]
    stripe = (np.abs(h - 0.62) < 0.05) * 1.0
    paint(hat, slot="hat", slot2="hat2", mix=stripe, fam="wool")
    paint(hat, slot="hat2", fam="wool", where=kind >= 1.0)
    hat["ao"] = np.where(kind == 2.0, 0.55, 1.0) * np.where((kind == 0.0) & (h > 0.70), 0.84, 1.0)      # shade under the cuff's roll
    top = C + AX * (R[1] + base_off + 0.030)
    pom = wobble(ball(tuple(top + AX * 0.045 - FWD * 0.012), 0.066, Q(9, 7, 5), Q(5, 4, 3)), 0.006, 0.03, 9)
    paint(pom, slot="hat2", fam="wool")
    shade(pom, 0.80, 1.0)
    return join(hat, pom)


def sockets():
    top = C + AX * (R[1] + K.FIT["cap_outer_min"] + 0.006 + 0.030 + 0.111)
    return {"top": tuple(round(float(x), 4) for x in top)}
