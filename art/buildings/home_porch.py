"""The porch of a home: the deck the door opens on, the ramp down to the yard (every home has the ramp, at every
step), and what stands over it.

stoop  the Cozy Cabin: an open deck with two snow-capped newel posts and a small shingled hood over the door.
lit    Porch Lights: a gabled porch roof on two posts, a big hanging lamp in the gable, a lamp on each post, and a
       tall light mast with a lit globe on each side of the home (the strings of lights are home_lights).
big    Big Porch and Yard: the deck and a lean-to roof wrap round both sides of the house (14 wide instead of 10),
       with the gable in the middle, railings, a porch swing that rocks and a bench; its corner posts are the masts.
The deck top, the ramp head and the two porch decoration spots are the same in all three (kitspec.HOUSE_SPOTS)."""
import math
import numpy as np
import clay
from clay import *
from _house import *

ASSET = dict(id="home_porch", cls="house_part", version=2, title="Home porch", variants=["stoop", "lit", "big"])
Z0, Z1 = K.HOUSE_FOOTPRINT["deck_z"]
DX = K.HOUSE_FOOTPRINT["deck_half_x"]
POST_X, POST_Z = 2.95, 5.36
RAMP_END, RAMP_HALF = 8.1, 1.15
G_HALF, G_EAVE, G_PEAK, G_FRONT = 3.45, 3.02, 4.12, 5.95          # the porch gable: half width, eave height, peak height, front edge
BIG_X = 5.12
WRAP_X, WRAP_BACK = 7.0, -1.75                                    # Big Porch: the deck and its roof wrap round both sides of the house
MAST_Z, MAST_H, MAST_LIT = 5.36, 6.05, 6.55                       # the two light masts of Porch Lights (on the big porch they are its corner posts, at WRAP_X - 0.1)
SWING = (-5.0, 2.82, 4.05)                                        # where the porch swing hangs (its pivot)


def glow_block(c, h, lo="flame", hi="ember"):
    """A lamp's lit body: bright in the middle, amber toward top and bottom."""
    p = bbox(c, h, 0.0, "y- y+")
    cy = c[1]
    return paint(p, lambda v: lerp(A(*P.ROLE_RGB[lo]), A(*P.ROLE_RGB[hi]), np.clip(np.abs(v[:, 1] - cy) / h[1], 0, 1)[:, None] * 0.6), fam="glow")


def lamp(c, s=1.0, hang=False):
    """A porch lamp with its lit body centred at c: flared iron cap and foot, cozy warm core, snow pillow."""
    x, y, z = c
    out = [glow_block(c, (0.135 * s, 0.195 * s, 0.135 * s))]
    if clay.LOD == 0:
        out.append(paint(lathe([(0.06 * s, 0.15 * s), (0.28 * s, 0.0), (0.21 * s, 0.08 * s), (0.05 * s, 0.17 * s)], 6, (x, y + 0.18 * s, z)), "iron", fam="metal"))
        out.append(paint(sbox((x, y - 0.22 * s, z), (0.16 * s, 0.045 * s, 0.16 * s)), "iron", fam="metal"))
        out.append(mound((x + 0.015, y + 0.29 * s, z), (0.22 * s, 0.125 * s, 0.22 * s), 5, 1, 3, 0.012))
    elif clay.LOD == 1:
        out.append(paint(sbox((x, y + 0.25 * s, z), (0.20 * s, 0.075 * s, 0.20 * s), "y-"), "iron", fam="metal"))
    return out


