"""Husky Sled Pup companion pet: fluffy Storybook Clay puppy with iconic husky face mask & snowy brows,
sturdy body, plush chest ruff, happy pink tongue, glossy nose, icy-blue Pixar eyes, perky thick ears,
bold winter collar with gold tag, and a fluffy sickle-curled sled-pup tail.
Palette slots: `main` (sled coat & cap), `trim` (belly, chest, muzzle, brows), `fluff` (tail underside & ruff),
`boot` (lower legs/paws), `accent` (collar), `eye` (iris)."""
import math
import numpy as np
from clay import *

ASSET = dict(id="pet_husky", cls="pet", version=1, title="Husky Sled Pup companion pet")


def _eye_unit(sx, lod):
    parts = []
    cx, cy, cz = sx * 0.098, 0.620, 0.346
    rot = (0.0, sx * 0.26, 0.0)
    scl = xf(ball((0, 0, 0), (0.052, 0.055, 0.030), Q(10, 6, 4), Q(6, 4, 2)), (cx, cy, cz), rot=rot)
    parts.append(paint(scl, "eye_white", fam="eye"))
    if lod < 2:
        iri = xf(ball((0, 0, 0.017), (0.040, 0.043, 0.020), Q(10, 6), Q(5, 3)), (cx, cy, cz), rot=rot)
        parts.append(paint(iri, slot="eye", fam="eye"))
    pup = xf(ball((0, 0.002, 0.027 if lod < 2 else 0.018), (0.026, 0.030, 0.015), Q(8, 5, 4), Q(4, 3, 2)), (cx, cy, cz), rot=rot)
    parts.append(paint(pup, "pupil", fam="eye"))
    if lod < 2:
        c1 = xf(ball((0.013, 0.016, 0.037), (0.012, 0.013, 0.007), Q(6, 4), Q(3, 2)), (cx, cy, cz), rot=rot)
        parts.append(paint(c1, "eye_white", fam="eye"))
    if lod == 0:
        c2 = xf(ball((-0.010, -0.012, 0.036), (0.006, 0.006, 0.005), 5, 3), (cx, cy, cz), rot=rot)
        parts.append(paint(c2, "eye_white", fam="eye"))
    return parts


