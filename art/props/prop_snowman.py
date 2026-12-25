"""Snowman yard decoration: plump pressed snowballs with lively stacked rhythm, glossy coal eyes and cheerful grin,
tapered curved carrot nose, tilted brimmed hat with band and snow puff, draped cozy wool scarf (palette slot `accent`),
and waving forked twig arms."""
import math
import numpy as np
from clay import *

ASSET = dict(id="prop_snowman", cls="prop_small", version=2, title="Snowman yard decoration")
HEAD = A(0.024, 1.215, 0.034)         # centre of the slightly tilted head ball
FACE = 0.242                          # slightly rounder endearing head ratio


def on_head(yaw, pitch, lift=0.0):
    d = A(math.sin(yaw) * math.cos(pitch), math.sin(pitch), math.cos(yaw) * math.cos(pitch))
    return HEAD + d * (FACE + lift), d


def dot(yaw, pitch, r, lod, fam="gloss"):
    """A lump of coal: a low faceted stud pressed into the snow."""
    c, d = on_head(yaw, pitch, -0.006)
    return stud(c, d, r, lod, fam=fam)


def stud(c, d, r, lod, fam="gloss"):
    t = np.cross(d, A(0, 1, 0))
    t /= np.linalg.norm(t)
    b = np.cross(d, t)
    k = Q(5, 3, 3)
    ring = [c + (t * math.cos(a) + b * math.sin(a)) * r for a in np.linspace(0.3, 2 * math.pi + 0.3, k, endpoint=False)]
    if lod == 0:
        v = np.array(ring + [c + d * r * 0.80])
        n = np.array([(p - c) / r * 0.65 + d * 0.76 for p in ring] + [d])
        tri = [(i, (i + 1) % k, k) for i in range(k)]
    else:
        v = np.array([p + d * r * 0.32 for p in ring])
        n = np.tile(d, (k, 1))
        tri = [(0, 1, 2)]
    p = fix_winding(part(v, n / np.linalg.norm(n, axis=1, keepdims=True), tri))
    return paint(p, "coal", fam=fam)