def deck(half_x):
    lod = clay.LOD
    parts = []
    if lod == 0:                                                 # planks, each a little apart
        n = 6
        dz = (Z1 - Z0) / n
        for i in range(n):
            pl = sbox((0, DECK_Y - 0.06, Z0 + dz * (i + 0.5)), (half_x, 0.06, dz / 2 - 0.012), "y-")
            parts.append(paint(pl, mixrole("timber_light", "timber", 0.25 + 0.3 * ((i * 5) % 3) / 2), fam="wood"))
        parts.append(paint(bbox((0, 0.10, (Z0 + Z1) / 2), (half_x - 0.06, 0.10, (Z1 - Z0) / 2 - 0.06), 0.0, "y- y+ z-"), "timber_dark", fam="wood"))
    else:
        parts.append(paint(bbox((0, DECK_Y / 2, (Z0 + Z1) / 2), (half_x, DECK_Y / 2, (Z1 - Z0) / 2), 0.0, "y- z-"), "timber_light", fam="wood"))
    # the ramp: planks down to the yard, a low kerb each side
    L = RAMP_END - Z1
    if lod == 0:
        n = 5
        for i in range(n):
            za, zb = Z1 + L * i / n, Z1 + L * (i + 1) / n
            ya, yb = DECK_Y * (1 - i / n), DECK_Y * (1 - (i + 1) / n)
            pl = span((0, ya - 0.035, za + 0.01), (0, yb - 0.035, zb - 0.01), 2 * RAMP_HALF, 0.07, 0.0, "y-")
            pl["v"][:, 1] = np.maximum(pl["v"][:, 1], 0.0)       # the foot of the ramp lies on the ground, never under it
            parts.append(paint(pl, mixrole("timber_light", "timber", 0.2 + 0.3 * (i % 2)), fam="wood"))
    else:
        parts.append(paint(quadpart([(-RAMP_HALF, DECK_Y, Z1), (RAMP_HALF, DECK_Y, Z1), (RAMP_HALF, 0.0, RAMP_END), (-RAMP_HALF, 0.0, RAMP_END)], (0, 1, 0.12)), "timber_light", fam="wood"))
    for sx in (-1, 1):
        if lod < 2:
            parts.append(paint(span((sx * (RAMP_HALF + 0.07), DECK_Y + 0.03, Z1), (sx * (RAMP_HALF + 0.07), 0.04, RAMP_END), 0.145, 0.21, 0.04, "z-"), "timber", fam="wood"))
            tri = part([(sx * RAMP_HALF, DECK_Y - 0.05, Z1), (sx * RAMP_HALF, -0.0, RAMP_END), (sx * RAMP_HALF, 0.0, Z1)], [(sx, 0, 0)] * 3, [(0, 1, 2)])
            parts.append(paint(fix_winding(tri), "timber_dark", fam="wood"))
        if lod == 0:                                             # welcoming low end-bollards outside the accessible ramp edges
            parts.append(paint(sbox((sx * (RAMP_HALF + 0.10), 0.21, RAMP_END + 0.02), (0.11, 0.21, 0.11), "y-"), slot="trim"))
            parts.append(mound((sx * (RAMP_HALF + 0.10), 0.42, RAMP_END + 0.02), (0.15, 0.10, 0.15), 5, 1, 8 + sx, 0.01))
    return parts


def porch_snow_field(big):
    """Snow on the porch roof: thick on the gable's two slopes, with a roll hanging over each eave."""
    def gable_y(x):
        return G_PEAK - (G_PEAK - G_EAVE) * np.abs(x) / G_HALF

    def f(p):
        x, y, z = p[:, 0], p[:, 1], p[:, 2]
        d = (y - gable_y(x)) * 0.92
        th = 0.20 + 0.05 * np.sin(z * 2.1) + 0.08 * np.exp(-(x / 0.7) ** 2)
        slab = smax(smax(d - th, -(d + 0.3), 0.05), np.abs(x) - (G_HALF * 0.80 + 0.22 * np.sin(z * 1.9 + np.sign(x))), 0.2)
        slab = smax(smax(slab, z - (G_FRONT + 0.10), 0.12), 3.35 - z, 0.12)
        return slab
    return handmade(f, 0.03, 0.7, 31)


