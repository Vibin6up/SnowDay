"""The cat house: the whole house is a cat's head. Two tall ears, big lit eyes with upright pupils, a pink nose over
the door, whiskers past the walls, two white paws on the deck, and a striped tail that rises from the roof like a
chimney and sways. Fur is slot main, the stripes slot legs, muzzle, paws and tail tip slot trim, the door slot accent."""
import math
import numpy as np
import clay
from clay import *
from _house import *
from _theme import *

ASSET = dict(id="theme_cat", cls="building", version=1, title="Cat house",
             theme=dict(palette=dict(main="#E8923C", trim="#FFF0D8", legs="#8E4A1C", accent="#3FA7A0", fluff="#FFF3E4"), recolour=["main", "trim", "legs", "accent"]))
TAIL = [(3.5, 5.0, -1.0), (3.75, 6.2, -1.0), (3.6, 7.4, -1.0), (3.9, 8.4, -1.0), (4.7, 8.9, -1.0), (5.35, 8.45, -1.0), (5.2, 7.75, -1.0)]
EAR_X, EAR_TOP = 3.15, 8.1


def head_field():
    body = I(0.7, clay.box((0, 2.55, 0), (5.0, 2.95, 2.5), 1.25), ell((0, 2.3, 0), (6.4, 4.6, 3.7)))
    ears = [cone((sx * EAR_X, 4.7, 0.0), 3.4, 1.75, 0.10, 0.10) for sx in (-1, 1)]
    cheeks = [ell((sx * 4.3, 1.9, 0.6), (1.25, 1.2, 1.9)) for sx in (-1, 1)]
    f = U(0.55, body, *ears)
    f = U(0.5, f, *cheeks)
    return cut(0.05, f, plane((0, 1, 0), 0.0))


