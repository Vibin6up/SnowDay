"""Snowy wooden village bench: cozy Storybook Clay park bench with warm chamfered timber seat and backrest slats,
curved wrought-iron side frames with scrolled armrests, and soft asymmetric pressed snow pillows along the
backrest and seat corner."""
import math
import numpy as np
from clay import *

ASSET = dict(id="prop_bench", cls="prop_small", version=1, title="Snowy wooden village bench")


def _plank(w, h, d, c, rot=(0.0, 0.0, 0.0), lod=0):
    """Softly beveled timber plank (low-poly box with subtle chamfered silhouette)."""
    # Build via swept 6-sided/4-sided prism along X so it's super clean & triangle-light
    hx, hy, hz = w * 0.5, h * 0.5, d * 0.5
    if lod == 0:
        # Chamfered cross-section in YZ (8 verts per end, 16 tris for sides + 12 for caps = 28 tris)
        b = min(hy, hz) * 0.28
        prof = [
            (-hy + b, -hz), (hy - b, -hz), (hy, -hz + b), (hy, hz - b),
            (hy - b, hz), (-hy + b, hz), (-hy, hz - b), (-hy, -hz + b),
        ]
    else:
        prof = [(-hy, -hz), (hy, -hz), (hy, hz), (-hy, hz)]
    m = len(prof)
    xs = [-hx, 0.0, hx] if lod == 0 else [-hx, hx]
    nx = len(xs)
    V, N, T = [], [], []
    for xi, x in enumerate(xs):
        for y, z in prof:
            V.append([x, y, z])
            # Smooth outward normal in YZ
            ln = math.hypot(y / max(hy, 1e-4), z / max(hz, 1e-4)) or 1.0
            N.append([0.0, (y / max(hy, 1e-4)) / ln, (z / max(hz, 1e-4)) / ln])
    for xi in range(nx - 1):
        for k in range(m):
            kn = (k + 1) % m
            a, b_ = xi * m + k, xi * m + kn
            c_, d_ = (xi + 1) * m + k, (xi + 1) * m + kn
            T += [(a, c_, b_), (b_, c_, d_)]
    # End caps (separate verts so end normals point +-X cleanly)
    for sx, x in ((-1.0, -hx), (1.0, hx)):
        base_i = len(V)
        V.append([x, 0.0, 0.0])
        N.append([sx, 0.0, 0.0])
        for y, z in prof:
            V.append([x, y, z])
            N.append([sx, 0.0, 0.0])
        for k in range(m):
            kn = (k + 1) % m
            tri = (base_i, base_i + 1 + k, base_i + 1 + kn)
            T.append(tri if sx > 0 else tri[::-1])
    p = fix_winding(part(np.array(V, float), np.array(N, float), np.array(T, np.int64)))
    if lod == 0:
        wobble(p, 0.004, 0.35, 13)
    return xf(p, c, rot=rot)