def gable_roof(big):
    """The gabled porch roof: two shingled slopes (slot legs), trim rafters on the front, a boarded pediment, snow."""
    lod = clay.LOD
    parts = []
    zb = 2.62
    for sx in (-1, 1):
        nrm = A(sx * (G_PEAK - G_EAVE), G_HALF, 0)
        nrm /= np.linalg.norm(nrm)
        n = Q(4, 2, 1)
        for i in range(n):                                       # shingle courses that run down each slope
            xa, xb = sx * G_HALF * i / n, sx * G_HALF * (i + 1) / n
            ya, yb = G_PEAK - (G_PEAK - G_EAVE) * i / n, G_PEAK - (G_PEAK - G_EAVE) * (i + 1) / n
            lip = 0.06 if lod < 2 else 0.0
            V = [(xa, ya, zb), (xa, ya, G_FRONT), (xb + nrm[0] * lip, yb + nrm[1] * lip, G_FRONT), (xb + nrm[0] * lip, yb + nrm[1] * lip, zb)]
            q = quadpart(V, tuple(nrm))
            q["ao"] = np.array([0.7 if i else 1.0, 0.7 if i else 1.0, 1.0, 1.0])
            parts.append(paint(q, slot="legs", slot2="fluff", mix=0.08 + 0.10 * (i % 2)))
        und = quadpart([(0, G_PEAK - 0.16, zb), (sx * G_HALF, G_EAVE - 0.16, zb), (sx * G_HALF, G_EAVE - 0.16, G_FRONT), (0, G_PEAK - 0.16, G_FRONT)], tuple(-nrm))
        und["ao"] *= 0.7
        parts.append(paint(und, slot="trim"))
        if lod < 2:
            parts.append(paint(span((0, G_PEAK - 0.10, G_FRONT + 0.03), (sx * (G_HALF + 0.05), G_EAVE - 0.12, G_FRONT + 0.03), 0.12, 0.30, 0.04), slot="trim"))
            parts.append(paint(span((sx * (G_HALF + 0.02), G_EAVE - 0.08, zb), (sx * (G_HALF + 0.02), G_EAVE - 0.08, G_FRONT), 0.12, 0.18, 0.04), slot="trim"))
    # the pediment: boards in the wall colour, set back, with a lit round window
    by = 2.86
    ped = part([(-G_HALF + 0.35, by + 0.10, POST_Z), (G_HALF - 0.35, by + 0.10, POST_Z), (0, G_PEAK - 0.22, POST_Z)], [(0, 0, 1)] * 3, [(0, 1, 2)])
    ped["ao"] *= 0.86
    parts.append(wall_paint(fix_winding(ped), 9))
    if lod < 2:
        back = part([(-G_HALF + 0.35, by + 0.10, POST_Z - 0.02), (G_HALF - 0.35, by + 0.10, POST_Z - 0.02), (0, G_PEAK - 0.22, POST_Z - 0.02)], [(0, 0, -1)] * 3, [(0, 2, 1)])
        back["ao"] *= 0.6
        parts.append(wall_paint(fix_winding(back), 9))
    parts.append(paint(box((0, by, POST_Z), (POST_X + 0.32, 0.13, 0.13), 0.04), slot="trim"))    # the beam
    if lod < 2:
        parts.append(roof_snow(Q(240, 70), porch_snow_field(big), (-G_HALF - 0.5, G_EAVE - 0.4, 3.0), (G_HALF + 0.5, G_PEAK + 0.6, G_FRONT + 0.5), vox=Q(0.07, 0.10), yfn=None))
        xs = np.linspace(-G_HALF + 0.3, G_HALF - 0.3, Q(7, 2))
        parts += icicles([(x, G_PEAK - (G_PEAK - G_EAVE) * abs(x) / G_HALF - 0.2, G_FRONT) for x in xs if abs(x) > 1.2], 5, 0.18, 0.45, 0.06)
    else:
        for sx in (-1, 1):
            parts.append(paint(quadpart([(0, G_PEAK + 0.18, zb + 0.6), (0, G_PEAK + 0.18, G_FRONT), (sx * G_HALF * 0.7, G_PEAK + 0.18 - (G_PEAK - G_EAVE) * 0.7, G_FRONT), (sx * G_HALF * 0.7, G_PEAK + 0.18 - (G_PEAK - G_EAVE) * 0.7, zb + 0.6)], (sx * 0.3, 0.95, 0)), "snow_lit", fam="snow"))
    # the big hanging lamp in the gable
    parts += lamp((0, 3.26, POST_Z + 0.26), 1.55, hang=False)
    return parts


