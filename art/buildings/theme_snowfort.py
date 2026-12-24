"""The snow fort: a keep built of big snow blocks, the way children build one, only as large as a house. Battlements
all round, four round corner turrets, a taller round keep behind with a flag that flies, an arch of ice blocks round
the door, piles of snowballs on the deck, and a snowman on watch who bobs up behind the battlements.
Every other course of blocks carries a breath of slot main; ice and frames are slot trim; the flag, the door and the
snowman's hat are slot accent."""
import math
import numpy as np
import clay
from clay import *
from _house import *
from _theme import *

ASSET = dict(id="theme_snowfort", cls="building", version=1, title="Snow fort",
             theme=dict(palette=dict(main="#BFD9F2", trim="#9FD4EE", legs="#6FA8DC", accent="#E4574F", fluff="#FFFFFF"), recolour=["main", "trim", "accent"]))
H = 3.9
KEEP = (0.0, -0.55, 1.95, 6.7)              # x, z, radius, top
FLAG = (0.0, 8.95, -0.55)
SENTRY = (2.75, H + 0.22, 1.6)


def snow_block(c, h, tint=0.0, drop="y-"):
    return paint(box(c, h, 0.09, drop), slot="fluff", slot2="main", mix=tint, fam="snow")


def turret(x, z, r, top, crenels):
    lod = clay.LOD
    seg = Q(10, 7, 5)
    prof = [(r * 1.10, 0.0), (r, 0.5), (r * 0.95, top - 0.5), (r * 1.12, top - 0.28), (r * 1.12, top), (r * 0.8, top + 0.02), (r * 0.8, top - 0.2)] if lod == 0 else \
           [(r * 1.08, 0.0), (r * 0.95, top - 0.5), (r * 1.12, top - 0.2), (r * 1.10, top), (0.0, top - 0.02)]
    t = lathe(prof, seg, (x, 0, z))
    wobble(t, 0.035, 0.7, int(abs(x * 7 + z * 3)))
    yy = np.clip(t["v"][:, 1] / top, 0, 1)
    band = (np.floor(t["v"][:, 1] / 0.65) % 2)
    out = [shade(paint(t, slot="fluff", slot2="main", mix=0.10 + 0.22 * band, fam="snow"), 0.82, 1.0)]
    if lod < 2:
        for k in range(crenels):
            a = (k + 0.5) / crenels * 2 * math.pi
            out.append(turn(snow_block((0, top + 0.20, r * 0.98), (r * 0.33, 0.22, 0.17), 0.12 * (k % 2)), a, (x, 0, z)))
    return out


