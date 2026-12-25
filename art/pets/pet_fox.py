"""Arctic/Red/Silver/Frost fox companion pet: Storybook Clay proportions with expressive sculpted head,
perky triangular ears with soft inner hollows, fluffy cheek ruffs, tapered muzzle with glossy nose,
bright glossy Pixar eyes, cozy scarf/collar with gold tag, four neat paws, and a huge sweeping bushy tail.
Palette slots: `main` (primary coat), `trim` (belly/chest/muzzle/cheeks), `fluff` (tail tip & ruff highlights),
`boot` (paws & ear tips), `accent` (collar), `hat` (neckerchief), `eye` (iris)."""
import math
import numpy as np
from clay import *

ASSET = dict(id="pet_fox", cls="pet", version=1, title="Winter Fox companion pet")


def _eye_unit(sx, lod):
    """Sculpted glossy Pixar eye: warm white sclera, iris (`eye` slot), dark pupil, twin catchlights."""
    parts = []
    # Eye sits proudly on the front-side of the head surface (~z=0.35)
    cx, cy, cz = sx * 0.098, 0.588, 0.342
    rot = (0.0, sx * 0.28, 0.0)
    # Sclera backing
    scl = xf(ball((0, 0, 0), (0.050, 0.054, 0.030), Q(10, 6, 4), Q(6, 4, 2)), (cx, cy, cz), rot=rot)
    parts.append(paint(scl, "eye_white", fam="eye"))
    if lod < 2:
        # Colored iris disc
        iri = xf(ball((0, 0, 0.017), (0.038, 0.042, 0.019), Q(10, 6), Q(5, 3)), (cx, cy, cz), rot=rot)
        parts.append(paint(iri, slot="eye", fam="eye"))
    # Deep glossy pupil
    pup = xf(ball((0, 0.002, 0.026 if lod < 2 else 0.018), (0.026, 0.030, 0.014), Q(8, 5, 4), Q(4, 3, 2)), (cx, cy, cz), rot=rot)
    parts.append(paint(pup, "pupil", fam="eye"))
    if lod < 2:
        # Primary catchlight dot (top-right)
        c1 = xf(ball((0.013, 0.016, 0.036), (0.011, 0.012, 0.007), Q(6, 4), Q(3, 2)), (cx, cy, cz), rot=rot)
        parts.append(paint(c1, "eye_white", fam="eye"))
    if lod == 0:
        # Secondary tiny catchlight (bottom-left)
        c2 = xf(ball((-0.010, -0.012, 0.035), (0.006, 0.006, 0.005), 5, 3), (cx, cy, cz), rot=rot)
        parts.append(paint(c2, "eye_white", fam="eye"))
    return parts


