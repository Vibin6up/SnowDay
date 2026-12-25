"""_house.py: the shared makers for homes (art/buildings/home_*.py and theme_*.py). Not an asset.

A home is built from cheap direct parts, because a house is mostly boxes: a bevelled box (44 triangles: the hand-made
bevel of the direction book), lap boards (two triangles a board, with baked shade under each lap), a window, a door,
a roof slope with shingle courses, and snow as real shapes (a field, meshed once). Home space: origin on the ground
under the middle of the body, +Z out of the front door, Y up; the fixed places are kitspec.HOUSE_SPOTS.

Moving pieces: every vertex of a building follows one bone (kitspec.BUILDING_BONES). `mover(part, 1)` marks a piece
for `move1`; `finish()` gives everything else to `base`. The motion itself is data: the asset's motion() function.
"""
import math
import numpy as np
import clay
from clay import *
import kitspec as K
import palette as P

SPOT = K.HOUSE_SPOTS
HX, HZ = K.HOUSE_FOOTPRINT["half_x"], K.HOUSE_FOOTPRINT["half_z"]
DECK_Y = K.HOUSE_FOOTPRINT["deck_y"]
ROOF_RISE, ROOF_RUN, ROOF_EAVE, ROOF_THICK, ROOF_OVER_X = 3.40, 3.25, -0.40, 0.22, 5.62     # the shared roof profile: every roof fits both bodies


def mixrole(a, b, t):
    """A colour between two palette roles (the rule: role names and mixes of two roles, never a loose number)."""
    return tuple(lerp(A(*P.ROLE_RGB[a]), A(*P.ROLE_RGB[b]), t))


# ---------------------------------------------------------------------------------------------------------------
# Boxes
# ---------------------------------------------------------------------------------------------------------------
_AX = [(1, 2), (0, 2), (0, 1)]


def bbox(c, h, r=0.05, drop="", rot=None, soft=False):
    """Box (centre c, half sizes h) with a one-step bevel r: 44 triangles, and light rolls softly over every edge.
    drop = faces to leave out, e.g. "y- z-" (the underside and the back of a thing that stands against a wall).
    r = 0 gives a plain box with hard faces (far levels, tiny things)."""
    c, h = A(*c), A(*h)
    r = min(r, float(h.min()) * 0.45)
    dropped = {("xyz".index(t[0]), 1 if t[1] == "+" else -1) for t in drop.split()}
    V, N, T, idx = [], [], [], {}
    for a in range(3):
        u, v = _AX[a]
        for s in (-1, 1):
            for su in (-1, 1):
                for sv in (-1, 1):
                    p = np.zeros(3)
                    p[a], p[u], p[v] = s * h[a], su * (h[u] - r), sv * (h[v] - r)
                    n = np.zeros(3)
                    n[a] = s
                    idx[(a, s, su, sv)] = len(V)
                    V.append(p)
                    N.append(n)

    def vid(a, s, sg):
        u, v = _AX[a]
        return idx[(a, s, sg[u], sg[v])]
    for a in range(3):
        for s in (-1, 1):
            if (a, s) not in dropped:
                q = [idx[(a, s, -1, -1)], idx[(a, s, 1, -1)], idx[(a, s, 1, 1)], idx[(a, s, -1, 1)]]
                T += [(q[0], q[1], q[2]), (q[0], q[2], q[3])]
    if r > 1e-6:
        for a in range(3):
            for b in range(a + 1, 3):
                cc = 3 - a - b
                for s in (-1, 1):
                    for t in (-1, 1):
                        if (a, s) in dropped or (b, t) in dropped:
                            continue
                        q = [vid(a, s, {b: t, cc: -1}), vid(a, s, {b: t, cc: 1}), vid(b, t, {a: s, cc: 1}), vid(b, t, {a: s, cc: -1})]
                        T += [(q[0], q[1], q[2]), (q[0], q[2], q[3])]
        for sx in (-1, 1):
            for sy in (-1, 1):
                for sz in (-1, 1):
                    if (0, sx) in dropped or (1, sy) in dropped or (2, sz) in dropped:
                        continue
                    T.append((vid(0, sx, {1: sy, 2: sz}), vid(1, sy, {0: sx, 2: sz}), vid(2, sz, {0: sx, 1: sy})))
    p = compact(fix_winding(part(np.array(V), np.array(N), T)))
    if soft and r <= 1e-6:                                       # a soft box: eight corners, each with a normal that leans out
        key = np.round(p["v"] / np.maximum(h, 1e-9)).astype(int)  # of all its faces, so light rolls over the edges for 12 triangles
        uq, inv = np.unique(key, axis=0, return_inverse=True)
        inv = inv.ravel()
        nn = np.zeros((len(uq), 3))
        np.add.at(nn, inv, p["n"])
        first = np.array([np.nonzero(inv == i)[0][0] for i in range(len(uq))])
        q = part(p["v"][first], nn / np.linalg.norm(nn, axis=1, keepdims=True), inv[p["t"]])
        p = q
    return xf(p, tuple(c), rot=rot) if rot else xf(p, tuple(c))


