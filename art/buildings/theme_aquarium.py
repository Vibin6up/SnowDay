"""The aquarium house: the whole house is a fishbowl. A great round bowl of lit water stands on a low ring, wider than
it is deep, with sand at the bottom, weed, bubbles and a thick glass lip with snow on it. The way in is the little pink
castle that stands in every fishbowl. Fish swim round inside the glass, and three goldfish leap out of the top one
after another and dive back in. Nothing is see-through: the water is a lit colour (family glow) that runs from deep
at the bottom to pale at the top, so the bowl glows at night like a lamp. Water is slot main (pale water slot fluff),
the castle slot legs, ring and lip slot trim, the door slot accent."""
import math
import numpy as np
import clay
from clay import *
from _house import *
from _theme import *

ASSET = dict(id="theme_aquarium", cls="building", version=2, title="Aquarium house",
             theme=dict(palette=dict(main="#2A7FD4", trim="#FFF0D8", legs="#F27BA6", accent="#8E5BD0", fluff="#BFE9F2"), recolour=["main", "trim", "legs", "accent"]))
R, SZ, BZ = 5.25, 0.535, -0.30                                    # the bowl: its radius side to side, how much flatter it is front to back, and where its middle stands (its front just behind the door)
PROF = [(0.56, 0.0), (0.68, 0.40), (0.81, 0.86), (0.85, 1.02), (0.97, 2.2), (1.0, 3.5), (0.95, 4.8), (0.82, 5.85), (0.72, 6.35), (0.67, 6.75), (0.76, 7.2), (0.72, 7.32), (0.63, 7.12)]
WATER_Y, RIM_Y = 5.85, 7.2
LEAP = (0.0, 6.55, BZ)                                            # the leaping goldfish turn about this point (axis Z), 2.15 out
SWIM_Y = 4.5


def bowl_r(y):
    pr = np.array(PROF[:10])
    return float(np.interp(y, pr[:, 1], pr[:, 0])) * R


