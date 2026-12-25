"""Mini Rudolph Reindeer companion pet: Storybook Clay baby reindeer with graceful sculpted
fawn torso, snowy chest ruff, slender legs ending in neat dark hooves grounded at y = 0,
expressive deer head with tapered muzzle, big swept ears, branching sculpted winter antlers,
bright GLOWING ruby Rudolph nose, glossy Pixar eyes, festive collar with golden jingle bell,
and an uplifted white-underside deer tail.
Palette slots: `main` (warm cocoa coat), `trim` (belly, chest ruff, muzzle, tail underside),
`boot` (hooves), `fluff` (branching antlers), `accent` (collar), `eye` (iris)."""
import math
import numpy as np
from clay import *

ASSET = dict(id="pet_reindeer", cls="pet", version=1, title="Mini Rudolph Reindeer companion pet")


def _eye_unit(sx, lod):
    parts = []
    cx, cy, cz = sx * 0.088, 0.620, 0.330
    rot = (0.0, sx * 0.28, 0.0)
    scl = xf(ball((0, 0, 0), (0.048, 0.052, 0.028), Q(10, 6, 4), Q(6, 4, 2)), (cx, cy, cz), rot=rot)
    parts.append(paint(scl, "eye_white", fam="eye"))
    if lod < 2:
        iri = xf(ball((0, 0, 0.016), (0.038, 0.042, 0.018), Q(10, 6), Q(5, 3)), (cx, cy, cz), rot=rot)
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

    # 1. Graceful baby reindeer torso + fluffy chest ruff + slender neck & deer head + 4 slender legs with hooves
    torso = ell((0.0, 0.300, -0.01), (0.188, 0.172, 0.258), rot=(-0.05, 0.0, 0.0))
    chest = ell((0.0, 0.352, 0.155), (0.152, 0.148, 0.125))
    neck = cap((0.0, 0.39, 0.155), (0.0, 0.54, 0.172), 0.122, 0.112)
    head = ell((0.0, 0.598, 0.175), (0.192, 0.176, 0.192))
    muzzle = ell((0.0, 0.552, 0.338), (0.088, 0.068, 0.112), rot=(0.08, 0.0, 0.0))

    legs_f = []
    for sx in (1, -1):
        legs_f.append(cap((sx * 0.102, 0.23, 0.142), (sx * 0.102, 0.042, 0.148), 0.046, 0.038))
        legs_f.append(ell((sx * 0.102, 0.032, 0.160), (0.046, 0.034, 0.054)))
        legs_f.append(cap((sx * 0.108, 0.23, -0.165), (sx * 0.108, 0.042, -0.165), 0.050, 0.039))
        legs_f.append(ell((sx * 0.108, 0.032, -0.152), (0.048, 0.034, 0.056)))

    f_body = U(0.052, torso, chest, neck)
    f_body = U(0.040, f_body, head, muzzle)
    f_body = U(0.030, f_body, *legs_f)
    f_body = cut(0.008, handmade(f_body, 0.0045, 0.22, 113), plane((0, 1, 0), 0.0))

    body = floor_cut(mesh(f_body, (-0.30, -0.02, -0.34), (0.30, 0.82, 0.48), Q(880, 240, 76), vox=Q(0.010, 0.014, 0.019)))

    v = body["v"]
    # Snowy cream belly, chest ruff, and soft muzzle (`trim`), plus neat dark hooves (`boot`)
    m_belly = (1.0 - sstep(0.18, 0.28, v[:, 1])) * (1.0 - sstep(0.12, 0.19, np.abs(v[:, 0]))) * sstep(-0.20, 0.06, v[:, 2])
    m_chest = sstep(0.06, 0.20, v[:, 2]) * (1.0 - sstep(0.39, 0.47, v[:, 1]))
    m_muz = sstep(0.27, 0.34, v[:, 2]) * (1.0 - sstep(0.58, 0.63, v[:, 1])) * sstep(0.46, 0.51, v[:, 1])
    m_trim = np.clip(np.maximum.reduce([m_belly, m_chest, m_muz]), 0.0, 1.0)
    is_hoof = v[:, 1] < 0.072

    paint(body, slot="main", slot2="trim", mix=m_trim, fam="hair")
    paint(body, slot="boot", slot2="main", mix=sstep(0.042, 0.072, v[:, 1]), fam="hair", where=is_hoof)
    shade(body, 0.87, 1.0)
    parts.append(body)

    # 2. Expressive outward-swept deer ears
    for sx in (1, -1):
        e_prof = [(0.064, 0.0), (0.060, 0.055), (0.040, 0.115), (0.014, 0.160), (0.0, 0.172)] if lod < 2 else [(0.060, 0.0), (0.038, 0.10), (0.0, 0.168)]
        ear = lathe(e_prof, Q(8, 6, 4), squash=(1.0, 0.56))
        paint(ear, slot="main", fam="hair")
        ear = xf(wobble(ear, 0.0025, 0.09, 117 + sx), (sx * 0.145, 0.665, 0.135), rot=(-0.05, sx * 0.18, -sx * 0.82))
        parts.append(ear)
        if lod < 2:
            in_prof = [(0.036, 0.02), (0.030, 0.075), (0.012, 0.125), (0.0, 0.138)]
            inner = lathe(in_prof, Q(6, 4), squash=(1.0, 0.30))
            paint(inner, slot="trim", fam="wool")
            inner = xf(inner, (sx * 0.145, 0.662, 0.155), rot=(-0.02, sx * 0.18, -sx * 0.82))
            parts.append(inner)

    # 3. Iconic branching winter antlers (`fluff` slot)
    for sx in (1, -1):
        main_pts = [
            (sx * 0.072, 0.725, 0.140),
            (sx * 0.115, 0.820, 0.122),
            (sx * 0.168, 0.915, 0.110),
            (sx * 0.215, 0.975, 0.128),
        ] if lod < 2 else [(sx * 0.072, 0.725, 0.140), (sx * 0.155, 0.89, 0.115), (sx * 0.215, 0.97, 0.128)]
        main_rs = [0.024, 0.020, 0.016, 0.011] if lod < 2 else [0.024, 0.017, 0.012]
        ant = tube(main_pts, main_rs, Q(7, 5, 4))
        paint(ant, slot="fluff", fam="clay")
        parts.append(shade(ant, 0.88, 1.0))

        # Front brow tine + upper fork tine
        t1 = tube([(sx * 0.112, 0.815, 0.124), (sx * 0.128, 0.855, 0.195)], [0.016, 0.010], Q(6, 4, 4))
        paint(t1, slot="fluff", fam="clay")
        parts.append(t1)
        if lod < 2:
            t2 = tube([(sx * 0.165, 0.905, 0.112), (sx * 0.132, 0.980, 0.155)], [0.014, 0.009], Q(6, 4))
            paint(t2, slot="fluff", fam="clay")
            parts.append(t2)

    # 4. Cute uplifted fawn tail (`main` top + snowy `trim` underside)
    t_pts = [(0.0, 0.30, -0.23), (0.0, 0.36, -0.29), (0.0, 0.43, -0.28)]
    tail = wobble(tube(t_pts, [0.052, 0.058, 0.032], Q(8, 6, 4)), 0.004, 0.08, 121)
    under_m = 1.0 - sstep(0.32, 0.41, tail["v"][:, 1])
    paint(tail, slot="main", slot2="trim", mix=under_m, fam="wool")
    parts.append(shade(tail, 0.88, 1.0))

    # 5. BRIGHT GLOWING RUBY RUDOLPH NOSE (`berry`, `fam="glow"`) + rosy cheeks
    nose = ball((0.0, 0.574, 0.452), (0.054, 0.048, 0.050), Q(10, 7, 5), Q(7, 5, 3))
    parts.append(paint(nose, "berry", fam="glow"))
    if lod < 2:
        hl = ball((0.016, 0.594, 0.494), (0.015, 0.013, 0.009), 6, 4)
        parts.append(paint(hl, "eye_white", fam="glow"))
        for sx in (1, -1):
            chk = ball((sx * 0.134, 0.560, 0.295), (0.030, 0.020, 0.016), 6, 4)
            parts.append(paint(chk, "rose", fam="wool"))

    # 6. Soulful Pixar fawn eyes
    for sx in (1, -1):
        parts.extend(_eye_unit(sx, lod))

    # 7. Festive winter collar (`accent`) + gleaming golden jingle bell (`gold`, `fam="metal"`)
    cn = Q(12, 8, 6)
    c_ring = [(math.sin(a) * 0.148, 0.435 - math.cos(a) * 0.036, 0.155 + math.cos(a) * 0.145) for a in np.linspace(0, 2 * math.pi, cn, endpoint=False)]
    collar = tube(c_ring, 0.030, Q(5, 4, 3), closed=True)
    parts.append(paint(collar, slot="accent", fam="wool"))
    if lod < 2:
        bell = ball((0.0, 0.365, 0.312), (0.042, 0.042, 0.042), Q(9, 6), Q(6, 4))
        parts.append(paint(bell, "gold", fam="metal"))

    p = join(parts)
    bake_ao(p, ground=0.0, dist=0.32, rays=Q(32, 20, 12), strength=0.66)
    smooth_ao(p, iters=2)
    return p


def sockets():
    return {
        "collar": (0.0, 0.42, 0.22),
        "perch": (0.0, 0.0, 0.0),
        "mouth": (0.0, 0.52, 0.42),
        "back": (0.0, 0.42, -0.04),
    }
