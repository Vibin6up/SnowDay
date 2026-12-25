"""Carved winter trail signpost: Storybook Clay village wayfinder with grounded snowy stone collar,
hand-hewn chamfered timber post with carved finial & snow cap, two staggered directional arrow boards
with painted chevron accents (`accent` & `hat` slots), wrought-iron collar bands, and a little glowing
trail lantern finial."""
import math
import numpy as np
from clay import *

ASSET = dict(id="prop_signpost", cls="prop_small", version=1, title="Carved winter trail signpost")


def _arrow_board(length, h, thick, dir_x=1.0, lod=0):
    """Sculpted wooden arrow plaque pointing along dir_x (+1 right, -1 left), centered near x=0."""
    # Outline in XY: flat tail at -dir_x * 0.28*L, shoulder at +dir_x * 0.56*L, pointed tip at +dir_x * 0.72*L
    x0 = -0.26 * length * dir_x
    x1 = 0.52 * length * dir_x
    xt = 0.74 * length * dir_x
    hh, hz = h * 0.5, thick * 0.5
    pts_2d = [(x0, -hh), (x1, -hh), (xt, 0.0), (x1, hh), (x0, hh)]
    if dir_x < 0:
        pts_2d = pts_2d[::-1]
    m = len(pts_2d)
    V, N, T = [], [], []
    # Front and back faces (+Z and -Z)
    for sz in (1.0, -1.0):
        c_idx = len(V)
        cx = (x0 + x1) * 0.5
        V.append([cx, 0.0, sz * hz])
        N.append([0.0, 0.0, sz])
        for x, y in pts_2d:
            V.append([x, y, sz * hz])
            N.append([0.0, 0.0, sz])
        for k in range(m):
            kn = (k + 1) % m
            tri = (c_idx, c_idx + 1 + k, c_idx + 1 + kn)
            T.append(tri if sz > 0 else tri[::-1])
    # Perimeter rim quads
    for k in range(m):
        kn = (k + 1) % m
        ax, ay = pts_2d[k]
        bx, by = pts_2d[kn]
        ex, ey = bx - ax, by - ay
        ln = math.hypot(ex, ey) or 1.0
        nx, ny = ey / ln, -ex / ln
        b0 = len(V)
        V += [[ax, ay, hz], [bx, by, hz], [bx, by, -hz], [ax, ay, -hz]]
        N += [[nx, ny, 0.0]] * 4
        T += [(b0, b0 + 1, b0 + 2), (b0, b0 + 2, b0 + 3)]
    p = fix_winding(part(np.array(V, float), np.array(N, float), np.array(T, np.int64)))
    if lod == 0:
        wobble(p, 0.004, 0.25, 21 if dir_x > 0 else 27)
    return p


