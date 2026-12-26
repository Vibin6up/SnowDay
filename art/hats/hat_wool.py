"""Wool hat with a chunky ribbed turned-up cuff fold, cozy Nordic stripe, gentle slouch, and a plump tufted pom-pom.
Fit `cap`: covers the skull down to the hat line and presses hair under it flat (the game shows the hair's `cap` variant).
Made as an offset of the contract's fit skull, so it sits right on every head that keeps the contract."""
import numpy as np
from clay import *
import kitspec as K

ASSET = dict(id="hat_wool", cls="hat", version=3, title="Wool hat", slot="head_top", fit="cap", covers=["hair_top"])
C, R = A(*K.FIT_SKULL["centre"]), A(*K.FIT_SKULL["radii"])
AX = A(0.0, 1.0, -K.HAT_LINE_SLOPE); AX /= np.linalg.norm(AX)       # the hat's own up: square to the hat line
SIDE = A(1.0, 0.0, 0.0)
FWD = np.cross(SIDE, AX)
RIBS = 12
BASE_OFF = K.FIT["cap_outer_min"] + 0.006                          # 0.046: safely clear of cap_outer_min (0.040)
CUFF_OFF = 0.026
SLOUCH_H = 0.034
SLOUCH_BACK = 0.018
POM_R = 0.073


def ray(d, off):
    """Point at `off` outside the fit skull along direction d from its centre."""
    t = 1.0 / np.linalg.norm(d / R, axis=1)
    return C + d * (t + off)[:, None]


def line_gap(p):
    return p[:, 1] - (K.HAT_LINE_Y0 + K.HAT_LINE_SLOPE * p[:, 2])


def orient_and_normals(p, kind_v):
    """Consistent outward winding across every dome + cuff band with true area-weighted smooth normals.
    (The stepped row lookup in surf() zeroes dP/dv, which caused fix_winding() to flip lower cuff bands inside out.)"""
    v, t = p["v"], p["t"]
    ctr = C + AX * 0.08
    e1, e2 = v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]
    fn = np.cross(e1, e2)
    tc = (v[t[:, 0]] + v[t[:, 1]] + v[t[:, 2]]) / 3.0
    outer_mask = (kind_v[t[:, 0]] < 2.0) & (kind_v[t[:, 1]] < 2.0) & (kind_v[t[:, 2]] < 2.0)
    if np.einsum("ij,ij->i", fn[outer_mask], (tc - ctr)[outer_mask]).mean() < 0:
        t = t[:, ::-1].copy()
        fn = -fn
    p["t"] = t
    vn = np.zeros_like(v)
    np.add.at(vn, t[:, 0], fn)
    np.add.at(vn, t[:, 1], fn)
    np.add.at(vn, t[:, 2], fn)
    ln = np.linalg.norm(vn, axis=1, keepdims=True)
    rad = v - ctr
    rad /= np.maximum(np.linalg.norm(rad, axis=1, keepdims=True), 1e-12)
    vn = np.where(ln > 1e-8, vn / np.maximum(ln, 1e-12), rad)
    blend = np.where(kind_v == 1.0, 0.72, np.where(kind_v == 2.0, 1.0, 0.30))[:, None]
    n_mix = vn * blend + rad * (1.0 - blend)
    p["n"] = n_mix / np.maximum(np.linalg.norm(n_mix, axis=1, keepdims=True), 1e-12)
    return p


