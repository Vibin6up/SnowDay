"""Neighborhood Grand Spruce: lush multi-tiered Pixar Storybook Clay holiday spruce with
scalloped snow-draped boughs, cozy cobblestone & snow drift base ring, warm flared cedar trunk,
and festive golden garland accents — shaped so all 20 dynamic glowing bulbs & the golden star
topper sit proud and completely unobstructed on the outer bough tips."""
import math
import numpy as np
import clay
from clay import *

ASSET = dict(id="tree_neighborhood", cls="tree", version=1, title="Neighborhood Grand Spruce")
H = 6.72


def _spruce_skirt(r, y, h, lobes, phase, seg, lod, droop=0.14):
    """Plump scalloped spruce bough tier tapered cleanly to leave room for outer glowing bulbs."""
    if lod == 0:
        prof = [
            (r * 0.46, y - 0.05),
            (r * 0.96, y + 0.06),
            (r * 0.90, y + 0.34),
            (r * 0.46, y + h * 0.66),
            (0.0, y + h),
        ]
    elif lod == 1:
        prof = [
            (r * 0.50, y - 0.02),
            (r * 0.98, y + 0.10),
            (r * 0.74, y + 0.44),
            (0.0, y + h),
        ]
    else:
        prof = [(r * 0.96, y + 0.06), (r * 0.60, y + h * 0.52), (0.0, y + h)]
    sk = lathe(prof, seg)
    ang = np.arctan2(sk["v"][:, 0], sk["v"][:, 2])
    rr = np.hypot(sk["v"][:, 0], sk["v"][:, 2])
    outer = sstep(r * 0.34, r * 0.95, rr)
    lobe = np.cos(ang * lobes + phase)
    lobe_soft = 0.75 * lobe + 0.25 * np.cos(ang * (lobes * 2) + phase * 2.0 + 0.3)
    k = 1.0 + (0.11 if lod < 2 else 0.08) * lobe_soft * outer
    sk["v"][:, 0] *= k
    sk["v"][:, 2] *= k
    sk["v"][:, 1] -= droop * (0.5 + 0.5 * lobe) * outer * sstep(y + h * 0.72, y + 0.12, sk["v"][:, 1])
    return sk, outer, lobe_soft


def _spruce_snow(r, y, h, lobes, phase, seg, lod, bias_ang):
    """Plush snow pillow draped over the upper rim of each spruce tier."""
    if lod == 0:
        prof = [
            (r * 0.90, y + 0.24),
            (r * 0.92, y + 0.40),
            (r * 0.68, y + h * 0.52),
            (0.20 * r, y + h * 0.78),
        ]
    elif lod == 1:
        prof = [
            (r * 0.92, y + 0.26),
            (r * 0.76, y + 0.52),
            (0.26 * r, y + h * 0.72),
        ]
    else:
        prof = [(r * 0.90, y + 0.26), (0.0, y + h * 0.86)]
    sn = lathe(prof, seg)
    ang = np.arctan2(sn["v"][:, 0], sn["v"][:, 2])
    rr = np.hypot(sn["v"][:, 0], sn["v"][:, 2])
    outer = sstep(r * 0.28, r * 0.92, rr)
    lobe = np.cos(ang * lobes + phase)
    lobe_soft = 0.75 * lobe + 0.25 * np.cos(ang * (lobes * 2) + phase * 2.0 + 0.3)
    k = 1.0 + (0.10 if lod < 2 else 0.07) * lobe_soft * outer
    sn["v"][:, 0] *= k
    sn["v"][:, 2] *= k
    asym = 0.5 + 0.5 * np.cos(ang - bias_ang)
    lip = sstep(y + h * 0.66, y + 0.24, sn["v"][:, 1])
    sn["v"][:, 1] -= (0.11 * (0.5 + 0.5 * lobe) + 0.06 * asym) * outer * lip
    sn["v"][:, 1] += 0.04 * asym * outer * (1.0 - lip)
    return sn