def post(x, z=POST_Z, top=2.76, lamp_y=2.05):
    """Welcoming craftsman porch post: flared plinth base, gently tapered shaft, bracket capital, knee braces at near."""
    lod = clay.LOD
    parts = [paint(box((x, (DECK_Y + top) / 2, z), (0.135, (top - DECK_Y) / 2, 0.135), 0.04, "y- y+"), slot="trim")]
    if lod == 0:
        parts.append(paint(box((x, DECK_Y + 0.24, z), (0.21, 0.24, 0.21), 0.05, "y-"), slot="trim"))
        parts.append(paint(box((x, top - 0.11, z), (0.22, 0.09, 0.22), 0.035), slot="trim"))
        sx = 1 if x > 0 else -1
        parts.append(paint(span((x - sx * 0.08, top - 0.54, z), (x - sx * 0.50, top - 0.04, z), 0.09, 0.10, 0.0, "z- z+"), slot="trim"))
    parts += lamp((x, lamp_y, z + 0.30), 1.0)
    if lod == 0:
        parts.append(paint(bbox((x, lamp_y + 0.36, z + 0.20), (0.03, 0.03, 0.12), 0.0, "z-"), "iron", fam="metal"))
    return parts


def stoop(lod):
    parts = deck(DX)
    for sx in (-1, 1):                                           # welcoming flared newel posts with plush snow caps
        parts.append(paint(box((sx * POST_X, DECK_Y + 0.56, POST_Z), (0.155, 0.56, 0.155), 0.05, "y-"), slot="trim"))
        if lod < 2:
            if lod == 0:
                parts.append(paint(box((sx * POST_X, DECK_Y + 0.16, POST_Z), (0.20, 0.16, 0.20), 0.04, "y-"), slot="trim"))
                parts.append(paint(box((sx * POST_X, DECK_Y + 1.02, POST_Z), (0.20, 0.07, 0.20), 0.03), slot="trim"))
            parts.append(mound((sx * POST_X, DECK_Y + 1.10, POST_Z), (0.26, 0.22, 0.26), Q(8, 6), Q(3, 2), 2 + sx, 0.018))
            parts.append(paint(span((sx * POST_X, DECK_Y + 0.80, POST_Z), (sx * POST_X, DECK_Y + 0.80, Z0 + 0.05), 0.095, 0.125, 0.03, "z- z+"), slot="trim"))
            parts.append(paint(span((sx * POST_X, DECK_Y + 0.38, POST_Z), (sx * POST_X, DECK_Y + 0.38, Z0 + 0.05), 0.075, 0.105, 0.0, "z- z+"), slot="trim"))
    # the door hood: a cozy flared hood on two brackets, with plush overhanging snow
    hy, hz, hw = 3.22, 3.58, 1.28
    top = quadpart([(-hw, hy + 0.36, Z0 + 0.05), (hw, hy + 0.36, Z0 + 0.05), (hw + 0.12, hy, hz), (-hw - 0.12, hy, hz)], (0, 0.95, 0.3))
    parts.append(paint(top, slot="legs", slot2="fluff", mix=0.1))
    und = quadpart([(-hw, hy + 0.22, Z0 + 0.05), (-hw - 0.12, hy - 0.10, hz), (hw + 0.12, hy - 0.10, hz), (hw, hy + 0.22, Z0 + 0.05)], (0, -0.95, -0.3))
    und["ao"] *= 0.7
    parts.append(paint(und, slot="trim"))
    parts.append(paint(box((0, hy - 0.05, hz), (hw + 0.14, 0.075, 0.055), 0.02), slot="trim"))
    if lod < 2:
        for sx in (-1, 1):
            parts.append(paint(span((sx * (hw - 0.12), hy - 0.85, Z0 + 0.08), (sx * (hw - 0.12), hy - 0.02, hz - 0.15), 0.095, 0.105, 0.03), slot="trim"))
            tri = part([(sx * (hw + 0.12), hy - 0.10, hz), (sx * hw, hy + 0.22, Z0 + 0.05), (sx * hw, hy + 0.36, Z0 + 0.05), (sx * (hw + 0.12), hy, hz)], [(sx, 0, 0)] * 4, [(0, 1, 2), (0, 2, 3)])
            parts.append(paint(fix_winding(tri), slot="trim"))
        parts.append(mound((0.05, hy + 0.16, (Z0 + hz) / 2 + 0.14), (hw + 0.08, 0.30, 0.64), Q(8, 6), Q(3, 2), 7, 0.032))
        parts += icicles([(x, hy - 0.10, hz) for x in (-0.95, -0.32, 0.45, 1.04)], 7, 0.16, 0.38, 0.052)
    else:
        parts.append(paint(quadpart([(-hw, hy + 0.5, Z0 + 0.1), (hw, hy + 0.5, Z0 + 0.1), (hw, hy + 0.2, hz), (-hw, hy + 0.2, hz)], (0, 0.95, 0.3)), "snow_lit", fam="snow"))
    return parts


