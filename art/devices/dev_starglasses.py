"""Playful 5-point star-shaped winter glasses: crisp sculpted 5-point golden star rims framing both
eyes (open frames so the animated Pixar eyes stay 100% expressive and visible!), arched golden nose
bridge, and sleek tapered temple arms.
Strictly inside contract.fit.glasses_box: (-0.235, 0.030, 0.020) .. (0.235, 0.165, 0.275), clear of the fit skull.
Slots: metal (gleaming golden 5-point star rims & nose bridge), accent (sleek temple arms)."""
import numpy as np
from clay import *
import kitspec as K

ASSET = dict(id="dev_starglasses", cls="device", version=1, title="Star-shaped winter glasses", slot="eyes")

# Anchors in head space: noseBridge=(0, 0.092, 0.217), eyeL=(0.096, 0.088, 0.182)
# Strictly inside glasses_box: x in [-0.235, 0.235], y in [0.030, 0.165], z in [0.020, 0.275]
EYE_X = 0.095
EYE_Y = 0.095
STAR_R_OUT = 0.060                                                 # top <= 0.095 + 0.060 + 0.006 = 0.161 < 0.165!
STAR_R_IN = 0.031                                                  # bottom >= 0.095 - 0.049 - 0.006 = 0.040 > 0.030!
RIM_Z = 0.238
RIM_CURVE = 0.015


def star_ring_pts(sx):
    """10-point 5-star contour around eye sx (+1 left, -1 right), curved gently around the face."""
    pts = []
    for k in range(10):
        # Start at top star peak (pi/2) and step 36 degrees per alternating outer/inner vertex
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
    """Minimal front-facing 10-point star ribbon for lod2 (20 tris per star -> 52 tris total <= 60!)."""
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
        o0, o1 = i, j
        i0, i1 = n + i, n + j
        F += [(o0, o1, i0), (o1, i1, i0)]
    return fix_winding(part(V, N, F))


def make_bar_lod2(a, b, half_h, thick):
    """Minimal 4-triangle double-sided bar for lod2 bridge/temples."""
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
        # Strict device lod2 budget = 60 tris! 2x 10-pt star ribbons (40) + bridge (4) + 2 arms (8) = 52 tris!
        rim_l = paint(make_star_ribbon_lod2(star_ring_pts(1.0), 0.0085), slot="metal", fam="metal")
        rim_r = flipx(rim_l)
        br = paint(make_bar_lod2((-0.044, 0.106, 0.239), (0.044, 0.106, 0.239), 0.006, 0.003), slot="metal", fam="metal")
        arm_l = paint(make_bar_lod2((0.150, 0.112, 0.224), (0.212, 0.100, 0.030), 0.007, 0.003), slot="accent", fam="shell")
        arm_r = flipx(arm_l)
        return join(rim_l, rim_r, br, arm_l, arm_r)

    # lod0: 2x 10*5*2 (200) + bridge (40) + 2 arms (64) + 2 corner studs (32) = 336 tris (<= 400!)
    # lod1: 2x 10*3*2 (120) + bridge (18) + 2 arms (36) = 174 tris (<= 200 & 51.8% <= 62%!)
    tube_n = Q(5, 3)
    rim_rad = 0.0066

    rim_l = tube(star_ring_pts(1.0), rim_rad, tube_n, closed=True)
    paint(rim_l, slot="metal", fam="metal")
    rim_r = flipx(rim_l)

    # Arched golden nose bridge connecting the inner upper star points right above noseBridge
    br_pts = [
        (-0.046, 0.106, 0.238),
        (-0.022, 0.112, 0.242),
        ( 0.000, 0.114, 0.244),
        ( 0.022, 0.112, 0.242),
        ( 0.046, 0.106, 0.238),
    ] if lod == 0 else [
        (-0.046, 0.106, 0.238),
        ( 0.000, 0.114, 0.244),
        ( 0.046, 0.106, 0.238),
    ]
    bridge = tube(br_pts, 0.0060, Q(4, 3), closed=False)
    paint(bridge, slot="metal", fam="metal")

    # Sleek tapered temple arms sweeping from outer upper star tips back to z=0.028 (strictly inside glasses_box!)
    arm_pts = [
        (0.150, 0.113, 0.224),
        (0.186, 0.110, 0.166),
        (0.208, 0.106, 0.096),
        (0.216, 0.098, 0.028),
    ] if lod == 0 else [
        (0.150, 0.113, 0.224),
        (0.202, 0.108, 0.118),
        (0.215, 0.098, 0.028),
    ]
    arm_rads = [0.0068, 0.0058, 0.0052, 0.0046] if lod == 0 else [0.0068, 0.0054, 0.0048]
    arm_l = tube(arm_pts, arm_rads, Q(4, 3), closed=False)
    paint(arm_l, slot="accent", fam="shell")
    arm_r = flipx(arm_l)

    parts = [rim_l, rim_r, bridge, arm_l, arm_r]
    if lod == 0:
        # Tiny glossy sparkle star-hinge studs on the outer star points
        stud_l = ball((0.150, 0.113, 0.226), 0.0085, 5, 3)
        paint(stud_l, slot="accent", fam="gloss")
        parts += [stud_l, flipx(stud_l)]

    p = join(parts)
    # Clamp safety check strictly inside glasses_box
    p["v"][:, 0] = np.clip(p["v"][:, 0], -0.232, 0.232)
    p["v"][:, 1] = np.clip(p["v"][:, 1], 0.034, 0.162)
    p["v"][:, 2] = np.clip(p["v"][:, 2], 0.024, 0.272)
    shade(p, 0.86, 1.0, y0=0.036, y1=0.160)
    return p


def sockets():
    return {}
