"""The porch of a home: the deck the door opens on, the ramp down to the yard (every home has the ramp, at every
step), and what stands over it.

stoop  the Cozy Cabin: an open deck with two snow-capped newel posts and a small shingled hood over the door.
lit    Porch Lights: a gabled porch roof on two posts, a big hanging lamp in the gable and a lamp on each post.
big    Big Porch and Yard: the deck runs the whole width of the house under a long lean-to roof with the gable in
       its middle, four posts each with a lamp, and a railing with a snow-capped top rail.
The deck top, the ramp head and the two porch decoration spots are the same in all three (kitspec.HOUSE_SPOTS)."""
import math
import numpy as np
import clay
from clay import *
from _house import *

ASSET = dict(id="home_porch", cls="house_part", version=1, title="Home porch", variants=["stoop", "lit", "big"])
Z0, Z1 = K.HOUSE_FOOTPRINT["deck_z"]
DX = K.HOUSE_FOOTPRINT["deck_half_x"]
POST_X, POST_Z = 2.95, 5.36
RAMP_END, RAMP_HALF = 8.1, 1.15
G_HALF, G_EAVE, G_PEAK, G_FRONT = 3.45, 3.02, 4.12, 5.95          # the porch gable: half width, eave height, peak height, front edge
BIG_X = 5.12


def glow_block(c, h, lo="flame", hi="ember"):
    """A lamp's lit body: bright in the middle, amber toward top and bottom."""
    p = bbox(c, h, 0.03 if clay.LOD == 0 else 0.0, "y- y+")
    cy = c[1]
    return paint(p, lambda v: lerp(A(*P.ROLE_RGB[lo]), A(*P.ROLE_RGB[hi]), np.clip(np.abs(v[:, 1] - cy) / h[1], 0, 1)[:, None] * 0.6), fam="glow")


def lamp(c, s=1.0, hang=False):
    """A porch lamp with its lit body centred at c: iron cap and foot, snow on the cap."""
    x, y, z = c
    out = [glow_block(c, (0.13 * s, 0.19 * s, 0.13 * s))]
    if clay.LOD == 0:
        out.append(paint(cyl((x, y + 0.19 * s, z), 0.24 * s, 0.15 * s, 6, 0.05 * s), "iron", fam="metal"))
        out.append(paint(sbox((x, y - 0.22 * s, z), (0.15 * s, 0.04 * s, 0.15 * s)), "iron", fam="metal"))
        out.append(mound((x + 0.01, y + 0.30 * s, z), (0.20 * s, 0.11 * s, 0.20 * s), 6, 2, 3, 0.01))
    else:
        out.append(paint(sbox((x, y + 0.25 * s, z), (0.19 * s, 0.07 * s, 0.19 * s), "y-"), "iron", fam="metal"))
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
            parts.append(paint(span((sx * (RAMP_HALF + 0.07), DECK_Y + 0.03, Z1), (sx * (RAMP_HALF + 0.07), 0.04, RAMP_END), 0.14, 0.20, 0.04, "z-"), "timber", fam="wood"))
            tri = part([(sx * RAMP_HALF, DECK_Y - 0.05, Z1), (sx * RAMP_HALF, -0.0, RAMP_END), (sx * RAMP_HALF, 0.0, Z1)], [(sx, 0, 0)] * 3, [(0, 1, 2)])
            parts.append(paint(fix_winding(tri), "timber_dark", fam="wood"))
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
    parts.append(paint(box((0, by, POST_Z), ((BIG_X + 0.12) if big else (POST_X + 0.32), 0.13, 0.13), 0.04), slot="trim"))    # the beam
    if lod < 2:
        parts.append(roof_snow(Q(260, 100), porch_snow_field(big), (-G_HALF - 0.5, G_EAVE - 0.4, 3.0), (G_HALF + 0.5, G_PEAK + 0.6, G_FRONT + 0.5), vox=Q(0.07, 0.10), yfn=None))
        xs = np.linspace(-G_HALF + 0.3, G_HALF - 0.3, Q(7, 2))
        parts += icicles([(x, G_PEAK - (G_PEAK - G_EAVE) * abs(x) / G_HALF - 0.2, G_FRONT) for x in xs if abs(x) > 1.2], 5, 0.18, 0.45, 0.06)
    else:
        for sx in (-1, 1):
            parts.append(paint(quadpart([(0, G_PEAK + 0.18, zb + 0.6), (0, G_PEAK + 0.18, G_FRONT), (sx * G_HALF * 0.7, G_PEAK + 0.18 - (G_PEAK - G_EAVE) * 0.7, G_FRONT), (sx * G_HALF * 0.7, G_PEAK + 0.18 - (G_PEAK - G_EAVE) * 0.7, zb + 0.6)], (sx * 0.3, 0.95, 0)), "snow_lit", fam="snow"))
    # the big hanging lamp in the gable
    parts += lamp((0, 3.26, POST_Z + 0.26), 1.55, hang=False)
    return parts


