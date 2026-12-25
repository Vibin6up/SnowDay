"""Baby Penguin companion pet: chunky Storybook Clay winter chick with plump pear-shaped tummy,
crisp heart-shaped snowy face mask and belly, angled flippers, sturdy orange webbed feet,
cute curved orange beak, rosy cheeks, glossy Pixar eyes, and a cozy knit winter scarf with gold tag.
Palette slots: `main` (tuxedo coat/flippers), `trim` (belly & face mask), `fluff` (scarf stripe/chest highlight),
`accent` (scarf & collar), `hat` (scarf knot/trim), `eye` (iris)."""
import math
import numpy as np
from clay import *

ASSET = dict(id="pet_penguin", cls="pet", version=1, title="Baby Penguin companion pet")


def _eye_unit(sx, lod):
    parts = []
    cx, cy, cz = sx * 0.090, 0.618, 0.205
    rot = (0.0, sx * 0.26, 0.0)
    scl = xf(ball((0, 0, 0), (0.048, 0.052, 0.028), Q(10, 6, 4), Q(6, 4, 2)), (cx, cy, cz), rot=rot)
    parts.append(paint(scl, "eye_white", fam="eye"))
    if lod < 2:
        iri = xf(ball((0, 0, 0.015), (0.036, 0.040, 0.018), Q(10, 6), Q(5, 3)), (cx, cy, cz), rot=rot)
        parts.append(paint(iri, slot="eye", fam="eye"))
    pup = xf(ball((0, 0.002, 0.024 if lod < 2 else 0.016), (0.025, 0.029, 0.014), Q(8, 5, 4), Q(4, 3, 2)), (cx, cy, cz), rot=rot)
    parts.append(paint(pup, "pupil", fam="eye"))
    if lod < 2:
        c1 = xf(ball((0.012, 0.015, 0.034), (0.011, 0.012, 0.007), Q(6, 4), Q(3, 2)), (cx, cy, cz), rot=rot)
        parts.append(paint(c1, "eye_white", fam="eye"))
    if lod == 0:
        c2 = xf(ball((-0.010, -0.012, 0.033), (0.006, 0.006, 0.005), 5, 3), (cx, cy, cz), rot=rot)
        parts.append(paint(c2, "eye_white", fam="eye"))
    return parts


