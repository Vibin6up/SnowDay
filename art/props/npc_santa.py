"""Jolly waving Pixar Santa Claus: Storybook Clay seated Santa in a rich crimson velvet coat with
fluffy white fur hem, collar and cuffs, wide black belt with gleaming gold buckle, warm rosy apple
cheeks and button nose, glossy dual-catchlight Pixar eyes, bushy snowy eyebrows, sculpted billowing
beard and curled handlebar mustache, jaunty floppy red Santa hat with white fur cuff and tufted
pom-pom, raised waving mitten, and an overflowing festive toy sack tucked beside him.

Designed to stand cleanly at y = 0 or sit squarely on prop_sleigh's cushioned bench seat.
Palette slots: `main` (crimson velvet coat & Santa hat), `fluff` (white fur trim, beard, mustache,
brows, hat cuff & pom-pom), `skin` / `skin_warm` (face, rosy cheeks & button nose), `mitten`
(cozy mittens), `accent` (peeking gift box wrap)."""
import math
import numpy as np
from clay import *

ASSET = dict(id="npc_santa", cls="prop_small", version=1, title="Jolly waving Santa Claus")

HEAD_C = A(0.0, 0.840, 0.020)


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
    parts = []
    cx = HEAD_C[0] + sx * 0.066
    cy = HEAD_C[1] + 0.036
    cz = HEAD_C[2] + 0.168
    rot = (-0.04, sx * 0.28, 0.0)
    pup = xf(ball((0.0, 0.0, 0.0), (0.028, 0.031, 0.018), Q(6, 4, 3), Q(3, 2, 2)), (cx, cy, cz), rot=rot)
    parts.append(paint(pup, "pupil", fam="eye"))
    if lod < 2:
        # Primary bright upper-right catchlight
        c1 = xf(ball((0.009, 0.011, 0.017), (0.0095, 0.0105, 0.006), Q(4, 3), 2), (cx, cy, cz), rot=rot)
        parts.append(paint(c1, "eye_white", fam="eye"))
    if lod == 0:
        # Secondary warm lower-left sparkle catchlight (dual-catchlight Pixar gaze)
        c2 = xf(ball((-0.008, -0.009, 0.016), (0.0052, 0.0056, 0.0042), 3, 2), (cx, cy, cz), rot=rot)
        parts.append(paint(c2, "eye_white", fam="eye"))
    return parts


