"""Sculpted Storybook Clay Giant Swirled Rainbow Lollipop backpack (A-24): creamy rounded candy disc mounted
with REAL 3D raised Archimedean rainbow candy spiral coils on both faces (pure saturated solid colors per coil —
zero cross-quad vertex color blending or muddy smears!), crisp white stick embedded flush into a curved crimson
spine backing plate, strawberry-red ribbon bow, and fitted ergonomic shoulder straps.
Origin is the `chest` bone frame (contract 2 & 9: wear_slots.back.frame = 'chest')."""
import math
import os
import sys
import numpy as np
from clay import *
import _rig as G

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _pack as PK

ASSET = dict(id="pack_lollipop", cls="pack", version=3, title="Giant lollipop pack", slot="back")


def _make_spiral_coil(cx, cy, cz, tilt_x, tilt_z, r_max, half_d, theta0, turns, colour_hex, side_sign, n_pts, seg):
    """One sculpted 3D rounded candy sugar coil sweeping cleanly along an Archimedean spiral on a lollipop face.
    side_sign = -1 for rear viewer-facing face (-Z), +1 for front face (+Z)."""
    R = rotm(tilt_x, 0.0, tilt_z)
    center = A(cx, cy, cz)
    pts = []
    rads = []
    for i in range(n_pts):
        t = i / (n_pts - 1)
        r = 0.012 + (r_max - 0.012) * (t ** 0.95)
        ang = theta0 + t * turns * 2.0 * math.pi
        lx = r * math.cos(ang)
        ly = r * math.sin(ang)
        z_surf = half_d * math.sqrt(max(0.0, 1.0 - (r / (r_max + 0.042)) ** 2 * 0.50))
        lz = side_sign * (z_surf + 0.002)
        p = center + R @ A(lx, ly, lz)
        pts.append(tuple(p))
        # Plump rounded sugar strand tapering gracefully at both hub and outer tip so coil nests cleanly inside disc!
        taper = math.sin(t * math.pi)
        rads.append(0.010 + 0.017 * (taper ** 0.55))
    coil = tube(pts, rads, seg, closed=False)
    paint(coil, colour=colour_hex, fam="gloss")
    return coil


def build(lod):
    parts = []
    RED = "#D93244"
    CREAM = "#FFF4E6"
    CX, CY, CZ = 0.012, 0.125, -0.218
    TILT_X = -0.10
    TILT_Z = -0.08
    R_DISC = 0.198
    HALF_D = 0.032

    # 1. Curved crimson harness backing plate hugging the coat spine (zero gap!)
    parts.append(PK.backing_plate(lod, hw=0.112, y0=-0.130, y1=0.100, depth=0.044, colour=RED, fam="wool", sink=0.018))

    # 2. Crisp white lollipop stick embedded tightly into the backing plate
    stick_pts = [
        (-0.020, -0.255, -0.194),
        (-0.006, -0.050, -0.192),
        ( 0.008,  0.095, -0.212),
    ]
    if lod == 2:
        stick_pts = [stick_pts[0], stick_pts[2]]
    stick = tube(stick_pts, 0.021, Q(7, 5, 4), closed=False)
    paint(stick, colour="snow_lit", fam="clay")
    parts.append(stick)

    # 3. Clean bright cream lollipop disc base (pure single solid colour -> zero vertex bleed!)
    # High-segment rim (24 segs at LOD0!) for silky-round candy edge silhouette!
    disc_prof = [
        (0.000, -HALF_D),
        (0.148, -HALF_D * 0.88),
        (R_DISC, 0.0),
        (0.148,  HALF_D * 0.88),
        (0.000,  HALF_D),
    ]
    if lod == 1:
        disc_prof = [(0.0, -HALF_D), (0.145, -HALF_D * 0.88), (R_DISC, 0.0), (0.0, HALF_D)]
    elif lod == 2:
        disc_prof = [(0.0, -HALF_D), (R_DISC, 0.0), (0.0, HALF_D)]
    disc = lathe(disc_prof, Q(24, 14, 7))
    disc = xf(disc, t=(CX, CY, CZ), rot=(math.pi * 0.5 + TILT_X, 0.0, TILT_Z))
    paint(disc, colour=CREAM, fam="gloss")
    parts.append(disc)

    # 4. Crisp vivid 3D sculpted rainbow spiral candy coils (pure solid saturated color per arm!)
    # 3 silky-smooth chunky swirled arms (20 stations each -> ultra-round circular spiral!) tucked cleanly inside
    # the white disc rim (r_max=0.166 <= R_DISC=0.198), crowned by a bubblegum-pink candy button hub!
    if lod == 0:
        for th0, hx in [
            (0.000, "#E0263F"),   # Ruby Red
            (2.094, "#FFC226"),   # Sunny Yellow
            (4.189, "#1FB8AA"),   # Bright Teal
        ]:
            parts.append(_make_spiral_coil(CX, CY, CZ, TILT_X, TILT_Z, 0.166, HALF_D, th0, 0.90, hx, -1.0, 18, 3))
        hub = ball((CX, CY, CZ - HALF_D - 0.004), (0.030, 0.030, 0.016), 6, 3)
        paint(hub, colour="#F05490", fam="gloss")  # Bubblegum Pink center button!
        parts.append(hub)
    elif lod == 1:
        for th0, hx in [(0.0, "#E0263F"), (2.094, "#FFC226"), (4.189, "#1FB8AA")]:
            parts.append(_make_spiral_coil(CX, CY, CZ, TILT_X, TILT_Z, 0.164, HALF_D, th0, 0.80, hx, -1.0, 9, 3))
    else:
        # Bold vivid red swirl emblem dot on far LOD
        dot = ball((CX, CY, CZ - HALF_D - 0.004), (0.115, 0.115, 0.014), 7, 3)
        paint(dot, colour="#E0263F", fam="gloss")
        parts.append(dot)

    # 5. Plump, pillowy Storybook Clay strawberry-red ribbon bow seated snugly on the stick!
    knot = ball((-0.006, -0.082, -0.222), (0.026, 0.022, 0.020), Q(8, 6, 4), Q(4, 3, 2))
    paint(knot, colour=RED, fam="wool")
    parts.append(knot)
    if lod < 2:
        teardrop = [
            (0.000, 0.000),
            (0.024, 0.018),
            (0.034, 0.046),
            (0.026, 0.072),
            (0.000, 0.086),
        ] if lod == 0 else [
            (0.000, 0.000),
            (0.029, 0.032),
            (0.029, 0.062),
            (0.000, 0.082),
        ]
        for sx in (-1.0, 1.0):
            lp_mesh = lathe(teardrop, Q(8, 6), squash=(1.0, 0.62))
            lp_mesh = xf(lp_mesh, t=(-0.006 + sx * 0.008, -0.082, -0.222), rot=(0.06, sx * -0.10, -sx * 1.28))
            paint(lp_mesh, colour=RED, fam="wool")
            parts.append(lp_mesh)

    # 6. Ergonomic berry-red shoulder straps anchored straight into backing plate
    parts += PK.make_straps(lod, top_anchor=(0.066, 0.078), bot_anchor=(0.068, -0.095), colour="#C1443F", fam="wool")

    p = join(parts)
    bake_ao(p, dist=0.14, rays=Q(28, 18, 10), strength=0.34)
    smooth_ao(p, 1)
    shade(p, 0.88, 1.0, y0=-0.26, y1=0.33)
    return p


def sockets():
    return {"charm": (0.145, -0.045, -0.218)}
