"""Snow Bunny companion pet: Storybook Clay winter rabbit with plump cuddly pear torso,
tucked cute front paws, big springy hind feet grounded at y = 0, chubby rosy cheeks, twitchy pink
button nose, glossy Pixar eyes, tall expressive sculpted ears with soft pink inner hollows,
cozy collar with gold tag, and a fluffy cotton-ball tail.
Palette slots: `main` (primary fur), `trim` (belly, chest blaze, front paws, muzzle, cotton tail),
`boot` (Dutch-spotted rear saddle & eye patches — equals `main` for solid breeds),
`fluff` (ear tips & tail puff), `accent` (collar), `eye` (iris)."""
import math
import numpy as np
from clay import *

ASSET = dict(id="pet_bunny", cls="pet", version=1, title="Snow Bunny companion pet")


def _eye_unit(sx, lod):
    parts = []
    cx, cy, cz = sx * 0.088, 0.532, 0.244
    rot = (0.0, sx * 0.28, 0.0)
    scl = xf(ball((0, 0, 0), (0.050, 0.054, 0.028), Q(10, 6, 4), Q(6, 4, 2)), (cx, cy, cz), rot=rot)
    parts.append(paint(scl, "eye_white", fam="eye"))
    if lod < 2:
        iri = xf(ball((0, 0, 0.016), (0.039, 0.043, 0.019), Q(10, 6), Q(5, 3)), (cx, cy, cz), rot=rot)
        parts.append(paint(iri, slot="eye", fam="eye"))
    pup = xf(ball((0, 0.002, 0.026 if lod < 2 else 0.017), (0.026, 0.030, 0.014), Q(8, 5, 4), Q(4, 3, 2)), (cx, cy, cz), rot=rot)
    parts.append(paint(pup, "pupil", fam="eye"))
    if lod < 2:
        c1 = xf(ball((0.013, 0.016, 0.036), (0.011, 0.012, 0.007), Q(6, 4), Q(3, 2)), (cx, cy, cz), rot=rot)
        parts.append(paint(c1, "eye_white", fam="eye"))
    if lod == 0:
        c2 = xf(ball((-0.010, -0.012, 0.035), (0.006, 0.006, 0.005), 5, 3), (cx, cy, cz), rot=rot)
        parts.append(paint(c2, "eye_white", fam="eye"))
    return parts