def build(lod):
    parts = lot()
    seg = Q(22, 14, 10)
    prof = PROF if lod == 0 else [PROF[i] for i in ((0, 2, 3, 4, 5, 6, 7, 9, 10, 12) if lod == 1 else (0, 3, 5, 7, 9, 10))]
    bw = lathe([(r * R, y) for r, y in prof], seg, (0, 0, BZ), (1, SZ))
    v = bw["v"]
    y = v[:, 1]
    # water: deep at the bottom, pale toward the top, with slow lighter bands as light through water
    band = 0.10 * np.sin(v[:, 0] * 1.7 + y * 0.9) + 0.08 * np.sin(v[:, 0] * 3.1 - y * 1.3)
    k = np.clip((y - 0.9) / (WATER_Y - 0.9), 0, 1) ** 1.3 * 0.62 + band * (y > 1.2) * (y < WATER_Y - 0.3)
    paint(bw, slot="main", slot2="fluff", mix=np.clip(k, 0, 1), fam="glow")
    paint(bw, mixrole("cream", "gold", 0.25), fam="clay", where=y < 0.95)                    # the sand
    paint(bw, slot="trim", slot2="fluff", mix=0.7, fam="ice", where=y > WATER_Y + 0.2)        # glass above the water, and the lip
    bw["ao"][:] = np.where(y < 0.95, 0.9, 1.0)
    parts.append(bw)
    top = disc((0, 7.08, 0), 0.64 * R, seg, (0, 1, 0))             # the water seen from above, inside the lip
    top["v"][:, 2] = top["v"][:, 2] * SZ + BZ
    parts.append(paint(top, slot="main", slot2="fluff", mix=0.55, fam="glow"))
    parts.append(paint(lathe([(0.62 * R, 0.0), (0.64 * R, 0.30), (0.56 * R, 0.42)], seg, (0, 0, BZ), (1, SZ)), slot="trim"))     # the ring it stands on

    def on(x, yy, out=0.05):
        """A point on the front of the glass at side-to-side place x and height yy."""
        rr = bowl_r(yy)
        return (x, yy, BZ + SZ * math.sqrt(max(rr * rr - x * x, 0.01)) + out)
    # weed, pebbles and bubbles on the glass
    if lod < 2:
        for i, (x0, h, c) in enumerate(((-3.9, 2.6, "leaf"), (-3.3, 1.9, "pine_light"), (3.5, 2.9, "leaf"), (4.1, 1.8, "pine_light"), (2.9, 1.6, "leaf")) if lod == 0 else ((-3.7, 2.6, "leaf"), (3.6, 2.9, "leaf"))):
            n = Q(4, 2)
            for j in range(n):
                ya, yb = 0.9 + h * j / n, 0.9 + h * (j + 1) / n
                wa, wb = 0.26 * (1 - j / n) + 0.05, 0.26 * (1 - (j + 1) / n) + 0.05
                xa, xb = x0 + 0.22 * math.sin(j * 1.9 + i), x0 + 0.22 * math.sin((j + 1) * 1.9 + i)
                q = quadpart([on(xa - wa, ya), on(xa + wa, ya), on(xb + wb, yb), on(xb - wb, yb)], (0, 0, 1))
                q["ao"][:] = 1.0
                parts.append(paint(q, c, fam="gloss"))
    if lod == 0:
        for i, (x0, yy, r) in enumerate(((-2.2, 4.3, 0.13), (-2.05, 4.75, 0.09), (-2.3, 5.1, 0.16), (2.6, 3.2, 0.10), (2.45, 3.6, 0.14), (4.3, 3.9, 0.10))):
            parts.append(paint(disc(on(x0, yy, 0.07), r, 6, (0, 0, 1)), "snow_lit", fam="glow"))
        for i, (x0, r) in enumerate(((-4.4, 0.24), (-2.6, 0.20), (2.2, 0.22), (3.2, 0.17), (4.6, 0.2))):
            parts.append(paint(ball(on(x0, 0.62 + r * 0.3, 0.02), (r, r * 0.7, r * 0.6), 5, 3), mixrole("stone", "snow_shade", 0.3 + 0.1 * i)))
    if lod < 2:                                                  # two fish that rest by the glass, and a long glint on it
        for (x0, yy, col, hd, L) in ((-3.75, 3.55, "rose", 0.0, 1.15), (3.55, 4.25, "gold", math.pi, 1.0)):
            parts.append(fish(on(x0, yy, 0.20), L, col, heading=hd))
        gl = [on(-4.35 + 0.95 * t ** 1.6, 3.5 + 2.0 * t, 0.06) for t in np.linspace(0, 1, Q(5, 3))]
        for i in range(len(gl) - 1):
            a, b = A(*gl[i]), A(*gl[i + 1])
            w0, w1 = 0.10 + 0.10 * math.sin(math.pi * i / (len(gl) - 1)), 0.10 + 0.10 * math.sin(math.pi * (i + 1) / (len(gl) - 1))
            q = quadpart([a - A(w0, 0, 0), a + A(w0, 0, 0), b + A(w1, 0, 0), b - A(w1, 0, 0)], (0, 0, 1))
            q["ao"][:] = 1.0
            parts.append(paint(q, "snow_lit", fam="glow"))
    # the castle in the bowl: the way in. An arch of pink blocks round the door, two little towers with pointed caps.
    cz = 2.86
    parts.append(paint(box((0, 3.44, cz - 0.36), (1.62, 0.46, 0.42), 0.07, "z-"), slot="legs", slot2="fluff", mix=0.12))
    for sx in (-1, 1):
        parts.append(paint(box((sx * 1.18, 1.62, cz - 0.36), (0.38, 1.32, 0.42), 0.06, "y- y+ z-"), slot="legs", slot2="fluff", mix=0.12))
        tw = cyl((sx * 1.72, 0.30, cz - 0.20), 0.52, 3.55, Q(8, 6, 5), 0.46)
        parts.append(paint(tw, slot="legs", slot2="fluff", mix=0.05))
        cp = lathe([(0.66, 3.80), (0.0, 4.85)], Q(8, 6, 5), (sx * 1.72, 0, cz - 0.20))
        parts.append(paint(cp, slot="accent", slot2="fluff", mix=0.1))
        if lod < 2:
            parts.append(mound((sx * 1.72, 4.32, cz - 0.20), (0.34, 0.45, 0.34), 6, 2, 8 + sx, 0.02))
            w = bbox((sx * 1.72, 3.2, cz + 0.30), (0.13, 0.30, 0.04), 0.0, "z-")
            w["ao"][:] = 1.0
            parts.append(paint(w, "flame", fam="glow"))
    if lod < 2:
        for i, x0 in enumerate((-1.25, -0.42, 0.42, 1.25)):          # battlements over the gate, snow on them
            parts.append(paint(sbox((x0, 4.06, cz - 0.30), (0.26, 0.19, 0.30), "y-"), slot="legs", slot2="fluff", mix=0.12))
            if lod == 0:
                parts.append(mound((x0, 4.23, cz - 0.30), (0.26, 0.11, 0.28), 5, 1, i, 0.015))
    # snow on the lip, and against the foot
    if lod < 2:
        sn = lathe([(0.705 * R, RIM_Y - 0.02), (0.79 * R, RIM_Y + 0.10), (0.74 * R, RIM_Y + 0.34), (0.66 * R, RIM_Y + 0.26), (0.64 * R, RIM_Y + 0.05)], Q(18, 10), (0, 0, BZ), (1, SZ))
        wobble(sn, 0.07, 0.9, 7)
        sn["t"] = sn["t"][~(((np.abs(sn["v"][sn["t"]][:, :, 0]) < 1.0).all(1)) & ((sn["v"][sn["t"]][:, :, 2] > 0).all(1)))]     # a gap in front: melted where the fish splash
        parts.append(shade(paint(compact(sn), "snow_lit", fam="snow"), 0.9, 1.0))
    else:
        parts.append(paint(lathe([(0.78 * R, RIM_Y + 0.05), (0.66 * R, RIM_Y + 0.30)], 8, (0, 0, BZ), (1, SZ)), "snow_lit", fam="snow"))
    parts += drifts(2)
    # fish that swim round inside the glass: one moving piece that turns about the middle of the bowl
    swim = []
    for i, (a, yy, col, L) in enumerate(((0.0, 5.05, "carrot", 1.25), (1.5, 5.35, "rose", 0.95), (3.1, 4.95, "gold", 1.10), (4.7, 5.30, "carrot", 0.9))[:Q(4, 4, 3)]):
        rr = SZ * bowl_r(yy) + 0.16
        swim.append(fish((rr * math.sin(a), yy, BZ + rr * math.cos(a)), L, col, heading=a + math.pi))
    parts.append(mover(join(swim), 1))
    # three goldfish that leap out of the top one after another (they turn about a level axis; the bowl hides the dive)
    leap = []
    for i in range(3):
        a = i * 2 * math.pi / 3
        f = fish((0, 0, 0), 2.3, "carrot", seg=Q(8, 6, 4))
        f = xf(f, rot=(0, 0, a - math.pi / 2))
        leap.append(xf(f, (LEAP[0] + 2.35 * math.cos(a), LEAP[1] + 2.35 * math.sin(a), LEAP[2])))
    parts.append(mover(join(leap), 2))
    # bubbles from the air stone, rising over the back of the lip
    bub = [paint(ball((-2.7 + 0.25 * math.sin(i * 2.1), RIM_Y + 0.55 + 0.62 * i, BZ - 0.5), 0.16 + 0.07 * i, Q(6, 5, 4), Q(4, 3, 2)), "ice", fam="ice") for i in range(Q(4, 3, 2))]
    parts.append(mover(join(bub), 3))
    return finish(parts, ao_dist=1.0, lean_amount=0.0, seed=47, strength=0.35)


def motion():
    return {"move1": dict(kind="spin", pivot=[0.0, SWIM_Y, BZ], axis=[0, -1, 0], period=11.0, phase=0.0),
            "move2": dict(kind="spin", pivot=list(LEAP), axis=[0, 0, -1], period=6.0, phase=0.0),
            "move3": dict(kind="bob", pivot=[-2.7, RIM_Y + 1.2, BZ - 0.5], axis=[0, 1, 0], amount=0.22, period=2.1, phase=0.0)}


def sockets():
    return theme_sockets(RIM_Y + 0.3, lambda x: 5.6, lambda x: BZ + SZ * math.sqrt(max(bowl_r(5.6) ** 2 - x * x, 0.01)) + 0.1, windows=[(-3.0, 2.3, 2.3), (3.0, 2.3, 2.3)],
                         chimney=None, land=(2.4, RIM_Y + 0.35, -0.4), lights_half=4.2)
