"""The roof of a home. Every roof is built with y = 0 at the wall top, so one file fits the one-storey and the
two-storey body; it brings the gable walls under it, its snow, its icicles and its chimney.

plain      the Cozy Cabin's roof: shingles (slot legs), a thick snow blanket, a brick chimney.
star       the Star Roof step: the same roof with a dormer whose window is a lit star, a big glowing star on a
           mast at the ridge, and small lit stars along the front edge.
The six special roofs a child buys once the Star Roof is earned (decision D99), swapped freely:
candy      red and cream candy stripes, a twisted peppermint chimney, a big lolly on the ridge.
rainbow    seven bands of colour from the ridge down, a cloud of snow on the ridge.
toadstool  one big round red cap with pale spots: the outline is a mushroom.
aurora     a night-blue roof with ribbons of northern lights that glow at night, and a moon on the ridge.
icecrown   a roof of ice with a crown of ice points along the ridge.
woolhat    a knitted hat: ribbed cuff along the eave, stripes, and a huge pom-pom on top."""
import math
import numpy as np
import clay
from clay import *
from _house import *

ASSET = dict(id="home_roof", cls="house_part", version=2, title="Home roof",
             variants=["plain", "star", "candy", "rainbow", "toadstool", "aurora", "icecrown", "woolhat"])
RIDGE = ROOF_RISE + ROOF_EAVE
STAR_Y = RIDGE + 1.55 + 2.15 + 1.25                               # the middle of the Star Roof's big star
EAVE_Z = ROOF_RUN


def star_part(c, r, depth=0.10, points=5, inner=0.46, face=(0, 0, 1), rot=0.0):
    """A fat five-point star standing in the XY plane, centre c: front and back fans, raised in the middle."""
    V, N, T = [], [], []
    ring = []
    for i in range(points * 2):
        a = rot + math.pi / 2 + i * math.pi / points
        rr = r if i % 2 == 0 else r * inner
        ring.append((math.cos(a) * rr, math.sin(a) * rr))
    n = len(ring)
    for sz in (1, -1):
        base = len(V)
        V.append((0, 0, sz * depth)); N.append((0, 0, sz))
        for (x, y) in ring:
            V.append((x, y, 0.0)); N.append((x / r * 0.9, y / r * 0.9, sz * 0.55))
        for i in range(n):
            T.append((base, base + 1 + i, base + 1 + (i + 1) % n))
    N = np.array(N, float)
    p = fix_winding(part(np.array(V), N / np.linalg.norm(N, axis=1, keepdims=True), T))
    return xf(p, c)


def glow_star(c, r, depth=0.10, rot=0.0):
    p = star_part(c, r, depth, rot=rot)
    cc, ce = A(*P.ROLE_RGB["flame"]), A(*P.ROLE_RGB["gold"])
    d = np.linalg.norm(p["v"][:, :2] - A(c[0], c[1]), axis=1) / r
    return paint(p, lambda v: lerp(cc, ce, np.clip(d, 0, 1)[:, None] * 0.8), fam="glow")


