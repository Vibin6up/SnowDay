"""The ice castle: tall towers of cut ice with pointed spires, never two the same height, crystals growing at its
feet, windows lit in northern-lights colours, pennants, and a crystal star that turns on the tallest spire.
The ice looks as if light passes through it, but nothing is see-through: the surface is the opaque `ice` family
(strong rim, sharp highlight, sparkle), its colour runs from deep at the foot to pale at the top, facets are flat so
each catches the light on its own, and lit slits glow from inside. Ice is slot main, spires slot legs, frames and
bands slot trim, the door, the pennants and the star slot accent."""
import math
import numpy as np
import clay
from clay import *
from _house import *
from _theme import *

ASSET = dict(id="theme_icecastle", cls="building", version=1, title="Ice castle",
             theme=dict(palette=dict(main="#8CCDEE", trim="#F2FAFF", legs="#5B86D6", accent="#B48CF0", fluff="#F2FAFF"), recolour=["main", "trim", "legs", "accent"]))
TOWERS = [  # x, z, radius, wall top, spire tip, sides
    (0.0, -0.35, 2.25, 7.2, 11.9, 6), (-3.75, 0.55, 1.30, 6.3, 9.7, 6), (3.75, 0.55, 1.30, 5.2, 8.2, 6), (-1.62, 2.25, 0.52, 4.2, 5.7, 5), (1.62, 2.25, 0.52, 4.2, 5.7, 5)]
STAR = (0.0, 12.55, -0.35)


def ice_paint(p, y0, y1, seed=1, slot="main"):
    """Ice: deep at the foot, pale at the top, with paler veins; slot main with a breath of slot fluff."""
    t = np.clip((p["v"][:, 1] - y0) / (y1 - y0), 0, 1)
    k = 0.10 + 0.55 * t ** 1.3 + 0.22 * (noise(p["v"] * A(2.2, 0.5, 2.2), 1.0, seed) - 0.4)
    return paint(p, slot=slot, slot2="fluff", mix=np.clip(k, 0, 0.9), fam="ice")


def tower(x, z, r, top, tip, sides, seed):
    lod = clay.LOD
    prof = [(r * 1.06, 0.0), (r * 0.93, top - 0.7), (r * 1.10, top - 0.42), (r * 1.10, top), (r * 0.9, top + 0.02)] if lod < 2 else [(r * 1.04, 0.0), (r * 0.95, top)]
    b = lathe(prof, sides, (x, 0, z))
    out = [ice_paint(faceted(xf(b)), 0.0, top, seed)]
    sp = lathe([(r * 1.16, top - 0.02), (r * 0.52, top + (tip - top) * 0.45), (0.0, tip)] if lod < 2 else [(r * 1.14, top), (0.0, tip)], sides, (x, 0, z))
    out.append(ice_paint(faceted(sp), top - 1.0, tip + 1.0, seed + 3, slot="legs"))
    if lod < 2 and r > 0.8:                                      # a band of trim under the spire, and snow on its shoulder
        bd = lathe([(r * 1.14, top - 0.50), (r * 1.20, top - 0.42), (r * 1.14, top - 0.34)], sides, (x, 0, z))
        out.append(paint(faceted(bd), slot="trim", fam="ice"))
        sn = lathe([(r * 0.86, top + (tip - top) * 0.10), (r * 0.74, top + (tip - top) * 0.20), (r * 0.44, top + (tip - top) * 0.50), (r * 0.20, top + (tip - top) * 0.52)], Q(7, 5), (x + 0.02, 0, z))
        wobble(sn, 0.04, 0.5, seed)
        sn["v"][:, 1] -= 0.3 * noise(sn["v"], 0.6, seed) * (sn["v"][:, 1] < top + (tip - top) * 0.3)
        out.append(paint(sn, "snow_lit", fam="snow"))
    return out


