"""Sculpted Storybook Clay Giant Candy Cane backpack (A-24): oversized glossy peppermint-striped hooked candy cane
strapped diagonally across an evergreen harness pad, tied with a puffy emerald holiday bow and ribbon tails, plus
contoured peppermint-red shoulder straps hugging the coat shoulders.
Origin is the `chest` bone frame (contract 2 & 9: wear_slots.back.frame = 'chest')."""
import math
import numpy as np
from clay import *
import _rig as G

ASSET = dict(id="pack_candycane", cls="pack", version=1, title="Giant candy cane pack", slot="back")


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
    paint(s_l, colour="#B8303C", fam="wool")
    return [s_l, flipx(s_l)]


def build(lod):
    parts = []
    RED = "#D93240"
    WHITE = "#FFF6EE"
    GREEN = "#1F7A48"

    # 1. Cozy evergreen backing harness pad behind the candy cane
    pad = ball((0.0, -0.010, -0.188), (0.112, 0.116, 0.032), Q(8, 6, 4), Q(4, 3, 3))
    paint(pad, colour=GREEN, fam="wool")
    parts.append(pad)

    # 2. Oversized diagonal J-hook peppermint candy cane (dense rings on LOD0 for crisp spiral stripes)
    # Build in local cane plane, then tilt diagonally across the back
    n_stem = Q(12, 8, 3)
    n_hook = Q(9, 6, 3)
    stem = [(0.0, -0.32 + 0.48 * (i / n_stem), 0.0) for i in range(n_stem)]
    hook_r = 0.098
    hook = [
        (hook_r - hook_r * math.cos(math.pi * (i / n_hook)),
         0.16 + hook_r * math.sin(math.pi * (i / n_hook)),
         0.0)
        for i in range(n_hook + 1)
    ]
    hook.append((2.0 * hook_r, 0.115, 0.0))
    raw = stem + hook
    # Tilt diagonally (-20 deg around Z) and position snugly behind the back pad
    ang = -0.34
    ca, sa = math.cos(ang), math.sin(ang)
    pts = [((x * ca - y * sa) - 0.048, (x * sa + y * ca) + 0.025, -0.256) for x, y, _ in raw]
    cane = tube(pts, Q(0.048, 0.047, 0.046), Q(10, 6, 4), closed=False)
    # Paint crisp helical peppermint red & cream stripes along the cane!
    v = cane["v"]
    # Recover approximate arc-phase using rotated coords + angle around tube
    u_along = (v[:, 0] + 0.048) * (-sa) + (v[:, 1] - 0.025) * ca
    twist = np.arctan2(v[:, 2] + 0.256, (v[:, 0] + 0.048) * ca + (v[:, 1] - 0.025) * sa)
    stripe = (np.sin(u_along * 42.0 + twist * 2.0) > 0.0)
    paint(cane, colour=WHITE, fam="gloss")
    paint(cane, colour=RED, fam="gloss", where=stripe)
    parts.append(cane)

    # 3. Puffy emerald-green holiday ribbon bow tied around the center of the cane
    knot = ball((-0.032, 0.015, -0.304), (0.030, 0.026, 0.024), Q(6, 5, 4), Q(4, 3, 3))
    paint(knot, colour=GREEN, fam="wool")
    parts.append(knot)

    if lod < 2:
        for sx in (-1.0, 1.0):
            lp = [
                (-0.032, 0.015, -0.302),
                (-0.032 + sx * 0.068, 0.056, -0.312),
                (-0.032 + sx * 0.092, 0.012, -0.314),
                (-0.032 + sx * 0.058, -0.022, -0.308),
                (-0.032, 0.010, -0.300),
            ]
            if lod == 1:
                lp = [lp[0], lp[1], lp[2], lp[4]]
            bow_l = tube(lp, Q(0.016, 0.015), Q(6, 4), closed=False)
            paint(bow_l, colour=GREEN, fam="wool")
            parts.append(bow_l)
        if lod == 0:
            for sx in (-1.0, 1.0):
                tail = tube([
                    (-0.032, 0.005, -0.304),
                    (-0.032 + sx * 0.035, -0.052, -0.312),
                    (-0.032 + sx * 0.054, -0.105, -0.310),
                ], [0.014, 0.013, 0.011], 5, closed=False)
                paint(tail, colour=GREEN, fam="wool")
                parts.append(tail)

    # 4. Contoured peppermint-red shoulder straps
    parts += make_straps(lod)

    p = join(parts)
    bake_ao(p, dist=0.14, rays=Q(28, 18, 10), strength=0.40)
    smooth_ao(p, 1)
    shade(p, 0.84, 1.0, y0=-0.30, y1=0.30)
    return p


def sockets():
    return {"charm": (0.145, -0.085, -0.256)}
