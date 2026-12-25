"""Sculpted Pixar clay kid-sized snowmobile: curvy painted hood & rear fenders (tintable via
slots `main` & `trim`), rubber track tunnel with bogie wheels, tinted curved icy-blue windscreen,
wide glowing headlight bar, plush contoured saddle, ergonomic handlebars, and twin front steering skis."""
import math
import numpy as np
from clay import *

ASSET = dict(id="ride_snowmobile", cls="ride", version=1, title="Pixar clay winter snowmobile")


def _sbox(c, h, rot=None):
    hx, hy, hz = h
    V, N = [], []
    for sx in (-1, 1):
        for sy in (-1, 1):
            for sz in (-1, 1):
                V.append([sx * hx, sy * hy, sz * hz])
                ln = math.sqrt(3.0)
                N.append([sx / ln, sy / ln, sz / ln])
    T = [
        (4, 6, 7), (4, 7, 5), (0, 1, 3), (0, 3, 2),
        (2, 3, 7), (2, 7, 6), (0, 4, 5), (0, 5, 1),
        (1, 5, 7), (1, 7, 3), (0, 2, 6), (0, 6, 4),
    ]
    return xf(fix_winding(part(np.array(V, float), np.array(N, float), np.array(T, np.int64))), c, rot=rot)


def _front_ski(x_off, lod):
    """Compact turned-up front steering ski grounded at y = 0.0."""
    nz = Q(6, 4, 3)
    hx, hy, L = 0.125, 0.028, 1.24
    prof = [(-hx, -hy), (hx, -hy), (hx * 0.9, hy), (-hx * 0.9, hy)]
    m = len(prof)
    V, N, T = [], [], []
    for i, u in enumerate(np.linspace(0.0, 1.0, nz + 1)):
        k = max(0.0, (u - 0.72) / 0.28)
        z = 0.96 + (u - 0.5) * L - 0.08 * k * k
        y = hy + 0.16 * k * k
        w_sc = math.sqrt(max(0.15, 1.0 - 0.85 * k * k))
        for px, py in prof:
            V.append([x_off + px * w_sc, y + py, z])
            ln = math.hypot(px / hx, py / hy) or 1.0
            N.append([(px / hx) / ln, (py / hy) / ln, 0.0])
    for i in range(nz):
        for k in range(m):
            kn = (k + 1) % m
            a, b = i * m + k, i * m + kn
            c, d = (i + 1) * m + k, (i + 1) * m + kn
            T += [(a, c, b), (b, c, d)]
    for ei, sz in ((0, -1.0), (nz, 1.0)):
        bi = len(V)
        ring = V[ei * m:(ei + 1) * m]
        V.append([sum(p[0] for p in ring) / m, sum(p[1] for p in ring) / m, sum(p[2] for p in ring) / m])
        N.append([0.0, 0.0, sz])
        for p in ring:
            V.append(list(p)); N.append([0.0, 0.0, sz])
        for k in range(m):
            kn = (k + 1) % m
            tri = (bi, bi + 1 + k, bi + 1 + kn)
            T.append(tri if sz > 0 else tri[::-1])
    return fix_winding(part(np.array(V, float), np.array(N, float), np.array(T, np.int64)))


