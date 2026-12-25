"""Snowy/Tawny/Horned Owl companion pet: round Storybook Clay winter owl with plump feathered body,
heart-shaped facial disc, soft swept ear tufts, oversized golden Pixar eyes, neat curved amber beak,
soft sculpted flared wings with contrasting primary tips, fanned tail feathers, cozy ribbon collar,
and golden talons grounded at y = 0.
Palette slots: `main` (primary plumage), `trim` (facial disc & snowy chest), `fluff` (ear tufts & highlights),
`boot` (wing tips & tail accent), `accent` (ribbon collar), `eye` (golden/amber iris)."""
import math
import numpy as np
from clay import *

ASSET = dict(id="pet_owl", cls="pet", version=1, title="Snowy Owl companion pet")


def _eye_unit(sx, lod):
    parts = []
    # Owls have big, soulful, forward-facing eyes proud of the facial disc
    cx, cy, cz = sx * 0.098, 0.578, 0.208
    rot = (0.0, sx * 0.18, 0.0)
    # Warm white outer ring / sclera
    scl = xf(ball((0, 0, 0), (0.058, 0.060, 0.030), Q(10, 6, 4), Q(6, 4, 2)), (cx, cy, cz), rot=rot)
    parts.append(paint(scl, "eye_white", fam="eye"))
    if lod < 2:
        # Large vivid iris (`eye` slot)
        iri = xf(ball((0, 0, 0.017), (0.048, 0.050, 0.020), Q(10, 6), Q(5, 3)), (cx, cy, cz), rot=rot)
        parts.append(paint(iri, slot="eye", fam="eye"))
    # Glossy pupil
    pup = xf(ball((0, 0.002, 0.028 if lod < 2 else 0.018), (0.029, 0.031, 0.015), Q(8, 5, 4), Q(4, 3, 2)), (cx, cy, cz), rot=rot)
    parts.append(paint(pup, "pupil", fam="eye"))
    if lod < 2:
        c1 = xf(ball((0.014, 0.016, 0.039), (0.013, 0.014, 0.008), Q(6, 4), Q(3, 2)), (cx, cy, cz), rot=rot)
        parts.append(paint(c1, "eye_white", fam="eye"))
    if lod == 0:
        c2 = xf(ball((-0.012, -0.013, 0.038), (0.007, 0.007, 0.005), 5, 3), (cx, cy, cz), rot=rot)
        parts.append(paint(c2, "eye_white", fam="eye"))
    return parts


