"""Cozy Puppy companion pet: Storybook Clay floppy-eared puppy with sturdy rounded body,
warm plush chest, expressive broad head, chunky muzzle with glossy black button nose and happy
pink panting tongue, big velvety drooping ears, glossy Pixar eyes, cozy collar with gold tag,
and a perky wagging curved tail.
Palette slots: `main` (primary coat), `trim` (belly, chest, muzzle, brows, paws),
`boot` (dalmatian spots — equals `main` for solid breeds), `hat` (floppy ears),
`fluff` (tail tip), `accent` (collar), `eye` (iris)."""
import math
import numpy as np
from clay import *

ASSET = dict(id="pet_dog", cls="pet", version=1, title="Cozy Puppy companion pet")


def _eye_unit(sx, lod):
    parts = []
    cx, cy, cz = sx * 0.092, 0.585, 0.330
    rot = (0.0, sx * 0.24, 0.0)
    scl = xf(ball((0, 0, 0), (0.050, 0.054, 0.028), Q(10, 6, 4), Q(6, 4, 2)), (cx, cy, cz), rot=rot)
    parts.append(paint(scl, "eye_white", fam="eye"))
    if lod < 2:
        iri = xf(ball((0, 0, 0.016), (0.038, 0.042, 0.019), Q(10, 6), Q(5, 3)), (cx, cy, cz), rot=rot)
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

    # 1. Plump cuddly puppy body + soft chest + broad friendly head + chunky muzzle + 4 sturdy paws
    torso = ell((0.0, 0.258, -0.01), (0.205, 0.188, 0.265), rot=(-0.05, 0.0, 0.0))
    chest = ell((0.0, 0.320, 0.155), (0.172, 0.160, 0.135))
    neck = cap((0.0, 0.355, 0.145), (0.0, 0.495, 0.155), 0.138, 0.130)
    head = ell((0.0, 0.562, 0.158), (0.214, 0.190, 0.196))
    cheek_l = ell((0.148, 0.515, 0.165), (0.088, 0.074, 0.088))
    cheek_r = ell((-0.148, 0.515, 0.165), (0.088, 0.074, 0.088))
    muzzle = ell((0.0, 0.506, 0.322), (0.098, 0.072, 0.098), rot=(0.06, 0.0, 0.0))

    legs_f = []
    for sx in (1, -1):
        legs_f.append(cap((sx * 0.108, 0.20, 0.145), (sx * 0.108, 0.050, 0.150), 0.058, 0.048))
        legs_f.append(ell((sx * 0.108, 0.040, 0.178), (0.058, 0.042, 0.072)))
        legs_f.append(cap((sx * 0.120, 0.205, -0.158), (sx * 0.120, 0.050, -0.158), 0.064, 0.050))
        legs_f.append(ell((sx * 0.120, 0.040, -0.128), (0.060, 0.042, 0.074)))

    f_body = U(0.055, torso, chest, neck)
    f_body = U(0.042, f_body, head, cheek_l, cheek_r, muzzle)
    f_body = U(0.034, f_body, *legs_f)
    f_body = cut(0.008, handmade(f_body, 0.0045, 0.22, 67), plane((0, 1, 0), 0.0))

    body = floor_cut(mesh(f_body, (-0.33, -0.02, -0.34), (0.33, 0.80, 0.46), Q(900, 360, 96), vox=Q(0.010, 0.013, 0.018)))

    v = body["v"]
    # Belly, chest, muzzle, lower cheeks, eyebrow pips, and paw tips (`trim`)
    m_belly = (1.0 - sstep(0.17, 0.28, v[:, 1])) * sstep(-0.20, 0.08, v[:, 2]) * (1.0 - sstep(0.12, 0.20, np.abs(v[:, 0])))
    m_chest = sstep(0.06, 0.20, v[:, 2]) * (1.0 - sstep(0.36, 0.46, v[:, 1]))
    m_muz = sstep(0.24, 0.30, v[:, 2]) * (1.0 - sstep(0.53, 0.58, v[:, 1])) * sstep(0.41, 0.46, v[:, 1])
    d_brow = np.hypot((np.abs(v[:, 0]) - 0.078) / 0.036, (v[:, 1] - 0.648) / 0.025)
    m_brow = (1.0 - sstep(0.7, 1.05, d_brow)) * sstep(0.20, 0.28, v[:, 2])
    m_paws = 1.0 - sstep(0.060, 0.105, v[:, 1])
    m_trim = np.clip(np.maximum.reduce([m_belly, m_chest, m_muz, m_brow, m_paws]), 0.0, 1.0)

    # Playful dalmatian spots (`boot` — equals `main` for solid breeds!)
    s1 = np.sin(v[:, 0] * 26.0 + 0.5) * np.cos(v[:, 1] * 24.0 - 0.3) * np.sin(v[:, 2] * 25.0 + 1.1)
    s2 = np.cos(v[:, 0] * 21.0 - 1.2) * np.sin(v[:, 2] * 22.0 + v[:, 1] * 18.0)
    m_spot = np.clip(sstep(0.28, 0.42, np.maximum(s1, s2 * 0.92)) * (1.0 - m_trim * 0.85), 0.0, 1.0)

    paint(body, slot="main", slot2="boot", mix=m_spot, fam="hair")
    paint(body, slot="main", slot2="trim", mix=m_trim, fam="hair", where=m_trim > 0.16)
    shade(body, 0.87, 1.0)
    parts.append(body)

    # 2. Iconic big velvety floppy puppy ears (`hat` slot) framing the cheeks
    for sx in (1, -1):
        ep = [(0.0, -0.155), (0.056, -0.125), (0.078, -0.040), (0.072, 0.065), (0.044, 0.125), (0.0, 0.145)] if lod < 2 else [(0.0, -0.150), (0.074, -0.02), (0.0, 0.140)]
        ear = lathe(ep, Q(10, 7, 5), squash=(0.56, 0.95))
        paint(ear, slot="hat", fam="hair")
        ear = xf(wobble(ear, 0.004, 0.10, 71 + sx), (sx * 0.215, 0.535, 0.148), rot=(0.12, sx * 0.16, sx * 0.28))
        parts.append(shade(ear, 0.85, 1.0))

    # 3. Happy wagging curved puppy tail (`main` fading to `fluff` tip)
    t_pts = [
        (0.0, 0.26, -0.24),
        (0.0, 0.32, -0.33),
        (0.0, 0.42, -0.38),
        (0.0, 0.50, -0.35),
    ] if lod < 2 else [(0.0, 0.26, -0.24), (0.0, 0.41, -0.37), (0.0, 0.49, -0.35)]
    t_rs = [0.054, 0.064, 0.058, 0.036] if lod < 2 else [0.056, 0.062, 0.038]
    tail = wobble(tube(t_pts, t_rs, Q(9, 6, 4)), 0.004, 0.10, 73)
    tip_m = sstep(0.39, 0.49, tail["v"][:, 1])
    paint(tail, slot="main", slot2="fluff", mix=tip_m, fam="hair")
    parts.append(shade(tail, 0.87, 1.0))

    # 4. Glossy button nose + happy panting pink tongue + rosy cheeks
    nose = ball((0.0, 0.536, 0.418), (0.040, 0.030, 0.028), Q(8, 6, 4), Q(6, 4, 3))
    parts.append(paint(nose, "pupil", fam="gloss"))

    if lod < 2:
        tongue = xf(ball((0, 0, 0), (0.030, 0.044, 0.015), Q(7, 5), Q(4, 3)), (0.016, 0.456, 0.388), rot=(0.48, 0.0, -0.14))
        parts.append(paint(tongue, "tongue", fam="clay"))
        for sx in (1, -1):
            chk = ball((sx * 0.140, 0.514, 0.285), (0.032, 0.022, 0.018), 6, 4)
            parts.append(paint(chk, "rose", fam="wool"))

    # 5. Expressive Pixar puppy eyes
    for sx in (1, -1):
        parts.extend(_eye_unit(sx, lod))

    # 6. Cozy collar (`accent`) + gleaming gold charm tag
    cn = Q(12, 8, 6)
    c_ring = [(math.sin(a) * 0.168, 0.410 - math.cos(a) * 0.036, 0.145 + math.cos(a) * 0.162) for a in np.linspace(0, 2 * math.pi, cn, endpoint=False)]
    collar = tube(c_ring, 0.034, Q(5, 4, 3), closed=True)
    parts.append(paint(collar, slot="accent", fam="wool"))
    if lod < 2:
        tag = ball((0.0, 0.344, 0.316), (0.032, 0.032, 0.013), Q(8, 5), Q(4, 3))
        parts.append(paint(tag, "gold", fam="metal"))

    p = join(parts)
    bake_ao(p, ground=0.0, dist=0.30, rays=Q(32, 20, 12), strength=0.66)
    smooth_ao(p, iters=2)
    return p


def sockets():
    return {
        "collar": (0.0, 0.40, 0.21),
        "perch": (0.0, 0.0, 0.0),
        "mouth": (0.0, 0.48, 0.40),
        "back": (0.0, 0.38, -0.04),
    }