def build(lod):
    parts = []

    # 1. Grounded snow drift & cobblestone plinth at y = 0.0
    base_f = U(
        0.055,
        ell((0.0, 0.05, 0.0), (0.34, 0.14, 0.32)),
        ell((0.12, 0.03, 0.09), (0.22, 0.10, 0.20)),
        ell((-0.14, 0.03, -0.07), (0.20, 0.09, 0.19)),
    )
    drift = floor_cut(mesh(cut(0.01, handmade(base_f, 0.008, 0.16, 4), plane((0, 1, 0), 0.0)), (-0.42, -0.04, -0.40), (0.42, 0.26, 0.40), Q(130, 62, 26), vox=Q(0.014, 0.018, 0.024)))
    parts.append(shade(paint(drift, "snow_lit", fam="snow"), 0.88, 1.0))

    # 2. Hand-hewn tapered timber main post with carved top cap (height ~2.08)
    post_prof = [
        (0.115, 0.0), (0.108, 0.16), (0.095, 0.80), (0.088, 1.65),
        (0.096, 1.94), (0.118, 2.00), (0.070, 2.06), (0.0, 2.12),
    ] if lod < 2 else [(0.112, 0.0), (0.090, 1.96), (0.0, 2.12)]
    post = wobble(lathe(post_prof, Q(8, 6, 4)), 0.005, 0.28, 11)
    # Subtle timber wood shading (darker at ground)
    t_h = sstep(0.0, 1.4, post["v"][:, 1])[:, None]
    paint(post, lerp(A(*P.ROLE_RGB["timber_dark"]), A(*P.ROLE_RGB["timber"]), t_h), fam="wood")
    parts.append(post)

    # 3. Two staggered directional arrow boards pointing right (+X) and left (-X)
    # Upper board pointing right-front
    b1 = _arrow_board(0.92, 0.24, 0.062, dir_x=1.0, lod=lod)
    tip1 = sstep(0.32, 0.50, b1["v"][:, 0])
    paint(b1, "timber_light", fam="wood")
    paint(b1, slot="accent", fam="clay", where=b1["v"][:, 0] > 0.36)
    b1 = xf(b1, (0.14, 1.66, 0.095), rot=(0.0, 0.14, 0.04))
    parts.append(b1)

    # Lower board pointing left-front
    b2 = _arrow_board(0.88, 0.23, 0.060, dir_x=-1.0, lod=lod)
    paint(b2, "timber_light", fam="wood")
    paint(b2, slot="hat", fam="clay", where=b2["v"][:, 0] < -0.34)
    b2 = xf(b2, (-0.12, 1.32, -0.095), rot=(0.0, -0.22, -0.05))
    parts.append(b2)

    # 4. Wrought-iron mounting collars & small warm glowing trail beacon arm (lod 0/1)
    if lod < 2:
        for cy in (1.32, 1.66):
            band = lathe([(0.104, cy - 0.032), (0.108, cy), (0.104, cy + 0.032)], Q(8, 6))
            parts.append(paint(band, "iron", fam="metal"))

    # Little iron bracket + warm glowing amber mini-lantern hanging on front side
    if lod < 2:
        arm = tube([(0.0, 1.88, 0.06), (0.0, 1.92, 0.22), (0.0, 1.86, 0.24)], 0.015, Q(4, 3))
        parts.append(paint(arm, "iron", fam="metal"))
        bulb = ball((0.0, 1.78, 0.24), (0.056, 0.072, 0.056), Q(8, 5), Q(5, 4))
        parts.append(paint(bulb, "window_glow", fam="glow"))
        cap_l = lathe([(0.078, 1.835), (0.038, 1.872), (0.0, 1.890)], Q(7, 5), c=(0.0, 0.0, 0.24))
        parts.append(paint(cap_l, "iron", fam="metal"))

    # 5. Cozy pressed snow caps atop the post finial and upper arrow board
    sn_cap = U(
        0.03,
        ell((0.0, 2.11, 0.0), (0.135, 0.065, 0.132)),
        ell((-0.05, 2.07, 0.05), (0.085, 0.048, 0.082)),
    )
    snow_top = mesh(handmade(sn_cap, 0.006, 0.12, 9), (-0.18, 2.01, -0.18), (0.18, 2.22, 0.18), Q(100, 50, 22), vox=Q(0.010, 0.014, 0.020))
    parts.append(shade(paint(snow_top, "snow_lit", fam="snow"), 0.90, 1.0))

    if lod < 2:
        sn_b = ell((0.22, 1.80, 0.08), (0.28, 0.042, 0.065), rot=(0.0, 0.14, 0.04))
        snow_b = mesh(handmade(sn_b, 0.005, 0.12, 15), (-0.12, 1.74, -0.06), (0.56, 1.88, 0.22), Q(76, 36), vox=Q(0.012, 0.016))
        parts.append(shade(paint(snow_b, "snow_lit", fam="snow"), 0.92, 1.0))

    p = join(parts)
    lo_y = p["v"][:, 1].min()
    if abs(lo_y) > 1e-4:
        p["v"][:, 1] -= lo_y
    bake_ao(p, ground=0.0, dist=0.35, rays=Q(28, 18, 12), strength=0.68)
    return p


def sockets():
    return {
        "top": (0.0, 2.18, 0.0),
        "light": (0.0, 1.78, 0.24),
    }
