"""Friendly adult Pixar teacher figurine (A-42): Storybook Clay standing teacher at ~2.24u
(~1.15x adult silhouette vs students, unmistakable at 30 m), wearing a rich tailored belted winter
wool coat (`main`), draped striped staff scarf (`accent` / `fluff`), gleaming gold teacher badge,
bright red glossy apple lapel pin with green leaf, sturdy winter boots (`boot`), warm trousers
(`legs`), cozy mittens (`mitten`), round brass spectacles, expressive dual-catchlight Pixar eyes,
rosy cheeks, lush sculpted winter hair & bun (`hair`), welcoming waving hand, and storybook lesson book.

Grounded cleanly at y = 0.0. Class: prop_small (size <= 2.6, LOD0 <= 800, LOD1 <= 400, LOD2 <= 150)."""
import math
import numpy as np
from clay import *

ASSET = dict(id="npc_teacher", cls="prop_small", version=1, title="Friendly winter teacher figurine")

HEAD_C = A(0.0, 1.885, 0.018)


def _soft_box(c, h, rot=None):
    """Lightweight 12-triangle soft-normal box."""
    hx, hy, hz = h
    V, N = [], []
    inv = 1.0 / math.sqrt(3.0)
    for sx in (-1, 1):
        for sy in (-1, 1):
            for sz in (-1, 1):
                V.append([sx * hx, sy * hy, sz * hz])
                N.append([sx * inv, sy * inv, sz * inv])
    T = [
        (4, 6, 7), (4, 7, 5),
        (0, 1, 3), (0, 3, 2),
        (2, 3, 7), (2, 7, 6),
        (0, 4, 5), (0, 5, 1),
        (1, 5, 7), (1, 7, 3),
        (0, 2, 6), (0, 6, 4),
    ]
    p = fix_winding(part(np.array(V, float), np.array(N, float), np.array(T, np.int64)))
    return xf(p, c, rot=rot)


def _eye_unit(sx, lod):
    """Round glossy Pixar eye orb with twin crisp white catchlights."""
    if lod >= 2:
        return []
    parts = []
    cx = HEAD_C[0] + sx * 0.060
    cy = HEAD_C[1] + 0.022
    cz = HEAD_C[2] + 0.160
    rot = (-0.03, sx * 0.24, 0.0)
    pup = xf(ball((0.0, 0.0, 0.0), (0.024, 0.027, 0.015), Q(5, 4), Q(3, 2)), (cx, cy, cz), rot=rot)
    parts.append(paint(pup, "pupil", fam="eye"))
    c1 = xf(ball((0.008, 0.009, 0.014), (0.0082, 0.0092, 0.0052), Q(4, 3), 2), (cx, cy, cz), rot=rot)
    parts.append(paint(c1, "eye_white", fam="eye"))
    if lod == 0:
        c2 = xf(ball((-0.007, -0.008, 0.013), (0.0045, 0.0048, 0.0036), 3, 2), (cx, cy, cz), rot=rot)
        parts.append(paint(c2, "eye_white", fam="eye"))
    return parts