def slopes(courses, colour_fn=None, slot="legs", nx=None, fam="clay", lip=0.07):
    """Both slopes of the shared roof, painted."""
    out = []
    for side in (1, -1):
        s = roof_slope(courses if side > 0 or clay.LOD > 0 else max(3, courses // 2), nx=nx or Q(4, 2, 1), side=side, lip=lip if clay.LOD < 2 else 0.0)
        if colour_fn is None:
            k = 0.05 + 0.16 * noise(s["v"] * A(0.6, 1.0, 1.0), 0.9, 5)
            paint(s, slot=slot, slot2="fluff", mix=k, fam=fam)
        else:
            colour_fn(s)
        out.append(s)
    return out


def ridge_cap(slot="legs", colour=None):
    r = span((-ROOF_OVER_X - 0.08, RIDGE + 0.03, 0), (ROOF_OVER_X + 0.08, RIDGE + 0.03, 0), 0.38, 0.23, 0.085)
    return paint(r, colour, fam="clay") if colour else paint(r, slot=slot, slot2="fluff", mix=0.22)


def barge_boards():
    """The trim boards that run up the two gable ends under the roof edge (slot trim)."""
    out = []
    if clay.LOD == 2:
        return out
    zs = np.linspace(0, ROOF_RUN, Q(5, 3) + 1)
    for sx in (-1, 1):
        for side in (1, -1):
            for i in range(len(zs) - 1):
                a = (sx * (ROOF_OVER_X + 0.03), float(roof_y(zs[i])) - 0.20, zs[i] * side)
                b = (sx * (ROOF_OVER_X + 0.03), float(roof_y(zs[i + 1])) - 0.20, zs[i + 1] * side)
                out.append(paint(span(a, b, 0.10, 0.30, 0.03, "z- z+"), slot="trim"))
    return out


def eave_icicles(seed=2, n=None, x0=-5.3, x1=5.3):
    n = n or Q(15, 8, 0)
    if not n:
        return []
    xs = np.linspace(x0, x1, n) + (noise(np.stack([np.linspace(0, 9, n), np.zeros(n), np.zeros(n)], 1), 0.7, seed) - 0.5) * 0.4
    return icicles([(x, float(roof_y(ROOF_RUN)) - ROOF_THICK + 0.05, ROOF_RUN - 0.05) for x in xs], seed)


def base_roof(courses, snow_tris, cover=0.36, slot="legs", colour_fn=None, snow=True, chim=True, seed=5, rolls=((-3.7, 1.2), (1.0, 1.5), (4.5, 0.7))):
    lod = clay.LOD
    parts = slopes(courses, colour_fn, slot)
    parts += [gable_wall(-1, 5), gable_wall(1, 6)]
    parts += barge_boards()
    if lod < 2:
        parts.append(ridge_cap(slot))
    top = RIDGE
    if chim:
        c, top = chimney()
        parts += c
    if snow:
        if lod < 2:
            parts.append(roof_snow(snow_tris, roof_snow_field(cover=cover, seed=seed, rolls=rolls), vox=Q(0.075, 0.10)))
        else:                                                    # far: one slab of snow over the ridge
            for side in (1, -1):
                zz = np.array([0.0, ROOF_RUN * cover])
                yy = roof_y(zz) + 0.22
                parts.append(paint(quadpart([(-ROOF_OVER_X, yy[0], 0), (ROOF_OVER_X, yy[0], 0), (ROOF_OVER_X - 0.3, yy[1], zz[1] * side), (-ROOF_OVER_X + 0.3, yy[1], zz[1] * side)], (0, 0.7, 0.7 * side)), "snow_lit", fam="snow"))
        parts += eave_icicles(seed)
    return parts, top


# ---------------------------------------------------------------------------------------------------------------
def plain(lod):
    parts, top = base_roof(Q(7, 4, 2), Q(900, 340, 0))
    return parts


def star(lod):
    parts, top = base_roof(Q(7, 4, 2), Q(400, 145, 0), cover=0.30, rolls=((-4.1, 0.9), (4.3, 0.9)))
    # the dormer: a little house on the front slope with a lit star for a window
    dz0, dy0 = 1.15, float(roof_y(2.3)) - 0.1
    dw, dh, zf = 1.05, 1.25, 2.55
    ytop = dy0 + dh
    parts.append(wall_paint(box((0, dy0 + dh / 2, (dz0 + zf) / 2), (dw, dh / 2, (zf - dz0) / 2), 0.04, "y- z-"), 7))
    for sx in (-1, 1):                                           # the dormer's own two slopes (slot legs) and its snow
        a = (0, ytop + 0.78, zf + 0.22)
        V = [(0, ytop + 0.78, dz0 - 0.5), (0, ytop + 0.78, zf + 0.24), (sx * (dw + 0.30), ytop - 0.12, zf + 0.24), (sx * (dw + 0.30), ytop - 0.12, dz0 + 0.3)]
        parts.append(paint(quadpart(V, (sx * 0.6, 0.8, 0)), slot="legs", slot2="fluff", mix=0.12))
        if lod < 2:
            V2 = [(0, ytop + 0.62, dz0 - 0.4), (0, ytop + 0.62, zf + 0.2), (sx * (dw + 0.26), ytop - 0.24, zf + 0.2), (sx * (dw + 0.26), ytop - 0.24, dz0 + 0.4)]
            parts.append(paint(quadpart(V2, (-sx * 0.6, -0.8, 0)), slot="trim"))
            parts.append(paint(span((0, ytop + 0.70, zf + 0.26), (sx * (dw + 0.30), ytop - 0.20, zf + 0.26), 0.09, 0.22, 0.03), slot="trim"))
    tri = part([(-dw, ytop, zf), (dw, ytop, zf), (0, ytop + 0.70, zf)], [(0, 0, 1)] * 3, [(0, 1, 2)])
    parts.append(wall_paint(fix_winding(tri), 7))
    if lod < 2:
        parts.append(mound((0, ytop + 0.74, (dz0 + zf) / 2 + 0.2), (0.55, 0.26, (zf - dz0) / 2 + 0.25), Q(8, 6), Q(3, 2), 8, 0.03))
        ring = lathe([(0.60, 0.0), (0.72, 0.03), (0.74, 0.12), (0.62, 0.14)], Q(10, 8))
        parts.append(paint(xf(ring, (0, dy0 + 0.72, zf + 0.0), rot=(math.pi / 2, 0, 0)), slot="trim"))
        parts.append(paint(disc((0, dy0 + 0.72, zf + 0.05), 0.62, Q(10, 8)), mixrole("night_blue", "plum", 0.4)))
    parts.append(glow_star((0, dy0 + 0.72, zf + 0.09), 0.56, 0.07))
    # the star tower: a little belfry astride the ridge with a steep cap, and the big lit star on its tip.
    # This is the Star Roof's outline: nobody mistakes it for the plain roof, from any side.
    th, ty = 0.82, RIDGE + 1.55
    tw = box((0, (RIDGE - 0.9 + ty) / 2, 0), (th, (ty - RIDGE + 0.9) / 2, th), 0.05, "y- y+")
    parts.append(wall_paint(tw, 8))
    for sx in (-1, 1):
        for sz in (-1, 1):
            if lod == 0 or sz > 0:
                parts.append(paint(sbox((sx * th, (RIDGE + ty) / 2 - 0.2, sz * th), (0.10, (ty - RIDGE) / 2 + 0.3, 0.10), "y- y+"), slot="trim"))
    parts.append(paint(box((0, ty + 0.05, 0), (th + 0.22, 0.09, th + 0.22), 0.03), slot="trim"))
    cap_h = 2.15
    cp = lathe([(th * 1.72, ty + 0.11), (th * 1.00, ty + 0.50), (th * 0.44, ty + cap_h * 0.62), (0.0, ty + cap_h)] if lod < 2 else [(th * 1.66, ty + 0.12), (0.0, ty + cap_h)], 4, (0, 0, 0))
    cp = turn(cp, math.pi / 4)
    parts.append(paint(cp, slot="legs", slot2="fluff", mix=0.10 + 0.12 * noise(cp["v"], 0.6, 3)))
    if lod < 2:
        sn = turn(lathe([(th * 1.02, ty + 0.66), (th * 0.56, ty + cap_h * 0.66), (0.0, ty + cap_h + 0.05)], 4), math.pi / 4)
        sn["v"][:, 1] -= noise(sn["v"], 0.45, 6) * 0.30 * (sn["v"][:, 1] < ty + 1.0)
        parts.append(paint(sn, "snow_lit", fam="snow"))
        if lod == 0:
            ring = lathe([(0.40, 0.0), (0.50, 0.02), (0.52, 0.10), (0.42, 0.12)], 10)
            parts.append(paint(xf(ring, (0, RIDGE + 0.85, th + 0.0), rot=(math.pi / 2, 0, 0)), slot="trim"))
    parts.append(paint(disc((0, RIDGE + 0.85, th + 0.06), 0.42, Q(10, 8, 6)), lambda v: lerp(A(*P.ROLE_RGB["flame"]), A(*P.ROLE_RGB["window_glow"]), 0.5), fam="glow"))
    parts.append(paint(cyl((0, ty + cap_h - 0.25, 0), 0.07, 0.75, Q(6, 4, 3)), "brass", fam="metal"))
    parts.append(mover(glow_star((0, STAR_Y, 0), 1.12, 0.24, rot=0.0), 1))
    if lod < 2:                                                  # small lit stars along the front edge
        for i, x in enumerate((-4.6, -3.2, 3.2, 4.6) if lod == 0 else ()):
            parts.append(glow_star((x, float(roof_y(ROOF_RUN)) - 0.36, ROOF_RUN + 0.08), 0.26, 0.05, rot=0.3 * i))
    return parts


def candy(lod):
    red, cream = A(*P.ROLE_RGB["barn_red"]), A(*P.ROLE_RGB["cream"])
    parts = []
    n = 8                                                        # eight stripes a slope, each its own panel: hard candy edges
    xs = np.linspace(-ROOF_OVER_X, ROOF_OVER_X, n + 1)
    for side in (1, -1):
        for i in range(n):
            pn = roof_slope(Q(6, 2, 1) if side > 0 or lod > 0 else 3, x0=xs[i], x1=xs[i + 1], nx=1, side=side, lip=0.07 if lod < 2 else 0.0,
                            rake=(i == 0, i == n - 1), under=False)
            parts.append(paint(pn, lerp(red, A(*P.ROLE_RGB["rose"]), 0.12) if i % 2 == 0 else cream, fam="gloss"))
        und = roof_slope(1, nx=1, side=side, lip=0.0, rake=(False, False))
        und["t"] = und["t"][-4:]                                 # only the underside of the whole slope
        parts.append(paint(compact(und), "cream"))
    parts += [gable_wall(-1, 5), gable_wall(1, 6)] + barge_boards()
    if lod < 2:
        parts.append(ridge_cap(colour="cream"))
        parts.append(roof_snow(Q(620, 220), roof_snow_field(cover=0.22, thick=0.26, rolls=((4.2, 0.9),), seed=9), vox=Q(0.075, 0.10)))
    parts += eave_icicles(9)
    # a twisted peppermint chimney
    cx, cz, h0, h1 = 2.9, -0.55, float(roof_y(1.0)) - 0.3, RIDGE + 1.3
    seg = Q(10, 7, 5)
    ch = lathe([(0.50, h0), (0.47, h1 - 0.1), (0.58, h1), (0.42, h1 + 0.09)], seg, (cx, 0, cz))
    ang = np.arctan2(ch["v"][:, 0] - cx, ch["v"][:, 2] - cz) + ch["v"][:, 1] * 1.6
    kk = (np.sin(ang * 3) > 0)[:, None]
    parts.append(paint(ch, lambda v: np.where(kk, red, cream), fam="gloss"))
    if lod < 2:
        parts.append(mound((cx, h1 + 0.06, cz), (0.50, 0.23, 0.50), Q(8, 6), Q(3, 2), 4, 0.032))
    # the lolly on the ridge: a flat swirl disc on a stick
    lx = -2.3
    parts.append(paint(cyl((lx, RIDGE - 0.05, 0), 0.065, 1.2, Q(6, 4, 3)), "cream", fam="gloss"))
    for sz in (1, -1):
        d = disc((lx, RIDGE + 1.95, sz * 0.11), 0.92, Q(14, 10, 7), (0, 0, sz))
        dd = d["v"] - A(lx, RIDGE + 1.95, sz * 0.11)
        sw = np.sin(np.arctan2(dd[:, 1], dd[:, 0] * sz) * 3 + np.hypot(dd[:, 0], dd[:, 1]) * 3.0) > 0
        d["n"] = d["n"] * 0.8 + dd / 0.92 * 0.6
        d["n"] /= np.linalg.norm(d["n"], axis=1, keepdims=True)
        parts.append(mover(paint(d, lambda v: np.where(sw[:, None], red, cream), fam="gloss"), 1))
    rim = lathe([(0.92, -0.11), (0.99, 0.0), (0.92, 0.11)] if lod < 2 else [(0.92, -0.11), (0.92, 0.11)], Q(14, 10, 7))
    parts.append(mover(paint(xf(rim, (lx, RIDGE + 1.95, 0), rot=(math.pi / 2, 0, 0)), "barn_red", fam="gloss"), 1))
    return parts


def rainbow(lod):
    bands = ["barn_red", "carrot", "gold", "leaf", "teal", "sky_blue", "plum"]

    def paint_bands(s):
        t = np.clip(np.abs(s["v"][:, 2]) / ROOF_RUN, 0, 0.999)
        i = np.floor(t * 7 + 0.02).astype(int).clip(0, 6)
        cols = np.array([P.ROLE_RGB[b] for b in bands])
        paint(s, lambda v: cols[i], fam="clay")
    parts = slopes(7, paint_bands, nx=Q(3, 2, 1))                 # seven courses: one colour each, at every level
    parts += [gable_wall(-1, 5), gable_wall(1, 6)] + barge_boards()
    if lod < 2:                                                  # clouds of snow sit on the ridge ends; the bands stay clear
        def cloud(p):
            d = 9.0
            for (x, y, z, r) in ((-4.6, 0.25, 0.0, 0.85), (-3.7, 0.45, 0.25, 0.75), (-5.2, 0.05, 0.5, 0.6), (-4.2, 0.0, 0.9, 0.55),
                                 (4.4, 0.25, 0.0, 0.80), (5.1, 0.1, 0.4, 0.6), (3.6, 0.4, -0.1, 0.62)):
                d = smin(d, np.linalg.norm((p - A(x, RIDGE + y, z)) * A(1, 1.25, 1), axis=1) - r, 0.25)
            return d
        c = mesh(handmade(cloud, 0.03, 0.6, 4), (-6.3, RIDGE - 1.0, -1.4), (6.3, RIDGE + 1.6, 1.9), Q(520, 240), vox=Q(0.075, 0.10))
        c = drop_hidden(c, lambda v: (v[:, 1] - roof_y(np.abs(v[:, 2]))) + 0.05, 0.0)
        parts.append(shade(paint(c, "snow_lit", fam="snow"), 0.86, 1.0))
    parts += eave_icicles(3, Q(9, 5, 0))
    c, top = chimney()
    return parts + c


def toadstool(lod):
    """One big cap: a dome that hangs well over the walls, red with pale raised spots; a snow cap on the crown."""
    seg, rings = Q(20, 12, 8), Q(7, 4, 3)
    RX, RZ, HH = 6.3, 4.1, 3.9

    def cap_y(r):                                                # r = 0 middle .. 1 rim
        return -0.55 + HH * (1 - r ** 2.3) ** 0.8

    prof = [(0.80, -0.50), (0.93, -0.62), (1.0, -0.52)] + [(math.cos(math.pi / 2 * j / rings), cap_y(math.cos(math.pi / 2 * j / rings))) for j in range(1, rings + 1)]
    prof[-1] = (0.0, cap_y(0.0))
    cp = lathe(prof, seg, (0, 0, 0), (RX, RZ))
    red = A(*P.ROLE_RGB["barn_red"])
    k = 0.04 + 0.12 * noise(cp["v"], 1.6, 3)
    paint(cp, slot="legs", slot2="fluff", mix=k, fam="gloss")
    under = cp["v"][:, 1] < -0.45
    paint(cp, "cream", where=lambda v: (v[:, 1] < -0.49) & (np.hypot(v[:, 0] / RX, v[:, 2] / RZ) < 0.95), fam="clay")
    parts = [cp]
    und = lathe([(0.0, -0.1), (0.80, -0.50)], Q(14, 10, 6), (0, 0, 0), (RX, RZ))    # the gills: a pale underside, closed to the walls
    und["n"][:] = A(0, -1, 0)
    und["ao"] *= 0.8
    parts.append(paint(fix_winding(und), "cream"))
    if lod < 2:                                                  # the wall under a cap is round: a pale stalk ring hides the corners
        parts.append(wall_paint(bbox((0, -0.05, 0), (HX, 0.30, HZ), 0.0, "y- y+"), 5))
    spots = [(-3.6, 1.7, 0.95), (-1.0, 2.6, 0.80), (1.9, 1.9, 1.0), (4.4, 0.9, 0.7), (-5.0, 0.2, 0.6), (0.3, 0.9, 0.62), (3.3, -1.9, 0.8), (-2.6, -2.2, 0.9), (0.9, -3.0, 0.6), (-0.9, -0.6, 0.7)]
    for i, (x, z, r) in enumerate(spots if lod == 0 else spots[:7] if lod == 1 else spots[:5]):
        rr = math.hypot(x / RX, z / RZ)
        y = cap_y(min(rr, 0.98))
        e = 0.02
        nx = (cap_y(min(math.hypot((x - e) / RX, z / RZ), 0.99)) - cap_y(min(math.hypot((x + e) / RX, z / RZ), 0.99))) / (2 * e)
        nz = (cap_y(min(math.hypot(x / RX, (z - e) / RZ), 0.99)) - cap_y(min(math.hypot(x / RX, (z + e) / RZ), 0.99))) / (2 * e)
        n = A(nx, 1, nz)
        n /= np.linalg.norm(n)
        sp = lathe([(1.0, -0.04), (0.92, 0.07), (0.55, 0.13), (0.0, 0.15)] if lod == 0 else [(1.0, 0.03), (0.0, 0.12)], Q(8, 6, 5))
        sp["v"] *= A(r, 1, r)
        ax = np.cross(A(0, 1, 0), n)
        an = math.acos(np.clip(n[1], -1, 1))
        if np.linalg.norm(ax) > 1e-6:
            ax /= np.linalg.norm(ax)
            Kx = A([0, -ax[2], ax[1]], [ax[2], 0, -ax[0]], [-ax[1], ax[0], 0])
            R = np.eye(3) + math.sin(an) * Kx + (1 - math.cos(an)) * Kx @ Kx
            sp["v"], sp["n"] = sp["v"] @ R.T, sp["n"] @ R.T
        sp["v"] += A(x, y, z)
        parts.append(paint(sp, "cream", fam="gloss"))
    if lod < 2:
        parts.append(mound((0.3, cap_y(0.25) - 0.02, -0.1), (2.3, 0.55, 1.6), Q(10, 8), Q(3, 2), 6, 0.06))
        xs = np.linspace(-4.6, 4.6, Q(11, 6))
        parts += icicles([(x, -0.55, RZ * math.sqrt(max(0.0, 1 - (x / RX) ** 2)) * 0.97) for x in xs], 6)
    # the chimney is a small mushroom
    cx, cz = 3.3, -0.9
    y0 = cap_y(math.hypot(cx / RX, cz / RZ)) - 0.3
    parts.append(paint(cyl((cx, y0, cz), 0.30, 1.15, Q(8, 6, 5), 0.24), "cream"))
    mc = lathe([(0.62, y0 + 1.02), (0.66, y0 + 1.12), (0.50, y0 + 1.40), (0.0, y0 + 1.52)], Q(10, 8, 5), (cx, 0, cz))
    parts.append(paint(mc, slot="legs", fam="gloss"))
    return parts


def aurora(lod):
    nb, nv = A(*P.ROLE_RGB["night_blue"]), A(*P.ROLE_RGB["night_violet"])
    g, v2, tl = A(*P.ROLE_RGB["aurora_green"]), A(*P.ROLE_RGB["aurora_violet"]), A(*P.ROLE_RGB["teal"])

    def night(s):
        k = noise(s["v"], 1.4, 3)[:, None]
        paint(s, lambda v: lerp(nb, nv, k * 0.7), fam="gloss")
    parts = slopes(Q(6, 4, 2), night)
    parts += [gable_wall(-1, 5), gable_wall(1, 6)] + barge_boards()
    # ribbons of light laid on the front slope: three wavy bands that glow
    nseg = Q(14, 8, 4)
    for bi, (z0, amp, wdt, ph, ca, cb) in enumerate(((0.95, 0.30, 0.50, 0.3, g, tl), (1.85, 0.36, 0.42, 1.9, tl, v2), (2.65, 0.24, 0.34, 3.4, v2, g))):
        if lod == 2 and bi == 2:
            continue
        xs = np.linspace(-ROOF_OVER_X + 0.25, ROOF_OVER_X - 0.25, nseg + 1)
        V, N, C, T = [], [], [], []
        for j, x in enumerate(xs):
            zc = z0 + amp * math.sin(x * 0.95 + ph) + 0.10 * math.sin(x * 2.3 + ph * 2)
            ww = wdt * (0.75 + 0.35 * math.sin(x * 1.4 + ph * 3))
            for e, zz in enumerate((zc - ww, zc + ww)):
                zz = float(np.clip(zz, 0.12, ROOF_RUN - 0.1))
                V.append((x, float(roof_y(zz)) + 0.11, zz)); N.append((0, 0.75, 0.66))
                t = j / nseg
                C.append(lerp(lerp(ca, cb, t), nb, 0.55 if e == 0 else 0.0))    # the upper edge fades into the night roof
        for j in range(nseg):
            q = j * 2
            T += [(q, q + 2, q + 1), (q + 1, q + 2, q + 3)]
        rb = fix_winding(part(np.array(V), np.array(N), T))
        C = np.array(C)
        parts.append(paint(rb, lambda v: C, fam="glow"))
    if lod < 2:
        parts.append(ridge_cap(colour="night_violet"))
        parts.append(roof_snow(Q(520, 200), roof_snow_field(cover=0.16, thick=0.24, rolls=((4.3, 0.9),), seed=12, edge_wave=0.12), vox=Q(0.075, 0.10)))
        for i, (x, z) in enumerate(((-4.3, 0.5), (-1.2, 2.95), (2.4, 0.45), (4.6, 2.3), (0.6, 1.45)) if lod == 0 else ((-4.3, 0.5), (2.4, 0.45))):
            parts.append(xf(glow_star((0, 0, 0), 0.20, 0.04, rot=i), (x, float(roof_y(z)) + 0.16, z), rot=(-0.75, 0, 0)))
    parts += eave_icicles(12, Q(11, 6, 0))
    # a crescent moon on the ridge
    mx = -2.2
    parts.append(paint(cyl((mx, RIDGE - 0.05, 0), 0.06, 0.8, Q(6, 4, 3)), "iron", fam="metal"))
    seg = Q(12, 8, 6)
    V, N, T = [], [], []
    for sz in (1, -1):
        base = len(V)
        for j in range(seg + 1):
            a = -2.2 + 4.4 * j / seg                             # the outer arc
            xo, yo = math.cos(a) * 0.95, math.sin(a) * 0.95
            xi, yi = 0.42 + math.cos(a) * 0.80 * (0.98), math.sin(a) * 0.80
            w = math.sin(math.pi * j / seg)
            V.append((-xo, yo, sz * 0.02)); N.append((-xo, yo, sz * 0.6))
            V.append((-(xo * (1 - w) + xi * w), yo * (1 - w * 0.12), sz * (0.02 + 0.12 * w))); N.append((0.3, 0, sz))
        for j in range(seg):
            q = base + j * 2
            T += [(q, q + 1, q + 2), (q + 1, q + 3, q + 2)]
    V = np.array(V)
    inner = np.array(V)
    N = np.array(N, float)
    mn = fix_winding(part(V, N / np.linalg.norm(N, axis=1, keepdims=True), T))
    mn = xf(mn, (mx, RIDGE + 1.62, 0), rot=(0, 0, -0.35))
    parts.append(paint(mn, lambda v: lerp(A(*P.ROLE_RGB["flame"]), A(*P.ROLE_RGB["cream"]), 0.35), fam="glow"))
    c, top = chimney()
    return parts + c


def icecrown(lod):
    ice, deep, lit = A(*P.ROLE_RGB["ice"]), A(*P.ROLE_RGB["ice_deep"]), A(*P.ROLE_RGB["snow_lit"])

    def icy(s):
        t = np.clip(np.abs(s["v"][:, 2]) / ROOF_RUN, 0, 1)[:, None]
        k = noise(s["v"], 0.9, 8)[:, None]
        paint(s, lambda v: lerp(lerp(deep, ice, 0.25 + 0.75 * t), lit, 0.25 * k), fam="ice")
    parts = slopes(Q(6, 4, 2), icy)
    parts += [gable_wall(-1, 5), gable_wall(1, 6)] + barge_boards()
    xs = [-4.9, -3.7, -2.5, -1.25, 0.0, 1.25, 2.5, 3.7, 4.9]
    hs = [1.0, 1.5, 1.15, 1.9, 2.6, 1.9, 1.15, 1.5, 1.0]
    for i, (x, h) in enumerate(zip(xs, hs)):
        if lod == 2 and i % 2:
            continue
        seg = Q(5, 4, 4)
        r = 0.36 + 0.10 * (h / 2.6)
        sp = lathe([(r * 0.85, -0.35), (r, 0.05), (r * 0.55, h * 0.55), (0.0, h)], seg, (x, RIDGE, 0), (1.0, 0.8))
        yy = (sp["v"][:, 1] - RIDGE) / h
        parts.append(paint(sp, lambda v: lerp(deep, lit, np.clip(yy, 0, 1)[:, None] ** 0.7), fam="ice"))
        if lod < 2 and i % 2 == 0:                               # a lit jewel at the foot of every other point
            parts.append(paint(ball((x, RIDGE + 0.05, 0.42), 0.17, Q(6, 5), Q(4, 3)), "flame" if i != 4 else "aurora_green", fam="glow"))
    if lod < 2:
        parts.append(roof_snow(Q(520, 200), roof_snow_field(cover=0.22, thick=0.24, rolls=((-3.9, 1.1), (3.6, 1.2)), seed=14, edge_wave=0.15), vox=Q(0.075, 0.10)))
    parts += eave_icicles(14, Q(19, 10, 0))
    if lod < 2:
        for i, x in enumerate(np.linspace(-5.0, 5.0, Q(6, 4))):   # big icicles: this roof drips ice
            parts.append(paint(spike((x, float(roof_y(ROOF_RUN)) - 0.15, ROOF_RUN - 0.06), (x + 0.03, float(roof_y(ROOF_RUN)) - 1.2 - 0.3 * (i % 2), ROOF_RUN - 0.04), 0.14, 5), lambda v: lerp(ice, lit, 0.3), fam="ice"))
    return parts


def woolhat(lod):
    """A knitted hat pulled over the house: stripes in the roof colour and the trim colour, a thick ribbed cuff along
    both eaves, and a pom-pom as big as a snowman on top."""
    def knit(s):
        t = np.abs(s["v"][:, 2]) / ROOF_RUN
        band = ((t > 0.30) & (t < 0.44)) | ((t > 0.56) & (t < 0.62))
        k = 0.06 + 0.14 * noise(s["v"] * A(3.0, 1, 1), 0.35, 3)
        paint(s, slot="legs", slot2="fluff", mix=k, fam="wool")
        paint(s, slot="trim", slot2="fluff", mix=k, fam="wool", where=band)
    parts = slopes(Q(8, 4, 2), knit, nx=Q(3, 2, 1), lip=0.05)
    parts += [gable_wall(-1, 5), gable_wall(1, 6)]
    for side in (1, -1):                                         # the cuff: a fat roll with ribs
        z = (ROOF_RUN + 0.02) * side
        y = float(roof_y(ROOF_RUN)) + 0.02
        n = Q(16, 8, 1)
        if lod == 2:
            parts.append(paint(span((-ROOF_OVER_X - 0.1, y, z), (ROOF_OVER_X + 0.1, y, z), 0.7, 0.6, 0.0), slot="trim", fam="wool"))
            continue
        xs = np.linspace(-ROOF_OVER_X - 0.12, ROOF_OVER_X + 0.12, n + 1)
        for i in range(n):
            rb = sbox(((xs[i] + xs[i + 1]) / 2, y, z), ((xs[i + 1] - xs[i]) / 2 - 0.012, 0.34, 0.34), "y-" if side > 0 else "")
            rb["v"][:, 1] += 0.0
            parts.append(paint(rb, slot="trim", slot2="fluff", mix=0.10 + 0.12 * (i % 2), fam="wool"))
    # the pom-pom
    px = 0.0
    pm = ball((px, RIDGE + 1.10, 0), 1.32, Q(14, 10, 7), Q(9, 6, 4))
    wobble(pm, 0.10, 0.33, 5)
    k = 0.15 + 0.5 * noise(pm["v"], 0.30, 9)
    parts.append(shade(paint(pm, slot="trim", slot2="fluff", mix=k, fam="wool"), 0.78, 1.0))
    if lod < 2:
        parts.append(mound((px + 0.1, RIDGE + 2.0, 0.05), (0.95, 0.5, 0.95), Q(10, 8), Q(3, 2), 6, 0.05))
        parts.append(roof_snow(Q(420, 180), roof_snow_field(cover=0.20, thick=0.22, rolls=(), seed=16, edge_wave=0.20, back=False), vox=Q(0.075, 0.10)))
    return parts


MAKERS = dict(plain=plain, star=star, candy=candy, rainbow=rainbow, toadstool=toadstool, aurora=aurora, icecrown=icecrown, woolhat=woolhat)


def build(lod, variant):
    parts = MAKERS[variant](lod)
    return finish(parts, ao_dist=1.2, seed=23, fade=(0.3, 1.6), ground=None, strength=0.6)


def motion(variant):
    if variant == "star":                                        # the big star rocks on its mast
        return {"move1": dict(kind="sway", pivot=[0.0, round(STAR_Y - 1.0, 3), 0.0], axis=[0, 0, 1], deg=8, period=3.4, phase=0.0)}
    if variant == "candy":                                       # the lolly's swirl turns
        return {"move1": dict(kind="spin", pivot=[-2.3, round(RIDGE + 1.95, 3), 0.0], axis=[0, 0, 1], period=7.0, phase=0.0)}
    return {}


def sockets(variant):
    top = dict(plain=RIDGE, star=STAR_Y, candy=RIDGE, rainbow=RIDGE, toadstool=3.35, aurora=RIDGE, icecrown=RIDGE, woolhat=RIDGE)[variant]
    ez = 4.1 if variant == "toadstool" else ROOF_RUN + 0.12
    ey = -0.60 if variant == "toadstool" else float(roof_y(ROOF_RUN)) - 0.30
    s = {"roof": (0.0, round(top, 3), 0.0), "landRoof": (1.2, round(top + 0.1, 3), 0.0)}
    if variant in ("plain", "star", "rainbow", "aurora"):
        s["chimney"] = (2.9, round(RIDGE + 1.15 + 0.47, 3), -0.55)
        s["smoke"] = (2.9, round(RIDGE + 1.15 + 0.6, 3), -0.55)
    for i in range(9):
        x = -5.3 + 10.6 * i / 8
        z = ez * math.sqrt(max(0.05, 1 - (x / 6.3) ** 2)) if variant == "toadstool" else ez
        s[f"lights_{i}"] = (round(x, 3), round(ey, 3), round(z, 3))
    return s