def post(x, z=POST_Z, top=2.76, lamp_y=2.05):
    lod = clay.LOD
    parts = [paint(box((x, (DECK_Y + top) / 2, z), (0.13, (top - DECK_Y) / 2, 0.13), 0.04, "y- y+"), slot="trim")]
    if lod == 0:
        parts.append(paint(box((x, DECK_Y + 0.22, z), (0.19, 0.22, 0.19), 0.04, "y-"), slot="trim"))
        parts.append(paint(box((x, top - 0.10, z), (0.20, 0.08, 0.20), 0.03), slot="trim"))
    parts += lamp((x, lamp_y, z + 0.30), 1.0)
    if lod == 0:
        parts.append(paint(bbox((x, lamp_y + 0.36, z + 0.20), (0.03, 0.03, 0.12), 0.0, "z-"), "iron", fam="metal"))
    return parts


def stoop(lod):
    parts = deck(DX)
    for sx in (-1, 1):                                           # newel posts with a round snow cap
        parts.append(paint(box((sx * POST_X, DECK_Y + 0.55, POST_Z), (0.15, 0.55, 0.15), 0.05, "y-"), slot="trim"))
        if lod < 2:
            parts.append(mound((sx * POST_X, DECK_Y + 1.08, POST_Z), (0.24, 0.20, 0.24), Q(8, 6), Q(3, 2), 2 + sx, 0.015))
            parts.append(paint(span((sx * POST_X, DECK_Y + 0.80, POST_Z), (sx * POST_X, DECK_Y + 0.80, Z0 + 0.05), 0.09, 0.12, 0.03, "z- z+"), slot="trim"))
            parts.append(paint(span((sx * POST_X, DECK_Y + 0.38, POST_Z), (sx * POST_X, DECK_Y + 0.38, Z0 + 0.05), 0.07, 0.10, 0.0, "z- z+"), slot="trim"))
    # the door hood: a little shingled shelf on two brackets, with its own snow
    hy, hz, hw = 3.22, 3.55, 1.25
    top = quadpart([(-hw, hy + 0.34, Z0 + 0.05), (hw, hy + 0.34, Z0 + 0.05), (hw + 0.08, hy, hz), (-hw - 0.08, hy, hz)], (0, 0.95, 0.3))
    parts.append(paint(top, slot="legs", slot2="fluff", mix=0.1))
    und = quadpart([(-hw, hy + 0.22, Z0 + 0.05), (-hw - 0.08, hy - 0.10, hz), (hw + 0.08, hy - 0.10, hz), (hw, hy + 0.22, Z0 + 0.05)], (0, -0.95, -0.3))
    und["ao"] *= 0.7
    parts.append(paint(und, slot="trim"))
    parts.append(paint(box((0, hy - 0.05, hz), (hw + 0.10, 0.07, 0.05), 0.02), slot="trim"))
    if lod < 2:
        for sx in (-1, 1):
            parts.append(paint(span((sx * (hw - 0.12), hy - 0.85, Z0 + 0.08), (sx * (hw - 0.12), hy - 0.02, hz - 0.15), 0.09, 0.10, 0.03), slot="trim"))
            tri = part([(sx * (hw + 0.08), hy - 0.10, hz), (sx * hw, hy + 0.22, Z0 + 0.05), (sx * hw, hy + 0.34, Z0 + 0.05), (sx * (hw + 0.08), hy, hz)], [(sx, 0, 0)] * 4, [(0, 1, 2), (0, 2, 3)])
            parts.append(paint(fix_winding(tri), slot="trim"))
        parts.append(mound((0.05, hy + 0.14, (Z0 + hz) / 2 + 0.12), (hw + 0.02, 0.26, 0.58), Q(8, 6), Q(3, 2), 7, 0.03))
        parts += icicles([(x, hy - 0.10, hz) for x in (-0.9, -0.3, 0.45, 1.0)], 7, 0.15, 0.35, 0.05)
    else:
        parts.append(paint(quadpart([(-hw, hy + 0.5, Z0 + 0.1), (hw, hy + 0.5, Z0 + 0.1), (hw, hy + 0.2, hz), (-hw, hy + 0.2, hz)], (0, 0.95, 0.3)), "snow_lit", fam="snow"))
    return parts


def lit(lod):
    parts = deck(DX)
    parts += gable_roof(False)
    for sx in (-1, 1):
        parts += post(sx * POST_X)
    return parts