def build(lod):
    parts = []

    # 1. Sculpted organic torso + chest ruff + head + muzzle (melted clay field)
    torso = ell((0.0, 0.265, 0.01), (0.195, 0.180, 0.260), rot=(-0.10, 0.0, 0.0))
    chest = ell((0.0, 0.335, 0.165), (0.172, 0.165, 0.145))
    neck = cap((0.0, 0.36, 0.155), (0.0, 0.50, 0.175), 0.132, 0.125)
    head = ell((0.0, 0.560, 0.175), (0.212, 0.184, 0.196))
    cheek_l = ell((0.158, 0.510, 0.172), (0.100, 0.078, 0.095), rot=(0.0, 0.25, -0.18))
    cheek_r = ell((-0.158, 0.510, 0.172), (0.100, 0.078, 0.095), rot=(0.0, -0.25, 0.18))
    muzzle = ell((0.0, 0.505, 0.338), (0.088, 0.066, 0.118), rot=(0.08, 0.0, 0.0))
    brow_ridge = ell((0.0, 0.635, 0.275), (0.128, 0.044, 0.068))

    # Four sculpted legs blended gently into torso
    legs_f = []
    for sx in (1, -1):
        legs_f.append(cap((sx * 0.105, 0.20, 0.155), (sx * 0.105, 0.052, 0.165), 0.055, 0.046))
        legs_f.append(ell((sx * 0.105, 0.040, 0.192), (0.056, 0.042, 0.070)))
        legs_f.append(cap((sx * 0.118, 0.21, -0.155), (sx * 0.118, 0.052, -0.155), 0.062, 0.048))
        legs_f.append(ell((sx * 0.118, 0.040, -0.125), (0.058, 0.042, 0.072)))

    f_body = U(0.055, torso, chest, neck)
    f_body = U(0.042, f_body, head, cheek_l, cheek_r, muzzle, brow_ridge)
    f_body = U(0.032, f_body, *legs_f)
    f_body = cut(0.008, handmade(f_body, 0.005, 0.22, 11), plane((0, 1, 0), 0.0))

    body = floor_cut(mesh(f_body, (-0.34, -0.02, -0.34), (0.34, 0.80, 0.50), Q(920, 340, 100), vox=Q(0.010, 0.013, 0.018)))

    # Paint coat (`main`) -> belly/chest/lower cheeks/muzzle (`trim`) -> dark/snow paws (`boot`)
    v = body["v"]
    is_belly = (
        ((v[:, 1] < 0.42) & (v[:, 2] > 0.06) & (np.abs(v[:, 0]) < 0.18)) |
        ((v[:, 1] < 0.24) & (v[:, 1] > 0.11) & (np.abs(v[:, 0]) < 0.14)) |
        ((v[:, 1] > 0.43) & (v[:, 1] < 0.555) & (v[:, 2] > 0.15))
    )
    belly_mix = sstep(0.02, 0.16, np.where(is_belly, 0.16, 0.0))
    # Smooth analytical mask for fox chest, belly, cheeks and muzzle
    m_chest = sstep(0.06, 0.22, v[:, 2]) * (1.0 - sstep(0.36, 0.46, v[:, 1])) * (1.0 - sstep(0.11, 0.20, np.abs(v[:, 0])))
    m_face = sstep(0.14, 0.28, v[:, 2]) * (1.0 - sstep(0.515, 0.575, v[:, 1])) * sstep(0.41, 0.46, v[:, 1])
    m_muzzle = sstep(0.28, 0.34, v[:, 2]) * (1.0 - sstep(0.54, 0.58, v[:, 1]))
    m_trim = np.clip(np.maximum.reduce([m_chest, m_face, m_muzzle]), 0.0, 1.0)
    is_paw = v[:, 1] < 0.115

    paint(body, slot="main", slot2="trim", mix=m_trim, fam="hair")
    paint(body, slot="boot", slot2="main", mix=sstep(0.065, 0.115, v[:, 1]), fam="hair", where=is_paw)
    shade(body, 0.86, 1.0)
    parts.append(body)

    # 2. Iconic oversized perky fox ears (outer coat + dark/fluff tips + soft inner ear hollow)
    for sx in (1, -1):
        e_prof = [(0.092, 0.0), (0.088, 0.055), (0.068, 0.125), (0.036, 0.195), (0.010, 0.235), (0.0, 0.244)] if lod < 2 else [(0.090, 0.0), (0.058, 0.13), (0.0, 0.238)]
        ear = lathe(e_prof, Q(10, 7, 5), squash=(1.0, 0.62))
        # Subtle scoop forward on the front of the ear
        front = ear["v"][:, 2] > 0.0
        ear["v"][front, 2] *= 0.72
        tip_m = sstep(0.14, 0.22, ear["v"][:, 1])
        paint(ear, slot="main", slot2="boot", mix=tip_m, fam="hair")
        ear = xf(wobble(ear, 0.003, 0.10, 3 + sx), (sx * 0.125, 0.665, 0.155), rot=(-0.08, sx * 0.22, -sx * 0.24))
        parts.append(ear)
        if lod < 2:
            in_prof = [(0.054, 0.02), (0.048, 0.08), (0.024, 0.155), (0.0, 0.185)]
            inner = lathe(in_prof, Q(7, 5), squash=(1.0, 0.36))
            paint(inner, "rose", fam="wool")
            inner = xf(inner, (sx * 0.123, 0.668, 0.180), rot=(-0.04, sx * 0.22, -sx * 0.24))
            parts.append(inner)

    # 3. Huge signature fluffy sweeping fox tail (`main` fading to snowy `fluff` tip!)
    t_pts = [
        (0.0, 0.22, -0.22),
        (0.02, 0.24, -0.33),
        (0.05, 0.31, -0.44),
        (0.07, 0.42, -0.48),
        (0.05, 0.51, -0.43),
    ] if lod < 2 else [(0.0, 0.22, -0.22), (0.04, 0.31, -0.44), (0.05, 0.49, -0.44)]
    t_rs = [0.072, 0.125, 0.148, 0.118, 0.044] if lod < 2 else [0.075, 0.142, 0.048]
    tail = wobble(tube(t_pts, t_rs, Q(10, 6, 4)), 0.007, 0.14, 17)
    tip_mix = sstep(-0.42, -0.49, tail["v"][:, 2]) * 0.45 + sstep(0.37, 0.48, tail["v"][:, 1]) * 0.85
    paint(tail, slot="main", slot2="fluff", mix=np.clip(tip_mix, 0.0, 1.0), fam="wool")
    parts.append(shade(tail, 0.86, 1.0))

    # 4. Glossy cute button nose + rosy cheeks
    nose = ball((0.0, 0.525, 0.448), (0.036, 0.028, 0.030), Q(8, 6, 5), Q(6, 4, 3))
    parts.append(paint(nose, "pupil", fam="gloss"))

    if lod < 2:
        for sx in (1, -1):
            chk = ball((sx * 0.146, 0.518, 0.292), (0.032, 0.022, 0.018), 6, 4)
            parts.append(paint(chk, "rose", fam="wool"))

    # 5. Expressive Pixar eyes
    for sx in (1, -1):
        parts.extend(_eye_unit(sx, lod))

    # 6. Cozy collar (`accent`), little neckerchief (`hat`), and gold charm tag (`metal`)
    cn = Q(12, 8, 6)
    c_ring = [(math.sin(a) * 0.166, 0.415 - math.cos(a) * 0.040, 0.155 + math.cos(a) * 0.160) for a in np.linspace(0, 2 * math.pi, cn, endpoint=False)]
    collar = tube(c_ring, 0.032, Q(5, 4, 3), closed=True)
    parts.append(paint(collar, slot="accent", fam="wool"))
    if lod < 2:
        kerchief = xf(lathe([(0.0, 0.0), (0.092, 0.125), (0.0, 0.135)], Q(6, 4), squash=(1.1, 0.35)), (0.0, 0.262, 0.300), rot=(-0.22, 0.0, 0.0))
        parts.append(paint(kerchief, slot="hat", fam="wool"))
        tag = xf(ball((0, 0, 0), (0.028, 0.028, 0.012), Q(8, 5), Q(4, 3)), (0.0, 0.352, 0.328))
        parts.append(paint(tag, "gold", fam="metal"))

    p = join(parts)
    bake_ao(p, ground=0.0, dist=0.32, rays=Q(32, 20, 12), strength=0.68)
    smooth_ao(p, iters=2)
    return p


def sockets():
    return {
        "collar": (0.0, 0.39, 0.22),
        "perch": (0.0, 0.0, 0.0),
        "mouth": (0.0, 0.495, 0.42),
        "back": (0.0, 0.38, -0.05),
    }
