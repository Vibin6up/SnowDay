"""Snowman yard decoration: three pressed snowballs, coal eyes and smile, carrot nose, tin-bucket hat, stick arms and
a wool scarf. The scarf takes the palette slot `accent`, so a house theme (D92/D96) can recolour it without a new model."""
import math
import numpy as np
from clay import *

ASSET = dict(id="prop_snowman", cls="prop_small", version=1, title="Snowman yard decoration")
HEAD = A(0.02, 1.235, 0.03)          # centre of the head ball
FACE = 0.232                         # its radius


def on_head(yaw, pitch, lift=0.0):
    d = A(math.sin(yaw) * math.cos(pitch), math.sin(pitch), math.cos(yaw) * math.cos(pitch))
    return HEAD + d * (FACE + lift), d


def dot(yaw, pitch, r, lod):
    """A lump of coal: a low faceted stud pressed into the snow."""
    c, d = on_head(yaw, pitch, -0.006)
    return stud(c, d, r, lod)


def stud(c, d, r, lod):
    t = np.cross(d, A(0, 1, 0)); t /= np.linalg.norm(t)
    b = np.cross(d, t)
    k = Q(5, 3, 3)
    ring = [c + (t * math.cos(a) + b * math.sin(a)) * r for a in np.linspace(0.3, 2 * math.pi + 0.3, k, endpoint=False)]
    if lod == 0:
        v = np.array(ring + [c + d * r * 0.75])
        n = np.array([(p - c) / r * 0.7 + d * 0.7 for p in ring] + [d])
        tri = [(i, (i + 1) % k, k) for i in range(k)]
    else:
        v = np.array([p + d * r * 0.3 for p in ring])
        n = np.tile(d, (k, 1))
        tri = [(0, 1, 2)]
    p = fix_winding(part(v, n / np.linalg.norm(n, axis=1, keepdims=True), tri))
    return paint(p, "coal", fam="clay")


def build(lod):
    body = U(0.060, ell((0, 0.33, 0), (0.44, 0.37, 0.42)), ell((0.01, 0.83, 0.01), (0.325, 0.30, 0.315)))
    body = U(0.045, body, ell(tuple(HEAD), (FACE, FACE * 0.97, FACE)))
    skirt = ell((0.03, -0.070, 0.02), (0.60, 0.125, 0.58))                                  # the drift it stands in
    f = cut(0.012, handmade(U(0.09, body, skirt), 0.010, 0.30, 4), plane((0, 1, 0), 0.0))
    snow = floor_cut(mesh(f, (-0.66, -0.04, -0.64), (0.66, 1.50, 0.64), Q(400, 190, 54), vox=Q(0.012, 0.014, 0.018)))
    paint(snow, "snow_lit", fam="snow")
    shade(snow, 0.86, 1.0)
    parts = [snow]
    # face: two eyes, a five-coal smile (always a smile) and a carrot
    for sx in (1, -1):
        parts.append(dot(sx * 0.36, 0.26, 0.037, lod))
    if lod < 2:
        for i in range(5):
            t = (i - 2) / 2.0
            parts.append(dot(t * 0.44, -0.40 + 0.20 * t * t, 0.024, lod))
        for y in (0.74, 0.90, 1.02) if lod == 0 else (0.76, 0.98):
            d = A(0.05, 0.12, 1.0); d /= np.linalg.norm(d)
            z = 0.01 + 0.315 * math.sqrt(max(0.0, 1 - ((y - 0.83) / 0.30) ** 2)) - 0.004
            parts.append(stud(A(0.02, y, z), d, 0.028, lod))
    c, d = on_head(0.05, 0.02, -0.02)
    tip = c + (d + A(0.10, -0.10, 0)) * 0.20
    carrot = tube([tuple(c), tuple((c + tip) / 2 + A(0, 0.006, 0)), tuple(tip)], [0.040, 0.027, 0.006], Q(6, 5, 3))
    parts.append(paint(carrot, "carrot", fam="clay"))
    # scarf: a fat wool roll where head meets body, one end hanging
    n, m = Q(12, 8, 6), Q(5, 3, 3)
    ring = [(0.015 + math.sin(a) * 0.225, 1.045 + 0.018 * math.sin(a * 2 + 1), 0.02 + math.cos(a) * 0.220) for a in np.linspace(0, 2 * math.pi, n, endpoint=False)]
    scarf = wobble(tube(ring, 0.058, m, closed=True), 0.006, 0.07, 2)
    tail = tube([(0.150, 1.040, 0.190), (0.195, 0.930, 0.250), (0.205, 0.790, 0.285), (0.200, 0.700, 0.300)], [0.050, 0.052, 0.054, 0.040], Q(5, 4, 3))
    tail["v"][:, 2] = 0.285 + (tail["v"][:, 2] - 0.285) * 0.55 + (tail["v"][:, 1] - 0.75) * -0.12       # flat like cloth, not a sausage
    for q in (scarf, tail):
        stripe = (np.sin(q["v"][:, 1] * 62.0 + q["v"][:, 0] * 20.0) > 0.55) * 1.0
        paint(q, slot="accent", slot2="fluff", mix=stripe * (0.9 if q is tail else 0.0), fam="wool")
    parts += [scarf] + ([shade(tail, 0.86, 1.0)] if lod < 2 else [])
    # tin bucket, tipped back
    seg = Q(9, 7, 5)
    bucket = lathe([(0.0, 0.0), (0.168, 0.0), (0.176, 0.012), (0.150, 0.20), (0.142, 0.215), (0.0, 0.222)] if lod < 2 else [(0.170, 0.0), (0.145, 0.215), (0.0, 0.22)], seg)
    bucket = xf(wobble(bucket, 0.004, 0.10, 6), tuple(HEAD + A(-0.015, FACE * 0.60, -0.030)), rot=(-0.20, 0.0, 0.14))
    paint(bucket, "teal", fam="metal")
    parts.append(bucket)
    # stick arms, lifted: he is waving
    for sx, lift in ((1, 0.30), (-1, 0.16)):
        a0 = A(sx * 0.27, 0.90, 0.02)
        a1 = a0 + A(sx * 0.30, lift, 0.04)
        arm = [tuple(a0), tuple((a0 + a1) / 2 + A(0, 0.03, 0.01)), tuple(a1)] if lod < 2 else [tuple(a0), tuple(a1)]
        parts.append(paint(tube(arm, [0.024, 0.019, 0.013] if lod < 2 else [0.024, 0.013], Q(4, 3, 3)), "timber", fam="wood"))
        if lod == 0:
            for k, (dx, dy) in enumerate(((0.10, 0.10),)):
                parts.append(paint(tube([tuple(a1 - A(sx * 0.03, 0.01, 0)), tuple(a1 + A(sx * dx, dy, 0.01 * k))], [0.012, 0.006], 3), "timber", fam="wood"))
    p = join(parts)
    bake_ao(p, ground=0.0, dist=0.40, rays=Q(32, 24, 16), strength=0.75)
    return p


def sockets():
    return {"top": (0.0, 1.62, 0.0)}