def build(lod):
    parts = lot()
    f = handmade(head_field(), 0.045, 1.4, 7)
    lo, hi = (-6.3, -0.1, -3.3), (6.3, 8.6, 3.3)
    hd = floor_cut(mesh(f, lo, hi, Q(1500, 560, 150), vox=Q(0.11, 0.14, 0.22)))
    v = hd["v"]
    # paint: fur with stripes over the crown and the sides, a pale muzzle round the door, pink inside the ears
    stripe = np.zeros(len(v))
    for sx in (-1, 1):
        for k, (x0, w) in enumerate(((1.15, 0.30), (2.15, 0.26), (4.55, 0.30), (5.25, 0.24))):
            band = np.exp(-((np.abs(v[:, 0]) - x0 - 0.10 * np.sin(v[:, 1] * 2.2 + k)) / w) ** 2)
            hi_only = sstep(4.35, 4.9, v[:, 1]) if k < 2 else sstep(1.2, 1.7, v[:, 1]) * (1 - sstep(4.0, 4.6, v[:, 1])) * (v[:, 2] < 2.2)
            stripe = np.maximum(stripe, band * hi_only)
    front = v[:, 2] > 1.7                                        # tabby marks on the face: three on the brow, three on each cheek
    for x0, y0, y1, w in ((0.0, 4.25, 5.3, 0.17), (-0.72, 4.4, 5.25, 0.15), (0.72, 4.4, 5.25, 0.15)):
        stripe = np.maximum(stripe, np.exp(-((v[:, 0] - x0) / w) ** 2) * sstep(y0, y0 + 0.25, v[:, 1]) * front)
    for k, y0 in enumerate((3.25, 2.75, 2.25)):
        m = np.exp(-((v[:, 1] - y0 - 0.12 * (np.abs(v[:, 0]) - 4.2)) / 0.13) ** 2) * sstep(4.15 + 0.15 * k, 4.5 + 0.15 * k, np.abs(v[:, 0])) * (v[:, 2] > 0.6)
        stripe = np.maximum(stripe, m)
    paint(hd, slot="main", slot2="legs", mix=np.clip(stripe * 0.95, 0, 1) + 0.05 * noise(v, 1.1, 3), fam="wool")
    muzzle = (np.hypot((v[:, 0]) / 2.6, (v[:, 1] - 1.6) / 2.1) < 1.0) & (v[:, 2] > 1.9)
    paint(hd, slot="trim", slot2="fluff", mix=0.3, fam="wool", where=muzzle)
    for sx in (-1, 1):
        inner = (np.abs(v[:, 0] - sx * EAR_X) / 1.05 + np.abs(v[:, 1] - 6.35) / 1.25 < 1.0) & (v[:, 2] > 0.05) & (v[:, 1] > 5.3)
        paint(hd, "rose", fam="wool", where=inner)
    parts.append(shade(hd, 0.86, 1.0))
    # eyes: big round lit windows with an upright pupil and a glint
    for sx in (-1, 1):
        c = (sx * 2.55, 3.55, 2.47)
        parts += round_window(c, 0.80, seg=Q(14, 10, 7), slot="trim", frame=0.15)
        pu = disc((c[0] + sx * 0.05, c[1], c[2] + 0.09), 0.62, Q(10, 8, 6))
        pu["v"][:, 0] = c[0] + sx * 0.05 + (pu["v"][:, 0] - c[0] - sx * 0.05) * 0.42
        parts.append(paint(pu, "ink", fam="gloss"))
        if lod < 2:
            parts.append(paint(disc((c[0] - 0.12, c[1] + 0.28, c[2] + 0.11), 0.15, 6), "snow_lit", fam="glow"))
            lid = lathe([(0.98, 0.0), (0.98, 0.22), (0.90, 0.26)], Q(14, 10))      # an upper lid: a calm, friendly look
            lid["t"] = lid["t"][(lid["v"][lid["t"]][:, :, 2].mean(1) < -0.55)]
            parts.append(paint(face_to(compact(lid), A(0, 0, 1), (c[0], c[1], c[2] - 0.02)), slot="main", slot2="legs", mix=0.3, fam="wool"))
    # nose and whiskers
    ns = ball((0, 3.28, 2.62), (0.36, 0.25, 0.22), Q(8, 6, 5), Q(5, 4, 3))
    ns["v"][:, 0] *= 1 + 0.5 * np.clip((ns["v"][:, 1] - 3.2) / 0.3, -1, 1) * 0.5
    parts.append(paint(ns, "rose", fam="gloss"))
    if lod < 2:
        for sx in (-1, 1):
            for k, (dy, a) in enumerate(((0.35, 0.16), (0.0, 0.0), (-0.35, -0.16))):
                p0 = (sx * 3.9, 2.25 + dy * 0.6, 2.35)
                p1 = (sx * 6.55, 2.25 + dy * 0.6 + a * 2.4 + 0.25, 2.05)
                parts.append(paint(span(p0, p1, 0.05, 0.05, 0.0, "z-"), "cream", fam="gloss"))
    # paws on the deck's front corners
    for sx in (-1, 1):
        pw = ball((sx * 2.72, DECK_Y + 0.34, 5.18), (0.62, 0.48, 0.74), Q(9, 7, 5), Q(5, 4, 3))
        parts.append(paint(pw, slot="trim", slot2="fluff", mix=0.3, fam="wool"))
        if lod == 0:
            for dx in (-0.2, 0.2):
                parts.append(paint(span((sx * 2.72 + dx, DECK_Y + 0.66, 5.62), (sx * 2.72 + dx, DECK_Y + 0.30, 5.93), 0.045, 0.045, 0.0), slot="main", slot2="legs", mix=0.6))
    # snow on the crown and the ear tips
    if lod < 2:
        hf = head_field()
        parts.append(snow_on(hf, 5.05, lambda x, z: 0.32 * np.sin(x * 1.3 + 0.6) + 0.25 * np.sin(x * 2.9) + 2.5 + 9.0 * (np.abs(x) < 2.0),
                             Q(520, 220), lo, hi, thick=0.20, seed=5, vox=Q(0.10, 0.13)))
        parts.append(mound((0.1, 5.42, -0.1), (1.75, 0.42, 1.7), Q(10, 7), Q(3, 2), 6, 0.05))
    else:
        parts.append(paint(sbox((0, 5.55, 0), (1.6, 0.18, 1.5), "y-"), "snow_lit", fam="snow"))
    # the tail: rises from the roof like a chimney, curls at the top, and sways
    T0 = np.array(TAIL, float)
    n = Q(15, 10, 6)
    u = np.linspace(0, len(T0) - 1, n)
    path = np.stack([np.interp(u, np.arange(len(T0)), T0[:, k]) for k in range(3)], 1)
    path = np.vstack([path[:1], (path[:-2] + 2 * path[1:-1] + path[2:]) / 4, path[-1:]])       # rounded corners
    rs = list(0.60 - 0.16 * (np.arange(n) / (n - 1)) ** 2)
    tl = tube(path, rs, Q(8, 6, 4))
    tv = tl["v"]
    near = np.argmin(np.linalg.norm(tv[:, None, :] - path[None], axis=2), axis=1)
    ring = ((near * 15 // n) // 2) % 2
    tip = np.linalg.norm(tv - A(*TAIL[-1]), axis=1) < 1.05
    paint(tl, slot="main", slot2="legs", mix=ring * 0.95, fam="wool")
    paint(tl, slot="trim", slot2="fluff", mix=0.3, fam="wool", where=tip)
    parts.append(mover(tl, 1))
    if lod < 2:
        parts.append(mover(mound((4.72, 9.42, -1.0), (0.62, 0.24, 0.5), Q(7, 5), 2, 4, 0.02), 1))
    return finish(parts, ao_dist=1.2, lean_amount=0.0, seed=41, strength=0.55)


def motion():
    return {"move1": dict(kind="sway", pivot=[3.5, 5.0, -1.0], axis=[0, 0, 1], deg=7, period=3.1, phase=0.0)}


def sockets():
    return theme_sockets(5.6, lambda x: 4.7 - 0.05 * x * x * 0.5, lambda x: 2.55 - 0.012 * x * x, windows=[(-2.55, 3.55, 2.5), (2.55, 3.55, 2.5)],
                         chimney=(5.2, 7.75, -1.0), land=(0.0, 5.75, -0.4))