def gable_strings():
    """String lights up and down the porch gable's two front rafters (home_lights)."""
    zf = G_FRONT + 0.10
    return light_run([(-G_HALF - 0.08, G_EAVE - 0.16, zf), (0.0, G_PEAK - 0.12, zf), (G_HALF + 0.08, G_EAVE - 0.16, zf)], 4, 0.10, 1)


def mast_strings(mx):
    """Two long swags from the porch gable's peak out to the tops of the light masts: a tent of lights before the house."""
    out = []
    for sx in (-1, 1):
        out += string_lights((0.0, G_PEAK + 0.02, G_FRONT + 0.12), (sx * mx, MAST_H - 0.36, MAST_Z), 5, 0.55, 2 + sx, (0, 0, 1), ends=(False, False))
    return out


def mast(x, y0=0.0):
    """A tall light mast with a big lit globe: two of them stand beside the home from Porch Lights on, higher than the
    eaves of the cabin. They are what the step adds to the outline of the home."""
    lod = clay.LOD
    z, h = MAST_Z, MAST_H
    parts = [paint(cyl((x, y0, z), 0.17, h - 0.40 - y0, Q(6, 5, 4), 0.11, cap=False), slot="trim")]
    if lod == 0 and y0 == 0.0:
        parts.append(paint(cyl((x, 0, z), 0.24, 0.42, 6, 0.15, cap=False), slot="trim"))
        parts.append(mound((x, 0.0, z), (0.45, 0.20, 0.45), 6, 2, 21, 0.03))
    g = ball((x, h, z), (0.50, 0.54, 0.50), Q(8, 6, 5), Q(5, 4, 3))
    g["ao"][:] = 1.0
    parts.append(paint(g, lambda v: lerp(A(*P.ROLE_RGB["flame"]), A(*P.ROLE_RGB["ember"]), np.clip((h - v[:, 1]) / 0.5 * 0.5 + 0.2, 0, 1)[:, None]), fam="glow"))
    parts.append(paint(lathe([(0.70, h + 0.32), (0.50, h + 0.58), (0.0, h + 0.98)] if lod == 0 else [(0.68, h + 0.34), (0.0, h + 0.96)], Q(6, 5, 4), (x, 0, z)), slot="legs", slot2="fluff", mix=0.1))      # a gently flared storybook cap in the roof colour
    if lod == 0:
        parts.append(mound((x + 0.02, h + 0.60, z), (0.37, 0.28, 0.37), 6, 2, 3, 0.015))
    return parts


def lit(lod):
    parts = deck(DX)
    parts += gable_roof(False)
    for sx in (-1, 1):
        parts += post(sx * POST_X)
        parts += mast(sx * MAST_LIT)
    return parts


