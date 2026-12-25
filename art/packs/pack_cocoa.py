"""Sculpted Storybook Clay giant Hot Cocoa Mug backpack (A-24): glazed cranberry-red ceramic mug with a crisp
cream stripe band, chunky curved C-handle, rich chocolate cocoa pool, pillowy marshmallows, striped peppermint
stirrer stick, curling steam wisps, and contoured shoulder straps hugging the coat shoulders.
Origin is the `chest` bone frame (contract 2 & 9: wear_slots.back.frame = 'chest')."""
import numpy as np
from clay import *
import _rig as G

ASSET = dict(id="pack_cocoa", cls="pack", version=1, title="Hot cocoa mug pack", slot="back")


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
    paint(s_l, colour="#8A3038", fam="wool")
    return [s_l, flipx(s_l)]


def build(lod):
    parts = []
    MUG = "#C93B42"
    CREAM = "#FFF0D8"
    COCOA = "#4D2A1A"

    # 1. Glazed rounded ceramic mug body with tapered foot & thickened lip
    mug_prof = [
        (0.000, -0.210),
        (0.115, -0.205),
        (0.136, -0.170),
        (0.146, -0.040),
        (0.148,  0.060),
        (0.154,  0.118),
        (0.142,  0.136),
        (0.124,  0.124),
        (0.120,  0.088),
        (0.000,  0.088),
    ]
    if lod == 1:
        mug_prof = [mug_prof[i] for i in (0, 1, 3, 5, 6, 8, 9)]
    elif lod == 2:
        mug_prof = [mug_prof[i] for i in (0, 2, 5, 9)]
    mug = lathe(mug_prof, Q(14, 10, 6), c=(0.0, 0.0, -0.285), squash=(1.0, 0.90))
    paint(mug, colour=MUG, fam="gloss")
    vm = mug["v"]
    # Cream decorative mug stripe band around mid-belly
    paint(mug, colour=CREAM, fam="gloss", where=(vm[:, 1] > -0.075) & (vm[:, 1] < -0.008))
    # Rich hot chocolate cocoa pool at the recessed top
    paint(mug, colour=COCOA, fam="gloss", where=(vm[:, 1] >= 0.082) & (np.hypot(vm[:, 0], vm[:, 2] + 0.285) < 0.126))
    parts.append(mug)

    # 2. Chunky curved ceramic C-handle arcing out on the right side (+X)
    h_pts = [
        (0.132,  0.068, -0.285),
        (0.206,  0.064, -0.285),
        (0.240,  0.004, -0.285),
        (0.236, -0.072, -0.285),
        (0.198, -0.126, -0.285),
        (0.126, -0.130, -0.285),
    ]
    if lod == 1:
        h_pts = [h_pts[i] for i in (0, 1, 3, 5)]
    elif lod == 2:
        h_pts = [h_pts[i] for i in (0, 2, 5)]
    handle = tube(h_pts, Q(0.025, 0.024, 0.022), Q(7, 5, 4), closed=False)
    paint(handle, colour=MUG, fam="gloss")
    parts.append(handle)

    # 3. Three plump pillowy toasted-cream marshmallows bobbing on top of the cocoa
    mm_specs = [
        ((-0.052, 0.132, -0.308), (0.044, 0.036, 0.042)),
        (( 0.042, 0.136, -0.258), (0.042, 0.034, 0.040)),
        ((-0.008, 0.146, -0.256), (0.038, 0.032, 0.038)),
    ]
    if lod == 2:
        mm_specs = [((0.0, 0.135, -0.285), (0.078, 0.040, 0.070))]
    for pos, rad in mm_specs:
        mm = ball(pos, rad, Q(8, 6, 5), Q(4, 3, 3))
        paint(mm, colour="#FFF3E4", fam="wool")
        parts.append(mm)

    # 4. Jaunty peppermint-striped candy stirrer stick poking out of the mug (lod0 & lod1)
    if lod < 2:
        st_stick = [
            (0.035, 0.100, -0.295),
            (0.058, 0.165, -0.305),
            (0.082, 0.232, -0.315),
            (0.105, 0.295, -0.324),
        ]
        if lod == 1:
            st_stick = [st_stick[0], st_stick[3]]
        stir = tube(st_stick, 0.017, Q(6, 4), closed=False)
        paint(stir, colour="#FFF6EE", fam="gloss")
        vs = stir["v"]
        stripe = ((np.floor((vs[:, 1] - 0.09) / 0.036).astype(int)) % 2) == 0
        paint(stir, colour="#D63442", fam="gloss", where=stripe)
        parts.append(stir)

    # 5. Stylized swirling steam curl wisps floating gently above the cocoa (lod0 only for crisp read)
    if lod == 0:
        steam_pts = [
            (-0.045, 0.195, -0.292),
            (-0.072, 0.242, -0.298),
            (-0.038, 0.292, -0.295),
            (-0.058, 0.335, -0.292),
        ]
        steam = tube(steam_pts, [0.012, 0.017, 0.015, 0.009], 5, closed=False)
        paint(steam, colour="snow_lit", fam="snow")
        parts.append(steam)

    # 6. Contoured shoulder straps
    parts += make_straps(lod)

    p = join(parts)
    bake_ao(p, dist=0.14, rays=Q(28, 18, 10), strength=0.40)
    smooth_ao(p, 1)
    shade(p, 0.84, 1.0, y0=-0.22, y1=0.33)
    return p


def sockets():
    return {"charm": (-0.155, -0.090, -0.285)}