def build(lod):
    parts = lot()
    # the walls: courses of blocks, every other course a little proud and a little tinted
    n = 6
    ch = H / n
    for i in range(n):
        inset = 0.05 * (i % 2)
        drop = "y-" if i == 0 else "y- y+" if i < n - 1 else "y-"
        if lod == 2 and i > 0:
            break
        hh = ch / 2 if lod < 2 else H / 2
        parts.append(snow_block((0, (i + 0.5) * ch if lod < 2 else H / 2, 0), (HX + 0.10 - inset, hh + 0.01, HZ + 0.10 - inset), 0.10 + 0.25 * (i % 2), drop))
    if lod == 0:                                                 # upright joints between blocks: thin shaded grooves on the front
        for i in range(n):
            for k in range(-4, 5):
                x = k * 1.12 + (0.56 if i % 2 else 0.0)
                if abs(x) < 1.15 and i < 5 or abs(x) > 4.3:
                    continue
                q = quadpart([(x - 0.03, i * ch + 0.07, HZ + 0.108), (x + 0.03, i * ch + 0.07, HZ + 0.108), (x + 0.03, (i + 1) * ch - 0.07, HZ + 0.108), (x - 0.03, (i + 1) * ch - 0.07, HZ + 0.108)], (0, 0, 1))
                q["ao"] *= 0.62
                parts.append(paint(q, slot="fluff", slot2="main", mix=0.5, fam="snow"))
    # battlements along the front and the sides
    if lod < 2:
        for k in range(-3, 4):
            if k != 0:
                parts.append(snow_block((k * 1.12, H + 0.26, HZ - 0.22), (0.34, 0.28, 0.30), 0.14 * (k % 2)))
        for sx in (-1, 1):
            for z in ((-1.2, 0.3) if lod == 0 else (-0.4,)):
                parts.append(snow_block((sx * (HX - 0.22), H + 0.26, z), (0.30, 0.28, 0.34), 0.1))
    else:
        parts.append(snow_block((0, H + 0.2, HZ - 0.25), (3.6, 0.22, 0.28), 0.1))
    # turrets and the keep
    parts += turret(-HX + 0.1, HZ - 0.1, 1.12, 5.1, Q(6, 4)) + turret(HX - 0.1, HZ - 0.1, 1.12, 5.1, Q(6, 4))
    if lod < 2:
        parts += turret(-HX + 0.2, -HZ + 0.2, 0.95, 4.5, Q(5, 0)) + turret(HX - 0.2, -HZ + 0.2, 0.95, 4.5, Q(5, 0))
    parts += turret(KEEP[0], KEEP[1], KEEP[2], KEEP[3], Q(9, 6))
    for sx in (-1, 1):                                           # lit slits in the front turrets and the keep
        w = sbox((0, 3.6, 1.12 + 0.03), (0.16, 0.45, 0.05), "z-")
        parts.append(turn(paint(w, "flame", fam="glow"), sx * 0.35, (sx * (HX - 0.1), 0, HZ - 0.1)))
    for a in (-0.55, 0.55) if lod < 2 else (0.0,):
        w = sbox((0, 5.35, KEEP[2] * 0.97 + 0.03), (0.2, 0.5, 0.05), "z-")
        parts.append(turn(paint(w, "flame", fam="glow"), a, (KEEP[0], 0, KEEP[1])))
    # windows: lit, framed in ice
    for sx in (-1, 1):
        w = join(flat(window(1.25, 1.35, shutters=False, snow=True, seed=4 + sx)))
        parts.append(xf(w, (sx * 3.0, 2.2, HZ + 0.11)))
    # the arch of ice blocks round the door
    nb = Q(7, 5, 3)
    for k in range(nb):
        a = math.pi * (k + 0.5) / nb
        cx, cy = math.cos(a) * 1.28, DECK_Y + 2.45 + math.sin(a) * 0.95
        b = box((0, 0, 0), (0.30, 0.24, 0.22), 0.07, "z-")
        b = xf(b, (cx, cy, HZ + 0.20), rot=(0, 0, a - math.pi / 2))
        parts.append(paint(b, slot="trim", slot2="fluff", mix=0.25 * (k % 2), fam="ice"))
    for sx in (-1, 1):
        parts.append(paint(box((sx * 1.28, DECK_Y + 1.2, HZ + 0.20), (0.26, 1.2, 0.22), 0.07, "z- y-"), slot="trim", fam="ice"))
    # snowball piles on the deck's front corners
    for sx in (-1, 1):
        cx, cz = sx * 2.72, 5.12
        balls = [(0.24, 0, 0.2), (-0.24, 0, 0.2), (0.0, 0, -0.22), (0.0, 0.36, 0.06)] if lod < 2 else [(0, 0.1, 0)]
        for (dx, dy, dz) in balls:
            parts.append(paint(ball((cx + dx, DECK_Y + 0.24 + dy, cz + dz), 0.26 if lod < 2 else 0.45, Q(7, 5, 4), Q(5, 3, 2)), "snow_lit", fam="snow"))
    # the snowman on watch (he bobs up and down behind the battlements)
    sx, sy, sz = SENTRY
    sm = [paint(ball((sx, sy + 0.42, sz), 0.50, Q(9, 7, 5), Q(6, 4, 3)), "snow_lit", fam="snow"),
          paint(ball((sx, sy + 1.08, sz), 0.38, Q(9, 7, 5), Q(6, 4, 3)), "snow_lit", fam="snow")]
    sm.append(paint(spike((sx, sy + 1.08, sz + 0.34), (sx + 0.03, sy + 1.05, sz + 0.78), 0.08, 5), "carrot"))
    hat = lathe([(0.40, 0.0), (0.40, 0.05), (0.27, 0.06), (0.25, 0.42), (0.0, 0.44)], Q(8, 6, 5), (sx, sy + 1.36, sz))
    sm.append(paint(hat, slot="accent", fam="wool"))
    if lod < 2:
        for ex in (-0.14, 0.14):
            sm.append(paint(ball((sx + ex, sy + 1.2, sz + 0.33), 0.05, 5, 3), "coal"))
        sm.append(paint(span((sx + 0.3, sy + 0.75, sz), (sx + 0.95, sy + 1.3, sz + 0.1), 0.05, 0.05, 0.0), "bark", fam="wood"))
    parts.append(mover(join(flat(sm)), 2))
    # the flag on the keep: it flies
    parts.append(paint(cyl((FLAG[0], KEEP[3] - 0.2, FLAG[2]), 0.06, FLAG[1] - KEEP[3] + 0.75, Q(6, 4, 3)), "bark", fam="wood"))
    fl = pennant(FLAG, 1.9, 1.0, "accent")
    parts.append(mover(fl, 1))
    # snow lying on the keep and the turret tops, drifts at the walls, icicles under the battlements
    if lod < 2:
        parts.append(mound((KEEP[0] + 0.2, KEEP[3] - 0.1, KEEP[1]), (1.5, 0.35, 1.5), Q(9, 7), 2, 3, 0.05))
        parts += drifts(4, 60)
        parts += icicles([(x, H * 5 / 6 + 0.02, HZ + 0.12) for x in (-4.0, -3.3, -2.2, 2.0, 2.7, 3.9)], 4, 0.2, 0.5, 0.06)
    return finish(parts, ao_dist=1.2, lean_amount=0.03, seed=47, strength=0.55)


def motion():
    return {"move1": dict(kind="sway", pivot=list(FLAG), axis=[0, 1, 0], deg=15, period=2.7, phase=0.0),
            "move2": dict(kind="bob", pivot=[SENTRY[0], SENTRY[1], SENTRY[2]], axis=[0, 1, 0], amount=0.22, period=3.3, phase=0.3)}


def sockets():
    return theme_sockets(KEEP[3], H + 0.62, HZ - 0.2, windows=[(-3.0, 2.2, HZ), (3.0, 2.2, HZ), (0.0, 5.35, KEEP[1] + KEEP[2])], land=(-2.2, H + 0.05, 0.6), lights_half=4.2)