def big(lod):
    parts = deck(BIG_X + 0.08)
    # the long lean-to roof behind and beside the gable
    ya, yb, za, zb = 3.36, 2.98, 2.62, G_FRONT - 0.05
    n = Q(3, 2, 1)
    nrm = A(0, zb - za, ya - yb)
    nrm /= np.linalg.norm(nrm)
    for sx in (-1, 1):
        x0, x1 = sx * (G_HALF - 0.9), sx * (BIG_X + 0.42)
        for i in range(n):
            z0, z1 = za + (zb - za) * i / n, za + (zb - za) * (i + 1) / n
            y0, y1 = ya + (yb - ya) * i / n, ya + (yb - ya) * (i + 1) / n
            lip = 0.06 if lod < 2 else 0
            q = quadpart([(x0, y0, z0), (x0, y1 + lip * nrm[1], z1 + lip * nrm[2]), (x1, y1 + lip * nrm[1], z1 + lip * nrm[2]), (x1, y0, z0)], tuple(nrm))
            q["ao"] = np.array([0.7 if i else 1.0, 1.0, 1.0, 0.7 if i else 1.0])
            parts.append(paint(q, slot="legs", slot2="fluff", mix=0.08 + 0.1 * (i % 2)))
        und = quadpart([(x0, ya - 0.15, za), (x1, ya - 0.15, za), (x1, yb - 0.15, zb), (x0, yb - 0.15, zb)], tuple(-nrm))
        und["ao"] *= 0.7
        parts.append(paint(und, slot="trim"))
        side = quadpart([(x1, ya, za), (x1, yb, zb), (x1, yb - 0.15, zb), (x1, ya - 0.15, za)], (sx, 0, 0))
        parts.append(paint(side, slot="trim"))
        parts.append(paint(box(((sx * G_HALF + x1) / 2, yb - 0.06, zb + 0.02), (abs(x1 - sx * G_HALF) / 2, 0.11, 0.05), 0.02), slot="trim"))
        if lod < 2:                                              # snow on each wing: a long pillow, and icicles off its front
            parts.append(mound((sx * (G_HALF + BIG_X + 0.3) / 2, (ya + yb) / 2 - 0.02, (za + zb) / 2 + 0.25), ((BIG_X + 0.5 - G_HALF) / 2, 0.30, (zb - za) / 2 - 0.05), Q(8, 6), Q(3, 1), 12 + sx, 0.04))
            parts += icicles([(sx * x, yb - 0.14, zb + 0.02) for x in ((3.8, 4.35, 4.9) if lod == 0 else (4.3,))], 8 + sx, 0.16, 0.42, 0.055)
        else:
            parts.append(paint(quadpart([(sx * G_HALF, ya + 0.2, za + 0.6), (sx * G_HALF, yb + 0.25, zb - 0.3), (x1, yb + 0.25, zb - 0.3), (x1, ya + 0.2, za + 0.6)], (0, 1, 0.1)), "snow_lit", fam="snow"))
    parts += gable_roof(True)
    for sx in (-1, 1):
        parts += post(sx * POST_X)
        if lod < 2:
            parts += post(sx * BIG_X)
        else:
            parts.append(paint(sbox((sx * BIG_X, 1.5, POST_Z), (0.13, 1.25, 0.13), "y- y+"), slot="trim"))
        # railing: front between the inner and the outer post, and down the side to the wall
        runs = [((sx * (POST_X + 0.13), POST_Z), (sx * (BIG_X - 0.13), POST_Z)), ((sx * BIG_X, POST_Z - 0.13), (sx * BIG_X, Z0 + 0.06))]
        for (a, b) in runs:
            parts.append(paint(span((a[0], DECK_Y + 0.98, a[1]), (b[0], DECK_Y + 0.98, b[1]), 0.15, 0.11, 0.03, "z- z+"), slot="trim"))
            if lod == 0:
                parts.append(paint(span((a[0], DECK_Y + 0.20, a[1]), (b[0], DECK_Y + 0.20, b[1]), 0.09, 0.09, 0.0, "z- z+"), slot="trim"))
                L = math.hypot(b[0] - a[0], b[1] - a[1])
                nb = max(2, int(L / 0.42))
                for i in range(nb):
                    t = (i + 0.5) / nb
                    parts.append(paint(sbox((a[0] + (b[0] - a[0]) * t, DECK_Y + 0.59, a[1] + (b[1] - a[1]) * t), (0.05, 0.36, 0.05), "y- y+"), slot="trim"))
                m = ((a[0] + b[0]) / 2, DECK_Y + 1.03, (a[1] + b[1]) / 2)
                parts.append(mound(m, (abs(b[0] - a[0]) / 2 * 0.9 + 0.09, 0.10, abs(b[1] - a[1]) / 2 * 0.9 + 0.09), 6, 2, 14, 0.012))
            else:                                                # mid and far: the balusters are one pale board
                parts.append(paint(span((a[0], DECK_Y + 0.55, a[1]), (b[0], DECK_Y + 0.55, b[1]), 0.05, 0.62, 0.0, "z- z+"), slot="trim", slot2="fluff", mix=0.25))
    return parts


def build(lod, variant):
    parts = dict(stoop=stoop, lit=lit, big=big)[variant](lod)
    return finish(parts, ao_dist=0.9, lean_amount=0.02, seed=29, strength=0.6)


def sockets(variant):
    s = {k: SPOT[k] for k in ("ramp", "yard_0", "yard_1")}
    if variant != "stoop":                                       # lamps: the big one in the gable, then one a post
        s["lamp_0"] = (0.0, 3.26, POST_Z + 0.26)
        xs = [-POST_X, POST_X] + ([-BIG_X, BIG_X] if variant == "big" else [])
        for i, x in enumerate(xs):
            s[f"lamp_{i + 1}"] = (x, 2.05, POST_Z + 0.30)
    return s