def build(lod):
    parts = []

    # 1. Grounded sturdy winter boots & tailored adult trousers (y = 0.0 .. 0.80)
    for sx in (-1, 1):
        lx = sx * 0.108
        if lod < 2:
            boot_prof = [
                (0.0, 0.0), (0.096, 0.035), (0.082, 0.175), (0.086, 0.280),
            ] if lod == 0 else [
                (0.0, 0.0), (0.094, 0.045), (0.084, 0.280),
            ]
            boot = lathe(boot_prof, Q(5, 4), c=(lx, 0.0, 0.026), squash=(0.90, 1.24))
            parts.append(paint(boot, slot="boot", fam="shell"))
            leg = tube([(lx, 0.265, 0.004), (lx * 0.90, 0.840, 0.0)], [0.076, 0.086], Q(4, 3))
            parts.append(paint(leg, slot="legs", fam="wool"))
        else:
            leg_boot = lathe([(0.0, 0.0), (0.090, 0.035), (0.080, 0.800)], 3, c=(lx, 0.0, 0.015))
            parts.append(paint(leg_boot, slot="boot", fam="shell"))

    # 2. Tailored rich adult winter wool overcoat (y = 0.68 .. 1.65) with crisp hem (no blurry fade!)
    if lod == 0:
        coat_prof = [
            (0.000, 0.680),
            (0.276, 0.686),
            (0.264, 0.760),
            (0.236, 0.960),
            (0.200, 1.210),
            (0.238, 1.455),
            (0.130, 1.638),
            (0.000, 1.652),
        ]
    elif lod == 1:
        coat_prof = [
            (0.000, 0.680),
            (0.272, 0.700),
            (0.202, 1.205),
            (0.234, 1.460),
            (0.000, 1.650),
        ]
    else:
        coat_prof = [
            (0.000, 0.680),
            (0.268, 0.710),
            (0.224, 1.455),
            (0.000, 1.645),
        ]
    coat = lathe(coat_prof, Q(8, 6, 4), c=(0.0, 0.0, 0.0), squash=(1.08, 0.86))
    coat = wobble(coat, 0.004, 0.16, 61)
    paint(coat, slot="main", fam="wool")
    shade(coat, 0.85, 1.0, y0=0.68, y1=1.65)
    parts.append(coat)

    # Tailored waist belt + gleaming gold buckle (lod 0/1)
    if lod < 2:
        belt = lathe([(0.214, 1.175), (0.214, 1.245)], Q(7, 5), c=(0.0, 0.0, 0.0), squash=(1.08, 0.88))
        parts.append(paint(belt, slot="boot", fam="clay"))
        buckle = _soft_box((0.0, 1.210, 0.192), (0.044, 0.038, 0.016))
        parts.append(paint(buckle, "gold", fam="metal"))

    # 3. Draped staff scarf wrapped around neck + flowing tail draped cleanly on right (-X) shoulder
    if lod < 2:
        cowl_n = Q(7, 5)
        cowl_ring = [
            (math.sin(a) * 0.148, 1.625 + 0.012 * math.sin(a * 2.0), 0.012 + math.cos(a) * 0.136)
            for a in np.linspace(0.0, 2.0 * math.pi, cowl_n, endpoint=False)
        ]
        cowl = wobble(tube(cowl_ring, 0.052, 3, closed=True), 0.003, 0.08, 63)
        tail_pts = [(-0.086, 1.600, 0.136), (-0.110, 1.400, 0.204), (-0.095, 1.115, 0.208)] if lod == 0 else [(-0.086, 1.600, 0.136), (-0.095, 1.140, 0.208)]
        stail = tube(tail_pts, [0.046, 0.050, 0.036] if lod == 0 else [0.048, 0.036], 3)
        stail["v"][:, 2] = 0.208 + (stail["v"][:, 2] - 0.208) * 0.48
        for q in (cowl, stail):
            stripe = (np.sin(q["v"][:, 1] * 48.0 + q["v"][:, 0] * 14.0) > 0.58) * 1.0
            paint(q, slot="accent", slot2="fluff", mix=stripe * (0.80 if q is stail else 0.25), fam="wool")
        parts.append(cowl)
        parts.append(shade(stail, 0.88, 1.0))
    else:
        cowl = lathe([(0.178, 1.585), (0.178, 1.665)], 4, c=(0.0, 0.0, 0.012))
        parts.append(paint(cowl, slot="accent", fam="wool"))

    # 4. SIGNATURE TEACHER BADGES on clean unobstructed chest (+X): Gold staff badge & bright red apple lapel pin!
    if lod < 2:
        badge = _soft_box((0.125, 1.385, 0.208), (0.046, 0.032, 0.015), rot=(0.0, 0.24, 0.0))
        parts.append(paint(badge, "gold", fam="metal"))

        # Bright red glossy apple lapel pin clearly readable right beside collar on +X lapel
        apple_c = (0.068, 1.472, 0.216)
        apple = ball(apple_c, (0.038, 0.036, 0.026), Q(5, 4), 2)
        parts.append(paint(apple, "berry", fam="gloss"))
        if lod == 0:
            leaf = _soft_box((0.084, 1.508, 0.220), (0.018, 0.009, 0.007), rot=(0.0, 0.0, 0.45))
            parts.append(paint(leaf, "leaf", fam="clay"))

    # 5. Friendly adult arms: raised welcoming right wave (-X) & left arm (+X) cradling a lesson book
    wave_pts = [
        (-0.226, 1.490, 0.005),
        (-0.352, 1.655, 0.045),
        (-0.412, 1.845, 0.078),
    ] if lod == 0 else [
        (-0.226, 1.490, 0.005),
        (-0.412, 1.845, 0.078),
    ]
    wave_arm = tube(wave_pts, [0.068, 0.056, 0.048] if lod == 0 else [0.068, 0.048], Q(4, 3, 3))
    parts.append(paint(wave_arm, slot="main", fam="wool"))
    w_mit = xf(ball((0.0, 0.0, 0.0), (0.052, 0.068, 0.044), Q(4, 3, 3), 2), (-0.426, 1.925, 0.084), rot=(0.06, 0.0, 0.20))
    parts.append(paint(w_mit, slot="mitten", fam="wool"))

    left_pts = [
        (0.226, 1.485, 0.005),
        (0.298, 1.275, 0.065),
        (0.246, 1.185, 0.195),
    ] if lod == 0 else [
        (0.226, 1.485, 0.005),
        (0.246, 1.185, 0.195),
    ]
    left_arm = tube(left_pts, [0.066, 0.055, 0.048] if lod == 0 else [0.066, 0.048], Q(4, 3, 3))
    parts.append(paint(left_arm, slot="main", fam="wool"))
    if lod == 0:
        l_mit = ball((0.230, 1.180, 0.236), (0.048, 0.046, 0.054), 4, 2)
        parts.append(paint(l_mit, slot="mitten", fam="wool"))
    # Storybook lesson book tucked securely in left arm
    book = _soft_box((0.288, 1.270, 0.142), (0.042, 0.155, 0.115), rot=(0.12, 0.35, -0.18))
    parts.append(paint(book, "timber_light", fam="wood"))
    if lod == 0:
        pages = _soft_box((0.291, 1.275, 0.147), (0.028, 0.140, 0.105), rot=(0.12, 0.35, -0.18))
        parts.append(paint(pages, "cream", fam="clay"))

    # 6. Warm neck & expressive Pixar adult head (`skin`), rosy cheeks, button nose & warm smile
    if lod == 0:
        neck = tube([(0.0, 1.620, 0.008), (0.0, 1.745, 0.015)], [0.068, 0.064], 4)
        parts.append(paint(neck, slot="skin", fam="skin"))

    head = ball(tuple(HEAD_C), (0.168, 0.174, 0.168), Q(8, 5, 4), Q(4, 3, 2))
    paint(head, slot="skin", fam="skin")
    shade(head, 0.89, 1.0)
    parts.append(head)

    if lod < 2:
        for sx in (1, -1):
            chk = ball(tuple(HEAD_C + A(sx * 0.095, -0.022, 0.130)), (0.032, 0.024, 0.018), Q(4, 3), 2)
            parts.append(paint(chk, slot="skin_warm", fam="skin"))
        nose = ball(tuple(HEAD_C + A(0.0, -0.012, 0.166)), (0.026, 0.022, 0.026), Q(4, 3), 2)
        parts.append(paint(nose, slot="skin_warm", fam="skin"))

    for sx in (1, -1):
        parts.extend(_eye_unit(sx, lod))
        if lod == 0:
            brow = xf(
                ball((0.0, 0.0, 0.0), (0.038, 0.012, 0.014), 3, 2),
                tuple(HEAD_C + A(sx * 0.062, 0.072, 0.148)),
                rot=(0.0, sx * 0.22, -sx * 0.10),
            )
            parts.append(paint(brow, slot="hair", fam="hair"))

    if lod == 0:
        smile = ball(tuple(HEAD_C + A(0.0, -0.066, 0.156)), (0.042, 0.017, 0.014), 3, 2)
        parts.append(paint(smile, "mouth", fam="clay"))
        # Delicate round brass spectacles cleanly framing the Pixar eyes
        for sx in (-1, 1):
            g_ring = [
                (HEAD_C[0] + sx * 0.062 + math.cos(a) * 0.046, HEAD_C[1] + 0.022 + math.sin(a) * 0.044, HEAD_C[2] + 0.174 - abs(math.cos(a)) * 0.008)
                for a in np.linspace(0.0, 2.0 * math.pi, 5, endpoint=False)
            ]
            parts.append(paint(tube(g_ring, 0.0055, 3, closed=True), "brass", fam="metal"))
        bridge = tube([
            (HEAD_C[0] - 0.018, HEAD_C[1] + 0.026, HEAD_C[2] + 0.178),
            (HEAD_C[0] + 0.018, HEAD_C[1] + 0.026, HEAD_C[2] + 0.178),
        ], 0.005, 3)
        parts.append(paint(bridge, "brass", fam="metal"))

    # 7. Lush Pixar Storybook Clay sculpted winter hair framing the face + cozy crown bun (~2.24u tall!)
    hair_cap = ball(tuple(HEAD_C + A(0.0, 0.038, -0.022)), (0.205, 0.192, 0.198), Q(7, 5, 4), Q(4, 3, 2))
    hv = hair_cap["v"]
    # Carve clean oval face opening so eyes, brows, cheeks & smile read brightly while lush hair frames the temples!
    face_open = (
        sstep(0.01, 0.14, hv[:, 2] - HEAD_C[2])
        * (1.0 - sstep(0.11, 0.18, np.abs(hv[:, 0] - HEAD_C[0])))
        * (1.0 - sstep(0.07, 0.15, hv[:, 1] - HEAD_C[1]))
    )
    hv[:, 2] -= face_open * 0.095
    hair_cap = wobble(hair_cap, 0.006, 0.11, 67)
    paint(hair_cap, slot="hair", slot2="hair_light", mix=sstep(HEAD_C[1] + 0.02, HEAD_C[1] + 0.22, hv[:, 1]) * 0.36, fam="hair")
    shade(hair_cap, 0.85, 1.0)
    parts.append(hair_cap)

    # Cozy side-swept bangs & warm cheek-framing hair waves (lod 0/1)
    if lod < 2:
        for sx in (-1, 1):
            wave = xf(
                ball((0.0, 0.0, 0.0), (0.068, 0.118, 0.072), Q(4, 3), 2),
                tuple(HEAD_C + A(sx * 0.162, -0.015, 0.028)),
                rot=(0.0, sx * 0.25, sx * 0.12),
            )
            parts.append(shade(paint(wave, slot="hair", slot2="hair_light", mix=0.22, fam="hair"), 0.86, 1.0))

    # Full cozy winter hair bun crowning silhouette cleanly at ~2.24u
    bun = wobble(ball(tuple(HEAD_C + A(0.0, 0.258, -0.055)), (0.106, 0.098, 0.104), Q(5, 4, 3), Q(3, 2, 2)), 0.004, 0.06, 71)
    paint(bun, slot="hair", slot2="hair_light", mix=0.30, fam="hair")
    parts.append(bun)
    if lod == 0:
        band = lathe([(0.108, HEAD_C[1] + 0.185), (0.108, HEAD_C[1] + 0.215)], 5, c=(0.0, 0.0, HEAD_C[2] - 0.048))
        parts.append(paint(band, slot="accent", fam="wool"))

    p = join(parts)
    lo_y = p["v"][:, 1].min()
    if abs(lo_y) > 1e-4:
        p["v"][:, 1] -= lo_y
    bake_ao(p, ground=0.0, dist=0.40, rays=Q(26, 18, 12), strength=0.62)
    smooth_ao(p, iters=1)
    return p


def sockets():
    return {
        "top": (0.0, 2.24, 0.0),
        "hold": (-0.426, 1.925, 0.084),
    }