def build(lod):
    parts = []

    # 1. Sturdy husky pup body + fluffy chest ruff + broad head + chunky muzzle + 4 strong legs
    torso = ell((0.0, 0.278, -0.01), (0.215, 0.195, 0.280), rot=(-0.05, 0.0, 0.0))
    chest = ell((0.0, 0.345, 0.165), (0.185, 0.172, 0.145))
    neck = cap((0.0, 0.38, 0.155), (0.0, 0.53, 0.165), 0.148, 0.138)
    head = ell((0.0, 0.592, 0.168), (0.220, 0.198, 0.205))
    cheek_l = ell((0.155, 0.545, 0.165), (0.095, 0.080, 0.095))
    cheek_r = ell((-0.155, 0.545, 0.165), (0.095, 0.080, 0.095))
    muzzle = ell((0.0, 0.532, 0.332), (0.098, 0.074, 0.105), rot=(0.06, 0.0, 0.0))

    legs_f = []
    for sx in (1, -1):
        legs_f.append(cap((sx * 0.112, 0.21, 0.155), (sx * 0.112, 0.055, 0.160), 0.062, 0.052))
        legs_f.append(ell((sx * 0.112, 0.044, 0.190), (0.062, 0.046, 0.076)))
        legs_f.append(cap((sx * 0.125, 0.22, -0.168), (sx * 0.125, 0.055, -0.168), 0.068, 0.054))
        legs_f.append(ell((sx * 0.125, 0.044, -0.135), (0.064, 0.046, 0.078)))

    f_body = U(0.058, torso, chest, neck)
    f_body = U(0.045, f_body, head, cheek_l, cheek_r, muzzle)
    f_body = U(0.036, f_body, *legs_f)
    f_body = cut(0.008, handmade(f_body, 0.005, 0.22, 31), plane((0, 1, 0), 0.0))

    body = floor_cut(mesh(f_body, (-0.34, -0.02, -0.36), (0.34, 0.84, 0.48), Q(920, 380, 100), vox=Q(0.010, 0.013, 0.018)))

    # Iconic Husky markings: dark sled coat cap & back (`main`) + crisp snowy face mask, belly, chest, & brow pips (`trim`)
    v = body["v"]
    # Belly + fluffy front chest
    m_belly = (1.0 - sstep(0.18, 0.30, v[:, 1])) * sstep(-0.22, 0.08, v[:, 2]) * (1.0 - sstep(0.13, 0.22, np.abs(v[:, 0])))
    m_chest = sstep(0.06, 0.22, v[:, 2]) * (1.0 - sstep(0.38, 0.48, v[:, 1]))
    # Lower face + cheeks + muzzle mask (leaves widow's peak between eyes!)
    widow = (1.0 - sstep(0.025, 0.065, np.abs(v[:, 0]))) * sstep(0.585, 0.645, v[:, 1])
    m_face = sstep(0.18, 0.26, v[:, 2]) * (1.0 - sstep(0.585, 0.645, v[:, 1])) * sstep(0.42, 0.47, v[:, 1]) * (1.0 - widow * 0.85)
    m_muz = sstep(0.28, 0.33, v[:, 2]) * (1.0 - sstep(0.56, 0.61, v[:, 1]))
    # Classic husky white eyebrow dots
    d_brow = np.hypot((np.abs(v[:, 0]) - 0.075) / 0.036, (v[:, 1] - 0.682) / 0.026)
    m_brow = (1.0 - sstep(0.7, 1.05, d_brow)) * sstep(0.22, 0.29, v[:, 2])
    m_trim = np.clip(np.maximum.reduce([m_belly, m_chest, m_face, m_muz, m_brow]), 0.0, 1.0)
    is_paw = v[:, 1] < 0.115

    paint(body, slot="main", slot2="trim", mix=m_trim, fam="hair")
    paint(body, slot="trim", slot2="boot", mix=sstep(0.06, 0.115, v[:, 1]), fam="hair", where=is_paw)
    shade(body, 0.86, 1.0)
    parts.append(body)

    # 2. Perky thick husky ears with soft pink inner ears
    for sx in (1, -1):
        e_prof = [(0.084, 0.0), (0.078, 0.055), (0.058, 0.115), (0.028, 0.175), (0.0, 0.195)] if lod < 2 else [(0.082, 0.0), (0.050, 0.11), (0.0, 0.190)]
        ear = lathe(e_prof, Q(9, 6, 4), squash=(1.0, 0.68))
        paint(ear, slot="main", fam="hair")
        ear = xf(wobble(ear, 0.003, 0.10, 19 + sx), (sx * 0.128, 0.705, 0.140), rot=(0.05, sx * 0.15, -sx * 0.22))
        parts.append(ear)
        if lod < 2:
            in_prof = [(0.048, 0.02), (0.040, 0.075), (0.018, 0.135), (0.0, 0.150)]
            inner = lathe(in_prof, Q(6, 4), squash=(1.0, 0.35))
            paint(inner, "rose", fam="wool")
            inner = xf(inner, (sx * 0.126, 0.706, 0.168), rot=(0.07, sx * 0.15, -sx * 0.22))
            parts.append(inner)

    # 3. Fluffy sickle-curled husky tail arching happily over the back (`main` top + `fluff` belly)
    t_pts = [
        (0.0, 0.29, -0.24),
        (0.0, 0.37, -0.34),
        (0.0, 0.49, -0.34),
        (0.0, 0.56, -0.24),
        (0.0, 0.52, -0.15),
    ] if lod < 2 else [(0.0, 0.29, -0.24), (0.0, 0.48, -0.34), (0.0, 0.53, -0.17)]
    t_rs = [0.068, 0.095, 0.105, 0.092, 0.048] if lod < 2 else [0.070, 0.102, 0.052]
    tail = wobble(tube(t_pts, t_rs, Q(9, 6, 5)), 0.006, 0.12, 37)
    fluff_m = sstep(-0.32, -0.20, tail["v"][:, 2]) * 0.7 + (1.0 - sstep(0.38, 0.54, tail["v"][:, 1])) * 0.4
    paint(tail, slot="main", slot2="fluff", mix=np.clip(fluff_m, 0.0, 1.0), fam="wool")
    parts.append(shade(tail, 0.87, 1.0))

    # 4. Glossy button nose + happy panting pink tongue
    nose = ball((0.0, 0.558, 0.432), (0.042, 0.032, 0.030), Q(8, 6, 5), Q(6, 4, 3))
    parts.append(paint(nose, "pupil", fam="gloss"))

    if lod < 2:
        tongue = xf(ball((0, 0, 0), (0.032, 0.048, 0.016), Q(7, 5), Q(4, 3)), (0.016, 0.478, 0.402), rot=(0.48, 0.0, -0.15))
        parts.append(paint(tongue, "tongue", fam="clay"))

    # 5. Expressive icy-blue Pixar eyes
    for sx in (1, -1):
        parts.extend(_eye_unit(sx, lod))

    # 6. Bold sled collar (`accent`) + gleaming gold charm tag
    cn = Q(12, 8, 6)
    c_ring = [(math.sin(a) * 0.178, 0.432 - math.cos(a) * 0.038, 0.152 + math.cos(a) * 0.172) for a in np.linspace(0, 2 * math.pi, cn, endpoint=False)]
    collar = tube(c_ring, 0.036, Q(5, 4, 3), closed=True)
    parts.append(paint(collar, slot="accent", fam="wool"))
    if lod < 2:
        tag = ball((0.0, 0.362, 0.332), (0.032, 0.032, 0.013), Q(8, 5), Q(4, 3))
        parts.append(paint(tag, "gold", fam="metal"))

    p = join(parts)
    bake_ao(p, ground=0.0, dist=0.32, rays=Q(32, 20, 12), strength=0.68)
    smooth_ao(p, iters=2)
    return p


def sockets():
    return {
        "collar": (0.0, 0.42, 0.22),
        "perch": (0.0, 0.0, 0.0),
        "mouth": (0.0, 0.505, 0.42),
        "back": (0.0, 0.40, -0.04),
    }
