"""Shared builder for sculpted Pixar Storybook Clay animal onesie bodies (art/clothes/suit_*.py).
Plush cozy fleece silhouette with sculpted contrast oval belly patch, ribbed wrist cuffs,
soft fleece collar roll, and rigged to the kid skeleton (art/kid/_rig.py) across all 3 grade bands.
Slots: main (onesie fleece), trim (belly patch & cuff trim), accent (buttons/zipper), fluff (fluffy tips)."""
import numpy as np
from clay import *
import _rig as G

COVERS = ["spine", "chest", "neck", "shoulderL", "shoulderR", "armL", "armR", "foreL", "foreR"]
PW = 2.3                                           # rounder plush fleece silhouette than a boxy coat
ROWS = [
    (0.675, 0.205, 0.165, 0.002),
    (0.730, 0.222, 0.180, 0.004),
    (0.825, 0.224, 0.182, 0.006),
    (0.920, 0.218, 0.175, 0.006),
    (1.030, 0.212, 0.165, 0.004),
    (1.145, 0.198, 0.148, -0.001),
    (1.225, 0.182, 0.132, -0.004),
    (1.278, 0.158, 0.114, -0.006),
    (1.315, 0.118, 0.098, -0.008),
    (1.344, 0.088, 0.086, -0.008),
]


def make_onesie_base(lod, belly=True, plump=1.0, fam="wool", belly_slot="trim", seed=19):
    """Build the plush onesie torso, sleeves, wrist cuffs, and cozy rolled neck collar."""
    seg = Q(16, 10, 6)
    if lod == 0:
        rows = [(0.668, 0.140 * plump, 0.115 * plump, 0.002)] + [(y, hw * plump, hd * plump, zc) for y, hw, hd, zc in ROWS]
    elif lod == 1:
        rows = [(0.668, 0.140 * plump, 0.115 * plump, 0.002)] + [(ROWS[i][0], ROWS[i][1] * plump, ROWS[i][2] * plump, ROWS[i][3]) for i in (0, 2, 4, 6, 7, 9)]
    else:
        rows = [(ROWS[i][0], ROWS[i][1] * plump, ROWS[i][2] * plump, ROWS[i][3]) for i in (0, 3, 6, 9)]

    body = G.trunk(rows, seg, pw=PW)
    if lod == 0:
        wobble(body, 0.0025, 0.08, seed)
        G.recalc_normals(body)
    paint(body, slot="main", fam=fam)
    G.trunk_weights(body, hem_follows_thighs=0.58)

    # Cozy fleece sleeves with soft contrast cuffs
    if lod < 2:
        arm, _ = G.sleeve(lod, 1.00 * (0.96 + 0.04 * plump), cuff=False, quilt=0.0)
        paint(arm, slot="main", fam=fam)
        cuff = G.rib_cuff(lod, s0=0.436, s1=0.486, rad=0.078)
        paint(cuff, slot=belly_slot, fam="wool")
        arms = G.both(join(arm, cuff))
    else:
        arm, s = G.sleeve(lod, 1.00)
        paint(arm, slot="main", fam=fam)
        arms = G.both(arm)

    parts = [body, arms]

    # Sculpted rounded oval belly patch sitting snugly on the front tummy (zero z-fighting, pure single family!)
    if belly and lod < 2:
        # Ellipsoidal tummy patch hugging front of trunk (y = 0.78..1.20, z = +0.16..+0.19)
        b_seg = Q(12, 8)
        b_rings = [
            ((0.0, 0.775, 0.158 * plump), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.022, 0.056 * plump, 2.2),
            ((0.0, 0.855, 0.172 * plump), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.026, 0.104 * plump, 2.2),
            ((0.0, 0.965, 0.168 * plump), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.026, 0.114 * plump, 2.2),
            ((0.0, 1.080, 0.152 * plump), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.024, 0.098 * plump, 2.2),
            ((0.0, 1.180, 0.130 * plump), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.018, 0.062 * plump, 2.2),
        ]
        if lod == 1:
            b_rings = [b_rings[0], b_rings[2], b_rings[4]]
        patch, _, _ = G.loft(b_rings, b_seg, cap0=True, cap1=True)
        paint(patch, slot=belly_slot, fam=fam)
        G.trunk_weights(patch, hem_follows_thighs=0.45)
        parts.append(patch)

    # Soft rolled fleece neck collar bridging cleanly into the animal hood
    if lod < 2:
        ring = [
            (np.sin(a) * 0.112, 1.335 - 0.018 * np.cos(a), -0.012 + np.cos(a) * 0.102)
            for a in np.linspace(0, 2 * np.pi, Q(12, 8), endpoint=False)
        ]
        collar = tube(ring, 0.032, Q(6, 4), closed=True)
        paint(collar, slot="main", fam=fam)
        weights(collar, chest=0.75, neck=0.25)
        parts.append(collar)

    return parts


def finish_onesie(parts, lod):
    p = join(parts)
    keep = p["ao"].copy()
    bake_ao(p, dist=0.14, rays=Q(36, 22, 12), strength=0.42)
    smooth_ao(p, 1)
    p["ao"] = p["ao"] * keep / np.maximum(keep.max(), 1e-9)
    return p
