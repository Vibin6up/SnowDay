"""Sculpted Storybook Clay Crystalline Cosmic Starlight Galaxy Jetpack (A-24): curved spine-hugging midnight-indigo
armored core plate with glowing golden starlight crest emblem, twin crystalline cosmic thruster barrels pitched
gently aft & outward away from hips/waist with glowing aurora plasma rings & faceted nose cones, swept aurora
crystal wing-fins, blazing exhaust plumes, and fitted ergonomic cosmic-violet straps.
Origin is the `chest` bone frame (contract 2 & 9: wear_slots.back.frame = 'chest')."""
import math
import os
import sys
import numpy as np
from clay import *
import _rig as G

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _pack as PK

ASSET = dict(id="pack_galaxy", cls="pack", version=2, title="Galaxy jetpack", slot="back")


def make_star(cx, cy, cz, r_out, r_in, half_d):
    pts = []
    for i in range(10):
        a = math.pi * 0.5 + i * math.pi / 5.0
        r = r_out if (i % 2 == 0) else r_in
        pts.append((cx + math.cos(a) * r, cy + math.sin(a) * r))
    V = [(cx, cy, cz + half_d), (cx, cy, cz - half_d)]
    for x, y in pts:
        V.append((x, y, cz))
    V = np.array(V, float)
    T = []
    for i in range(10):
        a = 2 + i
        b = 2 + (i + 1) % 10
        T.append((0, a, b))
        T.append((1, b, a))
    p = part(V, np.zeros_like(V), T)
    G.recalc_normals(p)
    return fix_winding(p)


def build(lod):
    parts = []
    INDIGO = "#241D52"
    NEBULA = "#4A3B9E"
    rot_l = (0.16, 0.0, 0.07)

    # 1. Curved midnight-indigo armored central core harness plate hugging the coat spine (zero gap!)
    parts.append(PK.backing_plate(lod, hw=0.136, y0=-0.125, y1=0.120, depth=0.044, colour=INDIGO, fam="metal", sink=0.018))

    # Glowing golden cosmic star emblem on the center spine (lod0 & lod1)
    if lod < 2:
        star = make_star(0.0, 0.025, -0.212, 0.058, 0.026, 0.016)
        paint(star, colour="gold", fam="glow")
        parts.append(star)

    # 2. Twin midnight-indigo cosmic thruster barrels pitched aft & outward away from hips/waist
    bar_prof = [
        (0.000, -0.195),
        (0.054, -0.192),
        (0.042, -0.145),
        (0.068, -0.126),
        (0.070,  0.012),
        (0.070,  0.018),
        (0.070,  0.138),
        (0.000,  0.144),
    ]
    if lod == 1:
        bar_prof = [bar_prof[i] for i in (0, 1, 3, 7)]
    elif lod == 2:
        bar_prof = [(0.0, -0.192), (0.064, -0.126), (0.068, 0.138), (0.0, 0.278)]
    thr_local = lathe(bar_prof, Q(9, 5, 4))
    paint(thr_local, colour=INDIGO, fam="metal")
    paint(thr_local, colour=NEBULA, fam="metal", where=thr_local["v"][:, 1] >= 0.016)
    thr_l = xf(thr_local, t=(0.118, 0.005, -0.232), rot=rot_l)
    parts += [thr_l, flipx(thr_l)]

    if lod < 2:
        cone_prof = [
            (0.000, 0.130),
            (0.070, 0.138),
            (0.054, 0.216),
            (0.000, 0.292),
        ]
        nose_local = lathe(cone_prof, Q(7, 5))
        paint(nose_local, colour="aurora_violet", fam="ice")
        paint(nose_local, colour="ice", fam="ice", where=nose_local["v"][:, 1] > 0.200)
        nose_l = xf(nose_local, t=(0.118, 0.005, -0.232), rot=rot_l)
        parts += [nose_l, flipx(nose_l)]

        ring_prof = [
            (0.066, 0.055),
            (0.078, 0.068),
            (0.078, 0.095),
            (0.066, 0.108),
        ]
        ring_local = lathe(ring_prof, Q(9, 5))
        paint(ring_local, colour="aurora_green", fam="glow")
        ring_l = xf(ring_local, t=(0.118, 0.005, -0.232), rot=rot_l)
        parts += [ring_l, flipx(ring_l)]

    # 3. Swept crystalline cosmic wing-fins flaring outward from the thrusters
    fin_rings = [
        ((0.172,  0.032, -0.236), (0.0, 0.0, 1.0), (0.35, 0.94, 0.0), 0.015, 0.088, 1.5),
        ((0.256, -0.025, -0.256), (0.0, 0.0, 1.0), (0.35, 0.94, 0.0), 0.011, 0.068, 1.4),
        ((0.322, -0.090, -0.272), (0.0, 0.0, 1.0), (0.35, 0.94, 0.0), 0.006, 0.020, 1.3),
    ]
    if lod == 2:
        fin_rings = [fin_rings[0], fin_rings[2]]
    fin_l, _, _ = G.loft(fin_rings, Q(5, 4, 4), cap0=True, cap1=True)
    vf = fin_l["v"]
    t_fin = np.clip((vf[:, 0] - 0.172) / 0.150, 0.0, 1.0)[:, None]
    c_in = A(*P.hx("#9C6CFF"))
    c_out = A(*P.hx("#64F4FF"))
    paint(fin_l, colour=c_in + (c_out - c_in) * t_fin, fam="ice")
    parts += [fin_l, flipx(fin_l)]

    # 4. Blazing aurora-cyan & violet starlight exhaust plumes aligned with tilted nozzles
    pl_prof = [
        (0.000, -0.326),
        (0.030, -0.264),
        (0.048, -0.200),
        (0.000, -0.186),
    ]
    if lod == 2:
        pl_prof = [(0.0, -0.312), (0.044, -0.200), (0.0, -0.186)]
    plume_local = lathe(pl_prof, Q(7, 5, 4))
    paint(plume_local, colour="aurora_green", fam="glow")
    paint(plume_local, colour="aurora_violet", fam="glow", where=plume_local["v"][:, 1] < -0.254)
    plume_l = xf(plume_local, t=(0.118, 0.005, -0.232), rot=rot_l)
    parts += [plume_l, flipx(plume_l)]

    # 5. Ergonomic cosmic-violet shoulder straps anchored straight inside core plate
    parts += PK.make_straps(lod, top_anchor=(0.074, 0.095), bot_anchor=(0.082, -0.098), colour="night_violet", fam="shell")

    p = join(parts)
    bake_ao(p, dist=0.14, rays=Q(28, 18, 10), strength=0.35)
    smooth_ao(p, 1)
    is_glow = p["sd"][:, 3] == 6
    shade(p, 0.86, 1.0, y0=-0.22, y1=0.30)
    p["ao"][is_glow] = 1.0
    return p


def sockets():
    return {"charm": (0.210, 0.042, -0.236)}
