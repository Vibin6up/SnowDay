"""Sculpted Storybook Clay Crystal Snowglobe backpack (A-24): rounded 3D crystal snowglobe dome cradled on a
turned mahogany pedestal with brass nameplate and curved spine-hugging backing plate, housing a miniature
snowman (carrot nose & top hat) beside a snow-frosted pine tree, with fitted ergonomic mahogany straps.
Origin is the `chest` bone frame (contract 2 & 9: wear_slots.back.frame = 'chest')."""
import math
import os
import sys
import numpy as np
from clay import *
import _rig as G

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _pack as PK

ASSET = dict(id="pack_snowglobe", cls="pack", version=2, title="Snowglobe pack", slot="back")


def make_crystal_dome(lod, cy, cz):
    """Full rounded 3D crystal sphere shell (lathe around Y rotated +90 deg around X) cradling a recessed
    diorama alcove on the rear face. From side view it reads unmistakably as a round crystal snowglobe orb
    (NOT a flat-backed half-wedge!) while keeping the snowman & pine 100% readable in opaque Storybook Clay."""
    r_out = 0.164
    r_in = 0.140
    # Outer sphere wraps past the equator (ang_out to 2.18 rad ≈ 125°) into a rounded beveled crystal bezel rim,
    # then curves smoothly back into a concave sky-blue diorama interior wall.
    if lod == 0:
        ang_out = [0.0, 0.42, 0.88, 1.34, 1.78, 2.16]
        ang_in = [2.16, 1.80, 1.24, 0.64, 0.0]
    elif lod == 1:
        ang_out = [0.0, 0.72, 1.44, 2.14]
        ang_in = [2.14, 1.42, 0.0]
    else:
        ang_out = [0.0, 1.05, 2.12]
        ang_in = [2.12, 0.0]
    prof = [(r_out * math.sin(a), r_out * math.cos(a)) for a in ang_out]
    prof += [(r_in * math.sin(a), r_in * math.cos(a)) for a in ang_in]
    prof[0] = (0.0, r_out)
    prof[-1] = (0.0, r_in)
    dome = lathe(prof, Q(12, 8, 5))
    dome = xf(dome, t=(0.0, cy, cz), rot=(math.pi * 0.5, 0.0, 0.0))
    paint(dome, colour="ice", fam="ice")
    vd = dome["v"]
    dist_c = np.linalg.norm(vd - A(0.0, cy, cz), axis=1)
    paint(dome, colour="ice_deep", fam="ice", where=(dist_c < 0.149) & (vd[:, 2] > cz - 0.045))
    return dome


def build(lod):
    parts = []
    ZC = -0.252

    # 1. Curved mahogany harness backing cradle hugging the coat spine (zero gap!)
    parts.append(PK.backing_plate(lod, hw=0.118, y0=-0.165, y1=0.075, depth=0.042, colour="timber_dark", fam="wood", sink=0.018))

    # 2. Turned mahogany wooden snowglobe pedestal base seated flush into the backing cradle
    base_prof = [
        (0.000, -0.212),
        (0.144, -0.208),
        (0.156, -0.184),
        (0.140, -0.132),
        (0.150, -0.112),
        (0.132, -0.100),
        (0.000, -0.100),
    ]
    if lod == 1:
        base_prof = [base_prof[i] for i in (0, 1, 2, 4, 6)]
    elif lod == 2:
        base_prof = [(0.0, -0.208), (0.150, -0.188), (0.136, -0.102), (0.0, -0.100)]
    base = lathe(base_prof, Q(10, 7, 4), c=(0.0, 0.0, ZC), squash=(1.0, 0.86))
    paint(base, colour="timber_dark", fam="wood")
    paint(base, colour="timber", fam="wood", where=base["v"][:, 1] > -0.155)
    parts.append(base)

    # Gleaming brass nameplate plaque on the pedestal rear face (lod0 & lod1)
    if lod < 2:
        pl_rings = [
            ((0.0, -0.158, ZC - 0.122), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.020, 0.052, 3.6),
            ((0.0, -0.158, ZC - 0.136), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.017, 0.048, 3.6),
        ]
        plaque, _, _ = G.loft(pl_rings, Q(8, 5), cap0=True, cap1=True)
        paint(plaque, colour="brass", fam="metal")
        parts.append(plaque)

    # 3. Snowy diorama floor mound inside the snowglobe
    mound = ball((0.0, -0.088, ZC + 0.005), (0.128, 0.034, 0.108), Q(9, 6, 4), Q(4, 3, 2))
    paint(mound, colour="snow_lit", fam="snow")
    parts.append(mound)

    # 4. Full rounded 3D crystal snowglobe sphere dome
    dome = make_crystal_dome(lod, 0.024, ZC + 0.010)
    parts.append(dome)

    # 5. Tiny winter diorama inside: frosted evergreen pine (-X) + cute snowman (+X)
    pine_prof = [
        (0.000, -0.068),
        (0.050, -0.062),
        (0.030, -0.012),
        (0.040, -0.008),
        (0.000,  0.078),
    ] if lod < 2 else [(0.0, -0.066), (0.048, -0.062), (0.0, 0.076)]
    mini_pine = lathe(pine_prof, Q(7, 5, 4), c=(-0.050, 0.0, ZC - 0.004))
    paint(mini_pine, colour="pine_light", fam="clay")
    parts.append(mini_pine)

    sm_body = ball((0.046, -0.038, ZC - 0.004), 0.036, Q(7, 5, 4), Q(4, 3, 2))
    sm_head = ball((0.046,  0.010, ZC - 0.004), 0.026, Q(7, 5, 4), Q(4, 3, 2))
    paint(sm_body, colour="snow_lit", fam="snow")
    paint(sm_head, colour="snow_lit", fam="snow")
    parts += [sm_body, sm_head]

    if lod < 2:
        carrot = lathe([(0.0, 0.0), (0.007, 0.004), (0.0, 0.026)], Q(5, 4))
        carrot = xf(carrot, t=(0.046, 0.010, ZC - 0.026), rot=(-math.pi * 0.5, 0.0, 0.0))
        paint(carrot, colour="carrot", fam="clay")
        hat = lathe([(0.0, 0.030), (0.023, 0.031), (0.017, 0.037), (0.015, 0.060), (0.0, 0.061)], Q(6, 5), c=(0.046, 0.0, ZC - 0.004))
        paint(hat, colour="coal", fam="clay")
        parts += [carrot, hat]

    # Floating snow-sparkle dots inside top of globe on LOD0
    if lod == 0:
        for sx, sy, sz in ((-0.054, 0.098, ZC - 0.012), (0.048, 0.106, ZC - 0.008), (0.0, 0.122, ZC + 0.004)):
            flk = ball((sx, sy, sz), 0.010, 4, 3)
            paint(flk, colour="snow_lit", fam="glow")
            parts.append(flk)

    # 6. Contoured mahogany-leather shoulder straps anchored straight into backing plate
    parts += PK.make_straps(lod, top_anchor=(0.066, 0.055), bot_anchor=(0.072, -0.108), colour="timber_dark", fam="wool")

    p = join(parts)
    bake_ao(p, dist=0.14, rays=Q(28, 18, 10), strength=0.38)
    smooth_ao(p, 1)
    is_glow = p["sd"][:, 3] == 6
    shade(p, 0.84, 1.0, y0=-0.22, y1=0.20)
    p["ao"][is_glow] = 1.0
    return p


def sockets():
    return {"charm": (0.165, -0.135, -0.252)}
