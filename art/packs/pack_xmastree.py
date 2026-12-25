"""Sculpted Storybook Clay Mini Evergreen Christmas Tree backpack (A-24): three lush scalloped snow-frosted
evergreen bough tiers standing in a festive crimson-rimmed holiday pot, topped with a glowing 5-point golden
star and studded with glossy colorful bauble ornaments, plus contoured pine-green shoulder straps.
Origin is the `chest` bone frame (contract 2 & 9: wear_slots.back.frame = 'chest')."""
import math
import numpy as np
from clay import *
import _rig as G

ASSET = dict(id="pack_xmastree", cls="pack", version=1, title="Mini Xmas tree pack", slot="back")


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
    paint(s_l, colour="pine", fam="wool")
    return [s_l, flipx(s_l)]


def make_star(cx, cy, cz, r_out, r_in, half_d, lod):
    """Crisp sculpted 5-point star with beveled front/back faces."""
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
    ZC = -0.268

    # 1. Festive red-rimmed wooden tree pot & sturdy bark trunk at the base
    pot_prof = [
        (0.000, -0.258),
        (0.068, -0.255),
        (0.082, -0.188),
        (0.090, -0.172),
        (0.076, -0.166),
        (0.044, -0.166),
        (0.042, -0.125),
        (0.000, -0.122),
    ]
    if lod == 1:
        pot_prof = [pot_prof[i] for i in (0, 1, 3, 5, 7)]
    elif lod == 2:
        pot_prof = [(0.0, -0.255), (0.080, -0.175), (0.042, -0.125), (0.0, -0.122)]
    pot = lathe(pot_prof, Q(10, 7, 5), c=(0.0, 0.0, ZC))
    paint(pot, colour="barn_red", fam="clay")
    paint(pot, colour="bark", fam="clay", where=pot["v"][:, 1] > -0.168)
    parts.append(pot)

    # 2. Three lush overlapping scalloped snow-dusted evergreen bough tiers
    tiers = [
        (-0.142,  0.048, 0.205, 0.068),
        (-0.022,  0.148, 0.162, 0.052),
        ( 0.095,  0.255, 0.116, 0.012),
    ]
    if lod == 2:
        tiers = [
            (-0.142, 0.085, 0.200, 0.058),
            ( 0.025, 0.255, 0.132, 0.012),
        ]
    seg = Q(12, 8, 5)
    for ti, (y0, y1, r0, r1) in enumerate(tiers):
        prof = [
            (0.000, y0 + 0.015),
            (r0 * 0.92, y0),
            (r0,        y0 + 0.022),
            (lerp(r0, r1, 0.45), lerp(y0, y1, 0.45)),
            (r1,        y1 - 0.008),
            (0.000,     y1),
        ] if lod < 2 else [
            (0.000, y0 + 0.012),
            (r0,    y0 + 0.010),
            (r1,    y1 - 0.006),
            (0.000, y1),
        ]
        tier = lathe(prof, seg, c=(0.0, 0.0, ZC), squash=(1.0, 0.86))
        # Subtle scalloped bough wave on the skirt edge (lod0)
        v = tier["v"]
        ang = np.arctan2(v[:, 0], v[:, 2] - ZC)
        if lod == 0:
            skirt = (v[:, 1] < y0 + 0.045) & (np.hypot(v[:, 0], v[:, 2] - ZC) > r0 * 0.55)
            wave = 1.0 + 0.075 * np.cos(ang * 6.0 + ti * 0.9)
            v[skirt, 0] *= wave[skirt]
            v[skirt, 2] = ZC + (v[skirt, 2] - ZC) * wave[skirt]
            G.recalc_normals(tier)
        paint(tier, colour="pine" if ti == 0 else "pine_light", fam="clay")
        # Frosted snow-dusted bough tips along the lower rim of each tier (same clay family -> 0 mixed tris)
        frost = (v[:, 1] < y0 + 0.036) & (np.hypot(v[:, 0], v[:, 2] - ZC) > r0 * 0.72) & (np.cos(ang * 5.0 + ti) > -0.15)
        paint(tier, colour="snow_lit", fam="clay", where=frost)
        parts.append(tier)

    # 3. Gleaming 5-point golden star topper (fam="glow" so it sparkles even in Twilight/Aurora!)
    star = make_star(0.0, 0.295, ZC, 0.066, 0.030, 0.022, lod)
    paint(star, colour="gold", fam="glow")
    parts.append(star)

    # 4. Glossy colorful holiday bauble ornaments nestled on the rear boughs (lod0 & lod1)
    if lod < 2:
        baubles = [
            (-0.095, -0.088, ZC - 0.145, "berry"),
            ( 0.105, -0.072, ZC - 0.135, "gold"),
            ( 0.008, -0.042, ZC - 0.162, "sky_blue"),
            (-0.076,  0.042, ZC - 0.122, "rose"),
            ( 0.072,  0.056, ZC - 0.118, "berry"),
            (-0.005,  0.148, ZC - 0.092, "gold"),
        ]
        if lod == 1:
            baubles = baubles[:3]
        for bx, by, bz, bc in baubles:
            orb = ball((bx, by, bz), 0.025, Q(6, 5), Q(4, 3))
            paint(orb, colour=bc, fam="gloss")
            parts.append(orb)

    # 5. Contoured pine-green shoulder straps
    parts += make_straps(lod)

    p = join(parts)
    bake_ao(p, dist=0.14, rays=Q(28, 18, 10), strength=0.40)
    smooth_ao(p, 1)
    is_glow = p["sd"][:, 3] == 6  # FAMILY_ID["glow"]
    shade(p, 0.82, 1.0, y0=-0.26, y1=0.34)
    p["ao"][is_glow] = 1.0
    return p


def sockets():
    return {"charm": (0.165, -0.105, -0.268)}
