"""Sculpted Storybook Clay plush Kitty buddy backpack (A-24): warm marmalade-ginger plush kitty with cream tummy,
perky triangular ears with rosy inner shells, cute button nose & glossy eyes, soft cream paws, an iconic curled
plush tail swooping up the side, and contoured shoulder straps hugging the coat shoulders.
Origin is the `chest` bone frame (contract 2 & 9: wear_slots.back.frame = 'chest')."""
import numpy as np
from clay import *
import _rig as G

ASSET = dict(id="pack_cat", cls="pack", version=1, title="Kitty buddy pack", slot="back")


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
    paint(s_l, colour="#A86034", fam="wool")
    return [s_l, flipx(s_l)]


def build(lod):
    parts = []
    FUR = "#D88346"
    CREAM = "#FFF0D8"
    PINK = "#F28FB0"

    # 1. Plump rounded plush kitty body
    body = ball((0.0, -0.062, -0.245), (0.148, 0.158, 0.104), Q(12, 8, 5), Q(6, 4, 3))
    paint(body, colour=FUR, fam="wool")
    vb = body["v"]
    tummy = (vb[:, 2] < -0.295) & (np.hypot(vb[:, 0] / 0.095, (vb[:, 1] + 0.072) / 0.102) < 1.0)
    paint(body, colour=CREAM, fam="wool", where=tummy)
    parts.append(body)

    # 2. Cute slightly-wide plush kitty head
    head = ball((0.0, 0.132, -0.246), (0.128, 0.108, 0.102), Q(12, 8, 5), Q(6, 4, 3))
    paint(head, colour=FUR, fam="wool")
    vh = head["v"]
    muzzle_mask = (vh[:, 2] < -0.312) & (np.hypot(vh[:, 0] / 0.056, (vh[:, 1] - 0.112) / 0.040) < 1.0)
    paint(head, colour=CREAM, fam="wool", where=muzzle_mask)
    parts.append(head)

    # 3. Perky triangular kitty ears (outer fur + rosy inner ear)
    ear_rings = [
        ((0.078, 0.202, -0.248), (0.0, 0.0, 1.0), (0.86, 0.50, 0.0), 0.032, 0.044, 2.2),
        ((0.105, 0.258, -0.252), (0.0, 0.0, 1.0), (0.86, 0.50, 0.0), 0.020, 0.026, 2.1),
        ((0.122, 0.294, -0.255), (0.0, 0.0, 1.0), (0.86, 0.50, 0.0), 0.006, 0.008, 2.0),
    ]
    if lod == 2:
        ear_rings = [ear_rings[0], ear_rings[2]]
    ear_l, _, _ = G.loft(ear_rings, Q(7, 5, 4), cap0=True, cap1=True)
    paint(ear_l, colour=FUR, fam="wool")
    ve = ear_l["v"]
    paint(ear_l, colour=PINK, fam="wool", where=(ve[:, 2] < -0.260) & (ve[:, 1] < 0.275))
    parts += [ear_l, flipx(ear_l)]

    # 4. Glossy button eyes & rosy kitty button nose (lod0 & lod1)
    if lod < 2:
        eye_l = ball((0.048, 0.152, -0.336), (0.017, 0.019, 0.014), Q(6, 5), Q(4, 3))
        paint(eye_l, colour="pupil", fam="gloss")
        nose = ball((0.0, 0.122, -0.348), (0.018, 0.013, 0.014), Q(6, 4), Q(3, 3))
        paint(nose, colour=PINK, fam="gloss")
        parts += [eye_l, flipx(eye_l), nose]

    # 5. Cozy cream bottom paws (lod0 & lod1)
    if lod < 2:
        paw_l = ball((0.072, -0.202, -0.278), (0.044, 0.030, 0.052), Q(7, 5), Q(4, 3))
        paint(paw_l, colour=CREAM, fam="wool")
        parts += [paw_l, flipx(paw_l)]

    # 6. Iconic curled plush kitty tail swooping playfully up to the right with a cream tip!
    t_pts = [
        (0.025, -0.155, -0.325),
        (0.115, -0.172, -0.348),
        (0.198, -0.122, -0.338),
        (0.228, -0.028, -0.312),
        (0.202,  0.052, -0.298),
        (0.158,  0.070, -0.304),
    ]
    t_rad = [0.028, 0.030, 0.032, 0.031, 0.028, 0.022]
    if lod == 1:
        t_pts = [t_pts[i] for i in (0, 2, 3, 5)]
        t_rad = [t_rad[i] for i in (0, 2, 3, 5)]
    elif lod == 2:
        t_pts = [t_pts[i] for i in (0, 2, 4)]
        t_rad = [t_rad[i] for i in (0, 2, 4)]
    tail = tube(t_pts, t_rad, Q(7, 5, 4), closed=False)
    paint(tail, colour=FUR, fam="wool")
    paint(tail, colour=CREAM, fam="wool", where=tail["v"][:, 1] > 0.025)
    parts.append(tail)

    # 7. Contoured shoulder straps
    parts += make_straps(lod)

    p = join(parts)
    bake_ao(p, dist=0.14, rays=Q(28, 18, 10), strength=0.42)
    smooth_ao(p, 1)
    shade(p, 0.82, 1.0, y0=-0.24, y1=0.29)
    return p


def sockets():
    return {"charm": (-0.155, -0.090, -0.255)}
