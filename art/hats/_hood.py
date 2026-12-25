"""Shared helper for sculpted Pixar Storybook Clay animal onesie hoods (art/hats/hood_*.py).
Conforms strictly to kitspec.FIT_SKULL, HAT_LINE, cap_outer_min (0.040), brow_clear_y (0.212),
and cap_ear_drop (0.004) so every hood fits every grade band and hair.cap/hair.band cleanly."""
import numpy as np
from clay import *
import kitspec as K

C, R = A(*K.FIT_SKULL["centre"]), A(*K.FIT_SKULL["radii"])
AX = A(0.0, 1.0, -K.HAT_LINE_SLOPE)
AX /= np.linalg.norm(AX)
SIDE = A(1.0, 0.0, 0.0)
FWD = np.cross(SIDE, AX)
BASE_OFF = K.FIT["cap_outer_min"] + 0.012          # 0.052: plush fleece loft safely above 0.040
ROLL_OFF = 0.022                                   # cozy rolled fleece hood rim


def ray(d, off):
    t = 1.0 / np.linalg.norm(d / R, axis=1)
    return C + d * (t + off)[:, None]


def line_gap(p):
    return p[:, 1] - (K.HAT_LINE_Y0 + K.HAT_LINE_SLOPE * p[:, 2])


def make_hood_shell(lod, base_off=BASE_OFF, crown_lift=0.018, slot="hat", trim_slot="hat2", fam="wool", seed=11):
    """Build a plush fleece animal-hood dome down to the hat line with a soft rolled front cuff."""
    seg = Q(22, 14, 8)
    dome = Q([0.0, 0.20, 0.42, 0.64, 0.80], [0.0, 0.34, 0.66, 0.82], [0.0, 0.48, 0.82])
    cuff = Q([0.85, 0.93, 1.0], [0.88, 1.0], [1.0])
    rows = [(h, 0.0) for h in dome] + [(h, 1.0) for h in cuff]
    if lod < 2:
        rows.append((1.0, 2.0))                    # inner tuck toward skull

    def fn(u, v):
        a = u * 2 * np.pi
        j = np.clip(np.round(v * (len(rows) - 1)).astype(int), 0, len(rows) - 1)
        h = np.array([r[0] for r in rows])[j]
        kind = np.array([r[1] for r in rows])[j]
        ring = np.cos(a)[:, None] * SIDE + np.sin(a)[:, None] * FWD
        lo, hi = np.full(len(a), 0.3), np.full(len(a), 2.4)
        for _ in range(30):
            mid = (lo + hi) / 2
            g = line_gap(ray(np.cos(mid)[:, None] * AX + np.sin(mid)[:, None] * ring, np.full(len(a), base_off)))
            lo, hi = np.where(g > 0, mid, lo), np.where(g > 0, hi, mid)
        phi = np.maximum(h, 0.02 if lod == 2 else 0.0) * lo
        k = np.clip((h - 0.80) / 0.20, 0, 1)
        loft = np.sin(np.pi * np.clip(h / 0.82, 0, 1)) * 0.014
        roll = ROLL_OFF * (np.sin(np.pi * np.clip(k * 0.85 + 0.15, 0, 1)) ** 0.6)
        off = base_off + loft + np.where(kind == 1.0, roll, 0.0)
        off = np.where(kind == 2.0, K.FIT["cap_hair_max"] + 0.002, off)
        lift = (1.0 - h) ** 1.6 * crown_lift
        return (
            ray(np.cos(phi)[:, None] * AX + np.sin(phi)[:, None] * ring, off)
            + AX * lift[:, None]
            + AX * np.where(kind == 2.0, 0.005, 0.0)[:, None]
        )

    hood = surf(seg, len(rows) - 1, fn, wrap_u=True)
    ctr = C + AX * 0.10
    rad_n = hood["v"] - ctr
    rad_n /= np.maximum(np.linalg.norm(rad_n, axis=1, keepdims=True), 1e-12)
    row = np.repeat(np.arange(len(rows)), seg)
    kind = np.array([r[1] for r in rows])[row]
    h = np.array([r[0] for r in rows])[row]
    surf_n = hood["n"]
    bad = np.linalg.norm(surf_n, axis=1) < 0.5
    surf_n[bad] = AX
    n_mix = surf_n * 0.55 + rad_n * 0.45
    hood["n"] = n_mix / np.maximum(np.linalg.norm(n_mix, axis=1, keepdims=True), 1e-12)
    hood = fix_winding(hood)

    if lod == 0:
        wobble(hood, 0.0022, 0.09, seed)
    # Soft rim piping along the cuff edge
    is_rim = (kind == 1.0) & (h >= 0.90) & (hood["v"][:, 2] > -0.02)
    paint(hood, slot=slot, fam=fam)
    if trim_slot and trim_slot != slot:
        paint(hood, slot=trim_slot, fam=fam, where=is_rim)
    hood["ao"] = np.where(kind == 2.0, 0.52, np.where((kind == 0.0) & (h >= 0.76), 0.84, 1.0))
    return hood


def finish_hood(parts, lod, ao_dist=0.10, ao_strength=0.38):
    p = join(parts)
    keep = p["ao"].copy()
    bake_ao(p, dist=ao_dist, rays=Q(28, 18, 10), strength=ao_strength)
    p["ao"] = p["ao"] * keep / np.maximum(keep.max(), 1e-9)
    return p


def crown_socket(extra=0.02):
    top = C + AX * (R[1] + BASE_OFF + extra)
    return {"top": tuple(round(float(x), 4) for x in top)}