def lean_to(sx):
    """One half of the wrap-around roof: the front wing beside the gable and the side roof, meeting on a hip."""
    lod = clay.LOD
    parts = []
    ya, yb, za, zb = 3.36, 2.96, 2.62, G_FRONT - 0.05
    xi, xw, xo = G_HALF - 0.9, HX, WRAP_X + 0.38
    n = Q(3, 2, 1)
    lip = 0.06 if lod < 2 else 0.0
    nf = A(0, zb - za, ya - yb)
    nf /= np.linalg.norm(nf)
    ns = A(sx * (ya - yb), xo - xw, 0)
    ns /= np.linalg.norm(ns)
    for i in range(n):
        t0, t1 = i / n, (i + 1) / n
        y0, y1 = ya + (yb - ya) * t0, ya + (yb - ya) * t1
        z0, z1 = za + (zb - za) * t0, za + (zb - za) * t1
        x0, x1 = xw + (xo - xw) * t0, xw + (xo - xw) * t1
        q = quadpart([(sx * xi, y0, z0), (sx * xi, y1 + lip * nf[1], z1 + lip * nf[2]), (sx * x1, y1 + lip * nf[1], z1 + lip * nf[2]), (sx * x0, y0, z0)], tuple(nf))
        q["ao"] = np.array([0.7 if i else 1.0, 1.0, 1.0, 0.7 if i else 1.0])
        parts.append(paint(q, slot="legs", slot2="fluff", mix=0.08 + 0.1 * (i % 2)))
        q = quadpart([(sx * x0, y0, WRAP_BACK), (sx * x0, y0, z0), (sx * x1 + lip * ns[0], y1 + lip * ns[1], z1), (sx * x1 + lip * ns[0], y1 + lip * ns[1], WRAP_BACK)], tuple(ns))
        q["ao"] = np.array([0.7 if i else 1.0, 0.7 if i else 1.0, 1.0, 1.0])
        parts.append(paint(q, slot="legs", slot2="fluff", mix=0.08 + 0.1 * ((i + 1) % 2)))
    th = 0.15
    for V, nn in (([(sx * xi, ya - th, za), (sx * xw, ya - th, za), (sx * xo, yb - th, zb), (sx * xi, yb - th, zb)], -nf),
                  ([(sx * xw, ya - th, WRAP_BACK), (sx * xo, yb - th, WRAP_BACK), (sx * xo, yb - th, zb), (sx * xw, ya - th, za)], -ns)):
        und = quadpart(V, tuple(nn))
        und["ao"] *= 0.7
        parts.append(paint(und, slot="trim"))
    parts.append(paint(quadpart([(sx * xw, ya, WRAP_BACK), (sx * xo, yb, WRAP_BACK), (sx * xo, yb - th, WRAP_BACK), (sx * xw, ya - th, WRAP_BACK)], (0, 0, -1)), slot="trim"))
    # the beams under the outer edge
    if lod < 2:
        parts.append(paint(box((sx * (G_HALF + xo) / 2, yb - 0.10, zb - 0.02), ((xo - G_HALF) / 2, 0.11, 0.06), 0.02, "y+"), slot="trim"))
        parts.append(paint(box((sx * (xo - 0.02), yb - 0.10, (WRAP_BACK + zb) / 2), (0.06, 0.11, (zb - WRAP_BACK) / 2), 0.02, "y+"), slot="trim"))
    if lod < 2:                                                  # snow: a long pillow on each run, icicles off the front
        parts.append(mound((sx * (xi + xo) / 2 + sx * 0.2, (ya + yb) / 2 - 0.04, (za + zb) / 2 + 0.2), ((xo - xi) / 2 - 0.35, 0.30, (zb - za) / 2 - 0.10), Q(8, 6), Q(3, 1), 12 + sx, 0.04))
        parts.append(mound((sx * (xw + xo) / 2, (ya + yb) / 2 - 0.04, (WRAP_BACK + za) / 2 + 0.3), ((xo - xw) / 2 - 0.05, 0.28, (za - WRAP_BACK) / 2 + 0.1), Q(8, 6), Q(3, 1), 15 + sx, 0.04))
        parts += icicles([(sx * x, yb - 0.16, zb + 0.02) for x in ((4.2, 5.3, 6.5) if lod == 0 else (5.2,))], 8 + sx, 0.16, 0.42, 0.055)
    else:
        parts.append(paint(quadpart([(sx * xi, ya + 0.2, za + 0.6), (sx * xi, yb + 0.25, zb - 0.3), (sx * (xo - 0.5), yb + 0.25, zb - 0.3), (sx * xw, ya + 0.2, za + 0.6)], (0, 1, 0.1)), "snow_lit", fam="snow"))
        parts.append(paint(quadpart([(sx * (xw + 0.3), ya + 0.2, WRAP_BACK + 0.3), (sx * (xw + 0.3), ya + 0.2, za), (sx * (xo - 0.3), yb + 0.25, zb - 0.6), (sx * (xo - 0.3), yb + 0.25, WRAP_BACK + 0.3)], (sx * 0.1, 1, 0)), "snow_lit", fam="snow"))
    return parts