def box(c, h, r=0.05, drop="", rot=None, big=None):
    """A box of clay. Near, a big one gets a real bevel (44 triangles); a small one, and every box at the mid and far
    levels, is a soft box (12 triangles, corner normals), which shades as if its edges were rounded."""
    big = (min(h) >= 0.14) if big is None else big
    if clay.LOD == 0 and big and r > 0:
        return bbox(c, h, r, drop, rot)
    return bbox(c, h, 0.0, drop, rot, soft=True)


def sbox(c, h, drop="", rot=None):
    """A soft box at every level."""
    return bbox(c, h, 0.0, drop, rot, soft=True)


def span(a, b, w, t, r=0.03, drop=""):
    """A bar from point a to point b, w wide (across, level) and t thick: rails, beams, rafters."""
    a, b = A(*a), A(*b)
    d = b - a
    L = float(np.linalg.norm(d))
    return _turn(box((0, 0, 0), (w / 2, t / 2, L / 2), r, drop), math.atan2(d[0], d[2]), -math.asin(d[1] / L), (a + b) / 2)


def _turn(p, yaw, pitch, at):
    cy, sy, cp, sp = math.cos(yaw), math.sin(yaw), math.cos(pitch), math.sin(pitch)
    Rx = A([1, 0, 0], [0, cp, -sp], [0, sp, cp])
    Ry = A([cy, 0, sy], [0, 1, 0], [-sy, 0, cy])
    R = Ry @ Rx
    q = xf(p)
    q["v"] = p["v"] @ R.T + A(*at)
    q["n"] = p["n"] @ R.T
    return q


def turn(p, ry=0.0, at=(0, 0, 0)):
    """Turn a part round Y (ry: +Z toward +X) and move it: how a thing built facing +Z is put on a side wall."""
    return _turn(p, ry, 0.0, at)


def quadpart(pts, n=None, sub=None):
    """One flat four-cornered face (corners in order). sub = a centre point for a four-triangle fan."""
    pts = np.array(pts, float)
    nn = np.cross(pts[1] - pts[0], pts[3] - pts[0]) if n is None else A(*n)
    nn = nn / np.linalg.norm(nn)
    if sub is None:
        return fix_winding(part(pts, np.tile(nn, (4, 1)), [(0, 1, 2), (0, 2, 3)]))
    V = np.vstack([pts, A(*sub)])
    return fix_winding(part(V, np.tile(nn, (5, 1)), [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4)]))


def disc(c, r, seg=8, n=(0, 0, 1)):
    """A flat round face at c, facing n (glass of a round window, a clock face)."""
    n = A(*n) / np.linalg.norm(n)
    t = np.cross(n, A(0, 1, 0) if abs(n[1]) < 0.9 else A(1, 0, 0))
    t /= np.linalg.norm(t)
    b = np.cross(n, t)
    V = [A(*c)] + [A(*c) + (t * math.cos(a) + b * math.sin(a)) * r for a in np.arange(seg) / seg * 2 * math.pi]
    return fix_winding(part(np.array(V), np.tile(n, (seg + 1, 1)), [(0, 1 + i, 1 + (i + 1) % seg) for i in range(seg)]))


def cyl(c, r, h, seg=8, r1=None, cap=True, squash=(1, 1)):
    """Upright round post or drum: base centre c, radius r (r1 at the top), height h; soft top edge."""
    r1 = r if r1 is None else r1
    e = min(0.12 * h, 0.35 * r1, 0.06)
    prof = [(r, 0.0), (r1, h - e), (r1 - e, h)] + ([(0.0, h)] if cap else [])
    return lathe(prof, seg, c, squash)


def mound(c, r, seg=8, rings=3, seed=3, wob=0.02):
    """A pillow of snow: the top half of a squashed ball (r = three radii), open below, a little uneven."""
    r3 = A(*(r if hasattr(r, "__len__") else (r, r, r)))
    prof = [(math.cos(math.pi / 2 * j / rings), math.sin(math.pi / 2 * j / rings)) for j in range(rings + 1)]
    prof[-1] = (0.0, 1.0)
    p = lathe([(1.02, -0.25)] + prof, seg)
    p["n"] = p["v"] / np.maximum(np.linalg.norm(p["v"], axis=1, keepdims=True), 1e-9)
    p["v"] = p["v"] * r3 + A(*c)
    if wob:
        wobble(p, wob, max(float(r3.max()), 0.2), seed)
    return shade(paint(p, "snow_lit", fam="snow"), 0.88, 1.0)