def build(lod):
    parts = []

    # 1. Jolly rounded crimson velvet coat torso with crisp fluffy white fur hem & rounded collar
    if lod == 0:
        coat_prof = [
            (0.000, 0.000),
            (0.262, 0.000),
            (0.284, 0.050),
            (0.276, 0.095),
            (0.252, 0.108),
            (0.278, 0.295),
            (0.246, 0.510),
            (0.172, 0.688),
            (0.000, 0.720),
        ]
    elif lod == 1:
        coat_prof = [
            (0.000, 0.000),
            (0.276, 0.030),
            (0.256, 0.106),
            (0.274, 0.310),
            (0.218, 0.600),
            (0.162, 0.690),
            (0.000, 0.718),
        ]
    else:
        coat_prof = [
            (0.000, 0.000),
            (0.274, 0.045),
            (0.268, 0.330),
            (0.190, 0.680),
            (0.000, 0.715),
        ]
    coat = lathe(coat_prof, Q(9, 6, 4), c=(0.0, 0.0, 0.0), squash=(1.04, 0.96))
    # Cozy forward jolly belly swell
    cv = coat["v"]
    belly_m = np.clip(cv[:, 2] / 0.25, 0.0, 1.0) * sstep(0.09, 0.27, cv[:, 1]) * (1.0 - sstep(0.45, 0.62, cv[:, 1]))
    cv[:, 2] += belly_m * 0.036
    coat = wobble(coat, 0.004, 0.14, 41)
    # Rich pure crimson velvet body with crisp horizontal white fur hem (y <= 0.10) & fur collar (y >= 0.64)
    fur_hem = 1.0 - sstep(0.092, 0.108, cv[:, 1])
    fur_col = sstep(0.605, 0.645, cv[:, 1])
    fur_m = np.clip(np.maximum(fur_hem, fur_col), 0.0, 1.0)
    paint(coat, slot="main", slot2="fluff", mix=fur_m, fam="wool")
    shade(coat, 0.84, 1.0, y0=0.0, y1=0.72)
    parts.append(coat)

    # Crisp narrow white fur front trim strip on coat (separate clean part so crimson belly stays rich!)
    if lod == 0:
        placket = _soft_box((0.0, 0.335, 0.268), (0.034, 0.235, 0.022))
        parts.append(paint(placket, slot="fluff", fam="wool"))

    # 2. Wide black leather belt wrapping cleanly around belly + gleaming gold belt buckle
    if lod < 2:
        belt_prof = [
            (0.288, 0.284),
            (0.296, 0.326),
            (0.284, 0.368),
        ] if lod == 0 else [
            (0.292, 0.285),
            (0.292, 0.368),
        ]
        belt = lathe(belt_prof, Q(8, 6), c=(0.0, 0.0, 0.018), squash=(1.04, 0.99))
        bv0 = belt["v"]
        bv0[:, 2] += np.clip(bv0[:, 2] / 0.28, 0.0, 1.0) * 0.024
        parts.append(paint(belt, "coal", fam="clay"))
    # Gleaming gold belt buckle (visible at all LODs!)
    buckle = _soft_box((0.0, 0.326, 0.306), (0.066, 0.058, 0.024))
    parts.append(paint(buckle, "gold", fam="metal"))
    if lod == 0:
        buckle_in = _soft_box((0.0, 0.326, 0.319), (0.036, 0.030, 0.012))
        parts.append(paint(buckle_in, "coal", fam="clay"))

    # 3. Round warm sculpted Pixar head (`skin`), plump rosy cheeks & rosy button nose
    head = ball(tuple(HEAD_C), (0.186, 0.178, 0.182), Q(9, 6, 4), Q(5, 3, 2))
    paint(head, slot="skin", fam="skin")
    shade(head, 0.88, 1.0)
    parts.append(head)

    # Rosy apple cheeks (soft warm rosy blush right beside nose & above mustache!)
    if lod < 2:
        for sx in (1, -1):
            chk = ball(tuple(HEAD_C + A(sx * 0.104, -0.016, 0.146)), (0.038, 0.028, 0.020), Q(5, 4), 2)
            parts.append(paint(chk, slot="skin_warm", fam="skin"))
        nose = ball(tuple(HEAD_C + A(0.0, -0.008, 0.188)), (0.044, 0.036, 0.038), Q(5, 4), 2)
        parts.append(paint(nose, slot="skin_warm", fam="skin"))

    # 4. Glossy dual-catchlight Pixar eyes + jolly arched snowy eyebrows
    for sx in (1, -1):
        parts.extend(_eye_unit(sx, lod))
        if lod == 0:
            brow = xf(
                ball((0.0, 0.0, 0.0), (0.044, 0.017, 0.018), 4, 2),
                tuple(HEAD_C + A(sx * 0.068, 0.084, 0.160)),
                rot=(0.0, sx * 0.24, -sx * 0.16),
            )
            parts.append(paint(brow, slot="fluff", fam="wool"))

    # 5. Sculpted billowing snowy beard, curled twin handlebar mustache & cheerful smile
    beard = ball(tuple(HEAD_C + A(0.0, -0.175, 0.105)), (0.194, 0.215, 0.148), Q(7, 5, 4), Q(4, 3, 2))
    bv = beard["v"]
    bt = np.clip((bv[:, 1] - (HEAD_C[1] - 0.39)) / 0.42, 0.0, 1.0)
    # Soft billowing cloud shape tapering gently to a cozy rounded chin curl
    taper = 0.62 + 0.44 * np.sqrt(bt)
    bv[:, 0] *= taper
    bv[:, 2] = (HEAD_C[2] + 0.095) + (bv[:, 2] - (HEAD_C[2] + 0.095)) * (0.72 + 0.28 * bt)
    if lod == 0:
        az = np.arctan2(bv[:, 0], bv[:, 2] - HEAD_C[2])
        bv[:, 0] += np.sin(az * 5.0) * 0.007 * (1.0 - bt * 0.4)
    beard = wobble(beard, 0.005, 0.09, 43)
    paint(beard, slot="fluff", fam="wool")
    shade(beard, 0.80, 1.0)
    parts.append(beard)

    # Curled twin handlebar mustache puffs right beneath the rosy button nose
    if lod < 2:
        for sx in (1, -1):
            must = xf(
                ball((0.0, 0.0, 0.0), (0.090, 0.042, 0.044), Q(5, 4), 2),
                tuple(HEAD_C + A(sx * 0.068, -0.050, 0.184)),
                rot=(0.06, sx * 0.30, sx * 0.16),
            )
            parts.append(paint(must, slot="fluff", fam="wool"))
    if lod == 0:
        smile = ball(tuple(HEAD_C + A(0.0, -0.092, 0.186)), (0.038, 0.022, 0.018), 4, 2)
        parts.append(paint(smile, "mouth", fam="clay"))

    # 6. Floppy crimson Santa hat with plush white fur cuff & fluffy pom-pom
    if lod < 2:
        cuff_n = Q(8, 6)
        cuff_ring = [
            (HEAD_C[0] + math.sin(a) * 0.188, HEAD_C[1] + 0.125 - 0.018 * math.cos(a), HEAD_C[2] - 0.010 + math.cos(a) * 0.186)
            for a in np.linspace(0.0, 2.0 * math.pi, cuff_n, endpoint=False)
        ]
        cuff = wobble(tube(cuff_ring, 0.048, 3, closed=True), 0.004, 0.08, 47)
    else:
        cuff = lathe([(0.208, HEAD_C[1] + 0.095), (0.214, HEAD_C[1] + 0.155)], 5, c=(0.0, 0.0, HEAD_C[2] - 0.010))
    paint(cuff, slot="fluff", fam="wool")
    shade(cuff, 0.85, 1.0)
    parts.append(cuff)

    # Smooth arching floppy red Santa hat tail drooping playfully to Santa's left-back (+X, -Z)
    hat_pts = [
        (0.000, HEAD_C[1] + 0.130, HEAD_C[2] - 0.015),
        (0.055, HEAD_C[1] + 0.300, HEAD_C[2] - 0.045),
        (0.185, HEAD_C[1] + 0.350, HEAD_C[2] - 0.090),
        (0.302, HEAD_C[1] + 0.205, HEAD_C[2] - 0.102),
    ]
    hat_rs = [0.168, 0.118, 0.072, 0.024]
    if lod >= 1:
        hat_pts = [hat_pts[0], hat_pts[2], hat_pts[3]]
        hat_rs = [hat_rs[0], hat_rs[2], hat_rs[3]]
    hat_tail = tube(hat_pts, hat_rs, Q(5, 4, 3))
    paint(hat_tail, slot="main", fam="wool")
    shade(hat_tail, 0.82, 1.0)
    parts.append(hat_tail)

    # Fluffy white pom-pom hanging cheerfully off the drooping tip
    pom_c = (0.316, HEAD_C[1] + 0.162, HEAD_C[2] - 0.098)
    pom = wobble(ball(pom_c, (0.066, 0.062, 0.064), Q(5, 4, 3), Q(3, 2, 2)), 0.004, 0.05, 53)
    paint(pom, slot="fluff", fam="wool")
    shade(pom, 0.84, 1.0)
    parts.append(pom)

    # 7. Raised waving right arm (-X side) + fur cuff + waving mitten with thumb!
    wave_pts = [
        (-0.205, 0.560, 0.015),
        (-0.340, 0.725, 0.055),
        (-0.415, 0.905, 0.080),
    ] if lod < 2 else [
        (-0.205, 0.560, 0.015),
        (-0.415, 0.905, 0.080),
    ]
    wave_arm = tube(wave_pts, [0.084, 0.070, 0.058] if lod < 2 else [0.084, 0.058], Q(4, 3, 3))
    parts.append(paint(wave_arm, slot="main", fam="wool"))
    if lod == 0:
        w_cuff = ball((-0.418, 0.918, 0.082), (0.070, 0.044, 0.068), 5, 2)
        parts.append(paint(w_cuff, slot="fluff", fam="wool"))
    w_mit = xf(ball((0.0, 0.0, 0.0), (0.064, 0.082, 0.054), Q(5, 4, 3), Q(3, 2, 2)), (-0.435, 1.008, 0.086), rot=(0.08, 0.0, 0.22))
    parts.append(paint(w_mit, slot="mitten", fam="wool"))
    if lod == 0:
        w_thumb = xf(ball((0.0, 0.0, 0.0), (0.026, 0.042, 0.026), 3, 2), (-0.376, 0.988, 0.102), rot=(0.15, 0.0, -0.55))
        parts.append(paint(w_thumb, slot="mitten", fam="wool"))

    # 8. Left arm (+X side) curving forward holding reins + fur cuff + cozy mitten
    left_pts = [
        (0.205, 0.555, 0.010),
        (0.292, 0.478, 0.125),
        (0.245, 0.445, 0.255),
    ] if lod < 2 else [
        (0.205, 0.555, 0.010),
        (0.245, 0.445, 0.255),
    ]
    left_arm = tube(left_pts, [0.082, 0.068, 0.056] if lod < 2 else [0.082, 0.056], Q(4, 3, 3))
    parts.append(paint(left_arm, slot="main", fam="wool"))
    if lod == 0:
        l_cuff = ball((0.242, 0.442, 0.260), (0.066, 0.064, 0.042), 4, 2)
        parts.append(paint(l_cuff, slot="fluff", fam="wool"))
    if lod < 2:
        l_mit = ball((0.232, 0.436, 0.312), (0.060, 0.058, 0.068), Q(5, 4), 2)
        parts.append(paint(l_mit, slot="mitten", fam="wool"))

    # 9. Overflowing festive toy sack tucked cozily beside Santa's left hip (+X = 0.29, grounded at y = 0.0)
    sack_c = (0.290, 0.0, -0.100)
    if lod == 0:
        sack_prof = [
            (0.000, 0.000),
            (0.148, 0.012),
            (0.172, 0.145),
            (0.154, 0.290),
            (0.106, 0.365),
            (0.128, 0.422),
            (0.000, 0.418),
        ]
    elif lod == 1:
        sack_prof = [
            (0.000, 0.000),
            (0.166, 0.145),
            (0.112, 0.360),
            (0.124, 0.412),
            (0.000, 0.408),
        ]
    else:
        sack_prof = [
            (0.000, 0.000),
            (0.166, 0.180),
            (0.120, 0.408),
            (0.000, 0.408),
        ]
    sack = wobble(lathe(sack_prof, Q(6, 5, 4), c=sack_c, squash=(0.95, 1.05)), 0.006, 0.10, 59)
    sv = sack["v"]
    tie_m = sstep(0.335, 0.355, sv[:, 1]) * (1.0 - sstep(0.380, 0.400, sv[:, 1]))
    s_base = A(*P.ROLE_RGB["timber_light"])
    s_tie = A(*P.ROLE_RGB["berry"])
    paint(sack, lerp(s_base, s_tie, tie_m[:, None]), fam="wool")
    shade(sack, 0.82, 1.0)
    parts.append(sack)

    # Festive gift boxes peeking happily out the top of Santa's toy sack!
    if lod < 2:
        gift1 = _soft_box((0.270, 0.468, -0.090), (0.068, 0.066, 0.064), rot=(0.18, 0.42, -0.16))
        parts.append(paint(gift1, slot="accent", fam="gloss"))
    if lod == 0:
        gift2 = _soft_box((0.355, 0.448, -0.130), (0.056, 0.054, 0.054), rot=(-0.20, -0.35, 0.22))
        parts.append(paint(gift2, "gold", fam="gloss"))

    p = join(parts)
    # Ground cleanly at y = 0.0
    lo_y = p["v"][:, 1].min()
    if abs(lo_y) > 1e-4:
        p["v"][:, 1] -= lo_y
    bake_ao(p, ground=0.0, dist=0.36, rays=Q(28, 20, 12), strength=0.64)
    smooth_ao(p, iters=1)
    return p


def sockets():
    return {
        "top": (0.0, 1.24, -0.02),
        "hold": (-0.435, 1.008, 0.086),
    }
