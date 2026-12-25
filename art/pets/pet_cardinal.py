"""Winter Bird (Cardinal / Parrot / Blue Jay / Canary) companion pet: plump Storybook Clay
songbird with aerodynamic teardrop body, jaunty raised head crest, crisp dark face mask, sculpted
curved songbird beak, glossy Pixar eyes, flared layered wings, sleek fanned tail feathers,
neat perched bird feet grounded at y = 0, and a cute ribbon collar with gold charm tag.
Palette slots: `main` (primary plumage), `trim` (chest & cheek accent), `fluff` (jaunty head crest),
`boot` (face mask, wing tips & tail feathers), `hat` (wing bar highlight), `hat2` (beak),
`accent` (collar), `eye` (iris)."""
import math
import numpy as np
from clay import *

ASSET = dict(id="pet_cardinal", cls="pet", version=1, title="Winter Bird companion pet")


def _eye_unit(sx, lod):
    parts = []
    cx, cy, cz = sx * 0.082, 0.478, 0.194
    rot = (0.0, sx * 0.30, 0.0)
    scl = xf(ball((0, 0, 0), (0.044, 0.047, 0.025), Q(10, 6, 4), Q(6, 4, 2)), (cx, cy, cz), rot=rot)
    parts.append(paint(scl, "eye_white", fam="eye"))
    if lod < 2:
        iri = xf(ball((0, 0, 0.014), (0.033, 0.036, 0.017), Q(9, 6), Q(5, 3)), (cx, cy, cz), rot=rot)
        parts.append(paint(iri, slot="eye", fam="eye"))
    pup = xf(ball((0, 0.002, 0.023 if lod < 2 else 0.015), (0.023, 0.026, 0.013), Q(8, 5, 4), Q(4, 3, 2)), (cx, cy, cz), rot=rot)
    parts.append(paint(pup, "pupil", fam="eye"))
    if lod < 2:
        c1 = xf(ball((0.011, 0.014, 0.032), (0.010, 0.011, 0.006), Q(6, 4), Q(3, 2)), (cx, cy, cz), rot=rot)
        parts.append(paint(c1, "eye_white", fam="eye"))
    if lod == 0:
        c2 = xf(ball((-0.009, -0.010, 0.031), (0.005, 0.005, 0.004), 5, 3), (cx, cy, cz), rot=rot)
        parts.append(paint(c2, "eye_white", fam="eye"))
    return parts


