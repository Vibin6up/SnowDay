"""The aquarium house: two big fish tanks for front windows with fish that swim round and round, and a goldfish bowl
on the roof with a goldfish circling in it. A shell over the door, a starfish on the wall, coral at the corners and
sand for a footing. Nothing here is see-through: the water is a lit backdrop (deep at the bottom, pale at the top)
and the fish swim in front of it, between a lid and a base, and pass into the wall at the sides; the bowl is a lit
ball of water and its goldfish circles just outside it. Walls are slot main, the roof slot legs, frames, lids and the
bowl's rim slot trim, the door and the shell slot accent."""
import math
import numpy as np
import clay
from clay import *
from _house import *
from _theme import *
import home_roof

ASSET = dict(id="theme_aquarium", cls="building", version=1, title="Aquarium house",
             theme=dict(palette=dict(main="#35A6A8", trim="#FFF1D6", legs="#2C5FAE", accent="#F27F6B", fluff="#FFF3E4"), recolour=["main", "trim", "legs", "accent"]))
H = 4.0
RIDGE_Y = H + ROOF_RISE + ROOF_EAVE
TANK_X, TANK_Y, TANK_W, TANK_H = 3.08, 2.40, 1.22, 1.12         # centre, half width, half height
ORBIT = 0.86
BOWL = (0.0, RIDGE_Y + 0.98, 0.0, 1.28)


def water(p, y0, y1):
    lo_, hi_ = lerp(A(*P.ROLE_RGB["night_blue"]), A(*P.ROLE_RGB["teal"]), 0.62), lerp(A(*P.ROLE_RGB["sky_blue"]), A(*P.ROLE_RGB["snow_lit"]), 0.45)
    t = np.clip((p["v"][:, 1] - y0) / (y1 - y0), 0, 1)[:, None]
    return paint(p, lambda v: lerp(lo_, hi_, t ** 1.3), fam="glow")


def aim(p, d, c):
    """Turn a part built with its nose to +X so the nose points along d (in the ground plane), and move it to c."""
    d = A(d[0], 0.0, d[2]); d = d / np.linalg.norm(d)
    M = np.array([[d[0], 0, -d[2]], [0, 1, 0], [d[2], 0, d[0]]])     # columns: where +X, +Y, +Z go
    p["v"] = p["v"] @ M.T + A(*c)
    p["n"] = p["n"] @ M.T
    return p