def railing(a, b):
    """A porch railing from a to b (x, z): a top rail with snow, a foot rail, balusters; one pale board further off."""
    lod = clay.LOD
    parts = []
    if lod == 0:
        parts.append(paint(span((a[0], DECK_Y + 0.98, a[1]), (b[0], DECK_Y + 0.98, b[1]), 0.15, 0.11, 0.03, "z- z+"), slot="trim"))
        parts.append(paint(span((a[0], DECK_Y + 0.20, a[1]), (b[0], DECK_Y + 0.20, b[1]), 0.09, 0.09, 0.0, "z- z+"), slot="trim"))
        L = math.hypot(b[0] - a[0], b[1] - a[1])
        nb = max(2, int(L / 0.62))
        dx, dz = (b[0] - a[0]) / L, (b[1] - a[1]) / L
        for i in range(nb):                                      # a baluster is two faces: the one toward the yard and one side
            t = (i + 0.5) / nb
            bl = sbox((a[0] + (b[0] - a[0]) * t, DECK_Y + 0.59, a[1] + (b[1] - a[1]) * t), (0.055, 0.36, 0.055), "y- y+")
            parts.append(paint(bl, slot="trim"))
        m = ((a[0] + b[0]) / 2, DECK_Y + 1.03, (a[1] + b[1]) / 2)
        parts.append(mound(m, (abs(b[0] - a[0]) / 2 * 0.9 + 0.09, 0.10, abs(b[1] - a[1]) / 2 * 0.9 + 0.09), 6, 2, 14, 0.012))
    elif lod == 1:
        parts.append(paint(span((a[0], DECK_Y + 0.58, a[1]), (b[0], DECK_Y + 0.58, b[1]), 0.07, 0.86, 0.0, "z- z+ y-"), slot="trim", slot2="fluff", mix=0.22))
    return parts


def swing():
    """The porch swing: a slatted seat for two on two ropes, a cushion in the door colour. It rocks (move1)."""
    lod = clay.LOD
    x, z, y = SWING[0], SWING[2], DECK_Y + 0.62
    if lod == 2:
        return mover([paint(sbox((x, y + 0.25, z - 0.1), (1.10, 0.30, 0.30)), slot="trim")], 1)
    parts = [paint(box((x, y, z), (1.10, 0.06, 0.36), 0.03), slot="trim")]
    parts.append(paint(box((x, y + 0.42, z - 0.36), (1.10, 0.36, 0.05), 0.03), slot="trim"))
    parts.append(paint(box((x, y + 0.11, z + 0.02), (0.92, 0.07, 0.28), 0.04, "y-"), slot="accent", slot2="fluff", mix=0.12, fam="wool"))
    for sx in (-1, 1):
        if lod < 2:
            parts.append(paint(sbox((x + sx * 1.10, y + 0.28, z - 0.02), (0.05, 0.05, 0.36)), slot="trim"))
            parts.append(paint(span((x + sx * 1.10, y + 0.28, z + 0.28), (x + sx * 1.10, SWING[1], z + 0.05), 0.045, 0.045, 0.0), "timber_light", fam="wood"))
            parts.append(paint(span((x + sx * 1.10, y + 0.75, z - 0.36), (x + sx * 1.10, SWING[1], z - 0.05), 0.045, 0.045, 0.0), "timber_light", fam="wood"))
    return mover(parts, 1)


