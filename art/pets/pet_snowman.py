"""Mini Snowman companion pet: bouncy Storybook Clay snow buddy with two hand-pressed sparkling
snowballs grounded at y = 0, coal belly buttons, bright sculpted carrot nose, cheerful coal-pebble
smile, rosy cheeks, glossy Pixar eyes, jaunty tilted miniature top hat with ribbon band and golden
buckle, cozy wrapped knit winter scarf with fluttering end and gold tag, and forked wooden twig
arms wearing cozy mittens.
Palette slots: `main` (snow body), `hat` (knit winter scarf), `fluff` (scarf stripe),
`accent` (hat ribbon band, mittens & collar trim), `boot` (top hat), `eye` (iris)."""
import math
import numpy as np
from clay import *

ASSET = dict(id="pet_snowman", cls="pet", version=1, title="Mini Snowman companion pet")


def _eye_unit(sx, lod):
    parts = []
    cx, cy, cz = sx * 0.076, 0.562, 0.188
    rot = (0.0, sx * 0.26, 0.0)
    # Snowman has glossy coal-button Pixar eyes with crisp twin white catchlights
    pup = xf(ball((0, 0, 0), (0.036, 0.039, 0.024), Q(10, 6, 4), Q(6, 4, 2)), (cx, cy, cz), rot=rot)
    parts.append(paint(pup, "pupil", fam="eye"))
    if lod < 2:
        c1 = xf(ball((0.011, 0.014, 0.022), (0.011, 0.012, 0.007), Q(6, 4), Q(3, 2)), (cx, cy, cz), rot=rot)
        parts.append(paint(c1, "eye_white", fam="eye"))
    if lod == 0:
        c2 = xf(ball((-0.009, -0.010, 0.021), (0.006, 0.006, 0.005), 5, 3), (cx, cy, cz), rot=rot)
        parts.append(paint(c2, "eye_white", fam="eye"))
    return parts


