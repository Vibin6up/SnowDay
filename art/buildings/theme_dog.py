"""The dog house: a doghouse as big as a home, and the front of it is a dog's face. A steep roof with its gable to
the street, an arched doghouse opening round the door, a giant bone over it, two floppy ears down the front corners,
a puppy who looks out of the round window, a tongue of a runner down the ramp, a food bowl on the deck and a tail on
the ridge that wags. Walls are slot main, the roof slot legs, ears, tail and frames slot trim, door and bowl slot accent."""
import math
import numpy as np
import clay
from clay import *
from _house import *
from _theme import *

ASSET = dict(id="theme_dog", cls="building", version=1, title="Dog house",
             theme=dict(palette=dict(main="#F1DFC0", trim="#8A5A3A", legs="#C1443F", accent="#3B5B9A", fluff="#FFF3E4"), recolour=["main", "trim", "legs", "accent"]))
H, PEAK, HALF, EAVE = 4.0, 7.7, 5.85, 3.72
ZB, ZF = -2.95, 3.40
PUP = (0.0, 5.72, 2.62)
TAILP = (0.0, 7.45, -2.55)


def roof_y_at(x):
    return PEAK - (PEAK - EAVE) * np.abs(x) / HALF


def build(lod):
    parts = lot() + boarded_body(H, 3) + drifts(4)
    # the gable wall: boards up to the peak, front and back
    top = PEAK - 0.42
    half_at = lambda y: float(np.clip(HX * (top - y) / (top - H), 0.0, HX))
    if lod < 2:
        g = siding(2 * HX, H, top - 0.03, Q(7, 4), half_at=half_at, segs=Q(2, 1), seed=5)
        parts.append(wall_paint(xf(g, (0, 0, HZ + 0.012)), 5))
    for z, nz in ((HZ, 1), (-HZ, -1)):
        tri = part([(-HX, H, z), (HX, H, z), (0, top, z)], [(0, 0, nz)] * 3, [(0, 1, 2)])
        tri["ao"] *= 0.86
        parts.append(wall_paint(fix_winding(tri), 6))
    parts += gable_z(HALF, EAVE, PEAK, ZB, ZF, Q(6, 3, 2))
    if lod < 2:                                                  # barge boards up the front gable, and a ridge cap
        for sx in (-1, 1):
            parts.append(paint(span((0, PEAK - 0.16, ZF + 0.03), (sx * (HALF + 0.03), EAVE - 0.16, ZF + 0.03), 0.12, 0.34, 0.04), slot="trim"))
        parts.append(paint(span((0, PEAK + 0.02, ZB - 0.04), (0, PEAK + 0.02, ZF + 0.06), 0.36, 0.2, 0.06), slot="legs", slot2="fluff", mix=0.2))
        # snow on both slopes: thick along the ridge, coming down in lobes
        def snow(p):
            x, y, z = p[:, 0], p[:, 1], p[:, 2]
            ax = np.abs(x)
            d = (y - roof_y_at(x)) * 0.83
            edge = 2.5 + 0.5 * np.sin(z * 1.4 + np.sign(x) * 1.3) + 0.3 * np.sin(z * 3.1) + np.where(x > 0, 2.6 * np.exp(-((z - 1.9) / 0.9) ** 2), 2.4 * np.exp(-((z + 0.6) / 1.0) ** 2))
            th = 0.26 * (0.8 + 0.5 * np.exp(-(ax / 0.9) ** 2))
            g = smax(smax(d - th, -(d + 0.3), 0.05), ax - edge, 0.24)
            return smax(smax(g, z - (ZF + 0.12), 0.15), (ZB - 0.12) - z, 0.15)
        sn = mesh(handmade(snow, 0.03, 0.9, 6), (-6.3, EAVE - 0.3, ZB - 0.5), (6.3, PEAK + 0.8, ZF + 0.5), Q(620, 260), vox=Q(0.085, 0.11))
        sn = drop_hidden(sn, lambda v: (v[:, 1] - roof_y_at(v[:, 0])) + 0.05, 0.0)
        parts.append(shade(paint(sn, "snow_lit", fam="snow"), 0.9, 1.0))
        xs = np.linspace(ZB + 0.3, ZF - 0.2, Q(7, 4))
        for sx in (-1, 1):
            parts += icicles([(sx * (HALF - 0.02), EAVE - 0.18, z) for z in xs], 3 + sx, 0.2, 0.55, 0.065)
    else:
        for sx in (-1, 1):
            parts.append(paint(quadpart([(0, PEAK + 0.2, ZB), (0, PEAK + 0.2, ZF), (sx * 2.6, float(roof_y_at(2.6)) + 0.2, ZF), (sx * 2.6, float(roof_y_at(2.6)) + 0.2, ZB)], (sx * 0.5, 0.85, 0)), "snow_lit", fam="snow"))
    # the eyes: two windows with a brow of snow
    for sx in (-1, 1):
        w = join(flat(window(1.35, 1.45, shutters=False, snow=True, seed=2 + sx)))
        parts.append(xf(w, (sx * 3.15, 2.35, HZ + 0.012)))
    # the arched doghouse opening round the door, and the bone over it
    seg = Q(12, 8, 5)
    arch = lathe([(1.22, 0.0), (1.30, 0.10), (1.02, 0.16), (0.98, 0.02)], seg)
    arch["t"] = arch["t"][arch["v"][arch["t"]][:, :, 2].max(1) < 0.02]        # the half that becomes the upper half once it stands up
    arch = compact(arch)
    parts.append(paint(face_to(xf(arch, rot=(0, 0, 0)), A(0, 0, 1), (0, DECK_Y + 2.62, HZ + 0.02)), slot="trim"))
    dk = disc((0, DECK_Y + 2.62, HZ + 0.035), 1.0, seg)
    dk["t"] = dk["t"][dk["v"][dk["t"]][:, :, 1].min(1) > DECK_Y + 2.60]
    parts.append(paint(compact(dk), "timber_dark"))
    by = 4.55
    bone = [cyl((0, 0, 0), 0.21, 2.3, Q(8, 6, 4), cap=False)]
    bone[0] = xf(bone[0], (1.15, by, HZ + 0.36), rot=(0, 0, math.pi / 2))
    for sx in (-1, 1):
        for sy in (-1, 1):
            bone.append(ball((sx * 1.25, by + sy * 0.24, HZ + 0.36), (0.36, 0.34, 0.30), Q(8, 6, 4), Q(5, 4, 3)))
    for b in bone:
        parts.append(shade(paint(b, "cream", fam="gloss"), 0.92, 1.0))
    if lod < 2:
        parts.append(mound((0.1, by + 0.2, HZ + 0.36), (0.9, 0.16, 0.26), Q(8, 6), 2, 9, 0.02))
    # the round window in the gable, and the puppy who looks out (the puppy bobs)
    parts += round_window((PUP[0], PUP[1], HZ + 0.02), 0.82, seg=Q(12, 8, 6))
    tan, dark = mixrole("timber_light", "cream", 0.35), A(*P.ROLE_RGB["timber_dark"])
    pup = [paint(ball((PUP[0], PUP[1] - 0.25, PUP[2]), (0.46, 0.42, 0.34), Q(9, 7, 5), Q(6, 4, 3)), tan, fam="wool")]
    pup.append(paint(ball((PUP[0], PUP[1] - 0.36, PUP[2] + 0.30), (0.24, 0.18, 0.18), Q(7, 5, 4), Q(4, 3, 2)), "cream", fam="wool"))
    pup.append(paint(ball((PUP[0], PUP[1] - 0.30, PUP[2] + 0.47), 0.075, Q(6, 5, 4), Q(4, 3, 2)), "ink", fam="gloss"))
    for sx in (-1, 1):
        ear = ball((PUP[0] + sx * 0.44, PUP[1] - 0.30, PUP[2] + 0.02), (0.15, 0.34, 0.12), Q(6, 5, 4), Q(4, 3, 2))
        pup.append(paint(ear, dark, fam="wool"))
        if lod < 2:
            pup.append(paint(ball((PUP[0] + sx * 0.19, PUP[1] - 0.16, PUP[2] + 0.30), 0.055, 5, 3), "ink", fam="gloss"))
    for sx in (-1, 1):                                           # two paws over the window's edge
        pup.append(paint(ball((PUP[0] + sx * 0.30, PUP[1] - 0.70, PUP[2] + 0.12), (0.14, 0.10, 0.16), Q(6, 5, 4), Q(4, 3, 2)), "cream", fam="wool"))
    parts.append(mover(join(pup), 2))
    # floppy ears down the two front corners
    for sx in (-1, 1):
        e = ball((0, 0, 0), (0.95, 1.75, 0.34), Q(10, 8, 5), Q(7, 5, 3))
        e["v"][:, 0] *= 0.55 + 0.45 * np.clip((1.75 - e["v"][:, 1]) / 3.5, 0, 1) ** 0.7       # narrow at the top, a round flap below
        e = xf(e, (sx * 5.55, 2.55, HZ + 0.05), rot=(0, 0, sx * 0.16))
        k = noise(e["v"], 0.6, 4)
        parts.append(shade(paint(e, slot="trim", slot2="fluff", mix=0.08 * k, fam="wool"), 0.8, 1.0))
    # the tongue: a runner from the door down the ramp
    rz1 = 7.25
    tg = [quadpart([(-0.52, DECK_Y + 0.012, HZ + 0.05), (0.52, DECK_Y + 0.012, HZ + 0.05), (0.52, DECK_Y + 0.012, 5.6), (-0.52, DECK_Y + 0.012, 5.6)], (0, 1, 0))]
    yr = lambda z: DECK_Y * (1 - (z - 5.6) / (home_porch.RAMP_END - 5.6)) + 0.014
    tg.append(quadpart([(-0.52, yr(5.6), 5.6), (0.52, yr(5.6), 5.6), (0.46, yr(rz1), rz1), (-0.46, yr(rz1), rz1)], (0, 1, 0.12)))
    tg.append(part([(-0.46, yr(rz1), rz1), (0.46, yr(rz1), rz1), (0.26, yr(rz1 + 0.34), rz1 + 0.34), (-0.26, yr(rz1 + 0.34), rz1 + 0.34)], [(0, 1, 0.12)] * 4, [(0, 1, 2), (0, 2, 3)]))
    for t in tg:
        parts.append(paint(fix_winding(t), "rose", fam="wool"))
    # a food bowl on one front corner of the deck, a ball on the other
    bw = lathe([(0.50, 0.0), (0.58, 0.05), (0.46, 0.36), (0.40, 0.36), (0.36, 0.24), (0.0, 0.22)], Q(10, 8, 5), (-2.7, DECK_Y, 5.15))
    parts.append(paint(bw, slot="accent", fam="gloss"))
    if lod < 2:
        for i, (dx, dz) in enumerate(((0.0, 0.0), (0.16, 0.1), (-0.14, 0.08), (0.03, -0.16))):
            parts.append(paint(ball((-2.7 + dx, DECK_Y + 0.31, 5.15 + dz), 0.11, 5, 3), mixrole("timber", "carrot", 0.3), fam="wool"))
    bl = ball((2.72, DECK_Y + 0.34, 5.2), 0.34, Q(9, 7, 5), Q(6, 4, 3))
    kb = (np.sin(bl["v"][:, 1] * 9 + bl["v"][:, 0] * 5) > 0)[:, None]
    parts.append(paint(bl, lambda v: np.where(kb, A(*P.ROLE_RGB["gold"]), A(*P.ROLE_RGB["barn_red"])), fam="gloss"))
    # the tail on the ridge at the back: it wags
    tl = tube([TAILP, (0.0, 8.3, -2.85), (0.05, 9.05, -2.75), (0.12, 9.55, -2.4)], [0.44, 0.40, 0.33, 0.20], Q(7, 5, 4))
    parts.append(mover(paint(tl, slot="trim", slot2="fluff", mix=np.clip((tl["v"][:, 1] - 8.75) * 6, 0, 1), fam="wool"), 1))
    return finish(parts, ao_dist=1.2, lean_amount=0.03, seed=43, strength=0.58)


def motion():
    return {"move1": dict(kind="sway", pivot=list(TAILP), axis=[0, 0, 1], deg=20, period=0.75, phase=0.0),
            "move2": dict(kind="bob", pivot=[PUP[0], PUP[1] - 0.3, PUP[2]], axis=[0, 1, 0], amount=0.09, period=2.3, phase=0.2)}


def sockets():
    return theme_sockets(PEAK, lambda x: float(roof_y_at(x)) - 0.42, ZF + 0.1, windows=[(-3.15, 2.35, HZ), (3.15, 2.35, HZ), (0.0, PUP[1], HZ)], chimney=None, land=(1.6, float(roof_y_at(1.6)) + 0.1, 0.0))
