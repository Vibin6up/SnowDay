"""A snow-laden pine for the street between two lots: lush scalloped skirts of boughs, each with a plush cushioned
snow drape, on a warm tapered trunk with gentle root flare nestled in a snow drift (art/DIRECTION.md 20)."""
import math
import numpy as np
import clay
from clay import *

ASSET = dict(id="tree_pine", cls="tree", version=2, title="Snowy pine")
H = 6.6


def _scallop_skirt(r, y, h, lobes, phase, seg, lod, droop=0.14):
    """One plump scalloped pine bough skirt: tucked underside, rounded drooping outer rim, curving up into the crown."""
    if lod < 2:
        prof = [
            (r * 0.46, y - 0.06),
            (r * 0.96, y + 0.06),
            (r * 0.92, y + 0.36),
            (r * 0.46, y + h * 0.68),
            (0.0, y + h),
        ] if lod == 0 else [
            (r * 0.50, y - 0.03),
            (r * 1.00, y + 0.12),
            (r * 0.78, y + 0.44),
            (0.0, y + h),
        ]
    else:
        prof = [(r * 0.98, y + 0.06), (r * 0.62, y + h * 0.50), (0.0, y + h)]
    sk = lathe(prof, seg)
    ang = np.arctan2(sk["v"][:, 0], sk["v"][:, 2])
    rr = np.hypot(sk["v"][:, 0], sk["v"][:, 2])
    outer = sstep(r * 0.32, r * 0.95, rr)
    # Soft scalloped lobes: smooth cosine waves rounded with a gentle double harmonic so bough tips read plump, not spiky
    lobe = np.cos(ang * lobes + phase)
    lobe_soft = 0.72 * lobe + 0.28 * np.cos(ang * (lobes * 2) + phase * 2.0 + 0.4)
    lobe_scale = 0.15 if lod == 0 else (0.13 if lod == 1 else 0.11)
    k = 1.0 + lobe_scale * lobe_soft * outer
    sk["v"][:, 0] *= k
    sk["v"][:, 2] *= k
    # Outer bough tips droop warmly down between inner tucked scallops
    sk["v"][:, 1] -= droop * (0.5 + 0.5 * lobe) * outer * sstep(y + h * 0.72, y + 0.12, sk["v"][:, 1])
    sk["v"][:, 1] += 0.06 * np.sin(ang * 2.0 + phase * 1.3) * outer
    return sk, outer, lobe_soft


def _snow_drape(r, y, h, lobes, phase, seg, lod, bias_ang):
    """Plush snow pillow draped over the upper rim of a pine tier, slightly heavier on the sunlit bias side."""
    if lod == 0:
        prof = [
            (r * 0.94, y + 0.24),
            (r * 0.96, y + 0.42),
            (r * 0.76, y + h * 0.50),
            (r * 0.22, y + h * 0.80),
        ]
    elif lod == 1:
        prof = [
            (r * 0.96, y + 0.28),
            (r * 0.85, y + 0.54),
            (r * 0.34, y + h * 0.70),
        ]
    else:
        prof = [
            (r * 0.94, y + 0.26),
            (r * 0.48, y + h * 0.62),
            (0.0, y + h * 0.88),
        ]
    sn = lathe(prof, seg)
    ang = np.arctan2(sn["v"][:, 0], sn["v"][:, 2])
    rr = np.hypot(sn["v"][:, 0], sn["v"][:, 2])
    outer = sstep(r * 0.28, r * 0.96, rr)
    lobe = np.cos(ang * lobes + phase)
    lobe_soft = 0.72 * lobe + 0.28 * np.cos(ang * (lobes * 2) + phase * 2.0 + 0.4)
    k = 1.0 + (0.14 if lod < 2 else 0.10) * lobe_soft * outer
    sn["v"][:, 0] *= k
    sn["v"][:, 2] *= k
    # Cushioned rim dips down over each bough tip and stays slightly fuller toward one side for natural asymmetry
    asym = 0.5 + 0.5 * np.cos(ang - bias_ang)
    lip = sstep(y + h * 0.66, y + 0.24, sn["v"][:, 1])
    sn["v"][:, 1] -= (0.14 * (0.5 + 0.5 * lobe) + 0.08 * asym) * outer * lip
    sn["v"][:, 1] += 0.05 * asym * outer * (1.0 - lip)
    sn["v"][:, 1] += 0.06 * np.sin(ang * 2.0 + phase * 1.3) * outer
    return sn


