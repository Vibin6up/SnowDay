"""Sculpted Storybook Clay plush Kitty buddy backpack (A-24): warm marmalade-ginger plush kitty hugging the back
flush with cream tummy, perky triangular ears with rosy inner shells, cute button nose & glossy eyes, tucked cream
paws, snug curled S-tail hugging right beside the body (no stiff side sausage!), and fitted ergonomic straps.
Origin is the `chest` bone frame (contract 2 & 9: wear_slots.back.frame = 'chest')."""
import os
import sys
import numpy as np
from clay import *
import _rig as G

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _pack as PK

ASSET = dict(id="pack_cat", cls="pack", version=2, title="Kitty buddy pack", slot="back")


def build(lod):
    parts = []
    FUR = "#D88346"
    CREAM = "#FFF0D8"
    PINK = "#F28FB0"
    ZC = -0.212

    # 1. Curved fur backing anchor hugging the coat spine (zero gap!)
    parts.append(PK.backing_plate(lod, hw=0.102, y0=-0.125, y1=0.110, depth=0.036, colour="#A86034", fam="wool", sink=0.018))

    # 2. Plump rounded plush kitty body seated flush against the coat back
    body = ball((0.0, -0.060, ZC), (0.144, 0.152, 0.104), Q(12, 8, 5), Q(6, 4, 3))
    paint(body, colour=FUR, fam="wool")
    vb = body["v"]
    tummy = (vb[:, 2] < ZC - 0.048) & (np.hypot(vb[:, 0] / 0.092, (vb[:, 1] + 0.070) / 0.098) < 1.0)
    paint(body, colour=CREAM, fam="wool", where=tummy)
    parts.append(body)

    # 3. Cute slightly-wide plush kitty head
    head = ball((0.0, 0.128, ZC - 0.004), (0.124, 0.104, 0.098), Q(11, 8, 5), Q(6, 4, 3))
    paint(head, colour=FUR, fam="wool")
    vh = head["v"]
    muzzle_mask = (vh[:, 2] < ZC - 0.066) & (np.hypot(vh[:, 0] / 0.054, (vh[:, 1] - 0.108) / 0.038) < 1.0)
    paint(head, colour=CREAM, fam="wool", where=muzzle_mask)
    parts.append(head)

    # 4. Perky triangular kitty ears (outer fur + rosy inner ear)
    ear_rings = [
        ((0.074, 0.198, ZC - 0.006), (0.0, 0.0, 1.0), (0.86, 0.50, 0.0), 0.030, 0.042, 2.2),
        ((0.102, 0.252, ZC - 0.010), (0.0, 0.0, 1.0), (0.86, 0.50, 0.0), 0.019, 0.025, 2.1),
        ((0.118, 0.286, ZC - 0.012), (0.0, 0.0, 1.0), (0.86, 0.50, 0.0), 0.006, 0.008, 2.0),
    ]
    if lod == 2:
        ear_rings = [ear_rings[0], ear_rings[2]]
    ear_l, _, _ = G.loft(ear_rings, Q(6, 5, 4), cap0=True, cap1=True)
    paint(ear_l, colour=FUR, fam="wool")
    ve = ear_l["v"]
    paint(ear_l, colour=PINK, fam="wool", where=(ve[:, 2] < ZC - 0.016) & (ve[:, 1] < 0.268))
    parts += [ear_l, flipx(ear_l)]

    # 5. Glossy button eyes & rosy kitty button nose (lod0 & lod1)
    if lod < 2:
        eye_l = ball((0.046, 0.148, ZC - 0.090), (0.017, 0.019, 0.014), Q(6, 5), Q(4, 3))
        paint(eye_l, colour="pupil", fam="gloss")
        nose = ball((0.0, 0.118, ZC - 0.100), (0.018, 0.013, 0.014), Q(6, 4), Q(3, 3))
        paint(nose, colour=PINK, fam="gloss")
        parts += [eye_l, flipx(eye_l), nose]

    # 6. Cozy tucked cream paws resting snugly against lower tummy (lod0 & lod1)
    if lod < 2:
        paw_l = ball((0.068, -0.172, ZC - 0.058), (0.038, 0.028, 0.038), Q(7, 5), Q(4, 3))
        paint(paw_l, colour=CREAM, fam="wool")
        parts += [paw_l, flipx(paw_l)]

    # 7. Snugger curled plush tail hugging right alongside the kitty hip with cream tip!
    t_pts = [
        (0.055, -0.145, ZC - 0.072),
        (0.118, -0.156, ZC - 0.088),
        (0.156, -0.114, ZC - 0.082),
        (0.162, -0.044, ZC - 0.064),
        (0.138,  0.008, ZC - 0.052),
    ]
    t_rad = [0.024, 0.027, 0.029, 0.026, 0.020]
    if lod == 1:
        t_pts = [t_pts[i] for i in (0, 2, 4)]
        t_rad = [t_rad[i] for i in (0, 2, 4)]
    elif lod == 2:
        t_pts = [t_pts[0], t_pts[3]]
        t_rad = [t_rad[0], t_rad[3]]
    tail = tube(t_pts, t_rad, Q(6, 5, 3), closed=False)
    paint(tail, colour=FUR, fam="wool")
    paint(tail, colour=CREAM, fam="wool", where=tail["v"][:, 1] > -0.025)
    parts.append(tail)

    # 8. Ergonomic shoulder straps anchored straight into backing anchor
    parts += PK.make_straps(lod, top_anchor=(0.066, 0.088), bot_anchor=(0.068, -0.095), colour="#A86034", fam="wool")

    p = join(parts)
    bake_ao(p, dist=0.14, rays=Q(28, 18, 10), strength=0.42)
    smooth_ao(p, 1)
    shade(p, 0.82, 1.0, y0=-0.22, y1=0.28)
    return p


def sockets():
    return {"charm": (-0.145, -0.090, -0.212)}