def tank(sx, k):
    lod = clay.LOD
    cx, zc = sx * TANK_X, HZ + 0.09
    out = []
    back = quadpart([(cx - TANK_W, TANK_Y - TANK_H, zc), (cx + TANK_W, TANK_Y - TANK_H, zc), (cx + TANK_W, TANK_Y + TANK_H, zc), (cx - TANK_W, TANK_Y + TANK_H, zc)], (0, 0, 1))
    out.append(water(back, TANK_Y - TANK_H, TANK_Y + TANK_H))
    out.append(paint(box((cx, TANK_Y - TANK_H - 0.13, HZ + 0.50), (TANK_W + 0.16, 0.15, 0.52), 0.05, "z-"), slot="trim"))
    out.append(paint(box((cx, TANK_Y + TANK_H + 0.10, HZ + 0.50), (TANK_W + 0.16, 0.12, 0.52), 0.05, "z-"), slot="trim"))
    for ex in (-1, 1):                                           # the sides: frames against the wall, thin posts at the front corners
        out.append(paint(sbox((cx + ex * (TANK_W + 0.08), TANK_Y, HZ + 0.07), (0.09, TANK_H, 0.07), "z- y- y+"), slot="trim"))
        if lod < 2:
            out.append(paint(sbox((cx + ex * (TANK_W + 0.08), TANK_Y, HZ + 0.94), (0.045, TANK_H, 0.045), "y- y+"), slot="trim"))
    if lod < 2:
        out.append(mound((cx, TANK_Y - TANK_H - 0.03, HZ + 0.45), (TANK_W, 0.16, 0.42), Q(8, 6), 2, 20 + k, 0.03))
        out[-1] = paint(out[-1], mixrole("cream", "gold", 0.25))
        for j, (dx, hh, ln) in enumerate(((-0.75, 1.15, 0.2), (-0.5, 0.8, -0.15), (0.7, 1.3, -0.22)) if lod == 0 else ((-0.7, 1.1, 0.2), (0.7, 1.25, -0.2))):
            wd = span((cx + dx, TANK_Y - TANK_H, HZ + 0.2), (cx + dx + ln, TANK_Y - TANK_H + hh, HZ + 0.2), 0.05, 0.24, 0.0, "z-")
            out.append(paint(wd, mixrole("leaf", "pine_light", 0.4 * (j % 2)), fam="gloss"))
        out.append(mound((cx, TANK_Y + TANK_H + 0.2, HZ + 0.5), (TANK_W * 0.8, 0.16, 0.36), Q(8, 6), 2, 30 + k, 0.03))
    # the fish: three on a ring round a point in the wall; they swim across the front and pass into the wall
    fs = []
    piv = (cx, TANK_Y, HZ + 0.05)
    for j, (dy, colr, L) in enumerate(((0.55, "carrot", 0.80), (-0.1, "gold", 0.70), (-0.6, "rose", 0.76), (0.2, "barn_red", 0.66))):
        a = j * math.pi / 2 + 0.6 * k
        pos = (piv[0] + ORBIT * math.cos(a), piv[1] + dy, piv[2] + ORBIT * math.sin(a))
        d = (sx * math.sin(a), 0, -sx * math.cos(a))             # the way the ring turns (see motion below)
        fs.append(aim(fish((0, 0, 0), L, colr, "cream"), d, pos))
    out.append(mover(join(fs), k))
    return out


