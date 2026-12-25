"""Snow Kitty companion pet: Storybook Clay winter cat with graceful rounded pear torso,
fluffy chest bib, expressive broad head with puffy whisker pads, perky triangular ears with soft
inner hollows, bright glossy Pixar eyes, dainty paws grounded at y = 0, cozy collar with gold tag,
and a tall sweeping S-curved tail.
Palette slots: `main` (primary coat), `trim` (belly/chest/whisker pads/paws), `boot` (tabby stripes & dark calico patch),
`hat` (calico warm patch / secondary ear), `fluff` (tail tip), `accent` (collar), `eye` (iris)."""
import math
import numpy as np
from clay import *

ASSET = dict(id="pet_cat", cls="pet", version=1, title="Snow Kitty companion pet")


def _eye_unit(sx, lod):
    parts = []
    cx, cy, cz = sx * 0.088, 0.562, 0.324
    rot = (0.0, sx * 0.26, 0.0)
    scl = xf(ball((0, 0, 0), (0.052, 0.055, 0.028), Q(10, 6, 4), Q(6, 4, 2)), (cx, cy, cz), rot=rot)
    parts.append(paint(scl, "eye_white", fam="eye"))
    if lod < 2:
        iri = xf(ball((0, 0, 0.016), (0.042, 0.046, 0.019), Q(10, 6), Q(5, 3)), (cx, cy, cz), rot=rot)
        parts.append(paint(iri, slot="eye", fam="eye"))
    pup = xf(ball((0, 0.001, 0.027 if lod < 2 else 0.018), (0.032, 0.037, 0.016), Q(8, 5, 4), Q(4, 3, 2)), (cx, cy, cz), rot=rot)
    parts.append(paint(pup, "pupil", fam="eye"))
    if lod < 2:
        c1 = xf(ball((0.014, 0.016, 0.040), (0.012, 0.013, 0.007), Q(6, 4), Q(3, 2)), (cx, cy, cz), rot=rot)
        parts.append(paint(c1, "eye_white", fam="eye"))
    if lod == 0:
        c2 = xf(ball((-0.011, -0.013, 0.040), (0.0065, 0.0065, 0.005), 5, 3), (cx, cy, cz), rot=rot)
        parts.append(paint(c2, "eye_white", fam="eye"))
    return parts