def build(lod):
    parts = []

    # 1. Plump pear-shaped body + round head + stubby tail melted seamlessly
    belly = ell((0.0, 0.295, 0.0), (0.268, 0.290, 0.245))
    head = ell((0.0, 0.595, 0.025), (0.222, 0.205, 0.212))
    tail_f = cap((0.0, 0.145, -0.18), (0.0, 0.115, -0.285), 0.072, 0.028)
    f_body = U(0.075, belly, head)
    f_body = U(0.038, f_body, tail_f)
    f_body = cut(0.008, handmade(f_body, 0.005, 0.24, 23), plane((0, 1, 0), 0.025))
    body = mesh(f_body, (-0.32, 0.0, -0.34), (0.32, 0.84, 0.30), Q(780, 310, 96), vox=Q(0.010, 0.013, 0.018))

    # Crisp tuxedo belly & heart-shaped face mask via smooth analytical blend (`main` -> `trim`)
    v = body["v"]
    # Belly oval on +Z side (y: 0.06..0.44)
    d_bel = np.hypot(v[:, 0] / 0.195, (v[:, 1] - 0.265) / 0.235)
    m_bel = (1.0 - sstep(0.78, 1.02, d_bel)) * sstep(0.02, 0.11, v[:, 2]) * (1.0 - sstep(0.43, 0.48, v[:, 1]))
    # Heart-shaped penguin face mask (two eye circles + lower chin circle)
    d_fl = np.hypot((v[:, 0] - 0.078) / 0.112, (v[:, 1] - 0.610) / 0.115)
    d_fr = np.hypot((v[:, 0] + 0.078) / 0.112, (v[:, 1] - 0.610) / 0.115)
    d_fc = np.hypot(v[:, 0] / 0.128, (v[:, 1] - 0.545) / 0.112)
    m_face = (1.0 - sstep(0.80, 1.04, np.minimum.reduce([d_fl, d_fr, d_fc]))) * sstep(0.04, 0.13, v[:, 2]) * sstep(0.45, 0.50, v[:, 1])
    m_white = np.clip(np.maximum(m_bel, m_face), 0.0, 1.0)
    paint(body, slot="main", slot2="trim", mix=m_white, fam="wool")
    shade(body, 0.86, 1.0)
    parts.append(body)

    # 2. Cute flared flippers on both sides (sculpted tapered teardrops)
    for sx in (1, -1):
        fl_prof = [(0.0, -0.175), (0.048, -0.135), (0.088, -0.045), (0.095, 0.055), (0.068, 0.130), (0.0, 0.155)] if lod < 2 else [(0.0, -0.170), (0.085, -0.02), (0.0, 0.150)]
        flip = lathe(fl_prof, Q(10, 7, 5), squash=(0.45, 1.0))
        paint(flip, slot="main", fam="wool")
        flip = xf(wobble(flip, 0.003, 0.10, 7 + sx), (sx * 0.275, 0.335, 0.015), rot=(0.08, sx * 0.12, sx * 0.42))
        parts.append(shade(flip, 0.85, 1.0))

    # 3. Sturdy orange webbed feet firmly grounded at y = 0.0
    for sx in (1, -1):
        foot = ball((0, 0, 0), (0.085, 0.036, 0.115), Q(10, 7, 5), Q(6, 4, 3))
        foot["v"][:, 1] = np.maximum(foot["v"][:, 1], -0.034) + 0.034
        # Slight widening toward the front toes
        toe_w = 1.0 + 0.25 * sstep(0.0, 0.10, foot["v"][:, 2])
        foot["v"][:, 0] *= toe_w
        foot = xf(foot, (sx * 0.108, 0.0, 0.082), rot=(0.0, sx * 0.26, 0.0))
        foot["v"][:, 1] = np.maximum(foot["v"][:, 1], 0.0)
        parts.append(paint(foot, "carrot", fam="clay"))

    # 4. Sculpted friendly rounded orange beak (upper + subtle lower lip)
    bk_prof = [(0.0, 0.0), (0.056, 0.015), (0.052, 0.055), (0.032, 0.105), (0.0, 0.125)] if lod < 2 else [(0.055, 0.0), (0.036, 0.085), (0.0, 0.122)]
    beak = lathe(bk_prof, Q(8, 6, 4), squash=(1.22, 0.72))
    beak = xf(beak, (0.0, 0.562, 0.200), rot=(1.62, 0.0, 0.0))
    parts.append(paint(beak, "carrot", fam="clay"))

    # 5. Glossy eyes + rosy cheeks
    for sx in (1, -1):
        parts.extend(_eye_unit(sx, lod))
        if lod < 2:
            chk = ball((sx * 0.140, 0.548, 0.180), (0.034, 0.024, 0.018), 6, 4)
            parts.append(paint(chk, "rose", fam="wool"))

    # 6. Cozy knit winter scarf wrapped around neck + draped fluttering tail + gold charm tag
    sn = Q(14, 9, 6)
    s_ring = [(math.sin(a) * 0.196, 0.448 + 0.014 * math.sin(a * 2.0 + 0.6), 0.018 + math.cos(a) * 0.190) for a in np.linspace(0, 2 * math.pi, sn, endpoint=False)]
    scarf = wobble(tube(s_ring, 0.048, Q(6, 4, 3), closed=True), 0.004, 0.08, 9)
    st_m = (np.sin(scarf["v"][:, 0] * 38.0 + scarf["v"][:, 2] * 32.0) > 0.55) * 0.85
    paint(scarf, slot="accent", slot2="fluff", mix=st_m, fam="wool")
    parts.append(scarf)

    if lod < 2:
        tail_pts = [(0.135, 0.440, 0.160), (0.165, 0.360, 0.215), (0.175, 0.270, 0.232)]
        stail = tube(tail_pts, [0.042, 0.046, 0.038], Q(5, 4))
        stail["v"][:, 2] = 0.21 + (stail["v"][:, 2] - 0.21) * 0.55
        stripe = (np.sin(stail["v"][:, 1] * 60.0) > 0.45) * 1.0
        paint(stail, slot="accent", slot2="hat", mix=stripe, fam="wool")
        parts.append(shade(stail, 0.88, 1.0))

        knot = ball((0.132, 0.438, 0.168), (0.052, 0.044, 0.044), Q(7, 5), Q(4, 3))
        parts.append(paint(knot, slot="hat", fam="wool"))

        tag = ball((0.0, 0.392, 0.232), (0.026, 0.026, 0.012), Q(7, 5), Q(4, 3))
        parts.append(paint(tag, "gold", fam="metal"))

    p = join(parts)
    bake_ao(p, ground=0.0, dist=0.30, rays=Q(32, 20, 12), strength=0.66)
    smooth_ao(p, iters=2)
    return p


def sockets():
    return {
        "collar": (0.0, 0.44, 0.18),
        "perch": (0.0, 0.0, 0.0),
        "mouth": (0.0, 0.562, 0.31),
    }
