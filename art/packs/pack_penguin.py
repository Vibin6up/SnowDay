"""Sculpted Storybook Clay plush Penguin buddy backpack (A-24): plump navy-tuxedo penguin hugging the kid's back
with a snowy round belly patch, cheerful glossy orange beak, splayed flippers, webbed orange feet, glossy button
eyes with cheek patches, and contoured cozy navy shoulder straps hugging the coat shoulders.
Origin is the `chest` bone frame (contract 2 & 9: wear_slots.back.frame = 'chest')."""
import numpy as np
from clay import *
import _rig as G

ASSET = dict(id="pack_penguin", cls="pack", version=1, title="Penguin buddy pack", slot="back")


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
    paint(s_l, colour="#2B3B54", fam="wool")
    return [s_l, flipx(s_l)]


def build(lod):
    parts = []
    NAVY = "#26344A"
    BELLY = "#EEF4FB"
    BEAK = "#F08A3C"

    # 1. Plump egg-shaped penguin plush torso (wool)
    body_prof = [
        (0.000, -0.215),
        (0.105, -0.195),
        (0.158, -0.130),
        (0.165, -0.045),
        (0.145,  0.035),
        (0.108,  0.088),
        (0.000,  0.105),
    ]
    if lod == 1:
        body_prof = [body_prof[i] for i in (0, 1, 3, 5, 6)]
    elif lod == 2:
        body_prof = [body_prof[i] for i in (0, 2, 4, 6)]
    body = lathe(body_prof, Q(12, 8, 5), c=(0.0, 0.0, -0.245), squash=(1.04, 0.72))
    paint(body, colour=NAVY, fam="wool")
    # Snowy oval tummy patch painted cleanly on the rear face (same wool family -> 0 mixed tris)
    v = body["v"]
    belly_mask = (v[:, 2] < -0.292) & (np.hypot(v[:, 0] / 0.118, (v[:, 1] + 0.065) / 0.128) < 1.0)
    paint(body, colour=BELLY, fam="wool", where=belly_mask)
    parts.append(body)

    # 2. Cute round plush penguin head perched on top of the torso
    head = ball((0.0, 0.148, -0.242), (0.122, 0.112, 0.104), Q(12, 8, 5), Q(6, 4, 3))
    paint(head, colour=NAVY, fam="wool")
    vh = head["v"]
    cheek_l = np.hypot((vh[:, 0] - 0.044) / 0.044, (vh[:, 1] - 0.142) / 0.052) < 1.0
    cheek_r = np.hypot((vh[:, 0] + 0.044) / 0.044, (vh[:, 1] - 0.142) / 0.052) < 1.0
    paint(head, colour=BELLY, fam="wool", where=(vh[:, 2] < -0.285) & (cheek_l | cheek_r))
    parts.append(head)

    # 3. Raised plush snowy belly pillow for tactile Storybook Clay depth (lod0/lod1)
    if lod < 2:
        belly_pad = ball((0.0, -0.068, -0.326), (0.108, 0.116, 0.042), Q(10, 6), Q(5, 3))
        paint(belly_pad, colour=BELLY, fam="wool")
        parts.append(belly_pad)

    # 4. Sculpted glossy orange penguin beak pointing backward (-Z)
    bk_rings = [
        ((0.0, 0.132, -0.326), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.032, 0.048, 2.2),
        ((0.0, 0.126, -0.365), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.022, 0.034, 2.1),
        ((0.0, 0.118, -0.396), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.008, 0.012, 2.0),
    ]
    if lod == 2:
        bk_rings = [bk_rings[0], bk_rings[2]]
    beak, _, _ = G.loft(bk_rings, Q(8, 6, 4), cap0=True, cap1=True)
    paint(beak, colour=BEAK, fam="gloss")
    parts.append(beak)

    # 5. Glossy dark button eyes (lod0 & lod1)
    if lod < 2:
        eye_l = ball((0.046, 0.168, -0.335), (0.017, 0.019, 0.014), Q(6, 5), Q(4, 3))
        paint(eye_l, colour="pupil", fam="gloss")
        parts += [eye_l, flipx(eye_l)]

    # 6. Cute splayed plush flippers on left & right sides
    fl_pts = [
        (0.140,  0.035, -0.242),
        (0.188, -0.035, -0.246),
        (0.205, -0.108, -0.252),
    ]
    if lod == 2:
        fl_pts = [fl_pts[0], fl_pts[2]]
    flip_l = tube(fl_pts, Q([0.036, 0.044, 0.024], [0.036, 0.042, 0.022], [0.034, 0.024]), Q(7, 5, 4), closed=False)
    paint(flip_l, colour=NAVY, fam="wool")
    parts += [flip_l, flipx(flip_l)]

    # 7. Plump orange webbed feet peeking out below
    if lod < 2:
        foot_l = ball((0.078, -0.214, -0.275), (0.048, 0.026, 0.062), Q(8, 5), Q(4, 3))
        paint(foot_l, colour=BEAK, fam="clay")
        parts += [foot_l, flipx(foot_l)]

    # 8. Contoured cozy shoulder straps
    parts += make_straps(lod)

    p = join(parts)
    bake_ao(p, dist=0.14, rays=Q(28, 18, 10), strength=0.42)
    smooth_ao(p, 1)
    shade(p, 0.82, 1.0, y0=-0.24, y1=0.25)
    return p


def sockets():
    return {"charm": (0.175, -0.095, -0.255)}