def build(lod):
    parts = []

    # 1. Sleek rounded kitty torso, fluffy chest bib, broad expressive cat head, puffy whisker pads, 4 neat paws
    torso = ell((0.0, 0.245, -0.01), (0.188, 0.175, 0.245), rot=(-0.06, 0.0, 0.0))
    chest = ell((0.0, 0.305, 0.145), (0.156, 0.150, 0.132))
    neck = cap((0.0, 0.34, 0.135), (0.0, 0.47, 0.150), 0.122, 0.116)
    head = ell((0.0, 0.538, 0.155), (0.212, 0.184, 0.188))
    cheek_l = ell((0.148, 0.492, 0.168), (0.092, 0.072, 0.088))
    cheek_r = ell((-0.148, 0.492, 0.168), (0.092, 0.072, 0.088))
    pad_l = ell((0.044, 0.486, 0.320), (0.056, 0.045, 0.058))
    pad_r = ell((-0.044, 0.486, 0.320), (0.056, 0.045, 0.058))

    legs_f = []
    for sx in (1, -1):
        legs_f.append(cap((sx * 0.096, 0.19, 0.138), (sx * 0.096, 0.048, 0.145), 0.052, 0.043))
        legs_f.append(ell((sx * 0.096, 0.038, 0.172), (0.052, 0.040, 0.064)))
        legs_f.append(cap((sx * 0.108, 0.20, -0.145), (sx * 0.108, 0.048, -0.145), 0.058, 0.045))
        legs_f.append(ell((sx * 0.108, 0.038, -0.118), (0.054, 0.040, 0.066)))

    f_body = U(0.052, torso, chest, neck)
    f_body = U(0.040, f_body, head, cheek_l, cheek_r)
    f_body = U(0.024, f_body, pad_l, pad_r)
    f_body = U(0.030, f_body, *legs_f)
    f_body = cut(0.008, handmade(f_body, 0.004, 0.22, 53), plane((0, 1, 0), 0.0))

    body = floor_cut(mesh(f_body, (-0.32, -0.02, -0.32), (0.32, 0.78, 0.44), Q(900, 350, 96), vox=Q(0.010, 0.013, 0.018)))

    v = body["v"]
    # Belly, chest bib, whisker pads, and dainty snow paws (`trim`)
    m_chest = sstep(0.06, 0.20, v[:, 2]) * (1.0 - sstep(0.35, 0.43, v[:, 1])) * (1.0 - sstep(0.11, 0.19, np.abs(v[:, 0])))
    m_pads = sstep(0.26, 0.31, v[:, 2]) * (1.0 - sstep(0.515, 0.555, v[:, 1])) * sstep(0.42, 0.46, v[:, 1])
    m_paws = 1.0 - sstep(0.062, 0.108, v[:, 1])
    m_trim = np.clip(np.maximum.reduce([m_chest, m_pads, m_paws]), 0.0, 1.0)

    # Dorsal tabby stripes + forehead tabby stripes (`boot`)
    back_stripe = (np.abs(np.sin(v[:, 2] * 34.0)) > 0.68) * sstep(0.24, 0.34, v[:, 1]) * (1.0 - sstep(0.40, 0.45, v[:, 1]))
    head_stripe = (np.abs(np.sin(v[:, 0] * 48.0)) > 0.70) * sstep(0.61, 0.67, v[:, 1]) * sstep(0.14, 0.24, v[:, 2])
    m_stripe = np.clip(np.maximum(back_stripe, head_stripe) * 0.85, 0.0, 1.0)

    # Calico warm patch zone (`hat` — equals `main` for solid/tabby variants)
    d_patch1 = np.hypot((v[:, 0] - 0.11) / 0.12, (v[:, 2] - 0.04) / 0.14)
    d_patch2 = np.hypot((v[:, 0] - 0.10) / 0.11, (v[:, 1] - 0.62) / 0.11)
    is_patch = ((d_patch1 < 0.95) & (v[:, 1] > 0.18) & (v[:, 1] < 0.41)) | ((d_patch2 < 0.92) & (v[:, 1] > 0.54))

    paint(body, slot="main", slot2="boot", mix=m_stripe, fam="hair")
    paint(body, slot="main", slot2="hat", mix=np.full(len(v), 0.92), fam="hair", where=is_patch)
    paint(body, slot="main", slot2="trim", mix=m_trim, fam="hair", where=m_trim > 0.15)
    shade(body, 0.87, 1.0)
    parts.append(body)

    # 2. Perky pointed cat ears with soft rosy inner hollows (left ear uses `hat`, right uses `boot` for calico charm!)
    for sx in (1, -1):
        e_prof = [(0.082, 0.0), (0.076, 0.050), (0.054, 0.110), (0.024, 0.165), (0.0, 0.188)] if lod < 2 else [(0.080, 0.0), (0.048, 0.105), (0.0, 0.182)]
        ear = lathe(e_prof, Q(9, 6, 4), squash=(1.0, 0.62))
        front = ear["v"][:, 2] > 0.0
        ear["v"][front, 2] *= 0.70
        ear_slot = "hat" if sx > 0 else "boot"
        paint(ear, slot="main", slot2=ear_slot, mix=sstep(0.03, 0.14, ear["v"][:, 1]), fam="hair")
        ear = xf(wobble(ear, 0.0025, 0.10, 57 + sx), (sx * 0.122, 0.645, 0.140), rot=(0.02, sx * 0.18, -sx * 0.28))
        parts.append(ear)
        if lod < 2:
            in_prof = [(0.046, 0.02), (0.038, 0.072), (0.016, 0.128), (0.0, 0.142)]
            inner = lathe(in_prof, Q(6, 4), squash=(1.0, 0.34))
            paint(inner, "rose", fam="wool")
            inner = xf(inner, (sx * 0.120, 0.646, 0.164), rot=(0.05, sx * 0.18, -sx * 0.28))
            parts.append(inner)

    # 3. Graceful tall S-curved cat tail (`main` + `boot` rings + `fluff` tip)
    t_pts = [
        (0.0, 0.24, -0.22),
        (0.0, 0.32, -0.30),
        (0.02, 0.44, -0.33),
        (0.03, 0.56, -0.29),
        (0.01, 0.62, -0.22),
    ] if lod < 2 else [(0.0, 0.24, -0.22), (0.02, 0.44, -0.33), (0.01, 0.60, -0.23)]
    t_rs = [0.048, 0.052, 0.050, 0.046, 0.032] if lod < 2 else [0.048, 0.050, 0.034]
    tail = wobble(tube(t_pts, t_rs, Q(9, 6, 4)), 0.003, 0.10, 61)
    ring_m = (np.sin(tail["v"][:, 1] * 48.0) > 0.35) * 0.85
    tip_m = sstep(0.54, 0.62, tail["v"][:, 1])
    paint(tail, slot="main", slot2="boot", mix=ring_m, fam="hair")
    paint(tail, slot="main", slot2="fluff", mix=tip_m, fam="hair", where=tail["v"][:, 1] > 0.53)
    parts.append(shade(tail, 0.87, 1.0))

    # 4. Cute rosy button nose + rosy cheeks
    nose = ball((0.0, 0.506, 0.376), (0.028, 0.021, 0.022), Q(8, 5, 4), Q(5, 4, 3))
    parts.append(paint(nose, "rose", fam="gloss"))

    if lod < 2:
        for sx in (1, -1):
            chk = ball((sx * 0.136, 0.502, 0.280), (0.030, 0.020, 0.016), 6, 4)
            parts.append(paint(chk, "rose", fam="wool"))

    # 5. Expressive Pixar cat eyes
    for sx in (1, -1):
        parts.extend(_eye_unit(sx, lod))

    # 6. Cozy collar (`accent`) + gleaming gold charm tag
    cn = Q(12, 8, 6)
    c_ring = [(math.sin(a) * 0.152, 0.392 - math.cos(a) * 0.034, 0.138 + math.cos(a) * 0.148) for a in np.linspace(0, 2 * math.pi, cn, endpoint=False)]
    collar = tube(c_ring, 0.028, Q(5, 4, 3), closed=True)
    parts.append(paint(collar, slot="accent", fam="wool"))
    if lod < 2:
        tag = ball((0.0, 0.332, 0.296), (0.028, 0.028, 0.012), Q(8, 5), Q(4, 3))
        parts.append(paint(tag, "gold", fam="metal"))

    p = join(parts)
    bake_ao(p, ground=0.0, dist=0.30, rays=Q(32, 20, 12), strength=0.66)
    smooth_ao(p, iters=2)
    return p


def sockets():
    return {
        "collar": (0.0, 0.38, 0.20),
        "perch": (0.0, 0.0, 0.0),
        "mouth": (0.0, 0.48, 0.36),
        "back": (0.0, 0.36, -0.04),
    }
