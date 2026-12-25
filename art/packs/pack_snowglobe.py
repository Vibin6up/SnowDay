"""Sculpted Storybook Clay Crystal Snowglobe backpack (A-24): turned mahogany pedestal base with brass nameplate,
thickened crystal ice showcase dome alcove open toward the rear viewer with a sparkling crystal bezel ring,
housing a cozy miniature snowman (with carrot nose & dark top hat) beside a tiny snow-frosted pine tree, plus
contoured mahogany-leather shoulder straps.
Origin is the `chest` bone frame (contract 2 & 9: wear_slots.back.frame = 'chest')."""
import math
import numpy as np
from clay import *
import _rig as G

ASSET = dict(id="pack_snowglobe", cls="pack", version=1, title="Snowglobe pack", slot="back")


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
    paint(s_l, colour="timber_dark", fam="wool")
    return [s_l, flipx(s_l)]


def make_crystal_dome(lod, cy, cz):
    """Closed double-walled crystal dome shell cradling the diorama (open toward -Z so the snowman & pine stay
    100% visible in opaque Storybook Clay without alpha blending!). Built via lathe round Y then rotated -90 deg
    around X so its open rim faces -Z with strictly outward normals."""
    r_out = 0.172
    r_in = 0.146
    # Profile in (r, y_local): outer bowl from pole y=+r_out down to rim y=-0.032, then wraps smoothly into inner wall
    if lod == 0:
        ang_out = [0.0, 0.30, 0.62, 0.96, 1.32, 1.66]
        ang_in = [1.66, 1.32, 0.90, 0.45, 0.0]
    elif lod == 1:
        ang_out = [0.0, 0.55, 1.12, 1.66]
        ang_in = [1.66, 1.05, 0.0]
    else:
        ang_out = [0.0, 0.90, 1.66]
        ang_in = [1.66, 0.0]
    prof = [(r_out * math.sin(a), r_out * math.cos(a)) for a in ang_out]
    prof += [(r_in * math.sin(a), r_in * math.cos(a)) for a in ang_in]
    prof[0] = (0.0, r_out)
    prof[-1] = (0.0, r_in)
    dome = lathe(prof, Q(14, 10, 5))
    # Rotate +90 deg around X so +Y pole maps to +Z (against coat) and open rim faces -Z (toward camera behind kid!)
    dome = xf(dome, t=(0.0, cy, cz), rot=(math.pi * 0.5, 0.0, 0.0))
    paint(dome, colour="ice", fam="ice")
    vd = dome["v"]
    # Deeper glacier sky-blue tint inside the concave diorama backdrop
    dist_c = np.linalg.norm(vd - A(0.0, cy, cz), axis=1)
    paint(dome, colour="ice_deep", fam="ice", where=(dist_c < 0.156) & (vd[:, 2] > cz + 0.015))
    return dome


def build(lod):
    parts = []
    ZC = -0.280

    # 1. Turned mahogany wooden snowglobe pedestal base
    base_prof = [
        (0.000, -0.228),
        (0.152, -0.225),
        (0.162, -0.200),
        (0.146, -0.145),
        (0.156, -0.125),
        (0.136, -0.112),
        (0.000, -0.112),
    ]
    if lod == 1:
        base_prof = [base_prof[i] for i in (0, 1, 2, 4, 6)]
    elif lod == 2:
        base_prof = [(0.0, -0.225), (0.158, -0.205), (0.142, -0.115), (0.0, -0.112)]
    base = lathe(base_prof, Q(12, 8, 5), c=(0.0, 0.0, ZC), squash=(1.0, 0.85))
    paint(base, colour="timber_dark", fam="wood")
    paint(base, colour="timber", fam="wood", where=base["v"][:, 1] > -0.165)
    parts.append(base)

    # Gleaming brass nameplate plaque on the pedestal rear face (lod0 & lod1)
    if lod < 2:
        pl_rings = [
            ((0.0, -0.172, ZC - 0.130), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.022, 0.056, 3.6),
            ((0.0, -0.172, ZC - 0.144), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.019, 0.052, 3.6),
        ]
        plaque, _, _ = G.loft(pl_rings, Q(8, 5), cap0=True, cap1=True)
        paint(plaque, colour="brass", fam="metal")
        parts.append(plaque)

    # 2. Snowy diorama floor mound inside the snowglobe
    mound = ball((0.0, -0.095, ZC - 0.005), (0.138, 0.036, 0.115), Q(10, 6, 4), Q(4, 3, 2))
    paint(mound, colour="snow_lit", fam="snow")
    parts.append(mound)

    # 3. Thickened double-walled crystal ice snowglobe dome alcove
    dome = make_crystal_dome(lod, 0.028, ZC + 0.012)
    parts.append(dome)

    # 4. Tiny winter diorama inside: mini evergreen pine tree on left (-X) + cute snowman on right (+X)
    pine_prof = [
        (0.000, -0.075),
        (0.056, -0.070),
        (0.034, -0.015),
        (0.044, -0.010),
        (0.000,  0.088),
    ] if lod < 2 else [(0.0, -0.072), (0.052, -0.068), (0.0, 0.085)]
    mini_pine = lathe(pine_prof, Q(7, 5, 4), c=(-0.058, 0.0, ZC - 0.015))
    paint(mini_pine, colour="pine_light", fam="clay")
    parts.append(mini_pine)

    # Tiny snowman (body + head; carrot nose + mini top hat on lod0/lod1)
    sm_body = ball((0.054, -0.042, ZC - 0.012), 0.040, Q(7, 5, 4), Q(4, 3, 2))
    sm_head = ball((0.054,  0.012, ZC - 0.012), 0.029, Q(7, 5, 4), Q(4, 3, 2))
    paint(sm_body, colour="snow_lit", fam="snow")
    paint(sm_head, colour="snow_lit", fam="snow")
    parts += [sm_body, sm_head]

    if lod < 2:
        carrot = lathe([(0.0, 0.0), (0.008, 0.004), (0.0, 0.032)], Q(5, 4))
        carrot = xf(carrot, t=(0.054, 0.012, ZC - 0.038), rot=(-math.pi * 0.5, 0.0, 0.0))
        paint(carrot, colour="carrot", fam="clay")
        hat = lathe([(0.0, 0.034), (0.026, 0.035), (0.020, 0.042), (0.018, 0.068), (0.0, 0.069)], Q(6, 5), c=(0.054, 0.0, ZC - 0.012))
        paint(hat, colour="coal", fam="clay")
        parts += [carrot, hat]

    # Floating snow-sparkle dots near top of dome on LOD0
    if lod == 0:
        for sx, sy, sz in ((-0.065, 0.115, ZC - 0.030), (0.058, 0.122, ZC - 0.026), (0.0, 0.145, ZC - 0.012)):
            flk = ball((sx, sy, sz), 0.012, 4, 3)
            paint(flk, colour="snow_lit", fam="glow")
            parts.append(flk)

    # 5. Contoured mahogany-leather shoulder straps
    parts += make_straps(lod)

    p = join(parts)
    bake_ao(p, dist=0.14, rays=Q(28, 18, 10), strength=0.38)
    smooth_ao(p, 1)
    is_glow = p["sd"][:, 3] == 6  # FAMILY_ID["glow"]
    shade(p, 0.84, 1.0, y0=-0.23, y1=0.20)
    p["ao"][is_glow] = 1.0
    return p


def sockets():
    return {"charm": (0.175, -0.145, -0.280)}