def lancet(c, w, h, colour_edge, n=(0, 0, 1)):
    """A tall pointed window, lit: pale at the heart, a northern-lights colour at the edge."""
    V = [(0, 0.0, 0), (-w / 2, -h / 2, 0), (w / 2, -h / 2, 0), (w / 2, h * 0.22, 0), (0, h / 2, 0), (-w / 2, h * 0.22, 0)]
    T = [(0, 1, 2), (0, 2, 3), (0, 3, 4), (0, 4, 5), (0, 5, 1)]
    p = fix_winding(part(np.array(V, float), [(0, 0, 1)] * 6, T))
    cc, ce = A(*P.ROLE_RGB["snow_lit"]), A(*P.ROLE_RGB[colour_edge])
    col = np.array([lerp(cc, A(*P.ROLE_RGB["flame"]), 0.35)] + [ce] * 5)
    paint(p, lambda v: col, fam="glow")
    fr = part(np.array(V[1:], float) * A(1.28, 1.16, 1) + A(0, 0, -0.035), [(0, 0, 1)] * 5, [(0, 1, 2), (0, 2, 4), (2, 3, 4)])
    fr = paint(fix_winding(fr), slot="trim", fam="ice")
    nn = A(*n)
    return [turn(q, math.atan2(nn[0], nn[2]), c) for q in (fr, p)]