def build(lod):
    parts = []
    W = 1.88  # total bench width (under 2.6 size limit)

    # 1. Warm timber seat planks (3 at lod0, 2 at lod1, 1 thick slab at lod2)
    if lod == 0:
        seat_z = [(-0.19, 0.145), (-0.01, 0.150), (0.175, 0.145)]
    elif lod == 1:
        seat_z = [(-0.14, 0.21), (0.12, 0.21)]
    else:
        seat_z = [(0.0, 0.46)]
    for i, (sz, sd) in enumerate(seat_z):
        pl = _plank(W, 0.062, sd, (0.0, 0.445, sz), rot=(0.04, 0.0, 0.0), lod=lod)
        parts.append(paint(pl, "timber_light" if i % 2 == 0 else "timber", fam="wood"))

    # 2. Timber backrest slats (2 at lod0/1, 1 at lod2), angled back comfortably
    back_specs = [(0.66, -0.275, 0.145), (0.84, -0.325, 0.155)] if lod < 2 else [(0.75, -0.30, 0.28)]
    for i, (by, bz, bh) in enumerate(back_specs):
        pl = _plank(W, bh, 0.056, (0.0, by, bz), rot=(-0.22, 0.0, 0.0), lod=lod)
        parts.append(paint(pl, "timber" if i == 0 else "timber_light", fam="wood"))

    # 3. Sturdy curved wrought-iron side frames & scrolled armrests grounded at y = 0.0
    for sx in (-1, 1):
        lx = sx * (W * 0.41)
        # Front leg rising into scrolled armrest and continuing back to backrest spine
        arm_pts = [
            (lx, 0.0, 0.24),
            (lx, 0.43, 0.22),
            (lx, 0.62, 0.16),
            (lx, 0.60, -0.24),
        ] if lod < 2 else [(lx, 0.0, 0.22), (lx, 0.44, 0.20), (lx, 0.44, -0.24)]
        leg_f = tube(arm_pts, Q(0.032, 0.032, 0.036), Q(5, 4, 3))
        leg_f["v"][:, 1] = np.maximum(leg_f["v"][:, 1], 0.0)
        parts.append(paint(leg_f, "iron", fam="metal"))

        # Rear leg rising cleanly into the angled backrest support
        back_pts = [
            (lx, 0.0, -0.26),
            (lx, 0.43, -0.24),
            (lx, 0.90, -0.35),
        ]
        leg_b = tube(back_pts, Q(0.034, 0.034, 0.038), Q(5, 4, 3))
        leg_b["v"][:, 1] = np.maximum(leg_b["v"][:, 1], 0.0)
        parts.append(paint(leg_b, "iron", fam="metal"))

        if lod == 0:
            # Horizontal under-seat iron stretcher connecting front and back legs
            brace = tube([(lx, 0.40, 0.22), (lx, 0.40, -0.24)], 0.026, 4)
            parts.append(paint(brace, "iron", fam="metal"))

    # Under-seat center cross-brace for solid construction
    if lod < 2:
        cross = tube([(-W * 0.41, 0.36, -0.02), (W * 0.41, 0.36, -0.02)], 0.024, Q(4, 3))
        parts.append(paint(cross, "timber_dark", fam="wood"))

    # 4. Plush asymmetric snow pillows resting on backrest top & right seat corner
    s_top = U(
        0.045,
        ell((-0.26, 0.925, -0.345), (0.64, 0.056, 0.088), rot=(-0.22, 0.0, 0.02)),
        ell((0.48, 0.920, -0.345), (0.44, 0.050, 0.082), rot=(-0.22, 0.0, -0.02)),
    )
    snow_top = mesh(handmade(s_top, 0.008, 0.22, 5), (-0.98, 0.84, -0.46), (0.98, 1.02, -0.22), Q(160, 74, 32), vox=Q(0.014, 0.018, 0.024))
    parts.append(shade(paint(snow_top, "snow_lit", fam="snow"), 0.88, 1.0))

    if lod < 2:
        s_seat = U(
            0.04,
            ell((0.52, 0.495, 0.04), (0.34, 0.046, 0.20)),
            ell((-0.66, 0.492, -0.10), (0.24, 0.038, 0.14)),
        )
        snow_seat = mesh(handmade(s_seat, 0.006, 0.18, 8), (-0.96, 0.44, -0.28), (0.94, 0.58, 0.28), Q(100, 48), vox=Q(0.015, 0.019))
        parts.append(shade(paint(snow_seat, "snow_lit", fam="snow"), 0.90, 1.0))

    p = join(parts)
    # Guarantee exact grounding at y = 0.0
    lo_y = p["v"][:, 1].min()
    if abs(lo_y) > 1e-4:
        p["v"][:, 1] -= lo_y
    bake_ao(p, ground=0.0, dist=0.35, rays=Q(28, 18, 12), strength=0.68)
    return p


def sockets():
    return {"top": (0.0, 0.48, 0.02)}