def spike(base, tip, r, seg=4):
    """An icicle or a point: a cone with no bottom."""
    base, tip = A(*base), A(*tip)
    d = tip - base
    L = np.linalg.norm(d)
    d = d / L
    t = np.cross(d, A(1, 0, 0) if abs(d[0]) < 0.9 else A(0, 0, 1))
    t /= np.linalg.norm(t)
    b = np.cross(d, t)
    ring = [base + (t * math.cos(a) + b * math.sin(a)) * r for a in np.arange(seg) / seg * 2 * math.pi + 0.4]
    V = np.array(ring + [tip])
    N = np.array([(p - base) / r for p in ring] + [d])
    return fix_winding(part(V, N, [(i, (i + 1) % seg, seg) for i in range(seg)]))


def icicles(pts, seed=1, lo=0.22, hi=0.62, r=0.07):
    """A row of icicles hanging from points; lengths from the position hash, so a row is never even."""
    out = []
    for i, p in enumerate(pts):
        k = float(noise(A([p[0] * 3.1 + seed, p[1], p[2] * 2.3]), 0.37, seed)[0])
        h = lo + (hi - lo) * k
        out.append(paint(spike(p, (p[0] + 0.02, p[1] - h, p[2]), r * (0.7 + 0.5 * k), Q(4, 3, 3)), "ice", fam="ice"))
    return out


# ---------------------------------------------------------------------------------------------------------------
# Walls
# ---------------------------------------------------------------------------------------------------------------
def siding(w, y0, y1, n, lap=0.055, segs=3, half_at=None, seed=1):
    """Lap boards on the plane z = 0, facing +Z, x from -w/2 to w/2. Each board is one strip whose lower edge stands
    `lap` proud; its upper edge is tucked under the next board and carries baked shade, so the wall has real shadow
    lines for two triangles a board segment. half_at(y) -> half width at that height (a gable end)."""
    V, Nn, T, AO = [], [], [], []
    hb = (y1 - y0) / n
    for i in range(n):
        ya, yb = y0 + i * hb, y0 + (i + 1) * hb
        base = len(V)
        for j in range(segs + 1):
            for (y, z, ao) in ((ya, lap, 1.0), (yb, 0.004, 0.62)):
                hw = half_at(y) if half_at else w / 2
                V.append((-hw + 2 * hw * j / segs, y, z))
                Nn.append((0.0, lap, hb))
                AO.append(ao)
        for j in range(segs):
            a = base + j * 2
            T += [(a, a + 2, a + 1), (a + 1, a + 2, a + 3)]
    V, Nn = np.array(V), np.array(Nn)
    V[:, 2] += (noise(V * A(1, 3.0, 1), 1.3, seed) - 0.5) * 0.03          # boards are never quite true
    p = part(V, Nn / np.linalg.norm(Nn, axis=1, keepdims=True), T)
    p["ao"] = np.array(AO)
    return fix_winding(p)


def wall_paint(p, seed=1):
    """Wall colour: slot `main`, with a breath of the pale `fluff` slot that differs board by board (it follows any recolour)."""
    k = 0.03 + 0.10 * noise(p["v"] * A(0.15, 2.3, 0.15), 1.0, seed)
    return paint(p, slot="main", slot2="fluff", mix=k, fam="clay")


# ---------------------------------------------------------------------------------------------------------------
# Windows and doors (built facing +Z with the wall plane at z = 0, centre at the origin; place with turn())
# ---------------------------------------------------------------------------------------------------------------
def ring_frame(w, h, bar=0.13, depth=0.16):
    """A window or door frame round an opening w x h: outer side, front and inner reveal: 24 triangles."""
    b = min(bar * 0.32, 0.040)
    cs = [(-1, -1), (1, -1), (1, 1), (-1, 1)]
    V, N = [], []
    for sx, sy in cs:                                            # outer back
        V.append((sx * (w / 2 + bar), sy * (h / 2 + bar), 0.0)); N.append((sx, sy, 0.25))
    for sx, sy in cs:                                            # outer front
        V.append((sx * (w / 2 + bar - b), sy * (h / 2 + bar - b), depth)); N.append((sx * 0.45, sy * 0.45, 1.0))
    for sx, sy in cs:                                            # inner front
        V.append((sx * w / 2, sy * h / 2, depth)); N.append((-sx * 0.35, -sy * 0.35, 1.0))
    for sx, sy in cs:                                            # inner back (the deeper cozy reveal down to the glass)
        V.append((sx * (w / 2 - 0.015), sy * (h / 2 - 0.015), depth * 0.26)); N.append((-sx, -sy, 0.25))
    T = []
    for ring in (0, 4, 8):
        for k in range(4):
            a, b2, c, d = ring + k, ring + (k + 1) % 4, ring + 4 + (k + 1) % 4, ring + 4 + k
            T += [(a, b2, c), (a, c, d)]
    N = np.array(N, float)
    return fix_winding(part(np.array(V), N / np.linalg.norm(N, axis=1, keepdims=True), T))


