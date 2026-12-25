"""Baby Yeti companion pet: chunky lovable Storybook Clay baby snow-monster with plush wide
pear torso, snowy oval tummy, broad grinning head with fluffy fur crest, two cute curved ivory
horns, joyful open smile with tiny teeth and pink tongue, glossy Pixar eyes, shaggy outstretched
arms with big friendly hands, sturdy snow feet grounded at y = 0, and a cozy collar with gold tag.
Palette slots: `main` (shaggy yeti fur), `trim` (tummy, face mask, hands & feet),
`fluff` (head crest & cheek tufts), `boot` (yeti nose), `hat` (curved horns), `accent` (collar), `eye` (iris)."""
import math
import numpy as np
from clay import *

ASSET = dict(id="pet_yeti", cls="pet", version=1, title="Baby Yeti companion pet")


def _eye_unit(sx, lod):
    parts = []
    cx, cy, cz = sx * 0.094, 0.655, 0.236
    rot = (0.0, sx * 0.22, 0.0)
    scl = xf(ball((0, 0, 0), (0.052, 0.055, 0.028), Q(10, 6, 4), Q(6, 4, 2)), (cx, cy, cz), rot=rot)
    parts.append(paint(scl, "eye_white", fam="eye"))
    if lod < 2:
        iri = xf(ball((0, 0, 0.016), (0.040, 0.043, 0.019), Q(10, 6), Q(5, 3)), (cx, cy, cz), rot=rot)
        parts.append(paint(iri, slot="eye", fam="eye"))
    pup = xf(ball((0, 0.002, 0.026 if lod < 2 else 0.017), (0.026, 0.030, 0.014), Q(8, 5, 4), Q(4, 3, 2)), (cx, cy, cz), rot=rot)
    parts.append(paint(pup, "pupil", fam="eye"))
    if lod < 2:
        c1 = xf(ball((0.013, 0.016, 0.036), (0.012, 0.013, 0.007), Q(6, 4), Q(3, 2)), (cx, cy, cz), rot=rot)
        parts.append(paint(c1, "eye_white", fam="eye"))
    if lod == 0:
        c2 = xf(ball((-0.010, -0.012, 0.035), (0.006, 0.006, 0.005), 5, 3), (cx, cy, cz), rot=rot)
        parts.append(paint(c2, "eye_white", fam="eye"))
    return parts


