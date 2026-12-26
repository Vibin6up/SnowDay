"""Sculpted Storybook Clay plush Penguin buddy backpack (A-24): plump navy-tuxedo penguin hugging the kid's back
flush with a snowy round belly patch, cheerful glossy orange beak, splayed flippers, tucked webbed orange feet,
glossy button eyes with cheek patches, and ergonomic navy shoulder straps anchored into a curved backing plate.
Origin is the `chest` bone frame (contract 2 & 9: wear_slots.back.frame = 'chest')."""
import os
import sys
import numpy as np
from clay import *
import _rig as G

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _pack as PK

ASSET = dict(id="pack_penguin", cls="pack", version=2, title="Penguin buddy pack", slot="back")


def build(lod):
    parts = []
    NAVY = "#26344A"
    BELLY = "#EEF4FB"
    BEAK = "#F08A3C"
    ZC = -0.214

    # 1. Curved navy harness backing anchor hugging coat spine (zero gap!)
    parts.append(PK.backing_plate(lod, hw=0.104, y0=-0.125, y1=0.110, depth=0.036, colour="#2B3B54", fam="wool", sink=0.018))

    # 2. Plump egg-shaped penguin plush torso (wool)
    body_prof = [
        (0.000, -0.205),
        (0.102, -0.186),
        (0.154, -0.124),
        (0.160, -0.042),
        (0.142,  0.035),
        (0.106,  0.086),
        (0.000,  0.102),
    ]
    if lod == 1:
        body_prof = [body_prof[i] for i in (0, 1, 3, 5, 6)]
    elif lod == 2:
        body_prof = [body_prof[i] for i in (0, 2, 4, 6)]
    body = lathe(body_prof, Q(12, 8, 5), c=(0.0, 0.0, ZC), squash=(1.04, 0.72))
    paint(body, colour=NAVY, fam="wool")
    v = body["v"]
    belly_mask = (v[:, 2] < ZC - 0.044) & (np.hypot(v[:, 0] / 0.114, (v[:, 1] + 0.062) / 0.122) < 1.0)
    paint(body, colour=BELLY, fam="wool", where=belly_mask)
    parts.append(body)

    # 3. Cute round plush penguin head perched on top of the torso
    head = ball((0.0, 0.142, ZC + 0.002), (0.118, 0.108, 0.100), Q(11, 8, 5), Q(6, 4, 3))
    paint(head, colour=NAVY, fam="wool")
    vh = head["v"]
    cheek_l = np.hypot((vh[:, 0] - 0.042) / 0.042, (vh[:, 1] - 0.136) / 0.050) < 1.0
    cheek_r = np.hypot((vh[:, 0] + 0.042) / 0.042, (vh[:, 1] - 0.136) / 0.050) < 1.0
    paint(head, colour=BELLY, fam="wool", where=(vh[:, 2] < ZC - 0.038) & (cheek_l | cheek_r))
    parts.append(head)

    # 4. Raised plush snowy belly pillow (lod0/lod1)
    if lod < 2:
        belly_pad = ball((0.0, -0.064, ZC - 0.078), (0.104, 0.110, 0.040), Q(9, 6), Q(5, 3))
        paint(belly_pad, colour=BELLY, fam="wool")
        parts.append(belly_pad)

    # 5. Sculpted glossy orange penguin beak pointing backward (-Z)
    bk_rings = [
        ((0.0, 0.128, ZC - 0.080), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.030, 0.046, 2.2),
        ((0.0, 0.122, ZC - 0.116), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.020, 0.032, 2.1),
        ((0.0, 0.114, ZC - 0.144), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.008, 0.012, 2.0),
    ]
    if lod == 2:
        bk_rings = [bk_rings[0], bk_rings[2]]
    beak, _, _ = G.loft(bk_rings, Q(7, 5, 4), cap0=True, cap1=True)
    paint(beak, colour=BEAK, fam="gloss")
    parts.append(beak)

    # 6. Glossy dark button eyes (lod0 & lod1)
    if lod < 2:
        eye_l = ball((0.044, 0.162, ZC - 0.088), (0.016, 0.018, 0.014), Q(6, 5), Q(4, 3))
        paint(eye_l, colour="pupil", fam="gloss")
        parts += [eye_l, flipx(eye_l)]

    # 7. Cute splayed plush flippers on left & right sides
    fl_pts = [
        (0.136,  0.032, ZC),
        (0.182, -0.036, ZC - 0.006),
        (0.196, -0.104, ZC - 0.010),
    ]
    if lod == 2:
        fl_pts = [fl_pts[0], fl_pts[2]]
    flip_l = tube(fl_pts, Q([0.034, 0.042, 0.022], [0.034, 0.040, 0.020], [0.032, 0.022]), Q(7, 5, 3), closed=False)
    paint(flip_l, colour=NAVY, fam="wool")
    parts += [flip_l, flipx(flip_l)]

    # 8. Plump orange webbed feet tucked cleanly under belly
    if lod < 2:
        foot_l = ball((0.070, -0.192, ZC - 0.034), (0.044, 0.024, 0.052), Q(7, 5), Q(4, 3))
        paint(foot_l, colour=BEAK, fam="clay")
        parts += [foot_l, flipx(foot_l)]

    # 9. Ergonomic cozy shoulder straps anchored straight into backing anchor
    parts += PK.make_straps(lod, top_anchor=(0.066, 0.088), bot_anchor=(0.068, -0.095), colour="#2B3B54", fam="wool")

    p = join(parts)
    bake_ao(p, dist=0.14, rays=Q(28, 18, 10), strength=0.42)
    smooth_ao(p, 1)
    shade(p, 0.82, 1.0, y0=-0.22, y1=0.25)
    return p


def sockets():
    return {"charm": (0.165, -0.095, -0.214)}