def build(lod):
    parts = []

    # 1. Plump sculpted songbird body + round head + jaunty swept head crest
    torso = ell((0.0, 0.255, -0.010), (0.200, 0.195, 0.228), rot=(0.22, 0.0, 0.0))
    head = ell((0.0, 0.462, 0.055), (0.178, 0.168, 0.176))
    crest = cap((0.0, 0.575, 0.045), (0.0, 0.725, -0.045), 0.088, 0.018)

    f_body = U(0.055, torso, head)
    f_body = U(0.035, f_body, crest)
    f_body = cut(0.008, handmade(f_body, 0.004, 0.20, 137), plane((0, 1, 0), 0.042))
    body = mesh(f_body, (-0.26, 0.02, -0.28), (0.26, 0.78, 0.28), Q(780, 320, 92), vox=Q(0.010, 0.013, 0.017))

    v = body["v"]
    # Contrasting chest/cheeks (`trim`), jaunty crest (`fluff`), and cardinal/bluejay dark face mask (`boot`)
    m_chest = sstep(0.04, 0.16, v[:, 2]) * (1.0 - sstep(0.36, 0.43, v[:, 1])) * (1.0 - sstep(0.13, 0.20, np.abs(v[:, 0])))
    m_cheek = sstep(0.10, 0.17, v[:, 2]) * sstep(0.39, 0.44, v[:, 1]) * (1.0 - sstep(0.49, 0.53, v[:, 1]))
    m_trim = np.clip(np.maximum(m_chest, m_cheek), 0.0, 1.0)
    m_crest = sstep(0.565, 0.645, v[:, 1])
    m_mask = sstep(0.165, 0.205, v[:, 2]) * (1.0 - sstep(0.485, 0.525, v[:, 1])) * sstep(0.395, 0.430, v[:, 1]) * (1.0 - sstep(0.072, 0.112, np.abs(v[:, 0])))

    paint(body, slot="main", slot2="trim", mix=m_trim, fam="wool")
    paint(body, slot="main", slot2="fluff", mix=m_crest, fam="wool", where=v[:, 1] > 0.56)
    paint(body, slot="main", slot2="boot", mix=m_mask, fam="wool", where=m_mask > 0.18)
    shade(body, 0.86, 1.0)
    parts.append(body)

    # 2. Flared aerodynamic songbird wings (`main` + `hat` wing-bar + `boot` feather tips)
    for sx in (1, -1):
        w_pts = [
            (sx * 0.165, 0.295, -0.010),
            (sx * 0.265, 0.325, -0.035),
            (sx * 0.365, 0.365, -0.068),
        ] if lod < 2 else [(sx * 0.165, 0.295, -0.010), (sx * 0.350, 0.355, -0.065)]
        w_rs = [0.082, 0.095, 0.048] if lod < 2 else [0.082, 0.052]
        wing = wobble(tube(w_pts, w_rs, Q(10, 6, 4)), 0.0035, 0.10, 139 + sx)
        wy0 = 0.295 + (np.abs(wing["v"][:, 0]) - 0.165) * 0.34
        wing["v"][:, 1] = wy0 + (wing["v"][:, 1] - wy0) * 0.34
        ax = np.abs(wing["v"][:, 0])
        bar_m = sstep(0.20, 0.24, ax) * (1.0 - sstep(0.27, 0.31, ax))
        tip_m = sstep(0.27, 0.35, ax)
        paint(wing, slot="main", slot2="hat", mix=bar_m, fam="wool")
        paint(wing, slot="main", slot2="boot", mix=tip_m, fam="wool", where=ax > 0.265)
        parts.append(shade(wing, 0.86, 1.0))

    # 3. Sleek long fanned songbird tail feathers (`boot` -> `main`)
    tail = xf(lathe([(0.0, 0.0), (0.090, 0.055), (0.072, 0.220), (0.0, 0.265)], Q(8, 6, 4), squash=(1.15, 0.26)), (0.0, 0.170, -0.195), rot=(-1.24, 0.0, 0.0))
    paint(tail, slot="boot", slot2="main", mix=1.0 - sstep(0.05, 0.20, tail["v"][:, 1]), fam="wool")
    parts.append(shade(tail, 0.86, 1.0))

    # 4. Sculpted triangular songbird beak (`hat2`)
    beak = xf(lathe([(0.046, 0.0), (0.036, 0.045), (0.016, 0.095), (0.0, 0.118)], Q(8, 6, 4), squash=(0.96, 0.90)), (0.0, 0.440, 0.212), rot=(1.64, 0.0, 0.0))
    parts.append(paint(beak, slot="hat2", fam="clay"))

    # 5. Neat perched songbird feet grounded at y = 0.0
    for sx in (1, -1):
        foot = ball((0, 0, 0), (0.042, 0.028, 0.062), Q(8, 6, 4), Q(5, 4, 3))
        foot["v"][:, 1] = np.maximum(foot["v"][:, 1], -0.026) + 0.026
        foot = xf(foot, (sx * 0.068, 0.0, 0.042), rot=(0.0, sx * 0.18, 0.0))
        foot["v"][:, 1] = np.maximum(foot["v"][:, 1], 0.0)
        parts.append(paint(foot, "bark", fam="clay"))

    # 6. Glossy Pixar songbird eyes
    for sx in (1, -1):
        parts.extend(_eye_unit(sx, lod))

    # 7. Cute collar (`accent`) + gleaming gold charm tag
    cn = Q(12, 8, 6)
    c_ring = [(math.sin(a) * 0.168, 0.365 - math.cos(a) * 0.018, 0.032 + math.cos(a) * 0.165) for a in np.linspace(0, 2 * math.pi, cn, endpoint=False)]
    collar = tube(c_ring, 0.024, Q(5, 4, 3), closed=True)
    parts.append(paint(collar, slot="accent", fam="wool"))
    if lod < 2:
        tag = ball((0.0, 0.320, 0.205), (0.024, 0.024, 0.011), Q(7, 5), Q(4, 3))
        parts.append(paint(tag, "gold", fam="metal"))

    p = join(parts)
    bake_ao(p, ground=0.0, dist=0.28, rays=Q(32, 20, 12), strength=0.65)
    smooth_ao(p, iters=2)
    return p


def sockets():
    return {
        "collar": (0.0, 0.36, 0.14),
        "perch": (0.0, 0.01, 0.0),
        "mouth": (0.0, 0.44, 0.31),
    }
