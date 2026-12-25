"""Cool winter sunglasses (Wayfarer-inspired shades): bold angular-rounded sculpted frames, glossy dark
tinted reflective lenses, metallic bridge & corner hinge studs, and sleek tapered temple arms.
Strictly inside contract.fit.glasses_box: (-0.235, 0.030, 0.020) .. (0.235, 0.165, 0.275), clear of the fit skull.
Slots: accent (bold shades frames), metal (bridge, hinge studs & sleek temple arms); lenses use `ink` (fam `gloss`)."""
import numpy as np
from clay import *
import _rig as G
import kitspec as K

ASSET = dict(id="dev_shades", cls="device", version=1, title="Cool winter shades", slot="eyes")

# Anchors in head space: noseBridge=(0, 0.092, 0.217), eyeL=(0.096, 0.088, 0.182)
# Strictly inside glasses_box: x in [-0.235, 0.235], y in [0.030, 0.165], z in [0.020, 0.275]
EYE_X = 0.094
EYE_Y = 0.093
RIM_Z = 0.240


def wayfarer_pts(sx, lod):
    """Stylized trapezoidal-rounded Wayfarer sunglasses outline on side sx (+1 left, -1 right)."""
    # Local (u, v) in [-1, 1] where u > 0 is toward outer temple, v > 0 is top brow edge
    if lod == 0:
        uv = [
            (-0.92,  0.86), ( 0.00,  0.96), ( 0.96,  1.02),
            ( 1.04,  0.42), ( 0.88, -0.58), ( 0.36, -0.96),
            (-0.36, -0.94), (-0.84, -0.48), (-0.98,  0.22),
        ]
    elif lod == 1:
        uv = [
            (-0.92,  0.86), ( 0.05,  0.96), ( 0.98,  1.00),
            ( 0.94, -0.45), ( 0.30, -0.95), (-0.52, -0.88), (-0.94,  0.10),
        ]
    else:
        uv = [
            (-0.92,  0.88), ( 0.96,  1.00), ( 0.88, -0.60),
            ( 0.00, -0.95), (-0.86, -0.52),
        ]
    rx, ry = 0.062, 0.044
    pts = []
    for u, v in uv:
        dx = sx * u * rx
        dy = v * ry
        x = sx * EYE_X + dx
        y = EYE_Y + dy
        outer = max(0.0, u)
        z = RIM_Z - 0.018 * (outer ** 1.45) - 0.004 * (v ** 2)
        pts.append((float(x), float(y), float(z)))
    return pts


def make_lens_plate(pts, back_off=0.004):
    """Closed double-sided dark glossy lens filling a sunglasses frame loop cleanly."""
    P = np.array(pts, float)
    c = P.mean(axis=0)
    # Gently dome the lens center forward for glossy Pixar catchlights!
    c_fwd = c + A(0.0, 0.0, 0.005)
    c_bak = c - A(0.0, 0.0, back_off)
    n = len(P)
    V, N, F = [], [], []
    # Front fan
    V.append(c_fwd)
    N.append(A(0.0, 0.0, 1.0))
    for p in P:
        V.append(p + A(0.0, 0.0, 0.001))
        N.append(A(0.0, 0.0, 1.0))
    for i in range(n):
        j = (i + 1) % n
        F.append((0, 1 + i, 1 + j))
    # Back fan
    b0 = len(V)
    V.append(c_bak)
    N.append(A(0.0, 0.0, -1.0))
    for p in P:
        V.append(p - A(0.0, 0.0, back_off))
        N.append(A(0.0, 0.0, -1.0))
    for i in range(n):
        j = (i + 1) % n
        F.append((b0, b0 + 1 + j, b0 + 1 + i))
    p = part(V, N, F)
    p = G.recalc_normals(fix_winding(p))
    paint(p, colour="ink", fam="gloss")
    return p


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
        # Strict device lod2 budget = 60 tris! 2x 5-sided double-sided lenses (20) + brow bar (4) + 2 arms (8) = 32 tris!
        lens_l = make_lens_plate(wayfarer_pts(1.0, 2))
        lens_r = flipx(lens_l)
        brow = paint(make_bar_lod2((-0.156, 0.132, 0.234), (0.156, 0.132, 0.234), 0.009, 0.004), slot="accent", fam="shell")
        arm_l = paint(make_bar_lod2((0.154, 0.122, 0.220), (0.214, 0.104, 0.028), 0.009, 0.004), slot="metal", fam="metal")
        arm_r = flipx(arm_l)
        return join(lens_l, lens_r, brow, arm_l, arm_r)

    # 1. Bold sculpted Wayfarer sunglasses frames
    pts_l = wayfarer_pts(1.0, lod)
    rim_l = tube(pts_l, 0.0095, Q(4, 3), closed=True)
    paint(rim_l, slot="accent", fam="shell")
    rim_r = flipx(rim_l)

    # 2. Glossy dark tinted reflective lenses
    lens_l = make_lens_plate(pts_l)
    lens_r = flipx(lens_l)

    # 3. Bold sculpted brow bridge spanning across noseBridge (0, 0.092, 0.217)
    br_pts = [
        (-0.042, 0.116, 0.240),
        ( 0.000, 0.122, 0.244),
        ( 0.042, 0.116, 0.240),
    ]
    bridge = tube(br_pts, 0.0082, Q(4, 3), closed=False)
    paint(bridge, slot="accent", fam="shell")

    # 4. Sleek tapered sunglasses temple arms sweeping cleanly back to z=0.028 (strictly inside glasses_box!)
    arm_pts = [
        (0.154, 0.124, 0.222),
        (0.188, 0.118, 0.165),
        (0.210, 0.110, 0.095),
        (0.218, 0.100, 0.028),
    ] if lod == 0 else [
        (0.154, 0.124, 0.222),
        (0.202, 0.114, 0.118),
        (0.216, 0.100, 0.028),
    ]
    arm_rads = [0.0092, 0.0076, 0.0064, 0.0054] if lod == 0 else [0.0092, 0.0068, 0.0054]
    arm_l = tube(arm_pts, arm_rads, Q(4, 3), closed=False)
    paint(arm_l, slot="metal", fam="metal")
    arm_r = flipx(arm_l)

    parts = [rim_l, rim_r, lens_l, lens_r, bridge, arm_l, arm_r]

    if lod == 0:
        # Classic Wayfarer metallic wing rivets at both outer brow corners
        riv_l = ball((0.148, 0.132, 0.232), (0.009, 0.005, 0.006), 5, 3)
        paint(riv_l, slot="metal", fam="metal")
        parts += [riv_l, flipx(riv_l)]

    p = join(parts)
    shade(p, 0.85, 1.0, y0=0.04, y1=0.16)
    return p


def sockets():
    return {}