def build(lod):
    parts = []

    # 1. Plump round bunny body + tucked front paws + big springy hind feet + chubby round head & cheeks
    torso = ell((0.0, 0.238, -0.015), (0.215, 0.205, 0.232))
    chest = ell((0.0, 0.268, 0.118), (0.165, 0.155, 0.125))
    neck = cap((0.0, 0.34, 0.065), (0.0, 0.45, 0.080), 0.140, 0.132)
    head = ell((0.0, 0.508, 0.085), (0.205, 0.184, 0.188))
    cheek_l = ell((0.128, 0.468, 0.145), (0.086, 0.068, 0.080))
    cheek_r = ell((-0.128, 0.468, 0.145), (0.086, 0.068, 0.080))
    muz_l = ell((0.042, 0.458, 0.242), (0.052, 0.044, 0.054))
    muz_r = ell((-0.042, 0.458, 0.242), (0.052, 0.044, 0.054))

    feet_f = []
    for sx in (1, -1):
        # Cute tucked front paws
        feet_f.append(ell((sx * 0.095, 0.068, 0.155), (0.054, 0.056, 0.066)))
        # Big sturdy bunny hind feet grounded on snow
        feet_f.append(ell((sx * 0.132, 0.048, -0.025), (0.074, 0.048, 0.125), rot=(0.0, sx * 0.15, 0.0)))

    f_body = U(0.055, torso, chest, neck)
    f_body = U(0.042, f_body, head, cheek_l, cheek_r)
    f_body = U(0.022, f_body, muz_l, muz_r)
    f_body = U(0.032, f_body, *feet_f)
    f_body = cut(0.008, handmade(f_body, 0.0045, 0.22, 83), plane((0, 1, 0), 0.0))

    body = floor_cut(mesh(f_body, (-0.30, -0.02, -0.30), (0.30, 0.74, 0.36), Q(880, 350, 96), vox=Q(0.010, 0.013, 0.018)))

    v = body["v"]
    # Dutch-spotted markings: rear saddle & side eye patches (`boot` — equals `main` on solid bunnies)
    m_saddle = (1.0 - sstep(-0.04, 0.06, v[:, 2])) * (1.0 - sstep(0.35, 0.42, v[:, 1]))
    d_eye = np.hypot((np.abs(v[:, 0]) - 0.115) / 0.088, (v[:, 1] - 0.525) / 0.092)
    m_epatch = (1.0 - sstep(0.75, 1.05, d_eye)) * sstep(0.06, 0.18, v[:, 2]) * sstep(0.42, 0.47, v[:, 1])
    m_boot = np.clip(np.maximum(m_saddle, m_epatch), 0.0, 1.0)

    # Snowy belly, chest blaze, front paws, and muzzle puffs (`trim`)
    m_chest = sstep(0.05, 0.17, v[:, 2]) * (1.0 - sstep(0.36, 0.43, v[:, 1])) * (1.0 - sstep(0.11, 0.19, np.abs(v[:, 0])))
    m_muz = sstep(0.18, 0.24, v[:, 2]) * (1.0 - sstep(0.48, 0.53, v[:, 1])) * (1.0 - sstep(0.06, 0.12, np.abs(v[:, 0])))
    m_trim = np.clip(np.maximum(m_chest, m_muz), 0.0, 1.0)

    paint(body, slot="main", slot2="boot", mix=m_boot, fam="wool")
    paint(body, slot="main", slot2="trim", mix=m_trim, fam="wool", where=m_trim > 0.18)
    shade(body, 0.87, 1.0)
    parts.append(body)

    # 2. Iconic tall sculpted rabbit ears (slightly tilted outward/back, soft rosy inner hollow, `fluff` tip!)
    for sx in (1, -1):
        e_prof = [(0.0, 0.0), (0.058, 0.025), (0.070, 0.115), (0.064, 0.235), (0.046, 0.330), (0.020, 0.372), (0.0, 0.382)] if lod < 2 else [(0.056, 0.0), (0.066, 0.19), (0.0, 0.375)]
        ear = lathe(e_prof, Q(10, 7, 5), squash=(0.95, 0.48))
        front = ear["v"][:, 2] > 0.0
        ear["v"][front, 2] *= 0.65
        # Slight playful bend at the right ear tip for Storybook Clay personality
        if sx < 0:
            bend = sstep(0.20, 0.38, ear["v"][:, 1])
            ear["v"][:, 2] += bend * 0.055
            ear["v"][:, 0] -= bend * 0.030
        tip_m = sstep(0.28, 0.37, ear["v"][:, 1])
        paint(ear, slot="boot", slot2="fluff", mix=tip_m, fam="wool")
        ear = xf(wobble(ear, 0.003, 0.10, 89 + sx), (sx * 0.088, 0.635, 0.065), rot=(-0.14, sx * 0.12, -sx * 0.18))
        parts.append(shade(ear, 0.87, 1.0))
        if lod < 2:
            in_prof = [(0.0, 0.04), (0.036, 0.08), (0.038, 0.18), (0.026, 0.275), (0.0, 0.310)]
            inner = lathe(in_prof, Q(7, 5), squash=(0.95, 0.26))
            if sx < 0:
                bend = sstep(0.20, 0.31, inner["v"][:, 1])
                inner["v"][:, 2] += bend * 0.035
                inner["v"][:, 0] -= bend * 0.018
            paint(inner, "rose", fam="wool")
            inner = xf(inner, (sx * 0.088, 0.638, 0.086), rot=(-0.12, sx * 0.12, -sx * 0.18))
            parts.append(inner)

    # 3. Fluffy cotton-ball bunny tail (`trim` + `fluff`)
    tail1 = wobble(ball((0.0, 0.195, -0.245), (0.092, 0.088, 0.088), Q(10, 7, 5), Q(6, 4, 3)), 0.006, 0.08, 91)
    paint(tail1, slot="trim", slot2="fluff", mix=sstep(-0.22, -0.32, tail1["v"][:, 2]), fam="wool")
    parts.append(shade(tail1, 0.88, 1.0))

    # 4. Cute twitchy pink nose + rosy cheeks
    nose = ball((0.0, 0.482, 0.292), (0.028, 0.022, 0.022), Q(8, 5, 4), Q(5, 4, 3))
    parts.append(paint(nose, "rose", fam="gloss"))

    if lod < 2:
        for sx in (1, -1):
            chk = ball((sx * 0.136, 0.474, 0.215), (0.034, 0.024, 0.018), 6, 4)
            parts.append(paint(chk, "rose", fam="wool"))

    # 5. Glossy Pixar bunny eyes
    for sx in (1, -1):
        parts.extend(_eye_unit(sx, lod))

    # 6. Cozy collar (`accent`) + gleaming gold charm tag
    cn = Q(12, 8, 6)
    c_ring = [(math.sin(a) * 0.162, 0.382 - math.cos(a) * 0.028, 0.068 + math.cos(a) * 0.156) for a in np.linspace(0, 2 * math.pi, cn, endpoint=False)]
    collar = tube(c_ring, 0.028, Q(5, 4, 3), closed=True)
    parts.append(paint(collar, slot="accent", fam="wool"))
    if lod < 2:
        tag = ball((0.0, 0.332, 0.232), (0.028, 0.028, 0.012), Q(8, 5), Q(4, 3))
        parts.append(paint(tag, "gold", fam="metal"))

    p = join(parts)
    bake_ao(p, ground=0.0, dist=0.30, rays=Q(32, 20, 12), strength=0.66)
    smooth_ao(p, iters=2)
    return p


def sockets():
    return {
        "collar": (0.0, 0.37, 0.16),
        "perch": (0.0, 0.0, 0.0),
        "mouth": (0.0, 0.45, 0.28),
        "back": (0.0, 0.34, -0.05),
    }
