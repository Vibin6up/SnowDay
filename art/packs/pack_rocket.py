"""Sculpted Storybook Clay twin-thruster Snow Rocket jetpack (A-24): contoured iron-slate backplate with brass
pressure dome, twin brushed-silver rocket barrels with crimson racing bands & pointed nose cones, swept tail fins,
gunmetal thruster bells with glowing golden-ember exhaust flames, and contoured shoulder straps.
Origin is the `chest` bone frame (contract 2 & 9: wear_slots.back.frame = 'chest')."""
import numpy as np
from clay import *
import _rig as G

ASSET = dict(id="pack_rocket", cls="pack", version=1, title="Rocket jetpack", slot="back")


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
        st_pts = [st_pts[i] for i in (0, 2, 4, 5)]
    s_l = tube(st_pts, Q(0.017, 0.016, 0.015), Q(5, 4, 3), closed=False)
    paint(s_l, colour="iron", fam="shell")
    return [s_l, flipx(s_l)]


def build(lod):
    parts = []
    CRIMSON = "#D93A48"
    SILVER = "#DCE5F2"

    # 1. Contoured iron-slate backplate harness bridge
    bp_rows = [
        (-0.145, 0.142, 0.028, -0.190),
        ( 0.000, 0.156, 0.032, -0.194),
        ( 0.125, 0.136, 0.026, -0.188),
    ]
    if lod == 2:
        bp_rows = [bp_rows[0], bp_rows[2]]
    bp_rings = [((0.0, y, zc), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), hd, hw, 3.6) for y, hw, hd, zc in bp_rows]
    plate, _, _ = G.loft(bp_rings, Q(10, 6, 4), cap0=True, cap1=True)
    paint(plate, colour="iron", fam="metal")
    parts.append(plate)

    # Central brass gauge/core dome between the twin thrusters (lod0 & lod1)
    if lod < 2:
        core = ball((0.0, 0.020, -0.228), (0.044, 0.052, 0.028), Q(8, 6), Q(4, 3))
        paint(core, colour="brass", fam="metal")
        parts.append(core)

    # 2. Twin brushed-silver rocket thruster cylinders + pointed crimson nose cones + gunmetal bells
    cyl_prof = [
        (0.000, -0.205),
        (0.056, -0.202),
        (0.044, -0.150),
        (0.072, -0.132),
        (0.074, -0.030),
        (0.074,  0.145),
        (0.068,  0.195),
        (0.042,  0.258),
        (0.000,  0.295),
    ]
    if lod == 1:
        cyl_prof = [cyl_prof[i] for i in (0, 1, 3, 5, 7, 8)]
    elif lod == 2:
        cyl_prof = [cyl_prof[i] for i in (0, 1, 5, 8)]
    thr_l = lathe(cyl_prof, Q(10, 7, 5), c=(0.114, 0.0, -0.268))
    paint(thr_l, colour=SILVER, fam="metal")
    vt = thr_l["v"]
    paint(thr_l, colour=CRIMSON, fam="metal", where=(vt[:, 1] > 0.140) | ((vt[:, 1] > -0.095) & (vt[:, 1] < -0.025)))
    paint(thr_l, colour="iron", fam="metal", where=vt[:, 1] < -0.145)
    parts += [thr_l, flipx(thr_l)]

    # 3. Swept crimson rocket tail fins flaring outward (lod0 & lod1)
    if lod < 2:
        fin_rings = [
            ((0.172, -0.120, -0.268), (0.0, 0.0, 1.0), (0.25, 0.97, 0.0), 0.015, 0.065, 2.6),
            ((0.228, -0.150, -0.270), (0.0, 0.0, 1.0), (0.25, 0.97, 0.0), 0.011, 0.048, 2.4),
            ((0.264, -0.180, -0.272), (0.0, 0.0, 1.0), (0.25, 0.97, 0.0), 0.006, 0.018, 2.2),
        ]
        if lod == 1:
            fin_rings = [fin_rings[0], fin_rings[2]]
        fin_l, _, _ = G.loft(fin_rings, Q(6, 4), cap0=True, cap1=True)
        paint(fin_l, colour=CRIMSON, fam="shell")
        parts += [fin_l, flipx(fin_l)]

    # 4. Glowing golden-ember exhaust flame cones blasting downward from nozzles
    fl_prof = [
        (0.000, -0.328),
        (0.028, -0.268),
        (0.048, -0.212),
        (0.000, -0.196),
    ]
    if lod == 2:
        fl_prof = [(0.0, -0.315), (0.044, -0.210), (0.0, -0.196)]
    flame_l = lathe(fl_prof, Q(8, 5, 4), c=(0.114, 0.0, -0.268))
    paint(flame_l, colour="flame", fam="glow")
    paint(flame_l, colour="ember", fam="glow", where=flame_l["v"][:, 1] < -0.258)
    parts += [flame_l, flipx(flame_l)]

    # 5. Contoured iron-slate shoulder straps
    parts += make_straps(lod)

    p = join(parts)
    bake_ao(p, dist=0.14, rays=Q(28, 18, 10), strength=0.38)
    smooth_ao(p, 1)
    is_glow = p["sd"][:, 3] == 6  # FAMILY_ID["glow"]
    shade(p, 0.84, 1.0, y0=-0.22, y1=0.28)
    p["ao"][is_glow] = 1.0
    return p


def sockets():
    return {"charm": (0.195, 0.020, -0.268)}
