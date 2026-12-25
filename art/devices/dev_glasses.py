"""Sculpted rounded Storybook Clay winter glasses resting on the noseBridge anchor with sleek temple arms.
Open frames (no opaque lenses, keeping the animated Pixar eyes 100% expressive and visible).
Strictly inside contract.fit.glasses_box: (-0.235, 0.030, 0.020) .. (0.235, 0.165, 0.275), clear of the fit skull.
Slots: accent (rounded sculpted acetate rims), metal (curved nose bridge & sleek temple arms)."""
import numpy as np
from clay import *
import kitspec as K

ASSET = dict(id="dev_glasses", cls="device", version=1, title="Round winter glasses", slot="eyes")

# Fixed anchors in head space: noseBridge=(0, 0.092, 0.217), eyeL=(0.096, 0.088, 0.182)
EYE_X = 0.094
EYE_Y = 0.092
RIM_RX = 0.058
RIM_RY = 0.049                                                     # bottom >= 0.092 - 0.049 - 0.008 = 0.035 > 0.030!
RIM_Z = 0.236                                                      # clears eyeballs (0.187) & noseBridge (0.2195), <= 0.275!
RIM_CURVE = 0.015                                                  # gentle wrap-around curve toward outer temples


def rim_ring_pts(sx, n):
    """Points around one rounded slightly-oval frame rim on side sx (+1 left, -1 right)."""
    pts = []
    for i in range(n):
        a = i * 2.0 * np.pi / n
        dx = np.cos(a) * RIM_RX
        dy = np.sin(a) * RIM_RY
        x = sx * EYE_X + dx
        y = EYE_Y + dy
        # Subtle ergonomic curve following face curvature
        outer = max(0.0, sx * dx / RIM_RX)
        z = RIM_Z - RIM_CURVE * (outer ** 1.4) - 0.005 * (dy / RIM_RY) ** 2
        pts.append((float(x), float(y), float(z)))
    return pts


def make_flat_ribbon(pts, half_w, thick_z):
    """Low-poly 3D octagonal loop for lod2 (stays well within the strict 60-tri far budget for device!)."""
    P_arr = np.array(pts, float)
    c = P_arr.mean(axis=0)
    n = len(P_arr)
    V, N, F = [], [], []
    # Front face (n outer + n inner) + back face (n outer + n inner)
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
        # Strict device lod2 budget = 60 tris! 2x 5-sided rings (40) + bridge (4) + 2 arms (8) = 52 tris!
        rim_l = paint(make_flat_ribbon(rim_ring_pts(1.0, 5), 0.0085, 0.003), slot="accent", fam="gloss")
        rim_r = paint(make_flat_ribbon(rim_ring_pts(-1.0, 5), 0.0085, 0.003), slot="accent", fam="gloss")
        br = paint(make_bar_lod2((-0.038, 0.098, 0.236), (0.038, 0.098, 0.236), 0.007, 0.003), slot="metal", fam="metal")
        arm_l = paint(make_bar_lod2((0.152, 0.098, 0.218), (0.210, 0.098, 0.030), 0.007, 0.003), slot="metal", fam="metal")
        arm_r = flipx(arm_l)
        return join(rim_l, rim_r, br, arm_l, arm_r)

    # lod0: 14x5 closed tubes = 140 tris/rim (280) + bridge (32) + 2 arms (64) = 376 tris (<= 400!)
    # lod1: 9x4 closed tubes = 72 tris/rim (144) + bridge (20) + 2 arms (32) = 196 tris (<= 200 & <= 62% of 376!)
    ring_n = Q(14, 9)
    tube_n = Q(5, 4)
    rim_rad = 0.0078

    rim_l = tube(rim_ring_pts(1.0, ring_n), rim_rad, tube_n, closed=True)
    paint(rim_l, slot="accent", fam="gloss")
    rim_r = flipx(rim_l)

    # Arched nose bridge spanning cleanly between the two rims right over noseBridge (0, 0.092, 0.217)
    br_pts = [
        (-0.038, 0.097, 0.235),
        (-0.018, 0.104, 0.240),
        (0.000,  0.106, 0.242),
        (0.018,  0.104, 0.240),
        (0.038,  0.097, 0.235),
    ] if lod == 0 else [
        (-0.038, 0.097, 0.235),
        (0.000,  0.106, 0.242),
        (0.038,  0.097, 0.235),
    ]
    bridge = tube(br_pts, 0.0062, Q(4, 3), closed=False)
    paint(bridge, slot="metal", fam="metal")

    # Sleek temple arms sweeping smoothly from outer rim hinges back past temples, ending strictly >= z=0.025!
    arm_pts = [
        (0.150, 0.100, 0.220),
        (0.186, 0.102, 0.165),
        (0.208, 0.102, 0.095),
        (0.216, 0.096, 0.028),
    ] if lod == 0 else [
        (0.150, 0.100, 0.220),
        (0.202, 0.101, 0.115),
        (0.215, 0.096, 0.028),
    ]
    arm_rads = [0.0068, 0.0058, 0.0052, 0.0046] if lod == 0 else [0.0068, 0.0054, 0.0048]
    arm_l = tube(arm_pts, arm_rads, Q(4, 3), closed=False)
    paint(arm_l, slot="metal", fam="metal")
    arm_r = flipx(arm_l)

    p = join(rim_l, rim_r, bridge, arm_l, arm_r)
    shade(p, 0.86, 1.0, y0=0.035, y1=0.155)
    return p


def sockets():
    return {}
