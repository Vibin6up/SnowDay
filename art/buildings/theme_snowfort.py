"""The snow fort: the whole house is the fort every child wants to build. A great dome of packed snow blocks, laid
in courses like an igloo, with a round lookout on top where a snowman keeps watch (he bobs up to look over the
battlements) and a flag flies; two squat round bastions guard the door, which stands in an arch of ice blocks, and
snowballs are piled ready on the deck. It is all snow (family snow), so it reads as built from the lot's own snow and
not as a stone castle. Snow is slot fluff tinted with slot main, the ice arch slot trim, flag and hat slot accent."""
import math
import numpy as np
import clay
from clay import *
from _house import *
from _theme import *

ASSET = dict(id="theme_snowfort", cls="building", version=2, title="Snow fort",
             theme=dict(palette=dict(main="#BFD9F2", trim="#9FD4EE", legs="#6FA8DC", accent="#E4574F", fluff="#FFFFFF"), recolour=["main", "trim", "accent"]))
DA, DB, DC = 5.0, 6.3, 2.5                  # the dome: half width, height, half depth (its front stands at the door's wall)
CH = 0.78                                   # one course of blocks
LOOK = (0.0, -0.1, 1.55, 6.75)              # the lookout on top: x, z, radius, top
FLAG = (0.0, 9.35, -0.1)
SENTRY = (0.0, 5.55, 0.25)
BAST = (4.25, 2.35, 1.15, 3.05)             # the bastions: x, z, radius, top


def dome_f(y):
    return math.sqrt(max(1.0 - (y / DB) ** 2, 0.0))


def dome_z(x, y):
    f = dome_f(y)
    return DC * f * math.sqrt(max(1.0 - (x / (DA * f)) ** 2, 0.0))


def snow_block(c, h, tint=0.0, drop="y-"):
    return paint(box(c, h, 0.09, drop), slot="fluff", slot2="main", mix=tint, fam="snow")


