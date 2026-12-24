"""The toy workshop: a workshop where toys are made, and half a toy itself. Over the door a gable with two big gears
that turn against each other, a wind-up key in the side wall that turns too, a teddy and a rocket in the windows,
two giant crayons holding up the corners of the deck, toy blocks stacked on the ridge and a ring-stack toy where the
chimney would be. Walls are slot main, the roofs slot legs, frames and the gear gable slot trim, the door slot accent."""
import math
import numpy as np
import clay
from clay import *
from _house import *
from _theme import *
import home_roof

ASSET = dict(id="theme_workshop", cls="building", version=1, title="Toy workshop",
             theme=dict(palette=dict(main="#D9584A", trim="#FFF0D2", legs="#2E7D5B", accent="#F2B632", fluff="#FFF3E4"), recolour=["main", "trim", "legs", "accent"]))
H = 4.0
FZ = HZ + 0.92                               # the gear gable's face
G1 = (-0.38, 4.95, FZ + 0.03, 0.86, 12)      # x, y, z, radius, teeth
G2 = (0.95, 4.50, FZ + 0.03, 0.52, 7)
KEY = (HX + 0.55, 2.55, -0.35)
RIDGE_Y = H + ROOF_RISE + ROOF_EAVE


def build(lod):
    parts = lot() + boarded_body(H, 7) + drifts(4, 80)
    rf, _ = home_roof.base_roof(Q(7, 4, 2), Q(420, 220, 0), cover=0.30, chim=False, seed=7, rolls=((-4.2, 0.9), (4.3, 0.8)))
    parts += lift(rf, H)
    # the gear gable over the door
    parts += gable_z(2.35, 4.30, 6.45, 0.6, FZ + 0.22, Q(4, 3, 2))
    parts.append(paint(box((0, 4.08, (HZ + FZ) / 2), (2.0, 0.36, (FZ - HZ) / 2), 0.05, "z-"), slot="trim"))
    tri = part([(-2.0, 4.40, FZ), (2.0, 4.40, FZ), (0, 6.22, FZ)], [(0, 0, 1)] * 3, [(0, 1, 2)])
    parts.append(paint(fix_winding(tri), slot="trim"))
    if lod < 2:
        for sx in (-1, 1):                                       # brackets under it, and barge boards up it
            parts.append(paint(span((sx * 1.7, 3.72, FZ - 0.12), (sx * 1.7, 3.2, HZ + 0.04), 0.2, 0.2, 0.04), slot="trim"))
            parts.append(paint(span((0, 6.36, FZ + 0.24), (sx * 2.38, 4.20, FZ + 0.24), 0.10, 0.3, 0.03), slot="accent"))
        parts.append(mound((0.05, 6.42, 2.4), (0.75, 0.22, 1.25), Q(8, 6), 2, 13, 0.03))
    parts.append(mover(join(flat(gear(G1[:3], G1[3], G1[4], 0.16, "brass", "timber_dark"))), 1))
    parts.append(mover(join(flat(gear(G2[:3], G2[3], G2[4], 0.16, "teal", "timber_dark"))), 2))
    # the wind-up key in the side wall
    key = [paint(cyl((0, 0, 0), 0.13, 0.75, Q(7, 5, 4)), "tin", fam="metal")]
    key[0] = xf(key[0], (KEY[0] + 0.2, KEY[1], KEY[2]), rot=(0, 0, math.pi / 2))
    for sy in (-1, 1):
        wing = ball((KEY[0] + 0.28, KEY[1] + sy * 0.52, KEY[2]), (0.10, 0.50, 0.38), Q(8, 6, 4), Q(5, 4, 3))
        key.append(paint(wing, "brass", fam="metal"))
    parts.append(mover(join(key), 3))
    parts.append(paint(lathe([(0.34, 0.0), (0.26, 0.10), (0.0, 0.10)], Q(8, 6, 4)), "timber_dark"))
    parts[-1] = xf(parts[-1], (HX + 0.11, KEY[1], KEY[2]), rot=(0, 0, -math.pi / 2))
    # the shop windows, with a teddy in one and a rocket in the other
    for sx in (-1, 1):
        w = join(flat(window(1.7, 1.55, shutters=False, snow=True, seed=6 + sx)))
        parts.append(xf(w, (sx * 3.2, 2.35, HZ + 0.012)))
    tx, ty, tz = -3.2, 1.70, HZ + 0.30
    brown = mixrole("timber_light", "timber", 0.4)
    parts.append(paint(ball((tx, ty + 0.30, tz), (0.36, 0.34, 0.26), Q(8, 6, 4), Q(5, 4, 3)), brown, fam="wool"))
    parts.append(paint(ball((tx, ty + 0.80, tz), 0.30, Q(8, 6, 4), Q(5, 4, 3)), brown, fam="wool"))
    for ex in (-1, 1):
        parts.append(paint(ball((tx + ex * 0.24, ty + 1.07, tz), 0.12, Q(6, 5, 3), Q(4, 3, 2)), brown, fam="wool"))
        if lod < 2:
            parts.append(paint(ball((tx + ex * 0.11, ty + 0.86, tz + 0.26), 0.04, 5, 3), "ink", fam="gloss"))
            parts.append(paint(ball((tx + ex * 0.40, ty + 0.42, tz + 0.05), (0.13, 0.20, 0.13), 6, 4), brown, fam="wool"))
    parts.append(paint(ball((tx, ty + 0.72, tz + 0.25), (0.13, 0.10, 0.10), Q(6, 5, 3), Q(4, 3, 2)), "cream", fam="wool"))
    rx, ry, rz = 3.2, 1.72, HZ + 0.30
    rk = lathe([(0.0, 0.10), (0.22, 0.14), (0.25, 0.75), (0.16, 1.05), (0.0, 1.30)], Q(8, 6, 4), (rx, ry, rz))
    hh = rk["v"][:, 1] - ry
    paint(rk, lambda v: np.where((hh > 0.80)[:, None], A(*P.ROLE_RGB["barn_red"]), A(*P.ROLE_RGB["snow_lit"])), fam="gloss")
    parts.append(rk)
    for a in (0.5, 2.6, 4.7) if lod < 2 else ():
        fin = part([(0.22, 0.12, 0), (0.50, -0.02, 0), (0.24, 0.50, 0)], [(0, 0, 1)] * 3, [(0, 1, 2)])
        fin2 = part(fin["v"].copy(), [(0, 0, -1)] * 3, [(0, 2, 1)])
        parts.append(turn(paint(join([fix_winding(fin), fix_winding(fin2)]), "barn_red", fam="gloss"), a, (0, 0, 0)))
        parts[-1]["v"] += A(rx, ry, rz)
    if lod < 2:
        parts.append(paint(disc((rx, ry + 0.62, rz + 0.252), 0.09, 6), "sky_blue", fam="gloss"))
    # two giant crayons hold the corners of the deck
    for sx, colr in ((-1, "sky_blue"), (1, "leaf")):
        cx, cz = sx * 2.85, 5.25
        c = lathe([(0.27, 0.0), (0.27, 2.05), (0.24, 2.07), (0.20, 2.2), (0.05, 2.72), (0.0, 2.74)], Q(8, 6, 5), (cx, DECK_Y, cz))
        hh = c["v"][:, 1] - DECK_Y
        band = ((hh > 0.25) & (hh < 0.5)) | ((hh > 1.6) & (hh < 1.85))
        ca, cb = A(*P.ROLE_RGB[colr]), A(*P.ROLE_RGB["cream"])
        parts.append(paint(c, lambda v: np.where(band[:, None], lerp(ca, cb, 0.75), ca), fam="gloss"))
        if lod < 2:
            parts.append(mound((cx, DECK_Y + 2.52, cz), (0.16, 0.12, 0.16), 6, 2, 3, 0.01))
    # toy blocks stacked on the ridge, and a ring-stack toy where the chimney would be
    for i, (bx, by, bz, yaw, colr) in enumerate(((-3.75, RIDGE_Y + 0.25, 0.0, 0.25, "gold"), (-2.75, RIDGE_Y + 0.25, 0.08, -0.18, "sky_blue"), (-3.2, RIDGE_Y + 1.12, 0.03, 0.55, "berry"))):
        b = box((0, 0, 0), (0.46, 0.46, 0.46), 0.08)
        parts.append(paint(turn(b, yaw, (0, 0, 0)), colr, fam="gloss"))
        parts[-1]["v"] += A(bx, by, bz)
        if lod < 2:                                              # a pale square on each face, like the picture on a toy block
            for a in (0, 1, 2, 3):
                q = quadpart([(-0.28, -0.28, 0.465), (0.28, -0.28, 0.465), (0.28, 0.28, 0.465), (-0.28, 0.28, 0.465)], (0, 0, 1))
                q = turn(q, yaw + a * math.pi / 2, (0, 0, 0))
                q["v"] += A(bx, by, bz)
                parts.append(paint(q, mixrole(colr, "cream", 0.7), fam="gloss"))
    if lod < 2:
        parts.append(mound((-3.2, RIDGE_Y + 1.56, 0.03), (0.5, 0.2, 0.5), Q(8, 6), 2, 17, 0.03))
    sx0 = 3.3
    parts.append(paint(cyl((sx0, RIDGE_Y - 0.3, 0.0), 0.13, 2.55, Q(6, 5, 4)), "timber_light", fam="wood"))
    for k, colr in enumerate(("berry", "gold", "leaf", "sky_blue")):
        R = 0.92 - 0.17 * k
        parts.append(paint(ball((sx0, RIDGE_Y + 0.22 + k * 0.42, 0.0), (R, 0.24, R), Q(10, 8, 5), Q(5, 4, 3)), colr, fam="gloss"))
    parts.append(paint(ball((sx0, RIDGE_Y + 2.05, 0.0), 0.27, Q(8, 6, 4), Q(5, 4, 3)), "barn_red", fam="gloss"))
    return finish(parts, ao_dist=1.2, lean_amount=0.03, seed=59, strength=0.58)


def motion():
    return {"move1": dict(kind="spin", pivot=[G1[0], G1[1], G1[2]], axis=[0, 0, 1], period=9.0, phase=0.0),
            "move2": dict(kind="spin", pivot=[G2[0], G2[1], G2[2]], axis=[0, 0, -1], period=round(9.0 * G2[4] / G1[4], 3), phase=0.02),
            "move3": dict(kind="spin", pivot=list(KEY), axis=[1, 0, 0], period=4.0, phase=0.0)}


def sockets():
    return theme_sockets(RIDGE_Y, H + ROOF_EAVE - 0.12, ROOF_RUN + 0.05, windows=[(-3.2, 2.35, HZ), (3.2, 2.35, HZ)], chimney=(3.3, RIDGE_Y + 2.4, 0.0), land=(0.4, RIDGE_Y + 0.05, -0.3))