def build(lod):
    parts = lot()
    # the hall: a long block of ice with cut corners, and a cut-ice roof
    hall = bbox((0, 1.9, 0), (HX, 1.9, HZ), 0.42 if lod < 2 else 0.0, "y-")
    parts.append(ice_paint(faceted(hall), 0.0, 4.4, 2))
    if lod < 2:
        rf = lathe([(1.0, 3.72), (1.07, 3.80), (0.80, 4.55), (0.0, 4.75)], 4)
        rf["v"] = rf["v"] @ rotm(0, math.pi / 4, 0).T * A(HX * 1.01 * math.sqrt(2) / 1.0 * 0.72, 1, HZ * 1.03 * math.sqrt(2) * 0.72)
        rf["n"] = rf["n"] @ rotm(0, math.pi / 4, 0).T
        parts.append(ice_paint(faceted(rf), 3.2, 5.6, 4, slot="legs"))
    for i, (x, z, r, top, tip, sides) in enumerate(TOWERS):
        if lod == 2 and i > 2:
            continue
        parts += tower(x, z, r, top, tip, sides, 10 + i)
    # windows: pointed, lit in aurora colours; slits up the towers
    for sx, colr in ((-1, "aurora_green"), (1, "aurora_violet")):
        parts += lancet((sx * 3.0, 2.25, HZ + 0.05), 0.95, 1.9, colr)
    if lod < 2:
        parts += lancet((0.0, 5.6, -0.35 + 2.25 * 0.90), 0.8, 1.7, "aurora_green")
        parts += lancet((-3.75, 4.6, 0.55 + 1.30 * 0.88), 0.5, 1.2, "aurora_violet")
        parts += lancet((3.75, 3.9, 0.55 + 1.30 * 0.88), 0.5, 1.1, "aurora_green")
        parts += lancet((0.0, 8.0, -0.35 + 1.9), 0.42, 0.9, "aurora_violet")
    # a pointed hood of ice over the door
    for sx in (-1, 1):
        parts.append(paint(faceted(span((sx * 1.25, DECK_Y + 2.72, HZ + 0.2), (0, DECK_Y + 3.72, HZ + 0.2), 0.42, 0.22, 0.0, "z-")), slot="trim", fam="ice"))
    if lod == 0:                                                 # near only: a crown of small crystals along the hall's roof edge and round the tall towers
        for k in range(13):
            x = -4.5 + k * 0.75
            if abs(x) > 0.9:
                parts.append(ice_paint(faceted(spike((x, 3.7, HZ - 0.25), (x, 4.25 + 0.2 * (k % 2), HZ - 0.25), 0.16, 6)), 3.2, 5.2, 30 + k))
        for (x, z, r, top, tip, sides) in TOWERS[:3]:
            for k in range(sides):
                a = (k + 0.5) / sides * 2 * math.pi
                bx, bz = x + math.cos(a) * r * 1.12, z + math.sin(a) * r * 1.12
                parts.append(ice_paint(faceted(spike((bx, top - 0.05, bz), (bx + math.cos(a) * 0.12, top + 0.62, bz + math.sin(a) * 0.12), 0.15, 6)), top - 1.5, top + 1.5, 40 + k, slot="legs"))
    # crystals growing at the foot: clusters at the two front corners and one by the ramp
    cl = [(-5.4, 1.3, [(0, 0, 2.6, 0.42, -0.25), (0.6, 0.5, 1.7, 0.32, 0.3), (-0.5, 0.6, 1.2, 0.26, -0.5)]), (5.45, 1.0, [(0, 0, 2.1, 0.38, 0.25), (-0.6, 0.55, 1.4, 0.30, -0.2), (0.4, 0.8, 1.0, 0.24, 0.55)]),
          (-4.6, -1.7, [(0, 0, 1.6, 0.34, -0.3)])]
    for (cx, cz, sp) in cl if lod < 2 else cl[:2]:
        for j, (dx, dz, h, r, leanx) in enumerate(sp if lod == 0 else sp[:1]):
            c = spike((cx + dx, -0.02, cz + dz), (cx + dx + leanx * h * 0.45, h, cz + dz + 0.1), r, 5)
            lowc = lathe([(r, 0.0), (r * 1.0, 0.01)], 5)
            parts.append(ice_paint(faceted(c), -0.4, h * 1.2, 20 + j))
    # the door's two small spires carry lamps of ice; pennants on the side towers; the star on top turns
    for i in (1, 2):
        x, z, r, top, tip, sides = TOWERS[i]
        parts.append(paint(cyl((x, tip - 0.25, z), 0.04, 0.95, Q(5, 4, 3)), "tin", fam="metal"))
        parts.append(mover(pennant((x, tip + 0.52, z), 1.15, 0.55, "accent", sgn=1), 1 + i))
    import home_roof
    st = home_roof.star_part(STAR, 0.62, 0.20, points=6, inner=0.5)
    cc, ce = A(*P.ROLE_RGB["snow_lit"]), A(*P.ROLE_RGB["aurora_green"])
    d = np.linalg.norm(st["v"][:, :2] - A(STAR[0], STAR[1]), axis=1) / 0.62
    parts.append(mover(paint(st, lambda v: lerp(cc, ce, np.clip(d, 0, 1)[:, None] * 0.7), fam="glow"), 1))
    parts.append(paint(cyl((STAR[0], 11.6, STAR[2]), 0.04, 0.5, Q(5, 4, 3)), "tin", fam="metal"))
    if lod < 2:
        parts += drifts(2, 70)
        if lod == 0:
            parts += icicles([(x, 3.76, HZ * 0.80 + 0.1) for x in (-4.4, -3.6, -2.4, 2.3, 3.2, 4.3)], 6, 0.25, 0.7, 0.07)
        parts.append(mound((-2.2, 4.45, 1.0), (1.0, 0.22, 0.6), Q(7, 5), 2, 8, 0.03))
        parts.append(mound((2.4, 4.45, 0.9), (0.8, 0.2, 0.55), Q(7, 5), 2, 9, 0.03))
    return finish(parts, ao_dist=1.3, lean_amount=0.0, seed=53, strength=0.42)


def motion():
    m = {"move1": dict(kind="spin", pivot=list(STAR), axis=[0, 1, 0], period=6.0, phase=0.0)}
    for i in (1, 2):
        x, z, r, top, tip, sides = TOWERS[i]
        m[f"move{1 + i}"] = dict(kind="sway", pivot=[x, round(tip + 0.52, 3), z], axis=[0, 1, 0], deg=15, period=2.5 + 0.4 * i, phase=0.3 * i)
    return m


def sockets():
    return theme_sockets(4.75, 3.95, HZ * 0.80 + 0.15, windows=[(-3.0, 2.25, HZ), (3.0, 2.25, HZ), (0.0, 5.6, 1.7), (-3.75, 4.6, 1.7), (3.75, 3.9, 1.7)], land=(2.4, 4.6, -1.0), lights_half=4.6)