def turret(x, z, r, top, crenels, y0=0.0):
    lod = clay.LOD
    seg = Q(10, 7, 5)
    prof = [(r * 1.10, y0), (r, y0 + 0.5), (r * 0.95, top - 0.5), (r * 1.12, top - 0.28), (r * 1.12, top), (r * 0.8, top + 0.02), (r * 0.8, top - 0.2)] if lod == 0 else \
           [(r * 1.08, y0), (r * 0.95, top - 0.5), (r * 1.12, top - 0.2), (r * 1.10, top), (0.0, top - 0.02)]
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
    # the dome, laid in courses: each course steps in a little, and every other one is a shade bluer
    n = int(DB / CH)
    prof = []
    if lod < 2:
        for i in range(n):
            y0, y1 = i * CH, (i + 1) * CH
            prof += [(DA * dome_f(y0) + 0.07, y0 + 0.02), (DA * dome_f(y1) + 0.07, y1 - 0.03)]
        prof += [(DA * dome_f(n * CH), n * CH), (0.0, DB - 0.05)]
    else:
        prof = [(DA + 0.05, 0.0), (DA * dome_f(2.4), 2.4), (DA * dome_f(4.4), 4.4), (DA * dome_f(5.6), 5.6), (0.0, DB - 0.05)]
    dm = lathe(prof, Q(22, 14, 10), (0, 0, 0), (1, DC / DA))
    yv = dm["v"][:, 1].copy()
    wobble(dm, 0.04, 0.9, 11)
    band = np.floor((yv - 0.04) / CH).astype(int) % 2
    paint(dm, slot="fluff", slot2="main", mix=0.10 + 0.36 * band + 0.05 * noise(dm["v"], 1.2, 4), fam="snow")
    parts.append(shade(dm, 0.80, 1.0))
    if lod == 0:                                                 # upright joints between the blocks, on the front half
        for i in range(n - 2):
            y0, y1 = i * CH + 0.08, (i + 1) * CH - 0.08
            f0, f1 = dome_f(y0), dome_f(y1)
            m = 9 - i
            for k in range(m):
                a = -1.25 + 2.5 * (k + (0.5 if i % 2 else 0.0)) / m
                if abs(math.sin(a) * DA * f0) < 1.75 and y0 < 3.6:
                    continue
                P0 = [((DA * f + 0.075) * math.sin(a + d), y, (DC * f + 0.075) * math.cos(a + d)) for (f, y) in ((f0, y0), (f1, y1)) for d in (-0.008, 0.008)]
                q = quadpart([P0[0], P0[1], P0[3], P0[2]], (math.sin(a), 0.3, math.cos(a)))
                q["ao"] *= 0.6
                parts.append(paint(q, slot="fluff", slot2="main", mix=0.6, fam="snow"))
    # the lookout on top, with battlements, and the two bastions by the door
    parts += turret(LOOK[0], LOOK[1], LOOK[2], LOOK[3], Q(8, 6), y0=4.6)
    for sx in (-1, 1):
        parts += turret(sx * BAST[0], BAST[1], BAST[2], BAST[3], Q(6, 5))
        w = sbox((0, 1.9, BAST[2] + 0.03), (0.15, 0.42, 0.05), "z-")
        w["ao"][:] = 1.0
        parts.append(turn(paint(w, "flame", fam="glow"), sx * 0.25, (sx * BAST[0], 0, BAST[1])))
    # round lit windows in the dome, framed in ice
    for sx in (-1, 1):
        wx, wy = sx * 2.75, 2.45
        wz = dome_z(wx, wy)
        nrm = (wx / DA ** 2, wy / DB ** 2, wz / DC ** 2)
        parts += round_window((wx, wy, wz + 0.02), 0.62, n=nrm, seg=Q(12, 8, 6), slot="trim", frame=0.15)
    w = sbox((0, 5.9, LOOK[2] * 0.98 + 0.03), (0.17, 0.36, 0.05), "z-")
    w["ao"][:] = 1.0
    parts.append(turn(paint(w, "flame", fam="glow"), 0.0, (LOOK[0], 0, LOOK[1])))
    # the arch of ice blocks round the door, and a wall of packed snow behind the door
    bk = quadpart([(-1.1, 0.0, HZ), (1.1, 0.0, HZ), (1.1, 3.5, HZ), (-1.1, 3.5, HZ)], (0, 0, 1))
    bk["ao"] *= 0.8
    parts.append(paint(bk, slot="fluff", slot2="main", mix=0.35, fam="snow"))
    nb = Q(7, 5, 3)
    for k in range(nb):
        a = math.pi * (k + 0.5) / nb
        cx, cy = math.cos(a) * 1.30, DECK_Y + 2.45 + math.sin(a) * 0.98
        b = box((0, 0, 0), (0.32, 0.25, 0.42), 0.07, "z-")
        b = xf(b, (cx, cy, HZ + 0.22), rot=(0, 0, a - math.pi / 2))
        parts.append(paint(b, slot="trim", slot2="fluff", mix=0.25 * (k % 2), fam="ice"))
    for sx in (-1, 1):
        parts.append(paint(box((sx * 1.30, DECK_Y + 1.2, HZ + 0.22), (0.28, 1.2, 0.42), 0.07, "z- y-"), slot="trim", fam="ice"))
    # snowball piles on the deck's front corners
    for sx in (-1, 1):
        cx, cz = sx * 2.72, 5.12
        balls = [(0.24, 0, 0.2), (-0.24, 0, 0.2), (0.0, 0, -0.22), (0.0, 0.36, 0.06)] if lod < 2 else [(0, 0.1, 0)]
        for (dx, dy, dz) in balls:
            parts.append(paint(ball((cx + dx, DECK_Y + 0.24 + dy, cz + dz), 0.26 if lod < 2 else 0.45, Q(7, 5, 4), Q(5, 3, 2)), "snow_lit", fam="snow"))
    # the snowman on watch in the lookout (he bobs up to look over the battlements)
    sx, sy, sz = SENTRY
    sm = [paint(ball((sx, sy + 0.55, sz), 0.72, Q(9, 7, 5), Q(6, 4, 3)), "snow_lit", fam="snow"),
          paint(ball((sx, sy + 1.52, sz), 0.56, Q(9, 7, 5), Q(6, 4, 3)), "snow_lit", fam="snow")]
    sm.append(paint(spike((sx, sy + 1.52, sz + 0.5), (sx + 0.04, sy + 1.47, sz + 1.15), 0.11, 5), "carrot"))
    hat = lathe([(0.60, 0.0), (0.60, 0.07), (0.40, 0.08), (0.37, 0.62), (0.0, 0.65)], Q(8, 6, 5), (sx, sy + 1.93, sz))
    sm.append(paint(hat, slot="accent", fam="wool"))
    if lod < 2:
        for ex in (-0.2, 0.2):
            sm.append(paint(ball((sx + ex, sy + 1.70, sz + 0.48), 0.075, 5, 3), "coal"))
        sm.append(paint(ball((sx, sy + 1.08, sz + 0.05), (0.60, 0.16, 0.60), Q(8, 6), 3), slot="accent", fam="wool"))          # his scarf
    parts.append(mover(join(flat(sm)), 2))
    # the flag on the lookout: it flies
    parts.append(paint(cyl((FLAG[0] + 0.0, LOOK[3] - 0.9, FLAG[2] - 1.0), 0.07, FLAG[1] - LOOK[3] + 1.45, Q(6, 4, 3)), "bark", fam="wood"))
    fl = pennant((FLAG[0], FLAG[1], FLAG[2] - 1.0), 2.3, 1.25, "accent")
    parts.append(mover(fl, 1))
    # drifts at the foot, icicles under the arch
    if lod < 2:
        parts += drifts(2, 60)
        parts.append(mound((-3.2, -0.02, 2.2), (1.6, 0.5, 0.9), Q(8, 5), 2, 61, 0.05))
        parts += icicles([(x, DECK_Y + 3.22, HZ + 0.5) for x in (-0.5, 0.1, 0.55)], 4, 0.18, 0.4, 0.055)
    return finish(parts, ao_dist=1.2, lean_amount=0.0, seed=47, strength=0.55)


def motion():
    return {"move1": dict(kind="sway", pivot=[FLAG[0], FLAG[1], FLAG[2] - 1.0], axis=[0, 1, 0], deg=15, period=2.7, phase=0.0),
            "move2": dict(kind="bob", pivot=[SENTRY[0], SENTRY[1] + 1.0, SENTRY[2]], axis=[0, 1, 0], amount=0.30, period=3.3, phase=0.3)}


def sockets():
    ly = 3.2
    return theme_sockets(LOOK[3], ly, lambda x: dome_z(x, ly) + 0.14, windows=[(-2.75, 2.45, dome_z(2.75, 2.45)), (2.75, 2.45, dome_z(2.75, 2.45)), (0.0, 5.9, LOOK[1] + LOOK[2])],
                         chimney=None, land=(-2.6, DB * dome_f(0) * 0 + 5.05, 0.0), lights_half=3.9)
