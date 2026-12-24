"""The dog house: the whole house is a dog's head. Two long floppy ears hang down past the walls, a big snout stands
out over the deck as the porch roof with a wet black nose on its tip, the door at the back of the mouth is the gold
tag on a red collar, a pink tongue lolls down the ramp, one eye has a brown patch, two white paws rest beside the
deck, and a tail stands up behind the roof and wags. Fur is slot main, ears and patch slot legs, snout, blaze and paws
slot trim, the door (the tag) slot accent."""
import math
import numpy as np
import clay
from clay import *
from _house import *
from _theme import *

ASSET = dict(id="theme_dog", cls="building", version=2, title="Dog house",
             theme=dict(palette=dict(main="#D9A066", trim="#FFF0D8", legs="#7A4A2A", accent="#FFC54D", fluff="#FFF3E4"), recolour=["main", "trim", "legs", "accent"]))
EYE_X, EYE_Y, EYE_R = 2.05, 4.55, 0.74
SN_Y, SN_Z = 3.72, 5.45                                           # the snout: its middle height and its tip
TAIL = [(3.2, 5.6, -1.5), (3.5, 6.6, -1.5), (4.1, 7.5, -1.5), (4.95, 8.15, -1.5), (5.75, 8.35, -1.5)]


def ear(sx):
    return ell((sx * 5.55, 3.55, 0.15), (0.95, 2.75, 1.85), rot=(0, 0, sx * 0.20))


def head_field():
    body = I(0.7, clay.box((0, 2.6, 0), (5.0, 3.0, 2.5), 1.3), ell((0, 2.4, 0), (6.4, 4.9, 3.7)))
    skull = ell((0, 4.9, -0.1), (3.9, 1.55, 2.35))
    f = U(0.7, body, skull)
    f = U(0.45, f, ear(-1), ear(1))
    snout = I(0.25, ell((0, SN_Y, 3.3), (2.75, 1.12, 2.45)), plane((0, -1, 0), -2.98))     # flat below: the porch ceiling
    f = U(0.35, f, snout)
    return cut(0.05, f, plane((0, 1, 0), 0.0))