def build(lod):
    parts = []

    # 1. Plump round owl body + big round head + brow ridges melted into one cozy clay silhouette
    torso = ell((0.0, 0.300, 0.0), (0.235, 0.252, 0.210))
    head = ell((0.0, 0.562, 0.020), (0.238, 0.202, 0.202))
    # Subtle feathered facial disc cheek puffs
    disc_l = ell((0.095, 0.565, 0.145), (0.112, 0.095, 0.075))
    disc_r = ell((-0.095, 0.565, 0.145), (0.112, 0.095, 0.075))
    # Swept feather brow tufts
    tuft_l = cap((0.09, 0.67, 0.11), (0.21, 0.74, 0.06), 0.056, 0.024)
    tuft_r = cap((-0.09, 0.67, 0.11), (-0.21, 0.74, 0.06), 0.056, 0.024)

    f_body = U(0.065, torso, head)
    f_body = U(0.035, f_body, disc_l, disc_r, tuft_l, tuft_r)
    f_body = cut(0.008, handmade(f_body, 0.005, 0.22, 41), plane((0, 1, 0), 0.045))
    body = mesh(f_body, (-0.30, 0.02, -0.26), (0.30, 0.82, 0.26), Q(780, 340, 90), vox=Q(0.010, 0.013, 0.018))

    # Paint plumage (`main`) -> snowy chest & heart-shaped facial disc (`trim`) -> soft tuft highlights (`fluff`)
    v = body["v"]
    m_chest = sstep(0.04, 0.16, v[:, 2]) * (1.0 - sstep(0.14, 0.23, np.abs(v[:, 0]))) * (1.0 - sstep(0.42, 0.48, v[:, 1]))
    d_dl = np.hypot((v[:, 0] - 0.090) / 0.115, (v[:, 1] - 0.570) / 0.105)
    d_dr = np.hypot((v[:, 0] + 0.090) / 0.115, (v[:, 1] - 0.570) / 0.105)
    m_disc = (1.0 - sstep(0.75, 1.05, np.minimum(d_dl, d_dr))) * sstep(0.07, 0.15, v[:, 2]) * sstep(0.46, 0.51, v[:, 1])
    # Subtle soft winter feather mottling on back & crown
    fleck = (np.sin(v[:, 0] * 34.0 + v[:, 1] * 28.0) * np.cos(v[:, 1] * 32.0 - v[:, 2] * 24.0) > 0.35) * 0.45 * (1.0 - sstep(0.06, 0.14, v[:, 2]))
    m_trim = np.clip(np.maximum.reduce([m_chest * 0.85, m_disc, fleck]), 0.0, 1.0)
    is_tuft = (v[:, 1] > 0.68) & (np.abs(v[:, 0]) > 0.11)

    paint(body, slot="main", slot2="trim", mix=m_trim, fam="wool")
    paint(body, slot="main", slot2="fluff", mix=sstep(0.12, 0.21, np.abs(v[:, 0])), fam="wool", where=is_tuft)
    shade(body, 0.86, 1.0)
    parts.append(body)

    # 2. Soft sculpted flared wings (inner coverts in `main` + primary feather tips in `boot`)
    for sx in (1, -1):
        w_pts = [
            (sx * 0.20, 0.36, 0.0),
            (sx * 0.32, 0.39, -0.02),
            (sx * 0.44, 0.43, -0.05),
        ] if lod < 2 else [(sx * 0.20, 0.36, 0.0), (sx * 0.42, 0.42, -0.05)]
        w_rs = [0.095, 0.112, 0.058] if lod < 2 else [0.095, 0.062]
        wing = wobble(tube(w_pts, w_rs, Q(10, 6, 4)), 0.004, 0.10, 47 + sx)
        # Flatten vertically into a soft feathery wing paddle
        wy0 = 0.36 + (np.abs(wing["v"][:, 0]) - 0.20) * 0.28
        wing["v"][:, 1] = wy0 + (wing["v"][:, 1] - wy0) * 0.38
        tip_m = sstep(0.32, 0.44, np.abs(wing["v"][:, 0]))
        paint(wing, slot="main", slot2="boot", mix=tip_m, fam="wool")
        parts.append(shade(wing, 0.86, 1.0))

    # 3. Fanned owl tail feathers
    tail = xf(lathe([(0.0, 0.0), (0.115, 0.045), (0.095, 0.155), (0.0, 0.180)], Q(8, 6, 4), squash=(1.25, 0.32)), (0.0, 0.145, -0.185), rot=(-1.18, 0.0, 0.0))
    paint(tail, slot="boot", slot2="main", mix=sstep(0.08, 0.18, tail["v"][:, 1]), fam="wool")
    parts.append(tail)

    # 4. Curved hooked amber beak
    beak = xf(lathe([(0.044, 0.0), (0.036, 0.045), (0.018, 0.085), (0.0, 0.102)], Q(8, 6, 4), squash=(0.95, 0.85)), (0.0, 0.542, 0.202), rot=(1.95, 0.0, 0.0))
    parts.append(paint(beak, "gold", fam="clay"))

    # 5. Sturdy golden feet / talons grounded at y = 0.0
    for sx in (1, -1):
        foot = ball((0, 0, 0), (0.056, 0.034, 0.072), Q(8, 6, 4), Q(5, 4, 3))
        foot["v"][:, 1] = np.maximum(foot["v"][:, 1], -0.032) + 0.032
        foot = xf(foot, (sx * 0.086, 0.0, 0.048), rot=(0.0, sx * 0.16, 0.0))
        foot["v"][:, 1] = np.maximum(foot["v"][:, 1], 0.0)
        parts.append(paint(foot, "gold", fam="clay"))

    # 6. Oversized golden Pixar eyes
    for sx in (1, -1):
        parts.extend(_eye_unit(sx, lod))

    # 7. Cozy ribbon collar (`accent`) + shiny gold charm tag
    cn = Q(12, 8, 6)
    c_ring = [(math.sin(a) * 0.210, 0.432, 0.015 + math.cos(a) * 0.198) for a in np.linspace(0, 2 * math.pi, cn, endpoint=False)]
    collar = tube(c_ring, 0.028, Q(5, 4, 3), closed=True)
    parts.append(paint(collar, slot="accent", fam="wool"))
    if lod < 2:
        tag = ball((0.0, 0.386, 0.228), (0.026, 0.026, 0.012), Q(7, 5), Q(4, 3))
        parts.append(paint(tag, "gold", fam="metal"))

    p = join(parts)
    bake_ao(p, ground=0.0, dist=0.30, rays=Q(32, 20, 12), strength=0.66)
    smooth_ao(p, iters=2)
    return p


def sockets():
    return {
        "collar": (0.0, 0.43, 0.16),
        "perch": (0.0, 0.01, 0.0),
        "mouth": (0.0, 0.535, 0.26),
    }