def build(lod):
    parts = lot() + boarded_body(H, 9) + drifts(2, 90)
    rf, _ = home_roof.base_roof(Q(7, 4, 2), Q(420, 220, 0), cover=0.30, chim=False, seed=9, rolls=((-4.1, 1.0), (4.2, 0.9)))
    parts += lift(rf, H)
    parts.append(paint(box((0, 0.30, 0), (HX + 0.24, 0.30, HZ + 0.24), 0.14, "y-"), mixrole("cream", "gold", 0.25)))     # sand for a footing
    parts += tank(-1, 1) + tank(1, 2)
    # the goldfish bowl on the ridge
    bx, by, bz, br = BOWL
    bowl = ball((bx, by, bz), (br, br * 0.92, br), Q(14, 10, 7), Q(8, 6, 4))
    cut_ = bowl["v"][:, 1] > by + br * 0.70                      # the open top: flat
    bowl["v"][cut_, 1] = by + br * 0.70
    parts.append(water(bowl, by - br, by + br * 0.75))
    parts.append(paint(lathe([(br * 0.66, by + br * 0.62), (br * 0.80, by + br * 0.80), (br * 0.70, by + br * 0.86), (br * 0.60, by + br * 0.72)], Q(14, 10, 7), (bx, 0, bz)), slot="trim", fam="ice"))
    parts.append(paint(lathe([(br * 0.80, RIDGE_Y - 0.45), (br * 0.74, RIDGE_Y + 0.12), (br * 0.5, RIDGE_Y + 0.2)], Q(12, 8, 6), (bx, 0, bz)), slot="trim"))
    if lod < 2:
        parts.append(mound((bx - 0.5, by - br * 0.5, bz + 1.02), (0.5, 0.14, 0.3), 6, 2, 3, 0.02))
        for j, (dx, dy, r) in enumerate(((0.25, 0.25, 0.13), (-0.1, 0.62, 0.10), (0.3, 0.95, 0.08))):       # bubbles
            parts.append(paint(ball((bx + dx, by + br * 0.86 + dy, bz), r, 6, 4), "snow_lit", fam="glow"))
    gf = aim(fish((0, 0, 0), 1.05, "carrot", "gold"), (0, 0, -1), (bx + br + 0.10, by - 0.1, bz))
    parts.append(mover(gf, 3))
    # the shell over the door
    n = Q(14, 10, 6)
    V, N, T = [(0, 0, 0.10)], [(0, -0.3, 1)], []
    for i in range(n + 1):
        a = math.pi * i / n
        rr, zz = (0.80, 0.24) if i % 2 == 0 else (0.71, 0.08)
        V.append((math.cos(a) * rr, math.sin(a) * rr * 0.92, zz)); N.append((math.cos(a) * 0.3, math.sin(a) * 0.3, 1))
    for i in range(n):
        T.append((0, 1 + i, 2 + i))
    sh = fix_winding(part(np.array(V, float), np.array(N, float), T))
    rib = np.array([0.0] + [0.0 if i % 2 == 0 else 1.0 for i in range(n + 1)])
    sh = xf(sh, (0, DECK_Y + 2.84, HZ + 0.03))
    parts.append(paint(sh, slot="accent", slot2="fluff", mix=0.15 + 0.5 * rib, fam="gloss"))
    # a starfish on the wall, coral at the corners
    for (x, z, r, colr, rot) in ((-2.6, 2.0, 0.62, "carrot", 0.3), (2.9, 1.55, 0.45, "rose", -0.5)) if lod < 2 else ((-2.6, 2.0, 0.62, "carrot", 0.3),):
        y = H + float(roof_y(z)) + 0.05
        st = home_roof.star_part((0, 0, 0), r, 0.16, rot=rot)
        parts.append(paint(face_to(st, A(0, 0.69, -0.72), (x, y, z)), colr, fam="gloss"))
    for sx, colr, sc in ((-1, "rose", 1.0), (1, "carrot", 0.8)):
        cx, cz = sx * 5.55, 1.9
        br_ = [[(cx, -0.05, cz), (cx + sx * 0.1, 0.9 * sc, cz), (cx + sx * 0.05, 1.7 * sc, cz + 0.1)],
               [(cx + sx * 0.05, 0.6 * sc, cz), (cx + sx * 0.55, 1.2 * sc, cz + 0.15), (cx + sx * 0.6, 1.75 * sc, cz + 0.1)],
               [(cx, 0.8 * sc, cz), (cx - sx * 0.35, 1.25 * sc, cz + 0.25), (cx - sx * 0.4, 1.6 * sc, cz + 0.3)]]
        for j, b in enumerate(br_ if lod < 2 else br_[:1]):
            parts.append(paint(tube(b, [0.17, 0.14, 0.11], Q(6, 5, 4)), colr, fam="gloss"))
            if lod < 2:
                parts.append(mound((b[-1][0], b[-1][1] + 0.02, b[-1][2]), (0.16, 0.1, 0.16), 6, 2, 3 + j, 0.01))
    return finish(parts, ao_dist=1.2, lean_amount=0.03, seed=61, strength=0.58)


def motion():
    return {"move1": dict(kind="spin", pivot=[-TANK_X, TANK_Y, HZ + 0.05], axis=[0, 1, 0], period=7.5, phase=0.0),
            "move2": dict(kind="spin", pivot=[TANK_X, TANK_Y, HZ + 0.05], axis=[0, -1, 0], period=8.5, phase=0.3),
            "move3": dict(kind="spin", pivot=[BOWL[0], BOWL[1], BOWL[2]], axis=[0, 1, 0], period=6.0, phase=0.0)}


def sockets():
    return theme_sockets(BOWL[1] + BOWL[3] * 0.8, H + ROOF_EAVE - 0.12, ROOF_RUN + 0.05, windows=[(-TANK_X, TANK_Y, HZ), (TANK_X, TANK_Y, HZ), (BOWL[0], BOWL[1], BOWL[2] + BOWL[3])], land=(-3.0, RIDGE_Y + 0.05, -0.3))
