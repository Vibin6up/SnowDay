"""Sculpted Storybook Clay Giant Swirled Rainbow Lollipop backpack (A-24): oversized glossy pinwheel rainbow-swirl
candy disc with a creamy twisted sugar rim on a crisp white lollipop stick, tied with a cheerful strawberry-red
ribbon bow, backed by a cozy crimson harness cradle and contoured shoulder straps.
Origin is the `chest` bone frame (contract 2 & 9: wear_slots.back.frame = 'chest')."""
import math
import numpy as np
from clay import *
import _rig as G

ASSET = dict(id="pack_lollipop", cls="pack", version=1, title="Giant lollipop pack", slot="back")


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
    paint(s_l, colour="#C1443F", fam="wool")
    return [s_l, flipx(s_l)]


def build(lod):
    parts = []
    RED = "#D93244"
    CREAM = "#FFF6EC"

    # 1. Cozy crimson harness mounting pad behind the stick
    pad = ball((0.0, -0.045, -0.188), (0.105, 0.096, 0.030), Q(8, 6, 4), Q(4, 3, 3))
    paint(pad, colour=RED, fam="wool")
    parts.append(pad)

    # 2. Crisp white lollipop stick (gently tilted for playful Pixar charm)
    stick_pts = [
        (-0.025, -0.275, -0.240),
        (-0.008, -0.060, -0.244),
        ( 0.008,  0.090, -0.248),
    ]
    if lod == 2:
        stick_pts = [stick_pts[0], stick_pts[2]]
    stick = tube(stick_pts, 0.020, Q(7, 5, 4), closed=False)
    paint(stick, colour="snow_lit", fam="clay")
    parts.append(stick)

    # 3. Plump circular swirled rainbow lollipop candy disc (lathed round Y then rotated 90 deg round X to face -Z)
    disc_prof = [
        (0.000, -0.038),
        (0.068, -0.037),
        (0.138, -0.034),
        (0.194, -0.024),
        (0.212,  0.000),
        (0.194,  0.024),
        (0.138,  0.034),
        (0.068,  0.037),
        (0.000,  0.038),
    ]
    if lod == 1:
        disc_prof = [disc_prof[i] for i in (0, 2, 4, 6, 8)]
    elif lod == 2:
        disc_prof = [(0.0, -0.036), (0.205, 0.0), (0.0, 0.036)]
    disc = lathe(disc_prof, Q(18, 12, 7))
    disc = xf(disc, t=(0.014, 0.145, -0.254), rot=(math.pi * 0.5, 0.0, -0.08))

    # Vibrant spiral rainbow pinwheel coloring on the glossy candy disc (all same fam="gloss")
    swirl_hex = ["#E83E52", "#FFF6EC", "#FFC54D", "#FFF6EC", "#3FA7A0", "#FFF6EC"]
    swirl_rgb = np.array([P.hx(h) for h in swirl_hex])

    def swirl_color(v):
        dx = v[:, 0] - 0.014
        dy = v[:, 1] - 0.145
        ang = np.arctan2(dy, dx)
        rad = np.hypot(dx, dy)
        phase = ((ang / (2.0 * np.pi) + 1.0) + rad * 4.2) * len(swirl_hex)
        idx = np.floor(phase).astype(int) % len(swirl_hex)
        return swirl_rgb[idx]

    paint(disc, colour=swirl_color, fam="gloss")
    parts.append(disc)

    # 4. Glossy cream sugar rim encircling the lollipop disc (lod0 & lod1)
    if lod < 2:
        n_rim = Q(16, 10)
        rim_pts = [
            (0.014 + 0.214 * math.cos(2.0 * math.pi * i / n_rim),
             0.145 + 0.214 * math.sin(2.0 * math.pi * i / n_rim),
             -0.254)
            for i in range(n_rim)
        ]
        rim = tube(rim_pts, Q(0.018, 0.017), Q(5, 4), closed=True)
        paint(rim, colour=CREAM, fam="gloss")
        parts.append(rim)

    # 5. Cheerful strawberry-red ribbon bow tied around the stick below the candy disc
    knot = ball((-0.004, -0.088, -0.260), (0.028, 0.024, 0.024), Q(6, 5, 4), Q(4, 3, 3))
    paint(knot, colour=RED, fam="wool")
    parts.append(knot)
    if lod < 2:
        for sx in (-1.0, 1.0):
            lp = [
                (-0.004, -0.088, -0.260),
                (-0.004 + sx * 0.056, -0.056, -0.270),
                (-0.004 + sx * 0.078, -0.092, -0.272),
                (-0.004 + sx * 0.048, -0.116, -0.266),
                (-0.004, -0.092, -0.258),
            ]
            if lod == 1:
                lp = [lp[0], lp[1], lp[2], lp[4]]
            bow_l = tube(lp, Q(0.014, 0.013), Q(5, 4), closed=False)
            paint(bow_l, colour=RED, fam="wool")
            parts.append(bow_l)

    # 6. Contoured berry-red shoulder straps
    parts += make_straps(lod)

    p = join(parts)
    bake_ao(p, dist=0.14, rays=Q(28, 18, 10), strength=0.38)
    smooth_ao(p, 1)
    shade(p, 0.85, 1.0, y0=-0.28, y1=0.36)
    return p


def sockets():
    return {"charm": (0.165, -0.045, -0.254)}