def build(lod):
    seg = Q(12, 10, 6)
    parts = []
    # Warm tapered trunk with gentle root flare and subtle storybook curve
    t_prof = [
        (0.46, 0.0), (0.37, 0.18), (0.29, 0.50), (0.23, 1.05), (0.19, 1.75), (0.12, 3.0)
    ] if lod == 0 else [
        (0.42, 0.0), (0.30, 0.45), (0.22, 1.55)
    ] if lod == 1 else [
        (0.38, 0.0), (0.24, 1.45)
    ]
    trunk = lathe(t_prof, Q(8, 6, 4))
    if lod == 0:
        ang_t = np.arctan2(trunk["v"][:, 0], trunk["v"][:, 2])
        root_mask = sstep(0.65, 0.0, trunk["v"][:, 1])
        flare = 1.0 + 0.16 * np.cos(ang_t * 5.0 + 0.4) * root_mask
        trunk["v"][:, 0] *= flare
        trunk["v"][:, 2] *= flare
    # Gentle organic lean up the trunk
    trunk["v"][:, 0] += 0.06 * np.sin(trunk["v"][:, 1] * 0.9)
    trunk["v"][:, 2] += 0.04 * (trunk["v"][:, 1] / 3.0)
    bark_c, warm_c = A(*P.ROLE_RGB["bark"]), A(*P.ROLE_RGB["timber"])
    paint(trunk, lambda v: lerp(bark_c, warm_c, np.clip(v[:, 1] / 1.8, 0.0, 1.0)[:, None] * 0.55), fam="wood")
    parts.append(shade(trunk, 0.70, 1.0))

    # Tier list: (base y, radius, height, scallop lobe count, phase, x offset, z offset)
    if lod == 0:
        tiers = [
            (0.95, 2.34, 2.10, 7, 0.2, 0.00, 0.00),
            (1.90, 1.98, 1.95, 6, 1.4, -0.05, 0.04),
            (2.86, 1.62, 1.80, 6, 2.5, 0.06, -0.03),
            (3.78, 1.24, 1.62, 5, 3.8, -0.04, 0.02),
            (4.62, 0.86, 1.38, 5, 5.1, 0.03, -0.02),
            (5.32, 0.52, 1.18, 4, 0.9, -0.01, 0.02),
        ]
    elif lod == 1:
        tiers = [
            (0.96, 2.32, 2.15, 6, 0.2, 0.00, 0.00),
            (1.98, 1.90, 1.98, 5, 1.5, -0.04, 0.03),
            (3.02, 1.48, 1.82, 5, 2.8, 0.04, -0.02),
            (4.02, 1.04, 1.60, 4, 4.1, -0.03, 0.02),
            (4.92, 0.62, 1.38, 4, 5.2, 0.02, -0.01),
        ]
    else:
        tiers = [
            (0.98, 2.28, 2.40, 5, 0.3, 0.0, 0.0),
            (2.45, 1.68, 2.15, 4, 1.6, 0.0, 0.0),
            (3.92, 1.08, 1.85, 4, 2.9, 0.0, 0.0),
            (5.10, 0.58, 1.50, 3, 0.8, 0.0, 0.0),
        ]

    lo_c, hi_c, frost_c = A(*P.ROLE_RGB["pine"]), A(*P.ROLE_RGB["pine_light"]), A(*P.ROLE_RGB["pine_frost"])
    for i, (y, r, h, lobes, phase, ox, oz) in enumerate(tiers):
        sk, outer, lobe_soft = _scallop_skirt(r, y, h, lobes, phase, seg, lod, droop=0.16 if lod < 2 else 0.10)
        sk["v"][:, 0] += ox
        sk["v"][:, 2] += oz
        wobble(sk, 0.032, 0.55, 3 + i)
        t = np.clip((sk["v"][:, 1] - y) / h, 0.0, 1.0)[:, None]
        rim = np.clip(outer * (0.45 + 0.55 * (lobe_soft * 0.5 + 0.5)), 0.0, 1.0)[:, None]
        col = lerp(lerp(lo_c, hi_c, np.clip(t * 0.72 + rim * 0.35, 0.0, 1.0)), frost_c, rim * t * 0.28)
        paint(sk, col, fam="wool")
        parts.append(shade(sk, 0.68 + 0.08 * t[:, 0], 1.0))

        # Lush cushioned snow drape on each tier (all tiers near/mid; upper + bottom two far)
        if lod < 2 or i in (0, 2):
            sn = _snow_drape(r, y, h, lobes, phase, seg, lod, bias_ang=0.75 + i * 0.55)
            sn["v"][:, 0] += ox
            sn["v"][:, 2] += oz
            wobble(sn, 0.035, 0.45, 11 + i)
            parts.append(shade(paint(sn, "snow_lit", fam="snow"), 0.88, 1.0))

    # Plush rounded snow cap crest on the very peak
    cap_prof = [(0.44, H - 0.92), (0.36, H - 0.56), (0.20, H - 0.18), (0.0, H + 0.08)] if lod < 2 else [(0.40, H - 0.85), (0.0, H + 0.06)]
    cap = lathe(cap_prof, Q(8, 6, 4), (0.02, 0.0, 0.02))
    parts.append(shade(paint(wobble(cap, 0.03, 0.35, 2), "snow_lit", fam="snow"), 0.90, 1.0))

    # Soft asymmetric ground snow drift hugging the flared roots
    if lod < 2:
        drift = lathe([(1.38, 0.0), (1.16, 0.12), (0.76, 0.24), (0.34, 0.28)], Q(12, 8))
        ad = np.arctan2(drift["v"][:, 0], drift["v"][:, 2])
        dk = 1.0 + 0.14 * np.sin(ad * 3.0 + 0.7) + 0.08 * np.cos(ad * 5.0 - 0.3)
        drift["v"][:, 0] *= dk
        drift["v"][:, 2] *= dk
        drift["v"][:, 1] += 0.03 * np.sin(ad * 2.0 + 1.1) * sstep(0.02, 0.20, drift["v"][:, 1])
        parts.append(shade(paint(wobble(drift, 0.04, 0.55, 5), "snow_lit", fam="snow"), 0.86, 1.0))

    p = join(parts)
    p["v"][:, 1] = np.maximum(p["v"][:, 1], 0.0)
    bake_ao(p, ground=0.0, dist=1.25, rays=Q(22, 16, 10), strength=0.62)
    return p


def sockets():
    return {"top": (0.0, H, 0.0)}
