"""Sculpted Storybook Clay Giant Candy Cane backpack (A-24): oversized glossy peppermint-striped hooked candy cane
with TRUE HELICAL SPLIT-SEAM STRIPES (zero zig-zag vertex interpolation, silky-smooth diagonal barber-pole candy
bands wrapping continuously from base tip around the curved hook!), mounted tightly flush into a curved evergreen
spine backing plate, tied with a puffy emerald holiday bow and ribbon tails, plus ergonomic shoulder straps.
Origin is the `chest` bone frame (contract 2 & 9: wear_slots.back.frame = 'chest')."""
import math
import os
import sys
import numpy as np
from clay import *
import _rig as G

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _pack as PK

ASSET = dict(id="pack_candycane", cls="pack", version=3, title="Giant candy cane pack", slot="back")


def _make_helical_cane(pts, radius, seg, turns, red_hex, white_hex, lod):
    """Build a parallel-transport swept tube whose cross-section TWISTS continuously along the curve tangent
    following the exact helix angle. Every alternating stripe band uses its own unshared vertices (keeping
    exact smooth cylindrical normals!), guaranteeing razor-crisp, zero-blur, zero-zigzag diagonal peppermint
    stripes from bottom tip all the way around the J-hook."""
    Pt = np.array(pts, float)
    m = len(Pt)
    # Smooth central tangents along the J-hook
    T = np.gradient(Pt, axis=0)
    T /= np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-9)
    # Cumulative arc length for uniform helix pitch around both stem & hook!
    ds = np.linalg.norm(Pt[1:] - Pt[:-1], axis=1)
    arc = np.concatenate([[0.0], np.cumsum(ds)])
    total_len = float(arc[-1])

    # Parallel-transport base frame (no sudden twist jumps!)
    ref = A(0.0, 0.0, 1.0)
    X0 = np.cross(ref, T[0])
    X0 /= max(float(np.linalg.norm(X0)), 1e-9)
    X = np.zeros_like(Pt)
    Y = np.zeros_like(Pt)
    x = X0
    for i in range(m):
        x = x - T[i] * float(x @ T[i])
        xl = float(np.linalg.norm(x))
        if xl < 1e-6:
            x = np.cross(A(1.0, 0.0, 0.0), T[i])
            xl = max(float(np.linalg.norm(x)), 1e-9)
        x = x / xl
        X[i] = x
        Y[i] = np.cross(T[i], x)

    # Smooth rounded candy radius taper at very ends so caps close organically
    r_arr = np.full(m, float(radius))
    r_arr[0] = radius * 0.72
    r_arr[-1] = radius * 0.72

    # Build one unshared smooth-normal quad per (ring segment, stripe facet) — or group per stripe!
    # Grouping per alternating stripe quadrant (seg must be a multiple of 4: 4 stripes around -> R, W, R, W)
    c_red = A(*P.hx(red_hex))
    c_white = A(*P.hx(white_hex))
    parts = []
    n_stripes = 4  # R, W, R, W (bold classic candy cane ratio!)
    sub = max(1, seg // n_stripes)  # facets per stripe (e.g. seg=8 -> 2 curved facets per stripe)

    # Twist angle phi(s) advances steadily with arc length
    twist_rate = (turns * 2.0 * math.pi) / max(total_len, 1e-6)

    for st in range(n_stripes):
        is_red = (st % 2) == 0
        col = c_red if is_red else c_white
        V = []
        N = []
        F = []
        cols = sub + 1
        for i in range(m):
            phi_base = arc[i] * twist_rate + (st * 2.0 * math.pi / n_stripes)
            for j in range(cols):
                a = phi_base + (j / sub) * (2.0 * math.pi / n_stripes)
                nrm = X[i] * math.cos(a) + Y[i] * math.sin(a)
                V.append(Pt[i] + nrm * r_arr[i])
                N.append(nrm)
        for i in range(m - 1):
            for j in range(sub):
                a0 = i * cols + j
                a1 = a0 + 1
                b0 = (i + 1) * cols + j
                b1 = b0 + 1
                F.append((a0, b0, a1))
                F.append((a1, b0, b1))
        # Rounded dome cap slices at start & end continuing each stripe's crisp color!
        for end_i, sgn in ((0, -1.0), (m - 1, 1.0)):
            c_idx = len(V)
            V.append(Pt[end_i] + T[end_i] * (sgn * r_arr[end_i] * 0.55))
            N.append(T[end_i] * sgn)
            for j in range(sub):
                v0 = end_i * cols + j
                v1 = v0 + 1
                F.append((v0, v1, c_idx) if sgn < 0 else (v1, v0, c_idx))
        sp = part(np.array(V), np.array(N), F)
        sp = fix_winding(sp)
        # Preserve true cylindrical smooth normals after winding check
        paint(sp, colour=col, fam="gloss")
        parts.append(sp)

    return join(parts)


def build(lod):
    parts = []
    RED = "#DC2436"
    WHITE = "#FFF5EA"
    GREEN = "#1F7A48"

    # 1. Curved evergreen backing harness plate hugging the coat spine (zero gap!)
    parts.append(PK.backing_plate(lod, hw=0.112, y0=-0.125, y1=0.115, depth=0.044, colour=GREEN, fam="wool", sink=0.018))

    # 2. Oversized diagonal J-hook peppermint candy cane with TRUE helical split-seam stripes!
    # Smoothly sampled spline along stem + curved hook; seg=8 (2 smooth facets per R/W stripe) on LOD0!
    n_stem = Q(14, 7, 3)
    n_hook = Q(10, 6, 3)
    stem = [(0.0, -0.30 + 0.44 * (i / n_stem), 0.0) for i in range(n_stem)]
    hook_r = 0.092
    hook = [
        (hook_r - hook_r * math.cos(math.pi * (i / n_hook)),
         0.14 + hook_r * math.sin(math.pi * (i / n_hook)),
         0.0)
        for i in range(n_hook + 1)
    ]
    hook.append((2.0 * hook_r, 0.100, 0.0))
    raw = stem + hook
    ang = -0.34
    ca, sa = math.cos(ang), math.sin(ang)
    pts = []
    for x, y, _ in raw:
        px = (x * ca - y * sa) - 0.044
        py = (x * sa + y * ca) + 0.020
        pz = -0.204 - max(0.0, py - 0.10) * 0.22
        pts.append((px, py, pz))

    cane = _make_helical_cane(
        pts,
        radius=Q(0.046, 0.045, 0.044),
        seg=Q(8, 8, 4),
        turns=2.35,
        red_hex=RED,
        white_hex=WHITE,
        lod=lod,
    )
    parts.append(cane)

    # 3. Plump, pillowy Storybook Clay emerald-green ribbon bow (zero sharp creases or flat polygons!)
    knot = ball((-0.028, 0.012, -0.256), (0.028, 0.024, 0.022), Q(8, 6, 4), Q(4, 3, 2))
    paint(knot, colour=GREEN, fam="wool")
    parts.append(knot)

    if lod < 2:
        # Smooth sculpted teardrop bow cushions tilted slightly upward/outward on each side of the knot
        teardrop = [
            (0.000, 0.000),
            (0.022, 0.016),
            (0.036, 0.044),
            (0.034, 0.072),
            (0.018, 0.090),
            (0.000, 0.096),
        ] if lod == 0 else [
            (0.000, 0.000),
            (0.032, 0.036),
            (0.032, 0.072),
            (0.000, 0.094),
        ]
        for sx in (-1.0, 1.0):
            lp_mesh = lathe(teardrop, Q(8, 6), squash=(1.0, 0.62))
            # Rotate +Y tip outward left/right (+/- 1.24 rad) & gently angle forward slightly into knot
            lp_mesh = xf(lp_mesh, t=(-0.028 + sx * 0.010, 0.012, -0.256), rot=(0.06, sx * -0.10, -sx * 1.28))
            paint(lp_mesh, colour=GREEN, fam="wool")
            parts.append(lp_mesh)
        if lod == 0:
            # Soft gently curved rounded ribbon tails draping cleanly below the bow
            for sx in (-1.0, 1.0):
                tail = tube([
                    (-0.028 + sx * 0.008, 0.002, -0.254),
                    (-0.028 + sx * 0.024, -0.034, -0.260),
                    (-0.028 + sx * 0.042, -0.068, -0.260),
                    (-0.028 + sx * 0.056, -0.098, -0.256),
                ], [0.013, 0.016, 0.015, 0.011], 5, closed=False)
                paint(tail, colour=GREEN, fam="wool")
                parts.append(tail)

    # 4. Ergonomic peppermint-red shoulder straps anchored straight into backing plate
    parts += PK.make_straps(lod, top_anchor=(0.066, 0.088), bot_anchor=(0.068, -0.092), colour="#B8303C", fam="wool")

    p = join(parts)
    bake_ao(p, dist=0.14, rays=Q(28, 18, 10), strength=0.38)
    smooth_ao(p, 1)
    shade(p, 0.86, 1.0, y0=-0.28, y1=0.28)
    return p


def sockets():
    return {"charm": (0.145, -0.085, -0.204)}