def bench():
    """A bench by the wall on the other side of the door, a folded blanket on it."""
    lod = clay.LOD
    x, z = 5.0, Z0 + 0.48
    if lod == 1:
        return [paint(sbox((x, DECK_Y + 0.45, z - 0.05), (1.0, 0.45, 0.32), "y- z-"), "timber_light", fam="wood")]
    parts = [paint(box((x, DECK_Y + 0.52, z), (1.0, 0.06, 0.34), 0.03), "timber_light", fam="wood")]
    parts.append(paint(box((x, DECK_Y + 0.95, z - 0.30), (1.0, 0.30, 0.05), 0.03), "timber_light", fam="wood"))
    if lod == 0:
        for sx in (-1, 1):
            parts.append(paint(sbox((x + sx * 0.9, DECK_Y + 0.25, z), (0.06, 0.25, 0.30), "y-"), "timber", fam="wood"))
        parts.append(paint(box((x + 0.45, DECK_Y + 0.66, z + 0.02), (0.34, 0.09, 0.26), 0.05, "y-"), slot="accent", slot2="fluff", mix=0.2, fam="wool"))
    return parts


def big(lod):
    parts = deck(WRAP_X)
    for sx in (-1, 1):                                           # the deck goes on round both sides of the house
        cz = (WRAP_BACK + 0.35 + Z0) / 2
        parts.append(paint(bbox((sx * (HX + WRAP_X) / 2, DECK_Y / 2, cz), ((WRAP_X - HX) / 2, DECK_Y / 2, (Z0 - WRAP_BACK - 0.35) / 2), 0.0, "y- z+" + (" x-" if sx > 0 else " x+")), mixrole("timber_light", "timber", 0.4), fam="wood"))
        parts += lean_to(sx)
    parts += gable_roof(True)
    px = WRAP_X - 0.10
    for sx in (-1, 1):
        parts += post(sx * POST_X)
        parts += mast(sx * px, DECK_Y)                            # the corner post goes on up through the roof as a light mast
        for z in ((1.9, WRAP_BACK + 0.40) if lod < 2 else ()):
            parts.append(paint(box((sx * px, (DECK_Y + 2.80) / 2, z), (0.13, (2.80 - DECK_Y) / 2, 0.13), 0.04, "y- y+"), slot="trim"))
        if lod < 2:
            parts += railing((sx * (POST_X + 0.13), POST_Z), (sx * (px - 0.13), POST_Z))
            parts += railing((sx * px, POST_Z - 0.13), (sx * px, 2.03))
            parts += railing((sx * px, 1.77), (sx * px, WRAP_BACK + 0.53))
    parts += swing()
    if lod == 0:
        parts += bench()
    return parts


def build(lod, variant):
    parts = dict(stoop=stoop, lit=lit, big=big)[variant](lod)
    return finish(parts, ao_dist=0.9, lean_amount=0.02, seed=29, strength=0.6)


def motion(variant):
    if variant == "big":
        return {"move1": dict(kind="sway", pivot=list(SWING), axis=[1, 0, 0], deg=5, period=3.7, phase=0.2)}
    return {}


def sockets(variant):
    s = {k: SPOT[k] for k in ("ramp", "yard_0", "yard_1")}
    if variant != "stoop":                                       # lamps: the big one in the gable, one a post, the two walk lamps
        s["lamp_0"] = (0.0, 3.26, POST_Z + 0.26)
        xs = [-POST_X, POST_X]
        for i, x in enumerate(xs):
            s[f"lamp_{i + 1}"] = (x, 2.05, POST_Z + 0.30)
        mx = WRAP_X - 0.10 if variant == "big" else MAST_LIT
        s["lamp_5"], s["lamp_6"] = (-mx, MAST_H, MAST_Z), (mx, MAST_H, MAST_Z)
    return s
