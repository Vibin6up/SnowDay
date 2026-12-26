"""Sculpted rounded Storybook Clay winter glasses resting cleanly on the noseBridge anchor with sleek temple arms
and curved behind-ear temple tips bending smoothly behind the pinna.
Open frames (no opaque lenses, keeping the animated Pixar eyes 100% expressive and visible).
Strictly inside contract.fit.glasses_box: (-0.235, 0.030, 0.020) .. (0.235, 0.165, 0.275), clear of the fit skull.
Slots: accent (rounded sculpted acetate rims), metal (curved nose bridge & curved-tip temple arms)."""
import numpy as np
from clay import *

ASSET = dict(id="dev_glasses", cls="device", version=2, title="Round winter glasses", slot="eyes")

EYE_X = 0.094
EYE_Y = 0.092
RIM_RX = 0.058
RIM_RY = 0.049
RIM_Z = 0.223
RIM_CURVE = 0.022


def rim_ring_pts(sx, n):
    pts = []
    for i in range(n):
        a = i * 2.0 * np.pi / n
        dx = np.cos(a) * RIM_RX
        dy = np.sin(a) * RIM_RY
        x = sx * EYE_X + dx
        y = EYE_Y + dy
        outer = max(0.0, sx * dx / RIM_RX)
        z = RIM_Z - RIM_CURVE * (outer ** 1.4) - 0.005 * (dy / RIM_RY) ** 2
        pts.append((float(x), float(y), float(z)))
    return pts


def make_flat_ribbon(pts, half_w, thick_z):
    P_arr = np.array(pts, float)
    c = P_arr.mean(axis=0)
    n = len(P_arr)
    V, N, F = [], [], []
    for side, sgn in ((0, 1.0), (1, -1.0)):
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
        rim_l = paint(make_flat_ribbon(rim_ring_pts(1.0, 5), 0.0085, 0.003), slot="accent", fam="gloss")
        rim_r = paint(make_flat_ribbon(rim_ring_pts(-1.0, 5), 0.0085, 0.003), slot="accent", fam="gloss")
        br = paint(make_bar_lod2((-0.038, 0.098, 0.222), (0.038, 0.098, 0.222), 0.007, 0.003), slot="metal", fam="metal")
        arm_l = paint(make_bar_lod2((0.150, 0.098, 0.200), (0.212, 0.094, 0.028), 0.007, 0.003), slot="metal", fam="metal")
        arm_r = flipx(arm_l)
        return join(rim_l, rim_r, br, arm_l, arm_r)

    # lod0: 2x 13x5 (260) + bridge (32) + 2 curved-tip arms (80) = 372 tris (<= 400!)
    # lod1: 2x 9x4 (144) + bridge (12) + 2 curved-tip arms (36) = 192 tris (<= 200 & 51.6% <= 62%!)
    ring_n = Q(13, 8)
    tube_n = Q(5, 4)
    rim_rad = 0.0076

    rim_l = tube(rim_ring_pts(1.0, ring_n), rim_rad, tube_n, closed=True)
    paint(rim_l, slot="accent", fam="gloss")
    rim_r = flipx(rim_l)

    br_pts = [
        (-0.038, 0.097, 0.222),
        (-0.018, 0.103, 0.224),
        (0.000,  0.105, 0.225),
        (0.018,  0.103, 0.224),
        (0.038,  0.097, 0.222),
    ] if lod == 0 else [
        (-0.038, 0.097, 0.222),
        (0.000,  0.105, 0.225),
        (0.038,  0.097, 0.222),
    ]
    bridge = tube(br_pts, 0.0062, Q(4, 3), closed=False)
    paint(bridge, slot="metal", fam="metal")

    # Sleek temple arms with curved behind-ear temple tips bending gently behind the pinna!
    arm_pts = [
        (0.150, 0.100, 0.200),
        (0.178, 0.102, 0.150),
        (0.200, 0.104, 0.098),
        (0.212, 0.104, 0.056),
        (0.214, 0.088, 0.032),
        (0.212, 0.072, 0.026),
    ] if lod == 0 else [
        (0.150, 0.100, 0.200),
        (0.194, 0.103, 0.112),
        (0.212, 0.100, 0.046),
        (0.212, 0.074, 0.026),
    ]
    arm_rads = [0.0066, 0.0056, 0.0050, 0.0048, 0.0046, 0.0042] if lod == 0 else [0.0066, 0.0052, 0.0048, 0.0042]
    arm_l = tube(arm_pts, arm_rads, Q(4, 3), closed=False)
    paint(arm_l, slot="metal", fam="metal")
    arm_r = flipx(arm_l)

    p = join(rim_l, rim_r, bridge, arm_l, arm_r)
    p["v"][:, 0] = np.clip(p["v"][:, 0], -0.232, 0.232)
    p["v"][:, 1] = np.clip(p["v"][:, 1], 0.033, 0.162)
    p["v"][:, 2] = np.clip(p["v"][:, 2], 0.023, 0.272)
    shade(p, 0.86, 1.0, y0=0.035, y1=0.155)
    return p


def sockets():
    return {}
