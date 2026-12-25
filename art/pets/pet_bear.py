"""Polar Cub / Grizzly / Panda companion pet: huggable chunky Storybook Clay bear cub with broad
round belly, stocky legs and wide paws grounded at y = 0, big round cub head, broad rounded snout
with glossy nose, cute round bear ears, cozy wrapped winter scarf with draped tail and gold tag,
and a tiny stubby pom-tail.
Palette slots: `main` (primary coat), `trim` (muzzle & belly highlight), `boot` (panda eye patches,
shoulder saddle, legs, & ears — matches `main` for polar or rich dark brown for grizzly),
`hat` (knit winter scarf), `accent` (gender collar band & scarf trim), `eye` (iris)."""
import math
import numpy as np
from clay import *

ASSET = dict(id="pet_bear", cls="pet", version=1, title="Polar Cub companion pet")


def _eye_unit(sx, lod):
    parts = []
    cx, cy, cz = sx * 0.094, 0.635, 0.300
    rot = (0.0, sx * 0.24, 0.0)
    scl = xf(ball((0, 0, 0), (0.048, 0.052, 0.028), Q(10, 6, 4), Q(6, 4, 2)), (cx, cy, cz), rot=rot)
    parts.append(paint(scl, "eye_white", fam="eye"))
    if lod < 2:
        iri = xf(ball((0, 0, 0.016), (0.036, 0.040, 0.018), Q(10, 6), Q(5, 3)), (cx, cy, cz), rot=rot)
        parts.append(paint(iri, slot="eye", fam="eye"))
    pup = xf(ball((0, 0.002, 0.025 if lod < 2 else 0.017), (0.025, 0.029, 0.014), Q(8, 5, 4), Q(4, 3, 2)), (cx, cy, cz), rot=rot)
    parts.append(paint(pup, "pupil", fam="eye"))
    if lod < 2:
        c1 = xf(ball((0.012, 0.015, 0.035), (0.011, 0.012, 0.007), Q(6, 4), Q(3, 2)), (cx, cy, cz), rot=rot)
        parts.append(paint(c1, "eye_white", fam="eye"))
    if lod == 0:
        c2 = xf(ball((-0.010, -0.012, 0.034), (0.006, 0.006, 0.005), 5, 3), (cx, cy, cz), rot=rot)
        parts.append(paint(c2, "eye_white", fam="eye"))
    return parts