def build(lod):
    # Plumper, softer stacked rhythm: wide grounded base -> cozy offset belly -> adorable gently tilted round head
    base_ball = ell((0.0, 0.305, 0.0), (0.47, 0.355, 0.445))
    belly_ball = ell((0.016, 0.805, 0.016), (0.340, 0.295, 0.328), rot=(0.03, 0.0, -0.05))
    head_ball = ell(tuple(HEAD), (FACE * 1.03, FACE * 0.96, FACE * 0.99), rot=(0.05, 0.0, -0.08))
    body = U(0.062, base_ball, belly_ball)
    body = U(0.048, body, head_ball)
    skirt = ell((0.03, -0.068, 0.02), (0.62, 0.130, 0.59))                                  # soft drift collar he sits in
    f = cut(0.012, handmade(U(0.095, body, skirt), 0.010, 0.29, 4), plane((0, 1, 0), 0.0))
    snow = floor_cut(mesh(f, (-0.68, -0.04, -0.66), (0.68, 1.52, 0.66), Q(304, 174, 50), vox=Q(0.012, 0.015, 0.019)))
    paint(snow, "snow_lit", fam="snow")
    shade(snow, 0.86, 1.0)
    parts = [snow]

    # Face: cheerful glossy coal eyes, slightly asymmetric 5-coal smile, varied belly coal buttons
    for sx in (1, -1):
        parts.append(dot(sx * 0.35, 0.25 + (0.02 if sx < 0 else 0.0), 0.041, lod, fam="gloss"))
    if lod < 2:
        for i in range(5):
            t = (i - 2) / 2.0
            parts.append(dot(t * 0.43 + 0.02, -0.37 + 0.21 * t * t + 0.03 * t, 0.024, lod, fam="clay"))
        for idx, (ox, y, rad) in enumerate(((0.01, 0.72, 0.031), (0.03, 0.86, 0.028), (0.015, 0.99, 0.025)) if lod == 0 else ((0.02, 0.75, 0.030), (0.02, 0.95, 0.027))):
            d = A(0.06 + (0.03 if idx == 1 else 0.0), 0.14, 1.0)
            d /= np.linalg.norm(d)
            z = 0.016 + 0.328 * math.sqrt(max(0.0, 1.0 - ((y - 0.805) / 0.295) ** 2)) - 0.005
            parts.append(stud(A(ox, y, z), d, rad, lod, fam="gloss" if lod == 0 else "clay"))

    # Tapered plump curved carrot nose with warm carrot-to-ember shading
    c, d = on_head(0.06, 0.02, -0.022)
    tip = c + (d + A(0.14, 0.08, 0.0)) * 0.215
    c_pts = [tuple(c), tuple(lerp(c, tip, 0.36) + A(0.0, -0.006, 0.0)), tuple(lerp(c, tip, 0.72) + A(0.012, 0.002, 0.0)), tuple(tip)] if lod < 2 else [tuple(c), tuple(tip)]
    c_rs = [0.044, 0.034, 0.020, 0.006] if lod < 2 else [0.044, 0.008]
    carrot = tube(c_pts, c_rs, Q(6, 4, 3))
    c_base, c_tip = A(*P.ROLE_RGB["carrot"]), A(*P.ROLE_RGB["ember"])
    t_nose = np.clip((carrot["v"][:, 2] - c[2]) / 0.22, 0.0, 1.0)[:, None]
    parts.append(paint(carrot, lerp(c_base, c_tip, t_nose * 0.55), fam="clay"))

    # Cozy scarf: plush wrapped cowl + tucked knot bump + gracefully draped flattened tail curving around belly
    n, m = Q(11, 8, 6), Q(4, 3, 3)
    ring = [(0.018 + math.sin(a) * 0.236, 1.028 + 0.020 * math.sin(a * 2.0 + 0.9), 0.022 + math.cos(a) * 0.230) for a in np.linspace(0, 2 * math.pi, n, endpoint=False)]
    scarf = wobble(tube(ring, 0.062, m, closed=True), 0.006, 0.07, 2)
    tail_pts = [(0.145, 1.022, 0.205), (0.205, 0.915, 0.270), (0.235, 0.775, 0.305), (0.268, 0.655, 0.295)]
    tail = tube(tail_pts, [0.052, 0.056, 0.062, 0.046], Q(4, 4, 3))
    tail["v"][:, 2] = 0.295 + (tail["v"][:, 2] - 0.295) * 0.50 + (tail["v"][:, 1] - 0.74) * -0.14
    for q in (scarf, tail):
        stripe = (np.sin(q["v"][:, 1] * 58.0 + q["v"][:, 0] * 22.0) > 0.52) * 1.0
        paint(q, slot="accent", slot2="fluff", mix=stripe * (0.9 if q is tail else 0.35), fam="wool")
    parts += [scarf] + ([shade(tail, 0.86, 1.0)] if lod < 2 else [])
    if lod == 0:
        knot = ball((0.148, 1.015, 0.218), (0.068, 0.058, 0.058), 6, 4)
        parts.append(shade(paint(knot, slot="accent", fam="wool"), 0.88, 1.0))

    # Tilted jaunty brimmed hat (classic battered tin/felt snowman hat with wide curved brim, cozy band, snow tuft)
    seg = Q(10, 7, 5)
    if lod == 0:
        h_prof = [
            (0.246, 0.020), (0.252, 0.002), (0.168, 0.008),
            (0.160, 0.052), (0.156, 0.145), (0.172, 0.232), (0.152, 0.246), (0.0, 0.254),
        ]
    elif lod == 1:
        h_prof = [
            (0.252, 0.012), (0.236, -0.004), (0.166, 0.010), (0.158, 0.165), (0.168, 0.236), (0.0, 0.248),
        ]
    else:
        h_prof = [(0.250, 0.012), (0.165, 0.022), (0.168, 0.235), (0.0, 0.245)]
    hat = lathe(h_prof, seg)
    if lod < 2:
        # Subtle curved wave in the brim for storybook charm
        ha = np.arctan2(hat["v"][:, 0], hat["v"][:, 2])
        brim_m = sstep(0.16, 0.25, np.hypot(hat["v"][:, 0], hat["v"][:, 2]))
        hat["v"][:, 1] += 0.018 * np.cos(ha * 2.0 + 0.5) * brim_m
    is_band = (hat["v"][:, 1] > 0.015) & (hat["v"][:, 1] < 0.068) & (np.hypot(hat["v"][:, 0], hat["v"][:, 2]) < 0.185)
    paint(hat, "teal", fam="metal")
    if lod == 0:
        paint(hat, slot="accent", fam="wool", where=is_band)
    hat = xf(wobble(hat, 0.004, 0.11, 6), tuple(HEAD + A(-0.022, FACE * 0.62, -0.028)), rot=(-0.18, 0.0, 0.21))
    parts.append(hat)

    # Expressive waving stick arms with forked twig fingers at near level
    for sx, lift in ((1, 0.31), (-1, 0.16)):
        a0 = A(sx * 0.28, 0.87, 0.02)
        a1 = a0 + A(sx * 0.31, lift, 0.04)
        arm = [tuple(a0), tuple((a0 + a1) / 2 + A(0, 0.032, 0.01)), tuple(a1)] if lod < 2 else [tuple(a0), tuple(a1)]
        parts.append(paint(tube(arm, [0.026, 0.019, 0.013] if lod < 2 else [0.025, 0.013], Q(4, 3, 3)), "timber", fam="wood"))
        if lod == 0:
            for dx, dy, dz in ((0.095, 0.105, 0.010), (0.045, 0.125, -0.035)):
                parts.append(paint(tube([tuple(a1 - A(sx * 0.03, 0.01, 0)), tuple(a1 + A(sx * dx, dy, dz))], [0.012, 0.006], 3), "timber", fam="wood"))

    p = join(parts)
    bake_ao(p, ground=0.0, dist=0.40, rays=Q(32, 24, 16), strength=0.75)
    return p


def sockets():
    return {"top": (0.0, 1.62, 0.0)}
