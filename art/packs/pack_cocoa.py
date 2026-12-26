"""Sculpted Storybook Clay giant Hot Cocoa Mug backpack (A-24): glazed cranberry-red ceramic mug with a razor-crisp
cream stripe band (paired rings!), chunky curved C-handle, rich chocolate cocoa pool, pillowy marshmallows, striped
peppermint stirrer stick, compact aft steam curl wisps (clearing braids!), curved backing cradle, and fitted straps.
Origin is the `chest` bone frame (contract 2 & 9: wear_slots.back.frame = 'chest')."""
import os
import sys
import numpy as np
from clay import *
import _rig as G

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _pack as PK

ASSET = dict(id="pack_cocoa", cls="pack", version=2, title="Hot cocoa mug pack", slot="back")


def build(lod):
    parts = []
    MUG = "#C93B42"
    CREAM = "#FFF0D8"
    COCOA = "#4D2A1A"
    ZC = -0.246

    # 1. Curved burgundy harness backing cradle hugging the coat spine (zero gap!)
    parts.append(PK.backing_plate(lod, hw=0.106, y0=-0.165, y1=0.092, depth=0.042, colour="#8A3038", fam="wool", sink=0.018))

    # 2. Glazed ceramic mug body with crisp paired lathe rings for the cream stripe band!
    mug_prof = [
        (0.000, -0.198),
        (0.114, -0.194),
        (0.132, -0.162),
        (0.138, -0.078),
        (0.139, -0.074),   # crisp bottom edge of cream band
        (0.141, -0.012),   # crisp top edge of cream band
        (0.142, -0.008),
        (0.145,  0.062),
        (0.150,  0.114),
        (0.138,  0.130),
        (0.120,  0.118),
        (0.116,  0.086),
        (0.000,  0.086),
    ]
    if lod == 1:
        mug_prof = [
            (0.000, -0.196), (0.126, -0.172), (0.139, -0.076), (0.141, -0.010),
            (0.148,  0.114), (0.120,  0.116), (0.000,  0.086),
        ]
    elif lod == 2:
        mug_prof = [(0.0, -0.196), (0.132, -0.162), (0.148, 0.114), (0.0, 0.086)]
    mug = lathe(mug_prof, Q(12, 9, 6), c=(0.0, 0.0, ZC), squash=(1.0, 0.88))
    paint(mug, colour=MUG, fam="gloss")
    vm = mug["v"]
    paint(mug, colour=CREAM, fam="gloss", where=(vm[:, 1] >= -0.075) & (vm[:, 1] <= -0.011))
    paint(mug, colour=COCOA, fam="gloss", where=(vm[:, 1] >= 0.080) & (np.hypot(vm[:, 0], vm[:, 2] - ZC) < 0.122))
    parts.append(mug)

    # 3. Chunky curved ceramic C-handle arcing out on the right side (+X)
    h_pts = [
        (0.128,  0.064, ZC),
        (0.196,  0.060, ZC),
        (0.228,  0.004, ZC),
        (0.224, -0.068, ZC),
        (0.188, -0.118, ZC),
        (0.122, -0.122, ZC),
    ]
    if lod == 1:
        h_pts = [h_pts[i] for i in (0, 1, 3, 5)]
    elif lod == 2:
        h_pts = [h_pts[i] for i in (0, 2, 5)]
    handle = tube(h_pts, Q(0.023, 0.022, 0.020), Q(6, 5, 4), closed=False)
    paint(handle, colour=MUG, fam="gloss")
    parts.append(handle)

    # 4. Three plump pillowy toasted-cream marshmallows bobbing on top of the cocoa
    mm_specs = [
        ((-0.048, 0.128, ZC - 0.020), (0.042, 0.034, 0.040)),
        (( 0.040, 0.132, ZC + 0.020), (0.040, 0.032, 0.038)),
        ((-0.008, 0.140, ZC + 0.024), (0.036, 0.030, 0.036)),
    ]
    if lod == 2:
        mm_specs = [((0.0, 0.132, ZC), (0.074, 0.038, 0.066))]
    for pos, rad in mm_specs:
        mm = ball(pos, rad, Q(7, 5, 4), Q(4, 3, 3))
        paint(mm, colour="#FFF3E4", fam="wool")
        parts.append(mm)

    # 5. Jaunty peppermint-striped candy stirrer stick angled gently aft away from head/braids
    if lod < 2:
        st_stick = [
            (0.032, 0.098, ZC - 0.018),
            (0.056, 0.156, ZC - 0.034),
            (0.080, 0.214, ZC - 0.050),
            (0.102, 0.268, ZC - 0.064),
        ]
        if lod == 1:
            st_stick = [st_stick[0], st_stick[3]]
        stir = tube(st_stick, 0.016, Q(6, 4), closed=False)
        paint(stir, colour="#FFF6EE", fam="gloss")
        vs = stir["v"]
        stripe = ((np.floor((vs[:, 1] - 0.09) / 0.034).astype(int)) % 2) == 0
        paint(stir, colour="#D63442", fam="gloss", where=stripe)
        parts.append(stir)

    # 6. Compact swirling steam curl wisp pulled aft so it never stabs blonde braid (lod0)
    if lod == 0:
        steam_pts = [
            (-0.042, 0.175, ZC - 0.034),
            (-0.068, 0.215, ZC - 0.052),
            (-0.036, 0.252, ZC - 0.062),
            (-0.052, 0.282, ZC - 0.068),
        ]
        steam = tube(steam_pts, [0.012, 0.016, 0.014, 0.008], 5, closed=False)
        paint(steam, colour="snow_lit", fam="snow")
        parts.append(steam)

    # 7. Ergonomic shoulder straps anchored straight into backing cradle
    parts += PK.make_straps(lod, top_anchor=(0.066, 0.078), bot_anchor=(0.068, -0.102), colour="#8A3038", fam="wool")

    p = join(parts)
    bake_ao(p, dist=0.14, rays=Q(28, 18, 10), strength=0.40)
    smooth_ao(p, 1)
    shade(p, 0.84, 1.0, y0=-0.21, y1=0.29)
    return p


def sockets():
    return {"charm": (-0.145, -0.090, -0.246)}