def build(lod):
    seg = Q(24, 16, 8)
    # 12 rows on lod0 (exact same tri count as before: 504 hat + 72 pom = 576!)
    dome = Q([0.0, 0.19, 0.37, 0.52, 0.61, 0.70, 0.79], [0.0, 0.30, 0.56, 0.68, 0.78], [0.0, 0.45, 0.78])
    cuff = Q([0.81, 0.87, 0.94, 1.0], [0.81, 0.90, 1.0], [0.82, 1.0])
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
            g = line_gap(ray(np.cos(mid)[:, None] * AX + np.sin(mid)[:, None] * ring, np.full(len(a), BASE_OFF)))
            lo, hi = np.where(g > 0, mid, lo), np.where(g > 0, hi, mid)
        phi = np.maximum(h, 0.02 if lod == 2 else 0.0) * lo
        k = np.clip((h - 0.79) / 0.21, 0, 1)
        # Alternating chunky knit ribs align cleanly on lod0 vertices (seg=24, RIBS=12 -> +1, -1 peaks/valleys!)
        rib_wave = 0.5 + 0.5 * np.cos(a * RIBS)
        rib = rib_wave * (0.0075 if lod == 0 else 0.0)
        # Snug rolled knit cuff: fullest roll around the mid-cuff, tucking neatly back inward at the bottom lip
        cuff_belly = np.sin(np.pi * np.clip(k * 0.90 + 0.10, 0, 1)) ** 0.58
        cuff_bump = CUFF_OFF * cuff_belly + rib * (0.28 + 0.72 * np.sin(np.pi * k))
        # Subtle gentle loft above the cuff so the beanie feels plush and knitted, not painted on
        dome_loft = np.sin(np.pi * np.clip(h / 0.79, 0, 1)) * 0.008
        hand_wob = (np.cos(a * 3 + 0.4) * 0.0014 + np.sin(a * 2 - 0.6) * 0.0010) * np.clip(1.0 - np.abs(kind - 1.0), 0.4, 1.0)
        off = BASE_OFF + dome_loft + np.where(kind >= 1.0, cuff_bump, 0.0) + np.where(kind == 0.0, 0.0, hand_wob)
        off = np.where(kind == 2.0, K.FIT["cap_hair_max"] + 0.002, off)
        # Cozy knitted crown slouch settling gently toward the back
        slouch_up = (1 - h) ** 1.8 * SLOUCH_H
        slouch_bk = (1 - h) ** 1.6 * SLOUCH_BACK
        return (
            ray(np.cos(phi)[:, None] * AX + np.sin(phi)[:, None] * ring, off)
            + AX * slouch_up[:, None]
            - FWD * slouch_bk[:, None]
            + AX * np.where(kind == 2.0, 0.004, 0.0)[:, None]
        )

    hat = surf(seg, len(rows) - 1, fn, wrap_u=True)
    row = np.repeat(np.arange(len(rows)), seg)
    col = np.tile(np.arange(seg), len(rows))
    a_v = (col / seg) * 2 * np.pi
    kind = np.array([r[1] for r in rows])[row]
    h = np.array([r[0] for r in rows])[row]
    hat = orient_and_normals(hat, kind)
    # Crisp cozy Nordic contrast stripe (clean edge, zero mushy blur)
    stripe = ((h >= 0.48) & (h <= 0.64)).astype(float)
    paint(hat, slot="hat", slot2="hat2", mix=stripe, fam="wool")
    paint(hat, slot="hat2", fam="wool", where=kind >= 1.0)
    # Tactile knit AO: crisp deep fold crease above the cuff + alternating rib troughs on lod0 + dark underside
    fold_ao = np.where((kind == 0.0) & (h >= 0.74), 0.64, np.where((kind == 0.0) & (h >= 0.66), 0.86, 1.0))
    rib_ao = np.where((kind == 1.0) & (lod == 0), 0.80 + 0.20 * (0.5 + 0.5 * np.cos(a_v * RIBS)), 1.0)
    cuff_roll_ao = np.where(kind == 1.0, 0.86 + 0.14 * np.sin(np.pi * np.clip((h - 0.79) / 0.21, 0, 1)), 1.0)
    hat["ao"] = np.where(kind == 2.0, 0.50, 1.0) * fold_ao * rib_ao * cuff_roll_ao

    # Plump fluffy yarn pom-pom nestled softly onto the slouchy crown (bottom pole stays clear of cap_outer_min)
    top = C + AX * (R[1] + BASE_OFF + SLOUCH_H - 0.004) - FWD * SLOUCH_BACK
    pom_c = top + AX * (POM_R * 0.72) - FWD * 0.010
    pom = ball(tuple(pom_c), (POM_R * 1.04, POM_R * 0.96, POM_R * 1.02), Q(9, 7, 5), Q(5, 4, 3))
    # Gentle multi-lobe tufted yarn silhouette
    rel = pom["v"] - pom_c
    az = np.arctan2(rel[:, 2], rel[:, 0])
    el = rel[:, 1] / np.maximum(np.linalg.norm(rel, axis=1), 1e-6)
    tuft = (np.cos(az * 5.0) * 0.0045 + np.sin(el * 6.0) * 0.0030) * (1.0 - el * el * 0.5)
    pom["v"] = pom["v"] + pom["n"] * tuft[:, None]
    pom = wobble(pom, 0.0055, 0.028, 9)
    paint(pom, slot="hat2", fam="wool")
    shade(pom, 0.72, 1.0)                                                      # tucked seam warmth where pom meets the dome
    return join(hat, pom)


def sockets():
    top = C + AX * (R[1] + BASE_OFF + SLOUCH_H - 0.004 + POM_R * 0.72 + POM_R * 0.96) - FWD * (SLOUCH_BACK + 0.010)
    return {"top": tuple(round(float(x), 4) for x in top)}
