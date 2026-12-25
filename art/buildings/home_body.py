"""The body of a home: stone footing, boarded walls (slot main), corner boards and frames (slot trim), the front door
(slot accent) and lit windows with snow on their sills. Two variants on the same footprint: s1 one storey (the Cozy
Cabin and every step up to Big Porch), s2 two storeys (the Two-Storey House). The roof is its own module and sits on
the wall top (kitspec.HOUSE_WALL_TOP)."""
import math
import numpy as np
from clay import *
from _house import *

ASSET = dict(id="home_body", cls="house_part", version=2, title="Home body", variants=["s1", "s2"])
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
    if lod == 0:                                                 # cozy varied cobblestone rhythm along the front footing
        for i, (x, w, hh) in enumerate(((-4.2, 0.58, 0.16), (-2.9, 0.45, 0.14), (-1.55, 0.52, 0.17), (1.7, 0.48, 0.15), (3.0, 0.62, 0.17), (4.3, 0.42, 0.14))):
            parts.append(paint(bbox((x, 0.21 + 0.09 * (i % 2), HZ + 0.195), (w, hh, 0.06), 0.045, "z- y-"), mixrole("stone", "snow_shade", 0.22 + 0.24 * (i % 3) / 2)))
    core = bbox((0, (0.5 + H) / 2, 0), (HX, (H - 0.5) / 2, HZ), 0.0, "y- y+")
    core["ao"] *= 0.84
    parts.append(wall_paint(core, 3))
    n = int(round((H - 0.52) / 0.44))
    if lod < 2:
        nb = Q(n, max(3, n // 2))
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
        if up and x == 0.0:                                       # the glazed door onto the balcony
            w = join(flat(window(1.15, 2.05, shutters=False, sill=False, snow=False, seed=i + 1)))
            y = 4.31 + 0.14 + 2.05 / 2
        else:
            w = join(flat(window(WIN_W, 1.35 if up else WIN_H, shutters=front, snow=not (up and lod == 1), seed=i + 1, rich=front)))
        parts.append(turn(w, ry, (x + (0.012 if ry > 0 else -0.012 if ry < 0 else 0), y, z + (0.012 if front else 0))))
    if lod < 2:                                                  # plump snow drifted against the foot of the walls: the house sits IN the snow
        dr = ((-4.3, HZ + 0.18, 1.62, 0.62, 0.84), (4.5, HZ + 0.14, 1.32, 0.50, 0.78), (HX + 0.12, -2.0, 0.76, 0.54, 1.08), (-HX - 0.12, -2.1, 0.82, 0.64, 1.08), (0.5, -HZ - 0.14, 3.55, 0.55, 0.76))
        for i, (x, z, rx, ry, rz) in enumerate(dr if lod == 0 else dr[:4]):
            parts.append(mound((x, -0.02, z), (rx, ry, rz), Q(8, 5), Q(2, 1), 50 + i, 0.055))
    parts += loved(lod)
    if variant == "s2":
        parts += balcony(lod)
    return finish(parts, ao_dist=1.1, seed=11)


def loved(lod):
    """What makes the plainest home look lived in: a snow shovel by the door and a stack of firewood under the side window."""
    parts = []
    if lod == 2:
        return parts
    a, b = (-1.42, DECK_Y + 0.02, HZ + 0.46), (-1.30, 2.05, HZ + 0.16)
    parts.append(paint(span(a, b, 0.07, 0.07, 0.0), "timber_light", fam="wood"))
    parts.append(paint(sbox((-1.44, DECK_Y + 0.26, HZ + 0.44), (0.26, 0.26, 0.035), rot=(-0.17, 0, 0)), "tin", fam="metal"))
    if lod == 0:
        parts.append(paint(sbox((-1.30, 2.08, HZ + 0.155), (0.13, 0.04, 0.04)), "berry"))
    wx, wz = HX + 0.34, 1.35                                      # the wood stack, against the right-hand wall
    if lod == 0:
        k = 0
        for row, n in enumerate((3, 2, 1)):
            for i in range(n):
                z = wz - (n - 1) * 0.19 + i * 0.38
                lg = lathe([(0.21, 0.0), (0.21, 0.56), (0.0, 0.56)], 5)
                lg = xf(lg, (wx - 0.28, 0.20 + row * 0.33, z), rot=(0, 0, -math.pi / 2))
                end = lg["v"][:, 0] > wx + 0.2
                paint(lg, mixrole("bark", "timber", 0.3 * (k % 3) / 2), fam="wood")
                paint(lg, mixrole("timber_light", "cream", 0.35), fam="wood", where=end)
                parts.append(lg)
                k += 1
        parts.append(mound((wx, 1.12, wz), (0.34, 0.18, 0.36), 6, 2, 31, 0.03))
    else:
        parts.append(paint(sbox((wx, 0.5, wz), (0.30, 0.5, 0.72), "y- x-"), mixrole("bark", "timber_light", 0.45), fam="wood"))
    return parts


def balcony(lod):
    """The Two-Storey House's own mark: a balcony over the front door with a glazed door onto it."""
    parts = []
    y, hx, z1 = 4.22, 1.75, 3.72
    parts.append(paint(box((0, y, (HZ + z1) / 2), (hx, 0.09, (z1 - HZ) / 2), 0.04, "z-"), slot="trim"))
    for sx in (-1, 1):
        if lod < 2:
            parts.append(paint(span((sx * (hx - 0.25), y - 0.75, HZ + 0.02), (sx * (hx - 0.25), y - 0.10, z1 - 0.25), 0.10, 0.12, 0.0), slot="trim"))
        parts.append(paint(box((sx * (hx - 0.08), y + 0.62, z1 - 0.08), (0.09, 0.55, 0.09), 0.03, "y-"), slot="trim"))
        if lod < 2:
            parts.append(mound((sx * (hx - 0.08), y + 1.16, z1 - 0.08), (0.17, 0.13, 0.17), 6, 2, 5 + sx, 0.01))
            parts.append(paint(span((sx * (hx - 0.08), y + 1.0, z1 - 0.08), (sx * (hx - 0.08), y + 1.0, HZ + 0.03), 0.09, 0.09, 0.0, "z- z+"), slot="trim"))
    parts.append(paint(span((-hx + 0.08, y + 1.0, z1 - 0.08), (hx - 0.08, y + 1.0, z1 - 0.08), 0.10, 0.10, 0.0, "z- z+"), slot="trim"))
    if lod == 0:
        for i in range(7):
            parts.append(paint(sbox((-hx + 0.08 + (i + 0.5) * (2 * hx - 0.16) / 7, y + 0.55, z1 - 0.08), (0.045, 0.45, 0.045), "y- y+"), slot="trim"))
        parts.append(mound((0.1, y + 1.04, z1 - 0.08), (hx * 0.8, 0.11, 0.13), 7, 2, 44, 0.015))
    elif lod == 1:
        parts.append(paint(span((-hx + 0.1, y + 0.52, z1 - 0.08), (hx - 0.1, y + 0.52, z1 - 0.08), 0.04, 0.8, 0.0, "z- z+"), slot="trim", slot2="fluff", mix=0.25))
    return parts


def sockets(variant):
    s = {k: SPOT[k] for k in ("door", "mat", "wreath", "lanternL", "lanternR")}
    for i, (x, y, z, ry) in enumerate(windows(variant)):
        s[f"window_{i}"] = (x, y, z)
    return s