def glow_pane(w, h, z, hot=(0.0, -0.10), cool=False):
    """The lit glass: a warm gradient, brightest a little below the middle (a lamp inside), cozy amber toward the frame."""
    cs = [(-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2)]
    p = quadpart([(x, y, z) for x, y in cs], (0, 0, 1), sub=(hot[0] * w, hot[1] * h, z))
    core, edge, low = (("ice", "ice_deep", "sky_blue") if cool else ("flame", "window_glow", "ember"))
    cc, ce, cl = A(*P.ROLE_RGB[core]), A(*P.ROLE_RGB[edge]), A(*P.ROLE_RGB[low])
    col = np.array([lerp(ce, cl, 0.50), lerp(ce, cl, 0.50), lerp(ce, cl, 0.12), lerp(ce, cl, 0.12), lerp(cc, ce, 0.08)])
    return paint(p, lambda v: col, fam="glow")


def window(w=1.5, h=1.5, shutters=True, sill=True, snow=True, cross=True, cool=False, shutter_slot="accent", seed=1, rich=True):
    """A window with a deeper recessed frame (slot trim), lit glass, sturdy mullions, a cushioned snow sill and softly angled shutters.
    rich = False: a window seen less (side walls): no glazing bars in relief, a plain sill."""
    lod = clay.LOD
    bar, depth = 0.145, 0.195
    out = []
    if lod == 0:
        out.append(paint(ring_frame(w, h, bar, depth), slot="trim"))
        out.append(glow_pane(w, h, depth * 0.44, cool=cool))          # cozily recessed behind the thick casing
    else:                                                        # mid and far: the frame is a flat board, the glass a lit face on it
        out.append(paint(sbox((0, 0, 0.05), (w / 2 + bar, h / 2 + bar, 0.05), "z-"), slot="trim"))
        out.append(glow_pane(w, h, 0.105, cool=cool))
    if cross and lod == 0:
        t, zz = 0.054, depth * 0.88
        out.append(paint(quadpart([(-t, -h / 2, zz), (t, -h / 2, zz), (t, h / 2, zz), (-t, h / 2, zz)], (0, 0, 1)), slot="trim"))
        out.append(paint(quadpart([(-w / 2, 0.12 * h - t, zz), (w / 2, 0.12 * h - t, zz), (w / 2, 0.12 * h + t, zz), (-w / 2, 0.12 * h + t, zz)], (0, 0, 1)), slot="trim"))
    if sill and lod == 0:
        out.append(paint(sbox((0, -h / 2 - bar - 0.05, 0.175), (w / 2 + bar + 0.14, 0.072, 0.185), "z-"), slot="trim"))
        if snow:
            out.append(mound((0.04, -h / 2 - bar + 0.022, 0.21), (w / 2 + bar + 0.08, 0.175, 0.175), 8 if rich else 6, 2, seed, 0.028))
    elif sill and lod == 1 and snow:                             # mid: the sill and its snow are one white soft box
        out.append(paint(sbox((0.03, -h / 2 - bar + 0.025, 0.175), (w / 2 + bar + 0.09, 0.11, 0.165), "z- y-"), "snow_lit", fam="snow"))
    if shutters:
        sw = w * 0.165
        for sx in (-1, 1):
            c = (sx * (w / 2 + bar + sw + 0.035), 0, 0.050)
            rot_y = -sx * 0.09 if lod == 0 else None             # subtly tilted shutters catch warm storybook side-light
            sh = sbox((0, 0, 0), (sw, h / 2 + 0.075, 0.048), "z-")
            out.append(paint(_turn(sh, rot_y, 0.0, c) if rot_y else xf(sh, c), slot=shutter_slot))
            if lod == 0 and rich:
                for yy in (-0.3 * h, 0.3 * h):
                    bar_p = quadpart([(-sw * 0.82, yy - 0.055, 0.054), (sw * 0.82, yy - 0.055, 0.054), (sw * 0.82, yy + 0.055, 0.054), (-sw * 0.82, yy + 0.055, 0.054)], (0, 0, 1))
                    out.append(paint(_turn(bar_p, rot_y, 0.0, c), slot="trim"))
    return out


