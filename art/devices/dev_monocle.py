"""Gleaming golden-rimmed monocle with smooth catenary draped golden chain hugging the cheek contour cleanly to behind the ear.
Strictly inside contract.fit.glasses_box: (-0.235, 0.030, 0.020) .. (0.235, 0.165, 0.275), clear of the fit skull.
Slots: metal (gleaming golden rim, gallery lug & smooth draped chain)."""
import numpy as np
from clay import *

ASSET = dict(id="dev_monocle", cls="device", version=2, title="Golden monocle", slot="eyes")

EYE_X = 0.094
EYE_Y = 0.092
RIM_R = 0.055
RIM_Z = 0.224
RIM_CURVE = 0.022


def monocle_ring_pts(n):
    pts = []
    for i in range(n):
        a = i * 2.0 * np.pi / n
        dx = np.cos(a) * RIM_R
        dy = np.sin(a) * RIM_R * 0.96
        x = EYE_X + dx
        y = EYE_Y + dy
        outer = max(0.0, dx / RIM_R)
        z = RIM_Z - RIM_CURVE * (outer ** 1.4) - 0.005 * (dy / RIM_R) ** 2
        pts.append((float(x), float(y), float(z)))
    return pts


def make_flat_ribbon(pts, half_w, thick_z):
    P_arr = np.array(pts, float)
    c = P_arr.mean(axis=0)
    n = len(P_arr)
    V, N, F = [], [], []
    for sgn in (1.0, -1.0):
        base = len(V)
        for p in P_arr:
            d = p - c
            d[2] = 0.0
            d /= max(np.linalg.norm(d), 1e-6)
            V.append(p + d * half_w + A(0.0, 0.0, sgn * thick_z))
            N.append(A(0.0, 0.0, sgn))
        for p in P_arr:
            d = p - c
            d[2] = 0.0
            d /= max(np.linalg.norm(d), 1e-6)
            V.append(p - d * half_w + A(0.0, 0.0, sgn * thick_z))
            N.append(A(0.0, 0.0, sgn))
        for i in range(n):
            j = (i + 1) % n
            o0, o1 = base + i, base + j
            i0, i1 = base + n + i, base + n + j
            if sgn > 0:
                F += [(o0, o1, i0), (o1, i1, i0)]
            else:
                F += [(o0, i0, o1), (o1, i0, i1)]
    return fix_winding(part(V, N, F))


def make_bar_lod2(a, b, half_h, thick):
    a, b = A(*a), A(*b)
    ab = b - a
    up = A(0.0, half_h, 0.0)
    nrm = np.cross(ab, up)
    nrm /= max(np.linalg.norm(nrm), 1e-6)
    V, N, F = [], [], []
    for sgn in (1.0, -1.0):
        base = len(V)
        off = nrm * (sgn * thick)
        V += [a - up + off, b - up + off, b + up + off, a + up + off]
        N += [nrm * sgn] * 4
        if sgn > 0:
            F += [(base, base + 1, base + 2), (base, base + 2, base + 3)]
        else:
            F += [(base, base + 2, base + 1), (base, base + 3, base + 2)]
    return fix_winding(part(V, N, F))


def _catenary_chain(n):
    """Smooth mathematical catenary curve hugging outside the cheek back to ear top (never stabbing skull!)."""
    pts = []
    for i in range(n):
        t = i / (n - 1)
        # Parameterize smoothly from outer lug (0.151, 0.090, 0.201) to ear top (0.214, 0.096, 0.026)
        z = lerp(0.201, 0.026, t)
        # Smooth graceful catenary droop peaking gently at t=0.45 (y=0.044)
        sag = np.sin(np.pi * t) ** 1.05
        y = lerp(0.090, 0.096, t) - 0.048 * sag
        # Bulge smoothly outward to clear cheek contour cleanly
        x = lerp(0.151, 0.214, t ** 0.72) + 0.008 * sag
        pts.append((float(x), float(y), float(z)))
    return pts


def build(lod):
    if lod == 2:
        rim = paint(make_flat_ribbon(monocle_ring_pts(6), 0.0085, 0.003), slot="metal", fam="metal")
        ch1 = paint(make_bar_lod2((0.150, 0.090, 0.202), (0.186, 0.046, 0.125), 0.005, 0.003), slot="metal", fam="metal")
        ch2 = paint(make_bar_lod2((0.186, 0.046, 0.125), (0.214, 0.094, 0.026), 0.005, 0.003), slot="metal", fam="metal")
        return join(rim, ch1, ch2)

    # lod0: 16x5 closed rim (160) + lug (24) + 12-pt x 4-seg smooth catenary (88) + 4 tiny beads (48) = 320 tris (<= 400!)
    # lod1: 10x4 closed rim (80) + lug (16) + 7-pt x 4-seg smooth catenary (48) = 144 tris (<= 200 & 45% <= 62%!)
    rim = tube(monocle_ring_pts(Q(16, 10)), 0.0075, Q(5, 4), closed=True)
    paint(rim, slot="metal", fam="metal")

    # Ornate outer gallery eyelet lug fastening chain smoothly to rim
    lug = ball((0.150, 0.092, 0.203), (0.010, 0.012, 0.009), Q(6, 4), Q(3, 3))
    paint(lug, slot="metal", fam="metal")

    chain_pts = _catenary_chain(Q(12, 7))
    chain = tube(chain_pts, 0.0038, 4, closed=False)
    paint(chain, slot="metal", fam="metal")

    parts = [rim, lug, chain]
    if lod == 0:
        for idx in (2, 5, 8):
            bd = ball(chain_pts[idx], 0.0060, 4, 3)
            paint(bd, slot="metal", fam="metal")
            parts.append(bd)

    p = join(parts)
    p["v"][:, 0] = np.clip(p["v"][:, 0], -0.232, 0.232)
    p["v"][:, 1] = np.clip(p["v"][:, 1], 0.033, 0.162)
    p["v"][:, 2] = np.clip(p["v"][:, 2], 0.024, 0.272)
    shade(p, 0.86, 1.0, y0=0.036, y1=0.155)
    return p


def sockets():
    return {}
