"""Gleaming golden-rimmed monocle with delicate draped golden chain:
classic rounded beveled golden eye frame resting over the kid's left eye (open frame so the
animated Pixar eye stays 100% expressive!), sculpted outer gallery eyelet lug, and a graceful
beaded golden chain looping smoothly back along the temple.
Strictly inside contract.fit.glasses_box: (-0.235, 0.030, 0.020) .. (0.235, 0.165, 0.275), clear of the fit skull.
Slots: metal (gleaming golden rim, gallery lug & delicate chain)."""
import numpy as np
from clay import *
import kitspec as K

ASSET = dict(id="dev_monocle", cls="device", version=1, title="Golden monocle", slot="eyes")

# Anchors in head space: noseBridge=(0, 0.092, 0.217), eyeL=(0.096, 0.088, 0.182)
# Strictly inside glasses_box: x in [-0.235, 0.235], y in [0.030, 0.165], z in [0.020, 0.275]
EYE_X = 0.094
EYE_Y = 0.092
RIM_R = 0.055                                                      # y in [0.037, 0.147] + 0.008 -> [0.031, 0.155]
RIM_Z = 0.238
RIM_CURVE = 0.014


def monocle_ring_pts(n):
    """Circular golden monocle rim centered on the left eye (+X), gently following face curvature."""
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
    """Low-poly double-sided octagonal monocle loop for lod2 (<= 60 tris budget!)."""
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


def build(lod):
    if lod == 2:
        # Strict device lod2 budget = 60 tris! 6-sided double-sided ring (24) + 2-segment draped chain (8) = 32 tris!
        rim = paint(make_flat_ribbon(monocle_ring_pts(6), 0.0085, 0.003), slot="metal", fam="metal")
        ch1 = paint(make_bar_lod2((0.150, 0.090, 0.222), (0.186, 0.044, 0.165), 0.005, 0.003), slot="metal", fam="metal")
        ch2 = paint(make_bar_lod2((0.186, 0.044, 0.165), (0.214, 0.088, 0.032), 0.005, 0.003), slot="metal", fam="metal")
        return join(rim, ch1, ch2)

    # lod0: 16x6 closed rim (192) + lug (24) + 8-pt x 4-seg chain (64) + 4 chain beads (64) = 344 tris (<= 400!)
    # lod1: 10x4 closed rim (80) + lug (16) + 5-pt x 4-seg chain (40) = 136 tris (<= 200 & 39.5% <= 62%!)
    rim = tube(monocle_ring_pts(Q(16, 10)), 0.0076, Q(6, 4), closed=True)
    paint(rim, slot="metal", fam="metal")

    # Ornate outer gallery eyelet lug where the golden chain fastens to the monocle rim
    lug = ball((0.152, 0.092, 0.222), (0.011, 0.013, 0.009), Q(6, 4), Q(3, 3))
    paint(lug, slot="metal", fam="metal")

    # Graceful swooping golden monocle chain draping along the cheek/temple (strictly inside glasses_box!)
    chain_pts = [
        (0.154, 0.088, 0.220),
        (0.164, 0.064, 0.206),
        (0.175, 0.046, 0.182),
        (0.186, 0.040, 0.150),
        (0.197, 0.046, 0.114),
        (0.206, 0.062, 0.080),
        (0.212, 0.078, 0.052),
        (0.215, 0.090, 0.030),
    ] if lod == 0 else [
        (0.154, 0.088, 0.220),
        (0.174, 0.046, 0.182),
        (0.192, 0.042, 0.130),
        (0.208, 0.066, 0.074),
        (0.215, 0.090, 0.030),
    ]
    chain = tube(chain_pts, 0.0038, 4, closed=False)
    paint(chain, slot="metal", fam="metal")

    parts = [rim, lug, chain]
    if lod == 0:
        # Delicate gold chain beads along the graceful drape for charming Pixar light catch!
        for idx in (1, 3, 5, 6):
            bd = ball(chain_pts[idx], 0.0068, 4, 3)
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
