"""Playful 5-point star-shaped winter glasses: enlarged crisp golden 5-point star rims clearing pupils & irises
cleanly (~22% bigger inner opening!), arched golden nose bridge, and sleek temple arms with curved behind-ear tips.
Strictly inside contract.fit.glasses_box: (-0.235, 0.030, 0.020) .. (0.235, 0.165, 0.275), clear of the fit skull.
Slots: metal (gleaming golden star rims & nose bridge), accent (sleek temple arms with curved ear tips)."""
import numpy as np
from clay import *

ASSET = dict(id="dev_starglasses", cls="device", version=2, title="Star-shaped winter glasses", slot="eyes")

# Enlarged star openings (~22% larger inner radius) framing the entire expressive Pixar eyes cleanly!
EYE_X = 0.095
EYE_Y = 0.093
STAR_R_OUT = 0.066                                                 # top <= 0.093 + 0.066 + 0.0055 = 0.1645 < 0.165!
STAR_R_IN = 0.039                                                  # bottom >= 0.093 - 0.053 - 0.0055 = 0.0345 > 0.030!
RIM_Z = 0.226
RIM_CURVE = 0.023


def star_ring_pts(sx):
    pts = []
    for k in range(10):
        a = np.pi * 0.5 + k * np.pi / 5.0
        r = STAR_R_OUT if (k % 2 == 0) else STAR_R_IN
        dx = np.cos(a) * r
        dy = np.sin(a) * r
        x = sx * EYE_X + dx
        y = EYE_Y + dy
        outer = max(0.0, sx * dx / STAR_R_OUT)
        z = RIM_Z - RIM_CURVE * (outer ** 1.4) - 0.004 * (dy / STAR_R_OUT) ** 2
        pts.append((float(x), float(y), float(z)))
    return pts


def make_star_ribbon_lod2(pts, half_w):
    P_arr = np.array(pts, float)
    c = P_arr.mean(axis=0)
    n = len(P_arr)
    V, N, F = [], [], []
    for p in P_arr:
        d = p - c
        d[2] = 0.0
        d /= max(np.linalg.norm(d), 1e-6)
        V.append(p + d * half_w)
        N.append(A(0.0, 0.0, 1.0))
    for p in P_arr:
        d = p - c
        d[2] = 0.0
        d /= max(np.linalg.norm(d), 1e-6)
        V.append(p - d * half_w)
        N.append(A(0.0, 0.0, 1.0))
    for i in range(n):
        j = (i + 1) % n
        F += [(i, j, n + i), (j, n + j, n + i)]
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
        rim_l = paint(make_star_ribbon_lod2(star_ring_pts(1.0), 0.0078), slot="metal", fam="metal")
        rim_r = flipx(rim_l)
        br = paint(make_bar_lod2((-0.044, 0.106, 0.226), (0.044, 0.106, 0.226), 0.006, 0.003), slot="metal", fam="metal")
        arm_l = paint(make_bar_lod2((0.156, 0.112, 0.203), (0.212, 0.098, 0.028), 0.007, 0.003), slot="accent", fam="shell")
        arm_r = flipx(arm_l)
        p = join(rim_l, rim_r, br, arm_l, arm_r)
        p["v"][:, 0] = np.clip(p["v"][:, 0], -0.232, 0.232)
        p["v"][:, 1] = np.clip(p["v"][:, 1], 0.033, 0.163)
        p["v"][:, 2] = np.clip(p["v"][:, 2], 0.023, 0.272)
        return p

    # lod0: 2x 10*5*2 (200) + bridge (32) + 2 curved-tip arms (80) + 2 corner studs (32) = 344 tris (<= 400!)
    # lod1: 2x 10*3*2 (120) + bridge (18) + 2 curved-tip arms (36) = 174 tris (<= 200 & 50.6% <= 62%!)
    tube_n = Q(5, 3)
    rim_rad = 0.0056

    rim_l = tube(star_ring_pts(1.0), rim_rad, tube_n, closed=True)
    paint(rim_l, slot="metal", fam="metal")
    rim_r = flipx(rim_l)

    br_pts = [
        (-0.046, 0.106, 0.225),
        (-0.022, 0.112, 0.227),
        ( 0.000, 0.114, 0.228),
        ( 0.022, 0.112, 0.227),
        ( 0.046, 0.106, 0.225),
    ] if lod == 0 else [
        (-0.046, 0.106, 0.225),
        ( 0.000, 0.114, 0.228),
        ( 0.046, 0.106, 0.225),
    ]
    bridge = tube(br_pts, 0.0056, Q(4, 3), closed=False)
    paint(bridge, slot="metal", fam="metal")

    # Sleek tapered temple arms curving gracefully down behind the ear pinna (staying strictly >= z=0.024!)
    arm_pts = [
        (0.156, 0.113, 0.203),
        (0.184, 0.112, 0.152),
        (0.204, 0.110, 0.100),
        (0.214, 0.106, 0.056),
        (0.216, 0.088, 0.032),
        (0.214, 0.072, 0.026),
    ] if lod == 0 else [
        (0.156, 0.113, 0.203),
        (0.198, 0.110, 0.112),
        (0.214, 0.100, 0.046),
        (0.214, 0.074, 0.026),
    ]
    arm_rads = [0.0064, 0.0056, 0.0050, 0.0048, 0.0046, 0.0042] if lod == 0 else [0.0064, 0.0052, 0.0048, 0.0042]
    arm_l = tube(arm_pts, arm_rads, Q(4, 3), closed=False)
    paint(arm_l, slot="accent", fam="shell")
    arm_r = flipx(arm_l)

    parts = [rim_l, rim_r, bridge, arm_l, arm_r]
    if lod == 0:
        stud_l = ball((0.156, 0.113, 0.205), 0.0076, 5, 3)
        paint(stud_l, slot="accent", fam="gloss")
        parts += [stud_l, flipx(stud_l)]

    p = join(parts)
    p["v"][:, 0] = np.clip(p["v"][:, 0], -0.232, 0.232)
    p["v"][:, 1] = np.clip(p["v"][:, 1], 0.033, 0.163)
    p["v"][:, 2] = np.clip(p["v"][:, 2], 0.023, 0.272)
    shade(p, 0.86, 1.0, y0=0.036, y1=0.160)
    return p


def sockets():
    return {}