def build(lod):
    parts = []

    # 1. Two hand-pressed sparkling snowballs melted softly at the neck, firmly seated on y = 0
    base_ball = ell((0.0, 0.215, 0.0), (0.258, 0.222, 0.245))
    head_ball = ell((0.0, 0.522, 0.010), (0.206, 0.192, 0.200))
    f_snow = U(0.048, base_ball, head_ball)
    f_snow = cut(0.008, handmade(f_snow, 0.006, 0.22, 149), plane((0, 1, 0), 0.0))

    snow = floor_cut(mesh(f_snow, (-0.30, -0.02, -0.30), (0.30, 0.76, 0.28), Q(760, 210, 84), vox=Q(0.010, 0.014, 0.019)))
    paint(snow, slot="main", fam="snow")
    shade(snow, 0.87, 1.0)
    parts.append(snow)

    # 2. Cute sculpted coal belly buttons + cheerful curved coal-pebble smile
    for by, bz in ((0.285, 0.238), (0.190, 0.246)):
        btn = wobble(ball((0.0, by, bz), (0.030, 0.028, 0.022), Q(7, 5, 4), Q(4, 3, 2)), 0.002, 0.06, 151)
        parts.append(paint(btn, "coal", fam="clay"))

    if lod < 2:
        for i in range(-2, 3):
            az = i * 0.18
            el = -0.34 + 0.08 * (i * i) / 4.0
            sx = 0.202 * math.cos(el) * math.sin(az)
            sy = 0.522 + 0.188 * math.sin(el)
            sz = 0.012 + 0.198 * math.cos(el) * math.cos(az)
            peb = ball((sx, sy, sz), (0.015, 0.014, 0.012), 5, 3)
            parts.append(paint(peb, "coal", fam="clay"))

    # 3. Sculpted ringed bright carrot nose (`carrot`, `fam="clay"`) + rosy cheeks
    c_prof = [(0.0, 0.0), (0.038, 0.012), (0.034, 0.055), (0.024, 0.105), (0.012, 0.145), (0.0, 0.168)] if lod < 2 else [(0.038, 0.0), (0.022, 0.10), (0.0, 0.165)]
    carrot = wobble(lathe(c_prof, Q(9, 6, 4)), 0.002, 0.06, 157)
    carrot = xf(carrot, (0.0, 0.518, 0.198), rot=(1.55, 0.0, 0.0))
    parts.append(paint(carrot, "carrot", fam="clay"))

    if lod < 2:
        for sx in (1, -1):
            chk = ball((sx * 0.122, 0.506, 0.168), (0.034, 0.024, 0.018), 6, 4)
            parts.append(paint(chk, "rose", fam="wool"))

    # 4. Glossy Pixar coal eyes
    for sx in (1, -1):
        parts.extend(_eye_unit(sx, lod))

    # 5. Jaunty tilted miniature top hat (`boot` crown & brim + `accent` ribbon band + gold buckle)
    hat_rot = (0.06, 0.0, -0.15)
    hat_pos = (0.022, 0.678, 0.006)
    brim_prof = [(0.0, -0.014), (0.205, -0.014), (0.212, 0.0), (0.202, 0.014), (0.145, 0.016), (0.140, 0.055), (0.132, 0.165), (0.122, 0.180), (0.0, 0.184)] if lod < 2 else [(0.0, -0.014), (0.208, 0.0), (0.142, 0.020), (0.130, 0.178), (0.0, 0.182)]
    hat = wobble(lathe(brim_prof, Q(14, 9, 6)), 0.003, 0.10, 163)
    band_m = sstep(0.014, 0.024, hat["v"][:, 1]) * (1.0 - sstep(0.055, 0.068, hat["v"][:, 1]))
    paint(hat, slot="boot", slot2="accent", mix=band_m, fam="wool")
    hat = xf(hat, hat_pos, rot=hat_rot)
    parts.append(shade(hat, 0.85, 1.0))

    if lod < 2:
        buckle = xf(ball((0.0, 0.042, 0.144), (0.030, 0.026, 0.012), Q(7, 5), Q(4, 3)), hat_pos, rot=hat_rot)
        parts.append(paint(buckle, "gold", fam="metal"))

    # 6. Cozy wrapped knit winter scarf (`hat` with `fluff` stripe) + fluttering tail + gold tag
    sn = Q(14, 9, 6)
    s_ring = [(math.sin(a) * 0.182, 0.382 + 0.010 * math.sin(a * 2.0), 0.010 + math.cos(a) * 0.178) for a in np.linspace(0, 2 * math.pi, sn, endpoint=False)]
    scarf = wobble(tube(s_ring, 0.042, Q(6, 4, 3), closed=True), 0.004, 0.08, 167)
    st_m = (np.sin(scarf["v"][:, 0] * 38.0 + scarf["v"][:, 2] * 32.0) > 0.55) * 0.90
    paint(scarf, slot="hat", slot2="fluff", mix=st_m, fam="wool")
    parts.append(scarf)

    if lod < 2:
        st_pts = [(0.125, 0.376, 0.152), (0.152, 0.300, 0.205), (0.160, 0.220, 0.220)]
        stail = tube(st_pts, [0.038, 0.042, 0.036], Q(5, 4))
        stail["v"][:, 2] = 0.20 + (stail["v"][:, 2] - 0.20) * 0.55
        st_s = (np.sin(stail["v"][:, 1] * 58.0) > 0.45) * 1.0
        paint(stail, slot="hat", slot2="fluff", mix=st_s, fam="wool")
        parts.append(shade(stail, 0.88, 1.0))

        knot = ball((0.124, 0.374, 0.160), (0.048, 0.042, 0.042), Q(7, 5), Q(4, 3))
        parts.append(paint(knot, slot="accent", fam="wool"))

        tag = ball((0.0, 0.332, 0.218), (0.028, 0.028, 0.012), Q(7, 5), Q(4, 3))
        parts.append(paint(tag, "gold", fam="metal"))

    # 7. Forked wooden twig arms (`bark`, `fam="wood"`) wearing tiny cozy knit mittens (`accent`)
    for sx in (1, -1):
        arm_pts = [
            (sx * 0.215, 0.330, 0.015),
            (sx * 0.315, 0.395, 0.035),
            (sx * 0.395, 0.465, 0.055),
        ]
        twig = tube(arm_pts, [0.020, 0.016, 0.013], Q(6, 5, 4))
        parts.append(paint(twig, "bark", fam="wood"))
        mitten = wobble(ball((sx * 0.408, 0.478, 0.060), (0.048, 0.046, 0.044), Q(8, 6, 4), Q(5, 4, 3)), 0.003, 0.06, 173 + sx)
        parts.append(paint(mitten, slot="accent", fam="wool"))

    p = join(parts)
    bake_ao(p, ground=0.0, dist=0.30, rays=Q(32, 20, 12), strength=0.66)
    smooth_ao(p, iters=2)
    return p


def sockets():
    return {
        "collar": (0.0, 0.38, 0.17),
        "perch": (0.0, 0.0, 0.0),
        "mouth": (0.0, 0.47, 0.21),
    }
