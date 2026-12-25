"""Sculpted Storybook Clay Crystalline Cosmic Starlight Galaxy Jetpack (A-24): deep midnight-indigo armored core
with a glowing golden starlight crest emblem, twin crystalline cosmic thruster barrels banded with glowing aurora
plasma rings & faceted starlight nose cones, swept aurora-violet crystal wing-fins, blazing aurora-cyan/violet
exhaust plumes, and contoured cosmic-violet shoulder straps.
Origin is the `chest` bone frame (contract 2 & 9: wear_slots.back.frame = 'chest')."""
import math
import numpy as np
from clay import *
import _rig as G

ASSET = dict(id="pack_galaxy", cls="pack", version=1, title="Galaxy jetpack", slot="back")


def make_straps(lod):
    st_pts = [
        (0.098,  0.130, -0.165),
        (0.118,  0.184, -0.060),
        (0.130,  0.162,  0.062),
        (0.140,  0.060,  0.148),
        (0.166, -0.095,  0.072),
        (0.148, -0.155, -0.165),
    ]
    if lod == 1:
        st_pts = [st_pts[i] for i in (0, 1, 3, 4, 5)]
    elif lod == 2:
        st_pts = [st_pts[i] for i in (0, 2, 5)]
    s_l = tube(st_pts, Q(0.017, 0.016, 0.015), Q(5, 4, 3), closed=False)
    paint(s_l, colour="night_violet", fam="shell")
    return [s_l, flipx(s_l)]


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

    # 1. Midnight-indigo armored central core housing
    core_rows = [
        (-0.145, 0.140, 0.034, -0.196),
        ( 0.010, 0.158, 0.044, -0.206),
        ( 0.130, 0.132, 0.032, -0.194),
    ]
    if lod == 2:
        core_rows = [core_rows[0], core_rows[2]]
    c_rings = [((0.0, y, zc), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), hd, hw, 3.2) for y, hw, hd, zc in core_rows]
    core, _, _ = G.loft(c_rings, Q(10, 6, 4), cap0=True, cap1=True)
    paint(core, colour=INDIGO, fam="metal")
    paint(core, colour=NEBULA, fam="metal", where=core["v"][:, 2] < -0.228)
    parts.append(core)

    # Glowing golden cosmic star emblem on the center spine (lod0 & lod1)
    if lod < 2:
        star = make_star(0.0, 0.032, -0.262, 0.062, 0.028, 0.018)
        paint(star, colour="gold", fam="glow")
        parts.append(star)

    # 2. Twin midnight-indigo cosmic thruster barrels with dark nozzles
    bar_prof = [
        (0.000, -0.205),
        (0.056, -0.202),
        (0.044, -0.152),
        (0.072, -0.132),
        (0.074,  0.142),
        (0.000,  0.148),
    ]
    if lod == 1:
        bar_prof = [bar_prof[i] for i in (0, 1, 3, 4, 5)]
    elif lod == 2:
        bar_prof = [(0.0, -0.202), (0.068, -0.132), (0.072, 0.142), (0.0, 0.295)]
    thr_l = lathe(bar_prof, Q(10, 6, 4), c=(0.120, 0.0, -0.270))
    paint(thr_l, colour=INDIGO, fam="metal")
    paint(thr_l, colour=NEBULA, fam="metal", where=thr_l["v"][:, 1] > 0.015)
    parts += [thr_l, flipx(thr_l)]

    # Faceted crystalline starlight nose cones capping the twin thrusters (lod0 & lod1; merged on lod2)
    if lod < 2:
        cone_prof = [
            (0.000, 0.135),
            (0.074, 0.142),
            (0.058, 0.225),
            (0.000, 0.308),
        ]
        nose_l = lathe(cone_prof, Q(8, 5), c=(0.120, 0.0, -0.270))
        paint(nose_l, colour="aurora_violet", fam="ice")
        paint(nose_l, colour="ice", fam="ice", where=nose_l["v"][:, 1] > 0.210)
        parts += [nose_l, flipx(nose_l)]

        # Glowing aurora plasma energy rings encircling each thruster
        ring_prof = [
            (0.070, 0.058),
            (0.082, 0.072),
            (0.082, 0.100),
            (0.070, 0.114),
        ]
        ring_l = lathe(ring_prof, Q(10, 5), c=(0.120, 0.0, -0.270))
        paint(ring_l, colour="aurora_green", fam="glow")
        parts += [ring_l, flipx(ring_l)]

    # 3. Dramatic swept crystalline cosmic wing-fins flaring outward from the thrusters
    fin_rings = [
        ((0.180,  0.035, -0.270), (0.0, 0.0, 1.0), (0.35, 0.94, 0.0), 0.016, 0.095, 1.5),
        ((0.265, -0.025, -0.285), (0.0, 0.0, 1.0), (0.35, 0.94, 0.0), 0.012, 0.074, 1.4),
        ((0.335, -0.095, -0.298), (0.0, 0.0, 1.0), (0.35, 0.94, 0.0), 0.006, 0.022, 1.3),
    ]
    if lod == 2:
        fin_rings = [fin_rings[0], fin_rings[2]]
    fin_l, _, _ = G.loft(fin_rings, Q(6, 4, 4), cap0=True, cap1=True)
    vf = fin_l["v"]
    t_fin = np.clip((vf[:, 0] - 0.180) / 0.155, 0.0, 1.0)[:, None]
    c_in = A(*P.hx("#9C6CFF"))
    c_out = A(*P.hx("#64F4FF"))
    paint(fin_l, colour=c_in + (c_out - c_in) * t_fin, fam="ice")
    parts += [fin_l, flipx(fin_l)]

    # 4. Blazing glowing aurora-cyan & violet starlight exhaust plumes
    pl_prof = [
        (0.000, -0.342),
        (0.032, -0.275),
        (0.052, -0.210),
        (0.000, -0.196),
    ]
    if lod == 2:
        pl_prof = [(0.0, -0.328), (0.046, -0.210), (0.0, -0.196)]
    plume_l = lathe(pl_prof, Q(8, 5, 4), c=(0.120, 0.0, -0.270))
    paint(plume_l, colour="aurora_green", fam="glow")
    paint(plume_l, colour="aurora_violet", fam="glow", where=plume_l["v"][:, 1] < -0.265)
    parts += [plume_l, flipx(plume_l)]

    # 5. Contoured cosmic-violet shoulder straps
    parts += make_straps(lod)

    p = join(parts)
    bake_ao(p, dist=0.14, rays=Q(28, 18, 10), strength=0.35)
    smooth_ao(p, 1)
    is_glow = p["sd"][:, 3] == 6  # FAMILY_ID["glow"]
    shade(p, 0.86, 1.0, y0=-0.22, y1=0.30)
    p["ao"][is_glow] = 1.0
    return p


def sockets():
    return {"charm": (0.215, 0.045, -0.270)}