def build(lod):
    seg = Q(11, 8, 6)
    parts = []

    # 1. Cozy festive base ring: sculpted stone curb + plush snow drift ring around trunk
    if lod < 2:
        ring = lathe([(2.18, 0.0), (2.22, 0.22), (2.06, 0.32), (1.76, 0.30), (1.66, 0.08)], Q(12, 8))
        parts.append(shade(paint(ring, "stone", fam="clay"), 0.80, 1.0))
        drift = lathe([(1.92, 0.06), (1.65, 0.24), (1.05, 0.38), (0.42, 0.36)], Q(10, 7))
        parts.append(shade(paint(wobble(drift, 0.035, 0.55, 7), "snow_lit", fam="snow"), 0.88, 1.0))
    else:
        drift = lathe([(2.10, 0.0), (1.60, 0.28), (0.40, 0.32)], 6)
        parts.append(shade(paint(drift, "snow_lit", fam="snow"), 0.88, 1.0))

    # 2. Warm tapered cedar trunk with root flare
    t_prof = [
        (0.50, 0.0), (0.40, 0.24), (0.31, 0.62), (0.25, 1.25), (0.18, 2.20)
    ] if lod == 0 else [
        (0.46, 0.0), (0.32, 0.65), (0.20, 1.90)
    ] if lod == 1 else [
        (0.42, 0.0), (0.24, 1.60)
    ]
    trunk = lathe(t_prof, Q(8, 6, 4))
    bark_c, warm_c = A(*P.ROLE_RGB["bark"]), A(*P.ROLE_RGB["timber"])
    paint(trunk, lambda v: lerp(bark_c, warm_c, np.clip(v[:, 1] / 1.9, 0.0, 1.0)[:, None] * 0.55), fam="wood")
    parts.append(shade(trunk, 0.70, 1.0))

    # 3. Grand multi-tiered Pixar spruce boughs (shaped so all 20 dynamic bulbs kiss the outer bough tips cleanly!)
    if lod == 0:
        tiers = [
            (1.10, 2.16, 2.08, 7, 0.2, 0.00, 0.00),
            (2.20, 1.80, 1.90, 6, 1.3, -0.02, 0.02),
            (3.24, 1.44, 1.74, 6, 2.5, 0.02, -0.02),
            (4.24, 1.08, 1.56, 5, 3.7, -0.02, 0.01),
            (5.14, 0.72, 1.40, 5, 4.9, 0.01, -0.01),
        ]
    elif lod == 1:
        tiers = [
            (1.12, 2.14, 2.18, 6, 0.2, 0.0, 0.0),
            (2.40, 1.66, 1.98, 5, 1.5, 0.0, 0.0),
            (3.66, 1.20, 1.78, 5, 2.8, 0.0, 0.0),
            (4.82, 0.74, 1.58, 4, 4.1, 0.0, 0.0),
        ]
    else:
        tiers = [
            (1.14, 2.12, 2.40, 5, 0.3, 0.0, 0.0),
            (2.84, 1.52, 2.18, 4, 1.6, 0.0, 0.0),
            (4.54, 0.88, 2.00, 4, 2.9, 0.0, 0.0),
        ]

    lo_c, hi_c, frost_c = A(*P.ROLE_RGB["pine"]), A(*P.ROLE_RGB["pine_light"]), A(*P.ROLE_RGB["pine_frost"])
    for i, (y, r, h, lobes, phase, ox, oz) in enumerate(tiers):
        sk, outer, lobe_soft = _spruce_skirt(r, y, h, lobes, phase, seg, lod, droop=0.14 if lod < 2 else 0.08)
        sk["v"][:, 0] += ox
        sk["v"][:, 2] += oz
        wobble(sk, 0.026, 0.55, 13 + i)
        t = np.clip((sk["v"][:, 1] - y) / h, 0.0, 1.0)[:, None]
        rim = np.clip(outer * (0.45 + 0.55 * (lobe_soft * 0.5 + 0.5)), 0.0, 1.0)[:, None]
        col = lerp(lerp(lo_c, hi_c, np.clip(t * 0.72 + rim * 0.35, 0.0, 1.0)), frost_c, rim * t * 0.26)
        paint(sk, col, fam="wool")
        parts.append(shade(sk, 0.68 + 0.08 * t[:, 0], 1.0))

        # Lush snow drapes over each bough tier
        if lod < 2 or i in (0, 2):
            sn = _spruce_snow(r, y, h, lobes, phase, seg, lod, bias_ang=0.65 + i * 0.55)
            sn["v"][:, 0] += ox
            sn["v"][:, 2] += oz
            wobble(sn, 0.028, 0.45, 21 + i)
            parts.append(shade(paint(sn, "snow_lit", fam="snow"), 0.90, 1.0))

    # 4. Festive sculpted golden garland rings draped cleanly along the outer rim of lower/mid tiers (lod0/1)
    if lod < 2:
        g_tiers = [(1.58, 2.02), (2.68, 1.66), (3.72, 1.30)] if lod == 0 else [(1.60, 2.00), (2.92, 1.52)]
        g_seg = Q(14, 10)
        for gi, (gy, gr) in enumerate(g_tiers):
            pts = [
                (math.cos(a) * gr, gy - 0.06 * abs(math.sin(a * 3.0 + gi)), math.sin(a) * gr)
                for a in np.linspace(0.0, 2.0 * math.pi, g_seg, endpoint=False)
            ]
            gar = tube(pts, 0.048, Q(4, 3), closed=True)
            parts.append(paint(gar, "gold", fam="metal"))

    # 5. Plush snow crest cap right under the golden star socket
    cap_prof = [(0.42, H - 0.85), (0.34, H - 0.48), (0.18, H - 0.14), (0.0, H)] if lod < 2 else [(0.38, H - 0.78), (0.0, H)]
    cap = lathe(cap_prof, Q(8, 6, 4))
    parts.append(shade(paint(wobble(cap, 0.024, 0.35, 3), "snow_lit", fam="snow"), 0.92, 1.0))

    p = join(parts)
    p["v"][:, 1] = np.maximum(p["v"][:, 1], 0.0)
    bake_ao(p, ground=0.0, dist=1.25, rays=Q(20, 14, 10), strength=0.60)
    return p


def sockets():
    return {"top": (0.0, H, 0.0)}