def build(lod):
    parts = []

    # 1. Wide rubber rear track tunnel & bogie wheels (grounded at y = 0.0)
    parts.append(paint(_sbox((0.0, 0.17, -0.56), (0.28, 0.17, 0.62)), "coal", fam="clay"))
    if lod < 2:
        for sx in (-1, 1):
            for wz, rad in ((-1.02, 0.13), (-0.56, 0.10), (-0.08, 0.13)):
                wh = xf(lathe([(rad, -0.025), (rad, 0.025), (0.0, 0.025)], Q(8, 5)), (sx * 0.29, rad + 0.02, wz), rot=(0, 0, -sx * math.pi / 2))
                parts.append(paint(wh, slot="trim" if rad > 0.11 else "metal", fam="metal"))

    # 2. Sculpted curvy painted chassis, nose hood & side fenders (slot `main` + `trim` stripe)
    parts.append(paint(_sbox((0.0, 0.38, -0.52), (0.33, 0.12, 0.76)), slot="main", fam="shell"))
    # Plush curvy sculpted nose cowling
    hood = ball((0.0, 0.48, 0.78), (0.52, 0.34, 0.66), Q(14, 9, 6), Q(8, 6, 4))
    # Taper front nose downward sleekly
    f_mask = np.maximum(0.0, (hood["v"][:, 2] - 0.78) / 0.66)
    hood["v"][:, 1] -= 0.14 * f_mask * f_mask
    hood["v"][:, 0] *= (1.0 - 0.14 * f_mask * f_mask)
    paint(hood, slot="main", fam="shell")
    # Center racing stripe along top of hood
    stripe = (np.abs(hood["v"][:, 0]) < 0.11) & (hood["v"][:, 1] > 0.50)
    if lod < 2:
        paint(hood, slot="trim", fam="shell", where=stripe)
    parts.append(hood)

    # Flared rear side fenders & trim bars (lod0/1)
    if lod < 2:
        for sx in (-1, 1):
            parts.append(paint(ball((sx * 0.39, 0.42, -0.76), (0.14, 0.16, 0.48), Q(8, 6), Q(5, 4)), slot="main", fam="shell"))
            parts.append(paint(_sbox((sx * 0.52, 0.43, -0.76), (0.022, 0.045, 0.34)), slot="trim", fam="shell"))

    # 3. Sleek tinted icy-blue curved windscreen
    ws = ball((0.0, 0.68, 0.34), (0.38, 0.24, 0.22), Q(10, 6, 4), Q(5, 4, 3))
    ws["v"][:, 2] = np.minimum(ws["v"][:, 2], 0.42)
    parts.append(paint(ws, "ice", fam="ice"))

    # 4. Wide glowing headlight bar on nose + ruby tail bar
    if lod < 2:
        parts.append(paint(_sbox((0.0, 0.48, 1.38), (0.24, 0.065, 0.06)), "iron", fam="metal"))
    parts.append(paint(_sbox((0.0, 0.48, 1.43), (0.20, 0.045, 0.025)), "window_glow", fam="glow"))
    parts.append(paint(_sbox((0.0, 0.56, -1.28), (0.22, 0.045, 0.03)), "berry", fam="glow"))

    # 5. Plush contoured saddle seat, lumbar backrest & rear cargo box
    parts.append(paint(ball((0.0, 0.52, -0.48), (0.23, 0.11, 0.52), Q(10, 6, 4), Q(6, 4, 3)), slot="boot", fam="wool"))
    if lod < 2:
        parts.append(paint(ball((0.0, 0.68, -0.96), (0.24, 0.15, 0.09), Q(8, 5), Q(4, 3)), slot="boot", fam="wool"))
    parts.append(paint(_sbox((0.0, 0.56, -1.16), (0.27, 0.11, 0.13)), slot="trim", fam="clay"))

    # 6. Steering column, handlebars, grips & crossbar pad
    parts.append(paint(tube([(0.0, 0.62, 0.36), (0.0, 0.85, 0.06)], 0.038, Q(6, 4, 3)), "iron", fam="metal"))
    parts.append(paint(tube([(-0.36, 0.85, 0.06), (0.36, 0.85, 0.06)], 0.028, Q(6, 4, 3)), "tin", fam="metal"))
    if lod < 2:
        for sx in (-1, 1):
            parts.append(paint(tube([(sx * 0.20, 0.85, 0.06), (sx * 0.36, 0.85, 0.06)], 0.044, Q(6, 4)), "coal", fam="clay"))
            parts.append(paint(ball((sx * 0.37, 0.85, 0.06), 0.046, Q(5, 4), 3), slot="trim", fam="clay"))
        parts.append(paint(_sbox((0.0, 0.855, 0.06), (0.11, 0.034, 0.038)), "iron", fam="clay"))

    # 7. Wide footwells + twin front steering skis on suspension struts
    for sx in (-1, 1):
        if lod < 2:
            parts.append(paint(_sbox((sx * 0.43, 0.23, -0.22), (0.17, 0.032, 0.52)), "iron", fam="clay"))
        parts.append(paint(_front_ski(sx * 0.66, lod), slot="trim", fam="gloss"))
        parts.append(paint(tube([(sx * 0.66, 0.05, 0.90), (sx * 0.34, 0.44, 0.78)], 0.042, Q(6, 4, 3)), "iron", fam="metal"))
        if lod == 0:
            parts.append(paint(ball((sx * 0.66, 0.07, 0.90), (0.065, 0.048, 0.095), 6, 4), "brass", fam="metal"))

    # Rear snow flap
    if lod < 2:
        parts.append(paint(_sbox((0.0, 0.24, -1.26), (0.26, 0.11, 0.018), rot=(0.28, 0.0, 0.0)), "coal", fam="clay"))

    p = join(parts)
    lo_y = p["v"][:, 1].min()
    if abs(lo_y) > 1e-4:
        p["v"][:, 1] -= lo_y
    bake_ao(p, ground=0.0, dist=0.45, rays=Q(22, 16, 10), strength=0.60)
    return p


def sockets():
    return {
        "seat": (0.0, 0.58, -0.48),
        "gripL": (0.28, 0.85, 0.06),
        "gripR": (-0.28, 0.85, 0.06),
        "footL": (0.42, 0.26, -0.14),
        "footR": (-0.42, 0.26, -0.14),
        "petSeat": (0.0, 0.67, -1.16),
        "lamp": (0.0, 0.48, 1.44),
    }
