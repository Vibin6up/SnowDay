"""Cool winter sunglasses (Wayfarer-inspired shades): smooth rounded-corner sculpted frames (no chunky octagon facets!),
glossy dark tinted reflective lenses, metallic corner hinge studs, and temple arms with curved behind-ear tips.
Strictly inside contract.fit.glasses_box: (-0.235, 0.030, 0.020) .. (0.235, 0.165, 0.275), clear of the fit skull.
Slots: accent (bold shades frames), metal (hinge studs & curved-tip temple arms); lenses use `ink` (fam `gloss`)."""
import numpy as np
from clay import *
import _rig as G

ASSET = dict(id="dev_shades", cls="device", version=2, title="Cool winter shades", slot="eyes")

EYE_X = 0.094
EYE_Y = 0.093
RIM_Z = 0.226


def wayfarer_pts(sx, lod):
    """Smooth rounded-bottom Wayfarer sunglasses outline (zero chunky facets!)."""
    if lod == 0:
        uv = [
            (-0.92,  0.84), (-0.12,  0.96), ( 0.78,  1.00),
            ( 1.02,  0.66), ( 1.01, -0.02), ( 0.80, -0.62),
            ( 0.36, -0.94), (-0.24, -0.95), (-0.70, -0.72),
            (-0.96, -0.22), (-0.98,  0.34),
        ]
    elif lod == 1:
        uv = [
            (-0.92,  0.86), ( 0.05,  0.96), ( 0.96,  0.98),
            ( 0.98, -0.18), ( 0.52, -0.86), (-0.18, -0.95), (-0.78, -0.66), (-0.96,  0.22),
        ]
    else:
        uv = [
            (-0.92,  0.88), ( 0.96,  1.00), ( 0.88, -0.58),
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
        z = RIM_Z - 0.025 * (outer ** 1.45) - 0.004 * (v ** 2)
        pts.append((float(x), float(y), float(z)))
    return pts


def make_lens_plate(pts, back_off=0.004):
    P = np.array(pts, float)
    c = P.mean(axis=0)
    c_fwd = c + A(0.0, 0.0, 0.005)
    c_bak = c - A(0.0, 0.0, back_off)
    n = len(P)
    V, N, F = [], [], []
    V.append(c_fwd)
    N.append(A(0.0, 0.0, 1.0))
    for p in P:
        V.append(p + A(0.0, 0.0, 0.001))
        N.append(A(0.0, 0.0, 1.0))
    for i in range(n):
        j = (i + 1) % n
        F.append((0, 1 + i, 1 + j))
    b0 = len(V)
    V.append(c_bak)
    N.append(A(0.0, 0.0, -1.0))
    for p in P:
        V.append(p - A(0.0, 0.0, back_off))
        N.append(A(0.0, 0.0, -1.0))
    for i in range(n):
        j = (i + 1) % n
        F.append((b0, b0 + 1 + j, b0 + 1 + i))
    p = G.recalc_normals(fix_winding(part(V, N, F)))
    paint(p, colour="ink", fam="gloss")
    return p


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
        lens_l = make_lens_plate(wayfarer_pts(1.0, 2))
        lens_r = flipx(lens_l)
        brow = paint(make_bar_lod2((-0.154, 0.132, 0.218), (0.154, 0.132, 0.218), 0.009, 0.004), slot="accent", fam="shell")
        arm_l = paint(make_bar_lod2((0.154, 0.122, 0.200), (0.212, 0.104, 0.028), 0.009, 0.004), slot="metal", fam="metal")
        arm_r = flipx(arm_l)
        return join(lens_l, lens_r, brow, arm_l, arm_r)

    pts_l = wayfarer_pts(1.0, lod)
    rim_l = tube(pts_l, 0.0090, Q(4, 3), closed=True)
    paint(rim_l, slot="accent", fam="shell")
    rim_r = flipx(rim_l)

    lens_l = make_lens_plate(pts_l)
    lens_r = flipx(lens_l)

    br_pts = [
        (-0.042, 0.116, 0.226),
        ( 0.000, 0.122, 0.229),
        ( 0.042, 0.116, 0.226),
    ]
    bridge = tube(br_pts, 0.0080, Q(4, 3), closed=False)
    paint(bridge, slot="accent", fam="shell")

    # Sleek tapered temple arms curving smoothly down behind the ear pinna!
    arm_pts = [
        (0.154, 0.124, 0.200),
        (0.184, 0.118, 0.148),
        (0.204, 0.112, 0.096),
        (0.214, 0.106, 0.056),
        (0.216, 0.088, 0.032),
        (0.214, 0.072, 0.026),
    ] if lod == 0 else [
        (0.154, 0.124, 0.200),
        (0.198, 0.114, 0.110),
        (0.214, 0.102, 0.046),
        (0.214, 0.074, 0.026),
    ]
    arm_rads = [0.0088, 0.0074, 0.0064, 0.0058, 0.0054, 0.0048] if lod == 0 else [0.0088, 0.0066, 0.0058, 0.0048]
    arm_l = tube(arm_pts, arm_rads, Q(4, 3), closed=False)
    paint(arm_l, slot="metal", fam="metal")
    arm_r = flipx(arm_l)

    parts = [rim_l, rim_r, lens_l, lens_r, bridge, arm_l, arm_r]

    if lod == 0:
        riv_l = ball((0.148, 0.132, 0.210), (0.0085, 0.0048, 0.0055), 5, 3)
        paint(riv_l, slot="metal", fam="metal")
        parts += [riv_l, flipx(riv_l)]

    p = join(parts)
    p["v"][:, 0] = np.clip(p["v"][:, 0], -0.232, 0.232)
    p["v"][:, 1] = np.clip(p["v"][:, 1], 0.033, 0.162)
    p["v"][:, 2] = np.clip(p["v"][:, 2], 0.023, 0.272)
    shade(p, 0.85, 1.0, y0=0.04, y1=0.16)
    return p


def sockets():
    return {}