def door(w=1.3, h=2.5, knob_side=1, window_h=0.62):
    """The front door: deep recessed frame with welcoming lintel cap (slot trim), slab (slot accent) with two raised panels,
    a cozy lit window and a brass knob. Built with its foot on y = 0 and the wall plane at z = 0."""
    lod = clay.LOD
    out = []
    cy = h / 2
    if lod == 0:
        out.append(xf(paint(ring_frame(w, h, 0.175, 0.22), slot="trim"), (0, cy, 0)))
        out.append(paint(sbox((0, h + 0.21, 0.15), (w / 2 + 0.28, 0.065, 0.16), "z-"), slot="trim"))
    else:
        out.append(paint(sbox((0, cy, 0.05), (w / 2 + 0.17, h / 2 + 0.17, 0.05), "z-"), slot="trim"))
    zs = 0.088 if lod == 0 else 0.105
    out.append(paint(quadpart([(-w / 2, 0, zs), (w / 2, 0, zs), (w / 2, h, zs), (-w / 2, h, zs)], (0, 0, 1)), slot="accent"))
    wy = h - 0.30 - window_h / 2
    if lod == 0:
        out.append(xf(paint(ring_frame(w * 0.52, window_h, 0.062, 0.078), slot="trim"), (0, wy, zs)))
        out.append(xf(glow_pane(w * 0.52, window_h, 0.032), (0, wy, zs)))
        for (py, ph) in ((h * 0.47, 0.50), (h * 0.17, 0.52)):
            pn = sbox((0, py, zs + 0.015), (w * 0.34, ph / 2, 0.025), "z-")
            out.append(paint(pn, slot="accent", slot2="fluff", mix=0.18))
        kn = ball((knob_side * w * 0.36, h * 0.44, zs + 0.075), 0.078, Q(7, 5), Q(4, 3))
        out.append(paint(kn, "brass", fam="metal"))
    else:
        out.append(xf(glow_pane(w * 0.52, window_h, 0.004), (0, wy, zs)))
    return out


# ---------------------------------------------------------------------------------------------------------------
# The roof every body shares: ridge along X, the big front slope facing the street
# ---------------------------------------------------------------------------------------------------------------
def roof_y(z, rise=ROOF_RISE, run=ROOF_RUN, eave=ROOF_EAVE, power=1.34):
    """Height of the roof's top surface above the wall top, at distance z from the ridge line: a gentle storybook
    curve steep near the ridge that flares softly outward into a charming eave tip."""
    t = np.clip(np.abs(z) / run, 0.0, 1.0)
    flare = 0.08 * np.maximum(0.0, (t - 0.74) / 0.26) ** 2.0
    return rise * (1.0 - t) ** power + eave + flare


def roof_half_at(y, thick=ROOF_THICK, rise=ROOF_RISE, run=ROOF_RUN, eave=ROOF_EAVE, power=1.34):
    """Half depth of the gable wall at height y above the wall top (just under the roof's underside)."""
    k = np.clip((y + thick * 1.15 - eave) / rise, 0.0, 1.0)
    return np.minimum(run * (1.0 - k ** (1.0 / power)), HZ)


def roof_slope(courses=6, x0=-ROOF_OVER_X, x1=ROOF_OVER_X, nx=3, lip=0.07, thick=ROOF_THICK, side=1, yfn=roof_y, run=ROOF_RUN, z0=0.0, rake=(True, True), under=True):
    """One roof slope as a thick sheet with shingle courses: every course's lower edge stands `lip` proud of the next.
    side = +1 the front slope (toward +Z), -1 the back. Returns a part in roof-module space (y = 0 at the wall top)."""
    zs = np.linspace(z0, run, courses + 1)
    ys = yfn(zs)
    rows = []                                                    # (z, y, normal z, normal y, shade)
    for i in range(courses):
        dz, dy = zs[i + 1] - zs[i], ys[i + 1] - ys[i]
        L = math.hypot(dz, dy)
        nz, ny = -dy / L, dz / L
        rows.append([(zs[i], ys[i], nz, ny, 0.66 if i else 1.0), (zs[i + 1] + nz * lip, ys[i + 1] + ny * lip, nz, ny, 1.0)])
    V, N, AO, T = [], [], [], []
    xs = np.linspace(x0, x1, nx + 1)

    def strip(a, b):
        base = len(V)
        for x in xs:
            for (z, y, nz, ny, ao) in (a, b):
                V.append((x, y, z * side)); N.append((0, ny, nz * side)); AO.append(ao)
        for j in range(nx):
            q = base + j * 2
            T.extend([(q, q + 2, q + 1), (q + 1, q + 2, q + 3)])
    for i, (a, b) in enumerate(rows):
        strip(a, b)
        dz, dy = b[0] - a[0], b[1] - a[1]
        L = math.hypot(dz, dy)
        nxt = rows[i + 1][0] if i + 1 < courses else (zs[-1], ys[-1] - thick, 0, 0, 0)
        if lip > 0 or i + 1 == courses:
            strip((b[0], b[1], dz / L, dy / L, 1.0), (nxt[0], nxt[1], dz / L, dy / L, 0.7))  # the lip: the face that looks down the slope
    # the underside and the two rake faces
    zm = (zs[0] + zs[-1]) / 2
    und = [(zs[0], ys[0] - thick, 0.0, -1.0, 0.75), (zm, float(yfn(zm)) - thick, 0.0, -1.0, 0.75), (zs[-1], ys[-1] - thick, 0.0, -1.0, 0.75)]
    if under:
        strip(und[0], und[1])
        strip(und[1], und[2])
    for x, sx in [e for e, on in zip(((x0, -1), (x1, 1)), rake) if on]:
        base = len(V)
        for i in range(courses + 1):
            V.append((x, ys[i] + (0.0 if i == 0 else 0.03), zs[i] * side)); N.append((sx, 0.15, 0)); AO.append(1.0)
            V.append((x, ys[i] - thick, zs[i] * side)); N.append((sx, -0.15, 0)); AO.append(0.8)
        for i in range(courses):
            q = base + i * 2
            T.extend([(q, q + 1, q + 2), (q + 1, q + 3, q + 2)])
    N = np.array(N, float)
    p = part(np.array(V), N / np.linalg.norm(N, axis=1, keepdims=True), T)
    p["ao"] = np.array(AO)
    return fix_winding(p)