def build(lod):
    parts = []

    # 1. Chunky round bear torso + sturdy legs/paws + big huggable cub head + broad rounded snout
    torso = ell((0.0, 0.285, -0.01), (0.258, 0.228, 0.270))
    chest = ell((0.0, 0.325, 0.145), (0.205, 0.185, 0.148))
    neck = cap((0.0, 0.38, 0.115), (0.0, 0.52, 0.120), 0.168, 0.158)
    head = ell((0.0, 0.608, 0.122), (0.232, 0.206, 0.212))
    cheek_l = ell((0.155, 0.562, 0.145), (0.095, 0.078, 0.092))
    cheek_r = ell((-0.155, 0.562, 0.145), (0.095, 0.078, 0.092))
    muzzle = ell((0.0, 0.558, 0.300), (0.108, 0.078, 0.098), rot=(0.04, 0.0, 0.0))

    legs_f = []
    for sx in (1, -1):
        legs_f.append(cap((sx * 0.138, 0.215, 0.135), (sx * 0.138, 0.056, 0.142), 0.074, 0.064))
        legs_f.append(ell((sx * 0.138, 0.046, 0.172), (0.076, 0.048, 0.088)))
        legs_f.append(cap((sx * 0.142, 0.215, -0.155), (sx * 0.142, 0.056, -0.155), 0.076, 0.065))
        legs_f.append(ell((sx * 0.142, 0.046, -0.125), (0.076, 0.048, 0.088)))

    f_body = U(0.062, torso, chest, neck)
    f_body = U(0.048, f_body, head, cheek_l, cheek_r, muzzle)
    f_body = U(0.038, f_body, *legs_f)
    f_body = cut(0.008, handmade(f_body, 0.005, 0.22, 101), plane((0, 1, 0), 0.0))

    body = floor_cut(mesh(f_body, (-0.36, -0.02, -0.35), (0.36, 0.85, 0.44), Q(920, 360, 96), vox=Q(0.011, 0.014, 0.019)))

    v = body["v"]
    # Panda / bear markings on `boot` (shoulder band + lower legs + oval eye patches)
    m_legs = 1.0 - sstep(0.14, 0.20, v[:, 1])
    m_saddle = sstep(0.02, 0.08, v[:, 2]) * (1.0 - sstep(0.18, 0.24, v[:, 2])) * (1.0 - sstep(0.39, 0.44, v[:, 1]))
    d_eye = np.hypot((np.abs(v[:, 0]) - 0.095) / 0.068, (v[:, 1] - 0.630) / 0.062)
    m_epatch = (1.0 - sstep(0.75, 1.05, d_eye)) * sstep(0.20, 0.26, v[:, 2])
    m_boot = np.clip(np.maximum.reduce([m_legs, m_saddle, m_epatch]), 0.0, 1.0)

    # Creamy snout/muzzle (`trim`)
    m_muz = sstep(0.23, 0.29, v[:, 2]) * (1.0 - sstep(0.58, 0.63, v[:, 1])) * sstep(0.47, 0.51, v[:, 1])

    paint(body, slot="main", slot2="boot", mix=m_boot, fam="wool")
    paint(body, slot="main", slot2="trim", mix=m_muz, fam="wool", where=m_muz > 0.16)
    shade(body, 0.86, 1.0)
    parts.append(body)

    # 2. Cute round semi-circular bear cub ears (`boot` outer + soft rosy/trim inner hollow)
    for sx in (1, -1):
        ear = wobble(ball((sx * 0.165, 0.768, 0.105), (0.074, 0.074, 0.044), Q(10, 7, 5), Q(6, 4, 3)), 0.003, 0.08, 103 + sx)
        paint(ear, slot="boot", fam="wool")
        parts.append(shade(ear, 0.87, 1.0))
        if lod < 2:
            inner = ball((sx * 0.165, 0.764, 0.136), (0.044, 0.044, 0.020), Q(7, 5), Q(4, 3))
            paint(inner, "rose", fam="wool")
            parts.append(inner)

    # 3. Tiny stubby pom-tail (`boot` / `main`)
    tail = wobble(ball((0.0, 0.265, -0.275), (0.072, 0.070, 0.072), Q(8, 6, 4), Q(5, 4, 3)), 0.004, 0.08, 107)
    paint(tail, slot="boot", fam="wool")
    parts.append(shade(tail, 0.87, 1.0))

    # 4. Glossy chunky bear nose + rosy cheeks
    nose = ball((0.0, 0.588, 0.392), (0.046, 0.034, 0.032), Q(8, 6, 4), Q(6, 4, 3))
    parts.append(paint(nose, "pupil", fam="gloss"))

    if lod < 2:
        for sx in (1, -1):
            chk = ball((sx * 0.148, 0.570, 0.265), (0.034, 0.024, 0.018), 6, 4)
            parts.append(paint(chk, "rose", fam="wool"))

    # 5. Expressive Pixar bear eyes
    for sx in (1, -1):
        parts.extend(_eye_unit(sx, lod))

    # 6. Cozy knit winter scarf (`hat` with `accent` stripe) + draped fluttering end + gold tag
    sn = Q(14, 9, 6)
    s_ring = [(math.sin(a) * 0.188, 0.438 - math.cos(a) * 0.032, 0.112 + math.cos(a) * 0.182) for a in np.linspace(0, 2 * math.pi, sn, endpoint=False)]
    scarf = wobble(tube(s_ring, 0.044, Q(6, 4, 3), closed=True), 0.004, 0.08, 109)
    stripe = (np.sin(scarf["v"][:, 0] * 36.0 + scarf["v"][:, 2] * 30.0) > 0.55) * 0.9
    paint(scarf, slot="hat", slot2="accent", mix=stripe, fam="wool")
    parts.append(scarf)

    if lod < 2:
        st_pts = [(0.112, 0.415, 0.258), (0.128, 0.335, 0.295), (0.135, 0.255, 0.305)]
        stail = tube(st_pts, [0.040, 0.042, 0.036], Q(5, 4))
        stail["v"][:, 2] = 0.29 + (stail["v"][:, 2] - 0.29) * 0.55
        st_s = (np.sin(stail["v"][:, 1] * 56.0) > 0.45) * 1.0
        paint(stail, slot="hat", slot2="accent", mix=st_s, fam="wool")
        parts.append(shade(stail, 0.88, 1.0))

        tag = ball((0.0, 0.376, 0.308), (0.032, 0.032, 0.013), Q(8, 5), Q(4, 3))
        parts.append(paint(tag, "gold", fam="metal"))

    p = join(parts)
    bake_ao(p, ground=0.0, dist=0.32, rays=Q(32, 20, 12), strength=0.68)
    smooth_ao(p, iters=2)
    return p


def sockets():
    return {
        "collar": (0.0, 0.43, 0.24),
        "perch": (0.0, 0.0, 0.0),
        "mouth": (0.0, 0.535, 0.38),
        "back": (0.0, 0.42, -0.04),
    }
