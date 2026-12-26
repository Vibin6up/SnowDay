"""Sculpted Storybook Clay twin-thruster Snow Rocket jetpack (A-24): curved spine-hugging iron-slate harness
backplate with brass pressure dome, twin brushed-silver rocket barrels pitched gently aft & outward away from
hips/waist with crimson racing bands & pointed nose cones, swept tail fins, gunmetal thruster bells with glowing
golden-ember exhaust flames, and fitted ergonomic shoulder straps.
Origin is the `chest` bone frame (contract 2 & 9: wear_slots.back.frame = 'chest')."""
import os
import sys
import numpy as np
from clay import *
import _rig as G

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _pack as PK

ASSET = dict(id="pack_rocket", cls="pack", version=2, title="Rocket jetpack", slot="back")


def build(lod):
    parts = []
    CRIMSON = "#D93A48"
    SILVER = "#DCE5F2"

    # 1. Curved iron-slate central harness mounting plate hugging the coat spine (zero gap!)
    parts.append(PK.backing_plate(lod, hw=0.132, y0=-0.125, y1=0.118, depth=0.042, colour="iron", fam="metal", sink=0.018))

    # Central brass gauge/core dome between the twin thrusters (lod0 & lod1)
    if lod < 2:
        core = ball((0.0, 0.018, -0.200), (0.042, 0.050, 0.026), Q(7, 5), Q(4, 3))
        paint(core, colour="brass", fam="metal")
        parts.append(core)

    # 2. Twin brushed-silver rocket thrusters pitched gently aft (-0.16 rad around X) & slightly outward (-0.07 rad around Z)
    # Paired rings keep crimson nose cones, racing stripe bands, brushed silver body, and gunmetal bells razor-crisp!
    cyl_prof = [
        (0.000, -0.195),
        (0.054, -0.192),
        (0.042, -0.145),
        (0.068, -0.132),
        (0.070, -0.094),
        (0.070, -0.090),   # crisp band bottom
        (0.070, -0.026),
        (0.070, -0.022),   # crisp band top
        (0.070,  0.132),
        (0.070,  0.136),   # crisp nose base
        (0.064,  0.188),
        (0.040,  0.248),
        (0.000,  0.282),
    ]
    if lod == 1:
        cyl_prof = [cyl_prof[i] for i in (0, 1, 3, 5, 7, 9, 11, 12)]
    elif lod == 2:
        cyl_prof = [cyl_prof[i] for i in (0, 1, 8, 12)]
    thr_local = lathe(cyl_prof, Q(9, 6, 4))
    vt0 = thr_local["v"]
    paint(thr_local, colour=SILVER, fam="metal")
    paint(thr_local, colour=CRIMSON, fam="metal", where=(vt0[:, 1] >= 0.134) | ((vt0[:, 1] >= -0.092) & (vt0[:, 1] <= -0.024)))
    paint(thr_local, colour="iron", fam="metal", where=vt0[:, 1] <= -0.142)
    # Tilt bottom outward & aft (rot X positive moves -Y toward -Z!)
    rot_l = (0.16, 0.0, 0.07)
    thr_l = xf(thr_local, t=(0.114, 0.005, -0.232), rot=rot_l)
    parts += [thr_l, flipx(thr_l)]

    # 3. Swept crimson rocket tail fins flaring outward (lod0 & lod1)
    if lod < 2:
        fin_rings = [
            ((0.168, -0.115, -0.244), (0.0, 0.0, 1.0), (0.25, 0.97, 0.0), 0.014, 0.060, 2.6),
            ((0.220, -0.145, -0.256), (0.0, 0.0, 1.0), (0.25, 0.97, 0.0), 0.010, 0.044, 2.4),
            ((0.254, -0.172, -0.264), (0.0, 0.0, 1.0), (0.25, 0.97, 0.0), 0.006, 0.016, 2.2),
        ]
        if lod == 1:
            fin_rings = [fin_rings[0], fin_rings[2]]
        fin_l, _, _ = G.loft(fin_rings, Q(5, 4), cap0=True, cap1=True)
        paint(fin_l, colour=CRIMSON, fam="shell")
        parts += [fin_l, flipx(fin_l)]

    # 4. Glowing golden-ember exhaust flame cones aligned with tilted thruster bells
    fl_prof = [
        (0.000, -0.312),
        (0.026, -0.258),
        (0.046, -0.202),
        (0.000, -0.186),
    ]
    if lod == 2:
        fl_prof = [(0.0, -0.300), (0.042, -0.200), (0.0, -0.186)]
    flame_local = lathe(fl_prof, Q(7, 5, 4))
    paint(flame_local, colour="flame", fam="glow")
    paint(flame_local, colour="ember", fam="glow", where=flame_local["v"][:, 1] < -0.248)
    flame_l = xf(flame_local, t=(0.114, 0.005, -0.232), rot=rot_l)
    parts += [flame_l, flipx(flame_l)]

    # 5. Ergonomic iron-slate shoulder straps anchored straight inside mounting plate
    parts += PK.make_straps(lod, top_anchor=(0.074, 0.095), bot_anchor=(0.082, -0.098), colour="iron", fam="shell")

    p = join(parts)
    bake_ao(p, dist=0.14, rays=Q(28, 18, 10), strength=0.38)
    smooth_ao(p, 1)
    is_glow = p["sd"][:, 3] == 6
    shade(p, 0.84, 1.0, y0=-0.22, y1=0.28)
    p["ao"][is_glow] = 1.0
    return p


def sockets():
    return {"charm": (0.195, 0.020, -0.236)}