def roof_snow_field(cover=0.36, thick=0.30, rolls=((-3.6, 1.3), (1.2, 1.7), (4.4, 0.8)), seed=5, yfn=roof_y, run=ROOF_RUN, over_x=ROOF_OVER_X, back=True, edge_wave=0.30):
    """Snow on the shared roof as a field: a thick blanket from the ridge down to a wandering edge (`cover` = the share
    of the slope it hides), heavier along the ridge. At `rolls` = (x, half length) the blanket's edge comes down in a
    broad round lobe to the eave and ends in a fat roll that sags over it. Never the same on both sides of the middle."""
    def f(p):
        x, y, z = p[:, 0], p[:, 1], p[:, 2]
        az = np.abs(z)
        d = (y - yfn(az)) * 0.72                                   # about the distance above the roof surface
        wave = edge_wave * (np.sin(x * 1.25 + seed) * 0.6 + np.sin(x * 2.9 + seed * 1.7) * 0.4)
        lobe = 0.0
        for (rx, hl) in rolls:
            lobe = np.maximum(lobe, np.exp(-((x - rx) / (hl * 0.80)) ** 2))
        front = run * cover + wave + lobe * (run * (1 - cover) + 0.15)
        edge = np.where(z < 0, run * min(1.0, cover + 0.18) + wave, front)       # the back keeps a little more snow, with no lobes
        th = thick * (0.82 + 0.58 * np.exp(-(az / 0.92) ** 2)) * (0.90 + 0.28 * np.exp(-((az - edge + 0.28) / 0.42) ** 2))
        slab = smax(smax(d - th, -(d + 0.36), 0.055), az - edge, 0.26)
        slab = smax(slab, np.abs(x) - (over_x + 0.14), 0.20)
        out = slab
        for (rx, hl) in rolls:
            e = run + 0.06
            q = np.stack([np.clip(x, rx - hl, rx + hl), np.full_like(y, float(yfn(e)) + 0.07), np.full_like(z, e)], 1)
            rr = 0.27 + 0.06 * np.sin(x * 2.1 + rx)
            out = smin(out, np.sqrt(((p - q) * A(1, 1.08, 1.0)) ** 2 @ np.ones(3)) - rr, 0.22)
        return out
    return handmade(f, 0.035, 0.9, seed)


def roof_snow(tris, field=None, lo=None, hi=None, vox=0.075, yfn=roof_y, hide=0.05):
    """Mesh a roof-snow field and drop what lies inside the roof."""
    f = field or roof_snow_field()
    lo = lo or (-ROOF_OVER_X - 0.6, ROOF_EAVE - 0.6, -ROOF_RUN - 0.7)
    hi = hi or (ROOF_OVER_X + 0.6, ROOF_RISE + ROOF_EAVE + 0.8, ROOF_RUN + 0.7)
    s = mesh(f, lo, hi, tris, vox=vox)
    if yfn is not None:
        s = drop_hidden(s, lambda v: (v[:, 1] - yfn(np.abs(v[:, 2]))) + hide, 0.0)
    return shade(paint(s, "snow_lit", fam="snow"), 0.90, 1.0)


