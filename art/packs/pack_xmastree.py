"""Sculpted Storybook Clay Mini Evergreen Christmas Tree backpack (A-24): three crisp scalloped snow-frosted
evergreen bough tiers standing in a festive crimson holiday pot mounted flush on a curved evergreen spine
backing cradle, topped with a glowing 5-point golden star and glossy baubles, plus ergonomic shoulder straps.
Origin is the `chest` bone frame (contract 2 & 9: wear_slots.back.frame = 'chest')."""
import math
import os
import sys
import numpy as np
from clay import *
import _rig as G

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _pack as PK

ASSET = dict(id="pack_xmastree", cls="pack", version=2, title="Mini Xmas tree pack", slot="back")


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
    ZC = -0.236

    # 1. Curved evergreen spine backing cradle hugging coat back flush behind the pot & trunk!
    parts.append(PK.backing_plate(lod, hw=0.106, y0=-0.195, y1=0.095, depth=0.044, colour="pine", fam="wool", sink=0.018))

    # 2. Festive red-rimmed wooden tree pot & sturdy bark trunk seated flush against backing cradle
    pot_prof = [
        (0.000, -0.242),
        (0.068, -0.238),
        (0.082, -0.178),
        (0.090, -0.162),
        (0.076, -0.156),
        (0.044, -0.156),
        (0.042, -0.118),
        (0.000, -0.115),
    ]
    if lod == 1:
        pot_prof = [pot_prof[i] for i in (0, 1, 3, 5, 7)]
    elif lod == 2:
        pot_prof = [(0.0, -0.238), (0.080, -0.165), (0.042, -0.118), (0.0, -0.115)]
    pot = lathe(pot_prof, Q(10, 7, 5), c=(0.0, 0.0, ZC))
    paint(pot, colour="barn_red", fam="clay")
    paint(pot, colour="bark", fam="clay", where=pot["v"][:, 1] > -0.158)
    parts.append(pot)

    # 3. Three lush overlapping scalloped snow-dusted evergreen bough tiers (with crisp snow rim!)
    tiers = [
        (-0.132,  0.046, 0.196, 0.066),
        (-0.018,  0.140, 0.156, 0.050),
        ( 0.088,  0.242, 0.112, 0.012),
    ]
    if lod == 2:
        tiers = [
            (-0.132, 0.080, 0.190, 0.056),
            ( 0.022, 0.242, 0.126, 0.012),
        ]
    seg = Q(12, 8, 5)
    for ti, (y0, y1, r0, r1) in enumerate(tiers):
        prof = [
            (0.000, y0 + 0.014),
            (r0 * 0.92, y0),
            (r0,        y0 + 0.020),
            (r0 * 0.92, y0 + 0.028),
            (lerp(r0, r1, 0.45), lerp(y0, y1, 0.45)),
            (r1,        y1 - 0.008),
            (0.000,     y1),
        ] if lod == 0 else [
            (0.000, y0 + 0.012),
            (r0,    y0 + 0.010),
            (r1,    y1 - 0.006),
            (0.000, y1),
        ]
        tier = lathe(prof, seg, c=(0.0, 0.0, ZC), squash=(1.0, 0.84))
        v = tier["v"]
        ang = np.arctan2(v[:, 0], v[:, 2] - ZC)
        if lod == 0:
            skirt = (v[:, 1] < y0 + 0.032) & (np.hypot(v[:, 0], v[:, 2] - ZC) > r0 * 0.55)
            wave = 1.0 + 0.072 * np.cos(ang * 6.0 + ti * 0.9)
            v[skirt, 0] *= wave[skirt]
            v[skirt, 2] = ZC + (v[skirt, 2] - ZC) * wave[skirt]
            G.recalc_normals(tier)
        paint(tier, colour="pine" if ti == 0 else "pine_light", fam="clay")
        # Crisp paired-ring snow frosting along the scalloped lower lip!
        frost = (v[:, 1] <= y0 + 0.022) & (np.hypot(v[:, 0], v[:, 2] - ZC) > r0 * 0.72)
        paint(tier, colour="snow_lit", fam="clay", where=frost)
        parts.append(tier)

    # 4. Gleaming 5-point golden star topper
    star = make_star(0.0, 0.280, ZC, 0.062, 0.028, 0.020)
    paint(star, colour="gold", fam="glow")
    parts.append(star)

    # 5. Glossy colorful holiday bauble ornaments nestled on the rear boughs (lod0 & lod1)
    if lod < 2:
        baubles = [
            (-0.088, -0.078, ZC - 0.136, "berry"),
            ( 0.098, -0.065, ZC - 0.126, "gold"),
            ( 0.006, -0.035, ZC - 0.148, "sky_blue"),
            (-0.070,  0.042, ZC - 0.112, "rose"),
            ( 0.068,  0.056, ZC - 0.108, "berry"),
            (-0.004,  0.140, ZC - 0.084, "gold"),
        ]
        if lod == 1:
            baubles = baubles[:3]
        for bx, by, bz, bc in baubles:
            orb = ball((bx, by, bz), 0.023, Q(5, 4), Q(3, 3))
            paint(orb, colour=bc, fam="gloss")
            parts.append(orb)

    # 6. Ergonomic pine-green shoulder straps anchored straight into backing cradle
    parts += PK.make_straps(lod, top_anchor=(0.066, 0.078), bot_anchor=(0.068, -0.105), colour="pine", fam="wool")

    p = join(parts)
    bake_ao(p, dist=0.14, rays=Q(28, 18, 10), strength=0.40)
    smooth_ao(p, 1)
    is_glow = p["sd"][:, 3] == 6
    shade(p, 0.82, 1.0, y0=-0.24, y1=0.33)
    p["ao"][is_glow] = 1.0
    return p


def sockets():
    return {"charm": (0.155, -0.105, -0.236)}
