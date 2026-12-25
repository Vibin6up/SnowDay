"""Floating Starlight Halo: gleaming golden halo ring hovering magically above the head, paired with
a warm inner starlight glow ring and a bold floating 5-point starlight crest centered in front.
Fit `float`: hovers cleanly above open hair and the fit skull (hair keeps its full `open` style).
Slots: hat (gleaming golden halo ring), hat2 (glowing starlight inner ring & 5-point star)."""
import numpy as np
from clay import *
import _rig as G
import kitspec as K

ASSET = dict(id="hat_halo", cls="hat", version=1, title="Starlight halo", slot="head_top", fit="float")
HALO_Y = 0.568                                                     # floats gracefully clear of fit skull & open hair!
HALO_Z = -0.022
MAJOR_R = 0.194


def make_star_5(outer_r=0.062, inner_r=0.026, thick=0.014):
    """Crisp faceted 5-point glowing starlight crest centered at origin facing +Z (20 triangles!)."""
    V = [(0.0, 0.0, thick), (0.0, 0.0, -thick)]
    for k in range(10):
        ang = k * np.pi / 5.0
        r_ = outer_r if k % 2 == 0 else inner_r
        V.append((float(np.sin(ang) * r_), float(np.cos(ang) * r_), 0.0))
    V = np.array(V, float)
    T = []
    for k in range(10):
        i0 = 2 + k
        i1 = 2 + (k + 1) % 10
        T.append((0, i1, i0))
        T.append((1, i0, i1))
    p = part(V, np.zeros_like(V), T)
    return fix_winding(G.recalc_normals(fix_winding(p)))


def make_star_4(outer_r=0.028, inner_r=0.010, thick=0.008):
    """Tiny twinkling 4-point companion star sparkle (16 triangles!)."""
    V = [(0.0, 0.0, thick), (0.0, 0.0, -thick)]
    for k in range(8):
        ang = k * np.pi / 4.0
        r_ = outer_r if k % 2 == 0 else inner_r
        V.append((float(np.sin(ang) * r_), float(np.cos(ang) * r_), 0.0))
    V = np.array(V, float)
    T = []
    for k in range(8):
        i0 = 2 + k
        i1 = 2 + (k + 1) % 8
        T.append((0, i1, i0))
        T.append((1, i0, i1))
    p = part(V, np.zeros_like(V), T)
    return fix_winding(G.recalc_normals(fix_winding(p)))


def build(lod):
    # 1. Outer sculpted golden halo ring (gleaming warm metal)
    n_seg = Q(22, 14, 10)
    r_seg = Q(7, 5, 4)
    ring_pts = [
        (float(np.sin(a) * MAJOR_R), 0.0, float(np.cos(a) * MAJOR_R))
        for a in np.linspace(0.0, 2.0 * np.pi, n_seg, endpoint=False)
    ]
    outer = tube(ring_pts, 0.022, r_seg, closed=True)
    paint(outer, slot="hat", fam="metal")
    shade(outer, 0.88, 1.0, y0=-0.03, y1=0.03)
    parts = [outer]

    # 2. Concentric inner glowing starlight halo ring (emissive glow family, zero z-fighting!)
    if lod < 2:
        in_r = MAJOR_R - 0.034
        in_pts = [
            (float(np.sin(a) * in_r), 0.004, float(np.cos(a) * in_r))
            for a in np.linspace(0.0, 2.0 * np.pi, Q(18, 12), endpoint=False)
        ]
        inner = tube(in_pts, 0.010, Q(5, 4), closed=True)
        paint(inner, slot="hat2", fam="glow")
        parts.append(inner)

    # 3. Prominent floating 5-point starlight emblem at the front-center of the halo!
    star = xf(make_star_5(0.062, 0.027, 0.015), t=(0.0, 0.036, MAJOR_R + 0.008), rot=(0.08, 0.0, 0.0))
    paint(star, slot="hat2", fam="glow")
    parts.append(star)

    # 4. Twin twinkling companion star sparkles flanking the main star (LOD0 only)
    if lod == 0:
        for sx in (1.0, -1.0):
            ang = sx * 0.72
            px = float(np.sin(ang) * (MAJOR_R + 0.016))
            pz = float(np.cos(ang) * (MAJOR_R + 0.016))
            sp = xf(make_star_4(0.028, 0.010, 0.008), t=(px, 0.032, pz), rot=(0.06, ang, 0.0))
            paint(sp, slot="hat2", fam="glow")
            parts.append(sp)

    p = join(parts)
    # Place cleanly above the head with a gentle storybook backward tilt so the star & ring read from the front
    p = xf(p, t=(0.0, HALO_Y, HALO_Z), rot=(-0.12, 0.0, 0.0))
    return p


def sockets():
    return {"top": (0.0, round(HALO_Y + 0.115, 4), round(HALO_Z, 4))}