def gable_wall(side, wall_seed=1):
    """The wall triangle under one end of the shared roof (x = side * HX), with its boards and a round attic window."""
    lod = clay.LOD
    top = ROOF_RISE + ROOF_EAVE - ROOF_THICK * 1.15
    n = Q(7, 4, 1)
    out = []
    if lod < 2:
        b = siding(2 * HZ, 0.0, top - 0.05, n, half_at=lambda y: float(roof_half_at(y)), segs=Q(2, 1), seed=wall_seed)
        out.append(turn(wall_paint(b, wall_seed), side * math.pi / 2, (side * (HX + 0.012), 0, 0)))
    ys = np.linspace(0, top - 0.02, 5)                           # the solid wall behind the boards
    V = [(side * HX, y, s * float(roof_half_at(y))) for y in ys for s in (-1, 1)]
    T = []
    for i in range(len(ys) - 1):
        q = i * 2
        T += [(q, q + 1, q + 2), (q + 1, q + 3, q + 2)]
    w = fix_winding(part(np.array(V), np.tile(A(side, 0, 0), (len(V), 1)), T))
    w["ao"] *= 0.85
    out.append(wall_paint(w, wall_seed))
    if lod < 2:                                                  # attic window: a small lit round
        seg = Q(8, 6)
        ring = lathe([(0.34, 0.0), (0.42, 0.02), (0.44, 0.10), (0.36, 0.12)], seg)
        ring = turn(xf(ring, rot=(math.pi / 2, 0, 0)), side * math.pi / 2, (side * (HX + 0.02), 1.15, 0))
        out.append(paint(ring, slot="trim"))
        out.append(paint(disc((side * (HX + 0.085), 1.15, 0), 0.35, seg, (side, 0, 0)), "window_glow", fam="glow"))
    return out


def chimney(x=2.9, z=-0.55, top=ROOF_RISE + ROOF_EAVE + 1.15, w=0.5, seed=4):
    """A brick stack with a flared stone cap, rounded clay pot and plush asymmetric snow. Returns (parts, top y)."""
    lod = clay.LOD
    y0 = float(roof_y(abs(z) + w)) - 0.3
    brick = mixrole("barn_red", "timber", 0.45)
    out = [paint(box((x, (y0 + top) / 2, z), (w, (top - y0) / 2, w), 0.06, "y-"), brick)]
    out.append(paint(box((x, top + 0.095, z), (w + 0.15, 0.105, w + 0.15), 0.05), "stone"))
    if lod < 2:
        out.append(paint(lathe([(0.27, 0.0), (0.22, 0.24), (0.27, 0.29), (0.22, 0.32)], Q(8, 6), (x, top + 0.18, z)), mixrole("carrot", "timber", 0.56)))
        out.append(mound((x - 0.14, top + 0.18, z + 0.08), (w + 0.12, 0.25, w + 0.13), Q(8, 6), Q(3, 2), seed, 0.032))
    if lod == 0:
        for (dy, dx) in ((0.35, -1), (0.8, 1), (1.25, -1)):       # a few bricks that stand proud
            out.append(paint(sbox((x + dx * 0.18, y0 + dy + 0.5, z + w + 0.012), (0.20, 0.09, 0.03), "z-"), mixrole("barn_red", "timber_light", 0.35)))
    return out, top + 0.47


def eave_lights(y, z, n=9, half=5.3):
    """Socket points for string lights along the front eave, left to right, sagging a little between hooks."""
    return {f"lights_{i}": (round(-half + 2 * half * i / (n - 1), 3), round(y, 3), round(z, 3)) for i in range(n)}


# ---------------------------------------------------------------------------------------------------------------
# String lights: fat coloured bulbs on a sagging wire. They are lit (family glow), so they read by day and carry the night.
# ---------------------------------------------------------------------------------------------------------------
BULBS = ("berry", "gold", "leaf", "sky_blue", "rose")


def bulb(c, k, r=0.15):
    """One plump teardrop bulb hanging from c: near an eight-sided drop, mid a four-sided one."""
    x, y, z = c
    col = P.ROLE_RGB[BULBS[k % len(BULBS)]]
    if clay.LOD == 0:                                            # eight triangles near, three further off
        b = lathe([(0.0, 0.02), (r * 1.10, -r * 1.15), (0.0, -r * 2.25)], 4, (x, y, z))
    else:
        b = lathe([(r * 1.28, -r * 0.55), (0.0, -r * 2.45)], 3, (x, y, z))
    b["ao"][:] = 1.0
    return paint(b, col, fam="glow")


