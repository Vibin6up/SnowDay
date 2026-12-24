"""The body of a home: stone footing, boarded walls (slot main), corner boards and frames (slot trim), the front door
(slot accent) and lit windows with snow on their sills. Two variants on the same footprint: s1 one storey (the Cozy
Cabin and every step up to Big Porch), s2 two storeys (the Two-Storey House). The roof is its own module and sits on
the wall top (kitspec.HOUSE_WALL_TOP)."""
import math
import numpy as np
from clay import *
from _house import *

ASSET = dict(id="home_body", cls="house_part", version=1, title="Home body", variants=["s1", "s2"])
WIN_X, WIN_Y, WIN_W, WIN_H = 3.3, 2.25, 1.4, 1.5
UP_Y = 5.45


def windows(variant):
    """(x, y, z, turn) of every window: front pair, one a side; the upper floor adds three in front and one a side."""
    w = [(-WIN_X, WIN_Y, HZ, 0.0), (WIN_X, WIN_Y, HZ, 0.0), (-HX, WIN_Y, 0.3, -math.pi / 2), (HX, WIN_Y, -0.3, math.pi / 2)]
    if variant == "s2":
        w += [(-WIN_X, UP_Y, HZ, 0.0), (0.0, UP_Y, HZ, 0.0), (WIN_X, UP_Y, HZ, 0.0), (-HX, UP_Y, -0.2, -math.pi / 2), (HX, UP_Y, 0.2, math.pi / 2)]
    return w


def build(lod, variant):
    H = K.HOUSE_WALL_TOP[variant]
    parts = []
    parts.append(paint(box((0, 0.27, 0), (HX + 0.17, 0.27, HZ + 0.17), 0.09, "y-"), "stone"))
    if lod == 0:                                                 # a few stones that stand proud of the footing
        for i, (x, w) in enumerate(((-4.2, 0.55), (-2.9, 0.42), (-1.5, 0.5), (1.7, 0.46), (3.0, 0.6), (4.3, 0.4))):
            parts.append(paint(bbox((x, 0.20 + 0.08 * (i % 2), HZ + 0.19), (w, 0.15, 0.05), 0.04, "z- y-"), mixrole("stone", "snow_shade", 0.25 + 0.2 * (i % 3) / 2)))
    core = bbox((0, (0.5 + H) / 2, 0), (HX, (H - 0.5) / 2, HZ), 0.0, "y- y+")
    core["ao"] *= 0.84
    parts.append(wall_paint(core, 3))
    n = int(round((H - 0.52) / 0.44))
    if lod < 2:
        nb = Q(n, max(3, n // 2))
        if lod == 1 and variant == "s2":
            parts.append(paint(sbox((0, 3.98, HZ + 0.06), (HX + 0.08, 0.13, 0.08), "z- x- x+"), slot="trim"))
        f = siding(2 * HX, 0.52, H, nb, segs=Q(4, 2), seed=1)
        parts.append(wall_paint(xf(f, (0, 0, HZ + 0.012)), 1))
        parts.append(wall_paint(turn(siding(2 * HX, 0.52, H, Q(max(3, n // 2), 2), segs=1, seed=2), math.pi, (0, 0, -HZ - 0.012)), 2))
        for s in (-1, 1):
            parts.append(wall_paint(turn(siding(2 * HZ, 0.52, H, nb, segs=Q(2, 1), seed=3 + s), s * math.pi / 2, (s * (HX + 0.012), 0, 0)), 3 + s))
    for sx in (-1, 1):                                           # corner boards
        for sz in (-1, 1):
            if lod == 0 or sz > 0:
                parts.append(paint(box((sx * HX, (0.5 + H) / 2, sz * HZ), (0.17, (H - 0.5) / 2, 0.17), 0.05, "y- y+"), slot="trim"))
    if lod == 0:                                                 # the board under the eave, and the belt between two floors
        parts.append(paint(box((0, H - 0.17, HZ + 0.05), (HX + 0.05, 0.16, 0.07), 0.03, "z- y+"), slot="trim"))
        if variant == "s2":
            parts.append(paint(box((0, 3.98, HZ + 0.06), (HX + 0.08, 0.13, 0.08), 0.04, "z-"), slot="trim"))
            for s in (-1, 1):
                parts.append(paint(box((s * (HX + 0.06), 3.98, 0), (0.08, 0.13, HZ + 0.05), 0.04, "x-" if s > 0 else "x+"), slot="trim"))
    parts.append(xf(join(flat(door())), (0, DECK_Y, HZ + 0.012)))
    for i, (x, y, z, ry) in enumerate(windows(variant)):
        up = y > 4
        front = ry == 0.0
        if lod == 2 and not front:
            continue
        w = join(flat(window(1.25 if (up and x == 0.0) else WIN_W, 1.35 if up else WIN_H, shutters=front and not (up and x == 0.0), snow=True, seed=i + 1, rich=front)))
        parts.append(turn(w, ry, (x + (0.012 if ry > 0 else -0.012 if ry < 0 else 0), y, z + (0.012 if front else 0))))
    if lod < 2:                                                  # snow drifted against the foot of the walls: the house sits IN the snow
        dr = ((-4.3, HZ + 0.15, 1.5, 0.55, 0.75), (4.5, HZ + 0.1, 1.2, 0.45, 0.7), (HX + 0.1, 1.2, 0.7, 0.5, 1.4), (-HX - 0.1, -0.9, 0.75, 0.6, 1.6), (HX + 0.1, -1.6, 0.6, 0.38, 1.0), (0.5, -HZ - 0.1, 3.4, 0.5, 0.7))
        for i, (x, z, rx, ry, rz) in enumerate(dr if lod == 0 else dr[:4]):
            parts.append(mound((x, -0.02, z), (rx, ry, rz), Q(8, 5), Q(2, 1), 50 + i, 0.05))
    return finish(parts, ao_dist=1.1, seed=11)


def sockets(variant):
    s = {k: SPOT[k] for k in ("door", "mat", "wreath", "lanternL", "lanternR")}
    for i, (x, y, z, ry) in enumerate(windows(variant)):
        s[f"window_{i}"] = (x, y, z)
    return s
