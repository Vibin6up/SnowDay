"""The classic things at the door that every home starts with, each its own small file so the game can leave one out
when the child has chosen another (today's game has a wreath, a lantern, a mat and a mailbox on every home):
wreath   a pine wreath with a red bow and berries, on the door
lantern  a lit lantern on an iron arm beside the door
mat      a striped mat on the deck
mailbox  a mailbox on its post by the gate (slot accent, as the door), its flag up, snow on top
They are merged into the home's one draw call."""
import math
import numpy as np
import clay
from clay import *
from _house import *
import home_porch

ASSET = dict(id="home_dress", cls="house_part", version=1, title="The classic door things", variants=["wreath", "lantern", "mat", "mailbox"])


def wreath(lod):
    x, y, z = SPOT["wreath"]
    R, r = 0.46, 0.15
    seg, sides = Q(9, 7, 5), Q(4, 3, 3)
    prof = [(R + r * math.cos(a), r * math.sin(a)) for a in np.linspace(0, 2 * math.pi, sides + 1)]
    w = lathe(prof, seg)
    w = xf(w, (x, y, z - 0.06), rot=(math.pi / 2, 0, 0))
    if lod == 0:
        wobble(w, 0.03, 0.12, 4)
    k = noise(w["v"], 0.16, 2)[:, None]
    parts = [paint(w, lambda v: lerp(A(*P.ROLE_RGB["pine"]), A(*P.ROLE_RGB["pine_light"]), k), fam="wool")]
    if lod < 2:
        for sx in (-1, 1):                                       # the bow: two loops and two tails
            parts.append(paint(ball((x + sx * 0.17, y - R + 0.02, z + 0.10), (0.17, 0.11, 0.07), Q(6, 5), Q(3, 2)), "berry", fam="wool"))
            parts.append(paint(span((x + sx * 0.04, y - R - 0.02, z + 0.10), (x + sx * 0.20, y - R - 0.36, z + 0.10), 0.10, 0.03, 0.0), "berry", fam="wool"))
    if lod == 0:
        for a in (0.6, 2.5, 3.7, 5.5):
            parts.append(paint(ball((x + math.cos(a) * R, y + math.sin(a) * R, z + 0.10), 0.065, 4, 2), "berry", fam="gloss"))
    return parts


def lantern(lod):
    x, y, z = SPOT["lanternR"]
    parts = home_porch.lamp((x, y - 0.1, z + 0.05), 1.15)
    if lod < 2:
        parts.append(paint(span((x, y + 0.36, HZ), (x, y + 0.36, z + 0.05), 0.05, 0.05, 0.0, "z-"), "iron", fam="metal"))
        parts.append(paint(span((x, y - 0.05, HZ), (x, y + 0.34, HZ + 0.22), 0.04, 0.04, 0.0, "z-"), "iron", fam="metal"))
    return parts


def mat(lod):
    x, y, z = SPOT["mat"]
    parts, n = [], Q(5, 3, 1)
    for i in range(n):
        za, zb = z - 0.42 + 0.84 * i / n, z - 0.42 + 0.84 * (i + 1) / n
        q = quadpart([(x - 0.78, y + 0.012, za), (x + 0.78, y + 0.012, za), (x + 0.78, y + 0.012, zb), (x - 0.78, y + 0.012, zb)], (0, 1, 0))
        parts.append(paint(q, slot="accent", slot2="fluff", mix=0.15 if i % 2 == 0 else 0.75, fam="wool"))
    return parts


def mailbox(lod):
    x, _, z = SPOT["mailbox"]
    parts = [paint(box((x, 0.60, z), (0.09, 0.60, 0.09), 0.03, "y-"), "timber", fam="wood")]
    seg = Q(8, 5, 4)
    prof = [(0.0, -0.46), (0.36, -0.46), (0.36, 0.46), (0.0, 0.46)]
    bx = lathe(prof, seg)                                        # a drum on its side, flattened below: the round-topped box
    bx = xf(bx, rot=(math.pi / 2, 0, 0))
    bx["v"][:, 1] = np.maximum(bx["v"][:, 1], -0.16)
    parts.append(paint(xf(bx, (x, 1.38, z)), slot="accent", slot2="fluff", mix=0.08, fam="clay"))
    if lod < 2:
        parts.append(paint(sbox((x + 0.39, 1.56, z + 0.05), (0.025, 0.24, 0.035)), "berry"))
        parts.append(paint(sbox((x + 0.39, 1.74, z - 0.07), (0.025, 0.09, 0.14)), "berry"))
    if lod == 0:
        parts.append(mound((x, 1.70, z), (0.36, 0.17, 0.50), 8, 3, 12, 0.02))
        parts.append(paint(disc((x, 1.40, z + 0.465), 0.08, 5), "brass", fam="metal"))
    elif lod == 1:
        parts.append(paint(sbox((x, 1.80, z), (0.30, 0.08, 0.42), "y-"), "snow_lit", fam="snow"))
    return parts


def build(lod, variant):
    parts = dict(wreath=wreath, lantern=lantern, mat=mat, mailbox=mailbox)[variant](lod)
    return finish(parts, ao=variant != "mat", ao_dist=0.5, lean_amount=0.0, ground=0.0 if variant == "mailbox" else None, strength=0.45)


def sockets(variant):
    if variant == "lantern":
        x, y, z = SPOT["lanternR"]
        return {"lamp_20": (x, round(y - 0.1, 3), round(z + 0.05, 3))}
    return {}