def string_lights(a, b, n=3, sag=0.28, k0=0, face=(0, 0, 1), r=0.15, ends=(True, False)):
    """A swag of lights from hook a to hook b: n bulbs between, a bulb at an end where `ends` says so, and the wire.
    At the far level the swag is one lit ribbon with the bulbs' colours at its corners."""
    a, b = A(*a), A(*b)
    ts = [0.0] + [(i + 1) / (n + 1) for i in range(n)] + [1.0]
    pts = [a + (b - a) * t - A(0, sag * 4 * t * (1 - t), 0) for t in ts]
    out = []
    if clay.LOD == 2:
        V, C, T = [], [], []
        pts = [pts[0], a + (b - a) * 0.5 - A(0, sag, 0), pts[-1]]
        for i, p in enumerate(pts):
            V += [p + A(0, 0.02, 0), p - A(0, r * 1.7, 0)]
            C += [P.ROLE_RGB[BULBS[(k0 + i) % len(BULBS)]], P.ROLE_RGB[BULBS[(k0 + i + 2) % len(BULBS)]]]
        for i in range(len(pts) - 1):
            q = i * 2
            T += [(q, q + 1, q + 2), (q + 1, q + 3, q + 2)]
        rb = part(np.array(V), np.tile(A(*face), (len(V), 1)), T)
        cc = np.array(C)
        return [paint(fix_winding(rb), lambda v: cc, fam="glow")]
    for i, p in enumerate(pts):
        if (0 < i < len(pts) - 1) or (i == 0 and ends[0]) or (i == len(pts) - 1 and ends[1]):
            out.append(bulb(p, k0 + i, r))
    if clay.LOD == 0:                                            # the wire: one thin dark ribbon a span
        for i in range(len(pts) - 1):
            p, q = pts[i], pts[i + 1]
            w = quadpart([p + A(0, 0.03, 0), p - A(0, 0.03, 0), q - A(0, 0.03, 0), q + A(0, 0.03, 0)], face)
            out.append(paint(w, "pine", fam="clay"))
    return out


def light_run(hooks, n=3, sag=0.28, k0=0, face=(0, 0, 1), r=0.15):
    """Swags through a list of hooks, the colours running on from one to the next."""
    out = []
    for i in range(len(hooks) - 1):
        out += string_lights(hooks[i], hooks[i + 1], n, sag, k0 + i * (n + 1), face, r, ends=(True, i == len(hooks) - 2))
    return out


# ---------------------------------------------------------------------------------------------------------------
# Finishing
# ---------------------------------------------------------------------------------------------------------------
def mover(p, k):
    """Mark a part (or a list of parts) as the moving piece `move<k>`."""
    ps = p if isinstance(p, (list, tuple)) else [p]
    for q in ps:
        q["w"] = np.zeros((len(q["v"]), len(K.KID_BONES)))      # the writer keeps the four largest of a row; a building uses columns 0 to 3
        q["w"][:, k] = 1.0
    return p


def flat(parts):
    out = []
    for p in parts:
        if isinstance(p, (list, tuple)):
            out += flat(p)
        elif p is not None:
            out.append(p)
    return out


def lean(p, amount=0.035, scale=3.2, seed=11, fade=None):
    """The whole thing a little out of true, as if thumbs pressed it: one slow wobble moves every point the same way
    as its neighbours, so boards, frames and snow stay together."""
    v = p["v"]
    d = np.stack([noise(v, scale, seed) - 0.5, (noise(v, scale, seed + 1) - 0.5) * 0.6, noise(v, scale, seed + 2) - 0.5], 1) * 2 * amount
    d[:, 1] *= np.clip(v[:, 1] / 0.5, 0, 1)                      # what stands on the ground stays on the ground
    if fade is not None:                                         # a roof meets every body: it leans only above its seat
        d *= np.clip((v[:, 1] - fade[0]) / (fade[1] - fade[0]), 0, 1)[:, None]
    p["v"] = v + d
    return p


def finish(parts, ao_dist=1.3, ao_rays=None, strength=0.62, ground=0.0, lean_amount=0.035, seed=11, rigged=None, ao=True, fade=None, others=()):
    """Join the parts of a module, press it a little out of true, bake its shade. Moving pieces keep their bone; if any
    part moves, everything else follows `base`."""
    parts = flat(parts)
    rigged = any("w" in p for p in parts) if rigged is None else rigged
    if rigged:
        for p in parts:
            if "w" not in p:
                mover(p, 0)
    p = join(parts)
    if ground is not None:                                       # nothing of a home lies under the snow it stands on
        p["v"][:, 1] = np.maximum(p["v"][:, 1], ground)
        flat_on = (p["v"][:, 1] <= ground + 1e-5)[p["t"]].all(1)
        if flat_on.any():
            p["t"] = p["t"][~flat_on]
            p = compact(p)
    if lean_amount:
        lean(p, lean_amount, 3.2, seed, fade)
    if ao:
        bake_ao(p, others=others, ground=ground, dist=ao_dist, rays=ao_rays or Q(24, 16, 12), strength=strength)
    return p