def build(lod):
    parts = []

    # 1. Chunky shaggy yeti torso + broad head + playful outstretched arms + big snow feet
    torso = ell((0.0, 0.345, 0.0), (0.305, 0.305, 0.262))
    head = ell((0.0, 0.642, 0.020), (0.258, 0.218, 0.228))
    crest = ell((0.0, 0.855, 0.018), (0.118, 0.075, 0.095))
    brow = ell((0.0, 0.725, 0.185), (0.165, 0.046, 0.068))

    limbs_f = []
    for sx in (1, -1):
        # Shaggy friendly arms angled slightly out & forward
        limbs_f.append(cap((sx * 0.255, 0.445, 0.015), (sx * 0.365, 0.285, 0.075), 0.098, 0.082))
        limbs_f.append(ell((sx * 0.382, 0.245, 0.095), (0.082, 0.078, 0.086)))
        # Sturdy big snow-feet grounded on y = 0
        limbs_f.append(cap((sx * 0.145, 0.16, 0.01), (sx * 0.148, 0.058, 0.055), 0.088, 0.078))
        limbs_f.append(ell((sx * 0.150, 0.050, 0.082), (0.105, 0.056, 0.128), rot=(0.0, sx * 0.16, 0.0)))

    f_body = U(0.068, torso, head)
    f_body = U(0.042, f_body, crest, brow)
    f_body = U(0.040, f_body, *limbs_f)
    f_body = cut(0.008, handmade(f_body, 0.0065, 0.20, 127), plane((0, 1, 0), 0.0))

    body = floor_cut(mesh(f_body, (-0.50, -0.02, -0.32), (0.50, 0.96, 0.34), Q(960, 380, 100), vox=Q(0.012, 0.015, 0.020)))

    v = body["v"]
    # Snowy oval tummy, friendly face oval, hands, and big snow-feet (`trim`) + fluffy crest (`fluff`)
    d_bel = np.hypot(v[:, 0] / 0.215, (v[:, 1] - 0.305) / 0.220)
    m_bel = (1.0 - sstep(0.76, 1.04, d_bel)) * sstep(0.04, 0.16, v[:, 2]) * (1.0 - sstep(0.46, 0.51, v[:, 1]))
    d_face = np.hypot(v[:, 0] / 0.195, (v[:, 1] - 0.618) / 0.155)
    m_face = (1.0 - sstep(0.76, 1.04, d_face)) * sstep(0.08, 0.18, v[:, 2]) * sstep(0.48, 0.53, v[:, 1])
    m_hands = sstep(0.32, 0.38, np.abs(v[:, 0])) * (1.0 - sstep(0.28, 0.34, v[:, 1]))
    m_feet = 1.0 - sstep(0.095, 0.145, v[:, 1])
    m_trim = np.clip(np.maximum.reduce([m_bel, m_face, m_hands, m_feet]), 0.0, 1.0)
    is_crest = v[:, 1] > 0.795

    paint(body, slot="main", slot2="trim", mix=m_trim, fam="wool")
    paint(body, slot="main", slot2="fluff", mix=sstep(0.795, 0.88, v[:, 1]), fam="wool", where=is_crest)
    shade(body, 0.86, 1.0)
    parts.append(body)

    # 2. Two cute curved baby-yeti horns (`hat` slot)
    for sx in (1, -1):
        h_pts = [
            (sx * 0.125, 0.785, 0.035),
            (sx * 0.178, 0.845, 0.055),
            (sx * 0.198, 0.915, 0.070),
        ]
        horn = tube(h_pts, [0.044, 0.032, 0.012], Q(8, 6, 4))
        paint(horn, slot="hat", fam="clay")
        parts.append(shade(horn, 0.88, 1.0))

    # 3. Cute button yeti nose (`boot`) + big joyful grin with tiny white fangs & pink tongue + rosy cheeks
    nose = ball((0.0, 0.612, 0.258), (0.038, 0.028, 0.026), Q(8, 6, 4), Q(5, 4, 3))
    parts.append(paint(nose, slot="boot", fam="gloss"))

    mouth = ball((0.0, 0.556, 0.244), (0.090, 0.034, 0.022), Q(9, 6, 4), Q(5, 4, 3))
    parts.append(paint(mouth, "mouth", fam="clay"))
    if lod < 2:
        tongue = ball((0.0, 0.542, 0.258), (0.046, 0.018, 0.015), Q(6, 4), Q(4, 3))
        parts.append(paint(tongue, "tongue", fam="clay"))
        for sx in (1, -1):
            tooth = ball((sx * 0.042, 0.568, 0.264), (0.016, 0.020, 0.012), 5, 4)
            parts.append(paint(tooth, "tooth", fam="clay"))
            chk = ball((sx * 0.148, 0.588, 0.214), (0.036, 0.024, 0.018), 6, 4)
            parts.append(paint(chk, "rose", fam="wool"))

    # 4. Expressive Pixar yeti eyes
    for sx in (1, -1):
        parts.extend(_eye_unit(sx, lod))

    # 5. Cozy collar (`accent`) + gleaming gold charm tag
    cn = Q(14, 9, 6)
    c_ring = [(math.sin(a) * 0.228, 0.492 - math.cos(a) * 0.020, 0.018 + math.cos(a) * 0.215) for a in np.linspace(0, 2 * math.pi, cn, endpoint=False)]
    collar = tube(c_ring, 0.032, Q(5, 4, 3), closed=True)
    parts.append(paint(collar, slot="accent", fam="wool"))
    if lod < 2:
        tag = ball((0.0, 0.435, 0.248), (0.034, 0.034, 0.013), Q(8, 5), Q(4, 3))
        parts.append(paint(tag, "gold", fam="metal"))

    p = join(parts)
    bake_ao(p, ground=0.0, dist=0.34, rays=Q(32, 20, 12), strength=0.68)
    smooth_ao(p, iters=2)
    return p


def sockets():
    return {
        "collar": (0.0, 0.48, 0.20),
        "perch": (0.0, 0.0, 0.0),
        "mouth": (0.0, 0.556, 0.27),
        "back": (0.0, 0.44, -0.18),
    }