def build(lod):
    parts = lot()
    hf = head_field()
    lo, hi = (-7.2, -0.1, -3.3), (7.2, 7.0, 6.0)
    hd = floor_cut(mesh(handmade(hf, 0.045, 1.4, 9), lo, hi, Q(1700, 640, 180), vox=Q(0.11, 0.14, 0.22)))
    v = hd["v"]
    x, y, z = v[:, 0], v[:, 1], v[:, 2]
    paint(hd, slot="main", slot2="fluff", mix=0.05 + 0.08 * noise(v, 1.1, 3), fam="wool")
    # the pale snout and a blaze up between the eyes
    blaze = (z > 1.9) & ((np.hypot(x / 3.0, (y - 3.0) / 1.9) < 1.0) | ((np.abs(x) < 0.62 + 0.25 * (y - 4.0)) & (y > 3.5)))
    onsnout = (z > 2.75) & (y > 2.6)
    paint(hd, slot="trim", slot2="fluff", mix=0.25, fam="wool", where=blaze | onsnout)
    under = (z > 2.62) & (y < 3.02) & (y > 2.6) & (np.abs(x) < 2.75)
    paint(hd, "mouth", fam="clay", where=under)
    patch = (np.hypot(x + EYE_X + 0.25, y - EYE_Y - 0.1) < 1.45) & (z > 1.4) & ~onsnout
    earm = (ear(-1)(v) < 0.20) | (ear(1)(v) < 0.20)
    paint(hd, slot="legs", slot2="fluff", mix=0.04 + 0.08 * noise(v, 0.9, 5), fam="wool", where=patch | earm)
    hd["ao"] = np.where(under, 0.7, hd["ao"])
    parts.append(shade(hd, 0.86, 1.0))
    # eyes: round lit windows with big dark pupils that look a little up and in, a glint, and brows
    for sx in (-1, 1):
        c = (sx * EYE_X, EYE_Y, 2.47)
        parts += round_window(c, EYE_R, seg=Q(14, 10, 7), slot="trim", frame=0.14)
        pu = disc((c[0] - sx * 0.06, c[1] + 0.04, c[2] + 0.09), 0.53, Q(10, 8, 6))
        parts.append(paint(pu, "ink", fam="gloss"))
        if lod < 2:
            parts.append(paint(disc((c[0] - sx * 0.10 - 0.14, c[1] + 0.26, c[2] + 0.11), 0.14, 6), "snow_lit", fam="glow"))
            br = ball((sx * (EYE_X + 0.05), EYE_Y + 1.0, 2.36), (0.62, 0.17, 0.2), Q(7, 5), Q(3, 2))
            br = xf(br, rot=(0, 0, 0))
            br["v"][:, 1] += -sx * 0.16 * (br["v"][:, 0] - sx * EYE_X)                # brows that lift in the middle: a hopeful dog
            parts.append(paint(br, slot="legs" if sx > 0 else "main", slot2="fluff", mix=0.1, fam="wool"))
    # the nose on the tip of the snout, and whisker dots
    ns = ball((0, SN_Y + 0.48, SN_Z - 0.05), (0.74, 0.52, 0.52), Q(10, 8, 5), Q(6, 4, 3))
    parts.append(paint(ns, "coal", fam="gloss"))
    if lod == 0:
        parts.append(paint(disc((-0.2, SN_Y + 0.72, SN_Z + 0.38), 0.13, 6, (-0.2, 0.5, 1)), "snow_lit", fam="glow"))
        for sx in (-1, 1):
            for (dx, dy) in ((1.15, 0.0), (1.6, 0.22), (1.65, -0.2)):
                parts.append(paint(disc((sx * dx, SN_Y - 0.25 + dy, SN_Z - 0.38 - 0.5 * (dx - 1.1)), 0.09, 5, (sx * 0.5, 0, 1)), "coal"))
    if lod < 2:                                                  # the line of the mouth under the nose
        parts.append(paint(span((0, SN_Y + 0.1, SN_Z + 0.24), (0, SN_Y - 0.62, SN_Z - 0.02), 0.07, 0.05, 0.0), "coal"))
    # the collar and its tag: a red strap over the door, the door is the gold tag (slot accent), a ring holds it
    parts.append(paint(box((0, 2.86, HZ + 0.10), (1.25, 0.17, 0.09), 0.04, "z-"), "berry", fam="wool"))
    if lod < 2:
        rg = lathe([(0.20, -0.04), (0.27, 0.0), (0.20, 0.04)], Q(8, 6))
        parts.append(paint(xf(rg, (0, 2.76, HZ + 0.24), rot=(math.pi / 2, 0, 0)), "brass", fam="metal"))
    # the tongue: out of the door, over the deck and down the ramp, with a round tip
    tg, hw = [], 0.62
    pts = [(HZ + 0.45, DECK_Y + 0.03), (5.55, DECK_Y + 0.035), (7.6, 0.075), (8.75, 0.03)]
    for i in range(len(pts) - 1):
        (z0, y0), (z1, y1) = pts[i], pts[i + 1]
        w0, w1 = hw * (1.0 if i < 2 else 0.98), hw * (1.0 if i < 1 else 0.98 if i < 2 else 0.80)
        q = quadpart([(-w0, y0, z0), (w0, y0, z0), (w1, y1, z1), (-w1, y1, z1)], (0, 1, 0.1))
        q["ao"][:] = 1.0
        tg.append(paint(q, "tongue", fam="gloss"))
    tip = disc((0, 0.03, 8.72), hw * 0.80, Q(10, 8, 6), (0, 1, 0))
    tip["v"][:, 2] = np.maximum(tip["v"][:, 2], 8.74)
    tg.append(paint(tip, "tongue", fam="gloss"))
    if lod == 0:
        ln = quadpart([(-0.035, DECK_Y + 0.045, 3.6), (0.035, DECK_Y + 0.045, 3.6), (0.035, DECK_Y + 0.045, 5.5), (-0.035, DECK_Y + 0.045, 5.5)], (0, 1, 0))
        tg.append(paint(ln, mixrole("tongue", "mouth", 0.5)))
    parts += tg
    # paws beside the deck
    for sx in (-1, 1):
        pw = ball((sx * 4.15, 0.36, 3.95), (0.86, 0.52, 1.05), Q(9, 7, 5), Q(5, 4, 3))
        parts.append(paint(pw, slot="trim", slot2="fluff", mix=0.3, fam="wool"))
        if lod == 0:
            for dx in (-0.28, 0.28):
                parts.append(paint(span((sx * 4.15 + dx, 0.74, 4.55), (sx * 4.15 + dx, 0.30, 4.98), 0.05, 0.05, 0.0), slot="main", slot2="legs", mix=0.6))
    # snow on the crown, the ears' shoulders and the snout
    if lod < 2:
        parts.append(snow_on(hf, 5.55, lambda xx, zz: 0.22 * np.sin(xx * 1.3 + 0.6) + 0.18 * np.sin(xx * 2.9) + 0.9 * (np.abs(xx) > 4.3) + 9.0 * (zz > 2.3),
                             Q(520, 200), lo, hi, thick=0.20, seed=5, vox=Q(0.10, 0.14)))
        parts.append(mound((0.1, SN_Y + 0.98, 4.0), (1.55, 0.30, 1.1), Q(9, 7), Q(3, 2), 6, 0.04))
    else:
        parts.append(paint(sbox((0, 6.3, 0), (2.6, 0.16, 1.5), "y-"), "snow_lit", fam="snow"))
    # the tail: stands up behind the roof and wags
    T0 = np.array(TAIL, float)
    n = Q(11, 8, 5)
    u = np.linspace(0, len(T0) - 1, n)
    path = np.stack([np.interp(u, np.arange(len(T0)), T0[:, k]) for k in range(3)], 1)
    path = np.vstack([path[:1], (path[:-2] + 2 * path[1:-1] + path[2:]) / 4, path[-1:]])
    rs = list(0.52 - 0.30 * (np.arange(n) / (n - 1)) ** 1.5)
    tl = tube(path, rs, Q(7, 6, 4))
    tip = np.linalg.norm(tl["v"] - A(*TAIL[-1]), axis=1) < 1.25
    paint(tl, slot="main", slot2="fluff", mix=0.08, fam="wool")
    paint(tl, slot="trim", slot2="fluff", mix=0.3, fam="wool", where=tip)
    parts.append(mover(tl, 1))
    return finish(parts, ao_dist=1.2, lean_amount=0.0, seed=43, strength=0.55)


def motion():
    return {"move1": dict(kind="sway", pivot=list(TAIL[0]), axis=[0, 0, 1], deg=13, period=0.9, phase=0.0)}


def sockets():
    return theme_sockets(6.45, lambda x: 4.75 - 0.03 * x * x, lambda x: 2.6 - 0.012 * x * x, windows=[(-EYE_X, EYE_Y, 2.5), (EYE_X, EYE_Y, 2.5)],
                         chimney=None, land=(0.0, 6.5, -0.4))
