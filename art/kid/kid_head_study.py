"""Sculpted head STUDY, second direction (not the production head: packages A-14 to A-16 own that).

The idea: a SCULPTED head that carries a DESIGNED face. The head is one piece of clay with real structure (cranium,
full cheeks, a small chin, a soft jaw, a button nose, a brow, ears, a neck). The face on it is graphic, the way a
character designer draws it, because that is where charm and small-size reading come from:
  eyes   big simple shapes that lie on the face in a shallow dish: white, a large iris, one crisp highlight, a clean
         dark upper lid line with a small flick. They are their own pieces with their own clean outline.
  mouth  a modelled smile line with lifted corners and a soft lower lip. No cavity. "Open" is a simple rounded dark
         shape with one soft band of upper teeth and a tongue, folded away under the lip line when shut.
  smile  corners up + cheeks up + lower lids up (the smile reaches the eyes); never a row of teeth.
The first study (real eyeballs in sockets, a cut mouth cavity) had structure but less charm than today's kid and read
worse at town size; it is kept in the owner's comparison pictures.

Head space: origin at the head pivot, Y up, +Z out of the face. The cranium IS the contract's fit skull.
"""
import math
import numpy as np
from clay import *
import kitspec as K
import palette as P

ASSET = dict(id="kid_head_study", cls="head", version=2, title="Sculpted head study", study=True,
             anchors={"chin": K.HEAD_BAND_ANCHORS["chin"]},
             notes="Study for the art direction (A-10): sculpted head, designed face. Eyes do not turn yet. Shapes: smile, open, blink L/R, squint, brow up, two grade bands.")

SK = K.FIT_SKULL
EYE = K.HEAD_ANCHORS["eyeL"]           # centre of the left eye opening
EA, EB_TOP, EB_BOT, EPOW = 0.056, 0.034, 0.047, 2.4     # eye opening: half width, height above and below the centre
EYE_TILT = math.radians(4.0)           # outer corners a little higher: friendly, never sad
DISH = 0.0045                          # the eye lies in a shallow soft dish, not in a socket with a rim
IRIS_R, PUPIL_R = 0.039, 0.017         # a big iris: it nearly fills the opening from lid to lid
IRIS_C = (-0.004, -0.005)              # iris centre in the eye's own frame: a touch toward the nose and down
MY, MHW, MUP = -0.034, 0.050, 0.016    # mouth: height of the middle, half width, how much higher the corners are
OPEN_D = 0.044                         # how far the open mouth drops in the middle
_C, _S = math.cos(EYE_TILT), math.sin(EYE_TILT)


def eye_local(p, side):
    """Point -> (ex, ey) in the plane of one eye (ex grows outward). side = +1 left, -1 right."""
    x, y = (p[:, 0] * side - EYE[0]), p[:, 1] - EYE[1]
    return x * _C + y * _S, -x * _S + y * _C


def eye_xy(ex, ey):
    """Eye frame -> head x (for the LEFT eye; mirror for the right) and y."""
    return EYE[0] + ex * _C - ey * _S, EYE[1] + ex * _S + ey * _C


def lid_shape(ex, ey):
    """< 1 inside the eye opening. Flat on top (the lid rests on the iris), deep and round below."""
    b = np.where(ey > 0, EB_TOP, EB_BOT)
    return (np.abs(ex / EA) ** EPOW + np.abs(ey / b) ** EPOW) ** (1 / EPOW)


def rim(ex):
    """Upper and lower edge of the opening at ex."""
    k = np.maximum(1 - np.abs(np.asarray(ex, float) / EA) ** EPOW, 0) ** (1 / EPOW)
    return EB_TOP * k, -EB_BOT * k


def mouth_y(x):
    """The smile line: a clean arc, corners higher than the middle."""
    return MY + MUP * (np.asarray(x, float) / MHW) ** 2


def surf_z(F, x, y, lo=0.03, hi=0.36):
    """Where the front of the clay is at (x, y): the z at which field F changes sign."""
    x = np.atleast_1d(np.asarray(x, float))
    y = np.broadcast_to(np.asarray(y, float), x.shape)
    a, b = np.full(x.shape, lo), np.full(x.shape, hi)
    for _ in range(22):
        m = (a + b) * 0.5
        inside = F(np.stack([x, y, m], 1)) < 0
        a, b = np.where(inside, m, a), np.where(inside, b, m)
    return (a + b) * 0.5


def head_fields(lod):
    """-> (H0, H): the head as one piece of clay, and the same with the eye dishes and the smile line pressed in."""
    cran = ell(SK["centre"], SK["radii"])
    face = ell((0, 0.040, 0.045), (0.176, 0.136, 0.156))                         # the lower face: one wide soft mass
    cheeks = sym(ell((0.100, 0.022, 0.108), (0.078, 0.066, 0.072)))             # full child cheeks, low on the face
    muzzle = ell((0, -0.026, 0.150), (0.070, 0.046, 0.060))
    chin = ell((0, -0.062, 0.136), (0.042, 0.030, 0.041))                        # small and defined
    brow = ell((0, 0.170, 0.170), (0.150, 0.028, 0.040))
    bridge = cap((0, 0.092, 0.196), (0, 0.046, 0.212), 0.013, 0.015)
    tip = ell((0, 0.030, 0.224), (0.0225, 0.0195, 0.0205))                       # a button nose
    lip = ell((0, MY - 0.019, 0.199), (0.029, 0.0115, 0.012))                    # a soft lower lip under the smile line
    ear = sym(cut(0.008, ell((0.217, 0.085, -0.022), (0.021, 0.054, 0.038), rot=(0, 0.42, 0.10)),
                  ell((0.234, 0.088, -0.012), (0.012, 0.034, 0.021), rot=(0, 0.42, 0.10))))
    neck = cap((0, 0.02, -0.032), (0, -0.25, -0.048), 0.082, 0.086)
    f = U(0.070, cran, face)
    f = U(0.064, f, cheeks, muzzle)
    f = U(0.034, f, chin, brow)
    f = U(0.030, f, bridge)
    f = U(0.020, f, tip)
    f = U(0.016, f, lip)
    f = U(0.018, f, ear)
    H0 = U(0.050, f, neck)

    def dish(p):                                                   # press a shallow dish where each eye lies
        m = 0.0
        for s in (1, -1):
            ex, ey = eye_local(p, s)
            m = m + sstep(1.45, 0.80, lid_shape(ex, ey)) * (p[:, 0] * s > 0)
        return m * sstep(0.02, 0.07, p[:, 2])
    Hd = H0 if lod == 2 else (lambda p: H0(p) + DISH * dish(p))
    xs = np.linspace(-MHW, MHW, 9)
    zs = surf_z(H0, xs, mouth_y(xs))
    line = path([(x, float(mouth_y(x)), z - 0.0005) for x, z in zip(xs, zs)], [0.0030 + 0.0026 * math.sin(math.pi * i / 8) ** 0.6 for i in range(9)])
    dimple = sym(ell((MHW + 0.005, MY + MUP + 0.002, float(zs[-1]) - 0.001), (0.0085, 0.0085, 0.0085)))
    H = Hd if lod == 2 else cut(0.008, cut(0.006, Hd, line), dimple)
    return H0, Hd, H


# ---- the designed face: pieces that lie on the clay ---------------------------------------------------------
def eye_patch(side, lod, Hd):
    """One eye: white, iris (palette slot `eye`), pupil, a dark ring and one crisp highlight. Its own clean outline."""
    far = lod == 2
    k = 1.18 if far else 1.0                                       # far heads get a bigger, simpler eye
    rings = [(0.0, "pupil"), (PUPIL_R * k, "pupil"), (PUPIL_R * k, "iris"), (IRIS_R * k - 0.0045, "iris"),
             (IRIS_R * k - 0.0045, "limbus"), (IRIS_R * k, "limbus"), (IRIS_R * k, "white"), (None, "white")]
    if far:
        rings = [(0.0, "pupil"), (PUPIL_R * k, "pupil"), (PUPIL_R * k, "iris"), (IRIS_R * k, "iris"), (IRIS_R * k, "white"), (None, "white")]
    seg = Q(16, 10, 6)
    lift = Q(0.0015, 0.0020, 0.0030)
    cx, cy = IRIS_C

    def edge(a):                                                   # distance from the iris centre to the eye outline
        lo, hi = np.zeros_like(a), np.full_like(a, 0.16)
        for _ in range(20):
            m = (lo + hi) * 0.5
            ins = lid_shape(cx + m * np.cos(a), cy + m * np.sin(a)) < (1.06 if far else 1.0)
            lo, hi = np.where(ins, m, lo), np.where(ins, hi, m)
        return lo

    def xyz(ex, ey, dz=0.0):
        x, y = eye_xy(ex, ey)
        return np.stack([x * side, y, surf_z(Hd, x, y) + lift + dz], 1)

    def fn(u, v):
        a = u * 2 * np.pi
        R = np.stack([np.full_like(a, r) if r is not None else edge(a) for r, _ in rings], 0)
        R = np.minimum(R, R[-1][None, :])                          # nothing of the iris pokes out past the outline
        x = np.clip(v, 0, 1) * (len(rings) - 1)
        i = np.minimum(x.astype(int), len(rings) - 2)
        j = np.arange(len(a))
        r = lerp(R[i, j], R[i + 1, j], x - i)
        return xyz(cx + r * np.cos(a), cy + r * np.sin(a))
    p = surf(seg, len(rings) - 1, fn, wrap_u=True)
    kind = np.array([q for _, q in rings])[np.repeat(np.arange(len(rings)), seg)]
    sa = np.sin(np.tile(np.arange(seg) / seg * 2 * np.pi, len(rings)))
    p["n"] = grad(Hd, p["v"] - A(0, 0, lift), 0.002)
    paint(p, "eye_white", fam="eye")
    paint(p, slot="eye", fam="eye", where=(kind == "iris") | (kind == "limbus"))
    paint(p, "pupil", fam="eye", where=kind == "pupil")
    p["ao"] = np.where(kind == "iris", 0.60 + 0.40 * (0.5 - 0.5 * sa), p["ao"])     # the lid shades the top of the iris
    p["ao"] = np.where(kind == "limbus", 0.42, p["ao"])
    outer = np.repeat(np.arange(len(rings)), seg) == len(rings) - 1
    p["ao"] = np.where(outer, 1.0 - 0.14 * np.maximum(sa, 0), p["ao"])              # and, faintly, the top of the white
    parts = [_tidy(p)]
    hr, hk = 0.0110 * k, Q(8, 6, 4)                                # ONE crisp highlight, on the same side of both eyes
    a = np.linspace(0, 2 * np.pi, hk, endpoint=False)
    hx, hy = cx - 0.012 * side, cy + 0.014
    v = np.vstack([xyz(np.array([hx]), np.array([hy]), 0.0012), xyz(hx + np.cos(a) * hr, hy + np.sin(a) * hr, 0.0012)])
    hl = part(v, grad(Hd, v - A(0, 0, lift + 0.0012), 0.002), [(0, 1 + i, 1 + (i + 1) % hk) for i in range(hk)])
    parts.append(paint(_tidy(hl), "#FFFFFF", fam="glow"))
    return join(parts)


def _tidy(p):
    """Drop triangles with no area and make every triangle face the way its normals point."""
    v, t = p["v"], p["t"]
    t = t[np.linalg.norm(np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]), axis=1) > 1e-11]
    flip = np.einsum("ij,ij->i", np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]), p["n"][t].sum(1)) < 0
    t[flip] = t[flip][:, ::-1]
    p["t"] = t
    return p


def lid(side, lod, Hd, upper):
    """A lid as its own small piece. At rest it is a skin-coloured sliver along the edge of the eye (the upper one
    under the lid line); a shape slides it over the eye. It stays in front of the eye the whole way. Upper: blink (and a little for a squint). Lower: rises when the child smiles."""
    nu, nv = Q(8, 5), Q(3, 2)
    name = "x_blinkL" if side > 0 else "x_blinkR"

    def at(ex, ey, dz):
        x, y = eye_xy(ex, ey)
        return np.stack([x * side, y, surf_z(Hd, x, y) + dz], 1)
    u = np.tile(np.arange(nu + 1) / nu, nv + 1)
    v = np.repeat(np.linspace(0, 1, nv + 1), nu + 1)
    ex = lerp(-EA * 1.05, EA * 1.05, u)
    top, bot = rim(ex * 0.96)
    if upper:
        rest = at(ex, top + 0.0045 - 0.002 * v, 0.0036)
        moved = at(ex, lerp(top + 0.005, bot - 0.003, v), 0.0036)
    else:
        rest = at(ex, bot - 0.0045 + 0.002 * v, 0.0036)
        up = bot + (top - bot) * 0.27 * (1 - 0.35 * (ex / EA) ** 2)             # the raised lower lid: a soft arch
        moved = at(ex, lerp(bot - 0.006, up, v), 0.0036)
    p = surf(nu, nv, lambda a, b: at(lerp(-EA * 1.05, EA * 1.05, a), b * 0.01, 0.0))        # only for its triangles
    p["v"], p["n"] = moved, grad(Hd, moved - A(0, 0, 0.0036), 0.002)
    p = _tidy(p)                                                   # face the triangles the way the MOVED lid faces
    p["v"] = rest
    d = moved - rest
    if upper:
        p["morph"][name] = d
        p["morph"]["x_squint"] = d * 0.14
    else:
        p["morph"]["x_squint"] = d * 0.70
        p["morph"]["x_smile"] = d * 0.30
    paint(p, slot="skin", slot2="skin_warm", mix=0.16 + 0.10 * v, fam="skin")
    p["ao"] = np.full(len(rest), 0.97)
    return p


def lash(side, lod, Hd):
    """The upper lid line: a dark tapered strip with a small flick at the outer corner. It defines the eye."""
    n = Q(10, 7, 4)
    name = "x_blinkL" if side > 0 else "x_blinkR"

    def strip(shut):
        pts, rs = [], []
        for i in range(n):
            t = i / (n - 1)
            ex = lerp(-EA * 1.00, EA * 1.12, t)
            top, bot = rim(min(ex, EA * 0.985))
            ey = float(bot) * 0.90 if shut else float(top) + 0.0015
            ey += (0.010 if not shut else 0.006) * max(0.0, t - 0.86) / 0.14       # the flick
            x, y = eye_xy(ex, ey)
            pts.append((x * side, y, float(surf_z(Hd, x, y)[0]) + (0.0042 if shut else 0.0030)))
            rs.append((0.0036 + 0.0056 * math.sin(math.pi * min(1.0, t * 1.08)) ** 0.6) * Q(1.0, 1.1, 1.35))
        q = tube(pts, rs, Q(5, 4, 3))
        zc = np.interp(q["v"][:, 0] * side, [a[0] * side for a in pts], [a[2] for a in pts])
        q["v"][:, 2] = zc + (q["v"][:, 2] - zc) * 0.5              # a flat strip that hugs the face, not a sausage
        return q
    p = strip(False)
    if lod < 2:
        d = strip(True)["v"] - p["v"]
        p["morph"][name] = d
        p["morph"]["x_squint"] = d * 0.14
    return paint(p, "pupil", fam="clay")


def brow(side, lod, H0):
    """A brow as one clear soft shape. Level, with a gentle arch: never slanted down at the outside (that reads sad)."""
    n = Q(7, 5, 4)
    pts, rs = [], []
    for i in range(n):
        t = i / (n - 1)
        x = lerp(0.044, 0.150, t)
        y = 0.170 - 0.058 * (t - 0.5) ** 2 + 0.003 * t
        pts.append((x * side, y, float(surf_z(H0, x, y)[0]) + 0.0030))
        rs.append((0.0040 + 0.0042 * math.sin(math.pi * (0.12 + 0.76 * t)) ** 0.8) * Q(1.0, 1.1, 1.3))
    p = tube(pts, rs, Q(5, 4, 3))
    zc = np.interp(p["v"][:, 0] * side, [a[0] * side for a in pts], [a[2] for a in pts])
    p["v"][:, 2] = zc + (p["v"][:, 2] - zc) * 0.45
    return paint(p, slot="hair", fam="hair")


def smile_line(lod, H0):
    """The closed mouth: one clean dark line in the pressed-in smile. Thicker on far heads so it still reads."""
    n = Q(9, 7, 5)
    wide, up = Q(0.97, 0.97, 1.08), Q(1.0, 1.0, 1.45)               # far heads: a wider, more curved arc
    xs = np.linspace(-MHW * wide, MHW * wide, n)
    ys = MY - (up - 1) * 0.006 + MUP * up * (xs / MHW) ** 2
    zs = surf_z(H0, xs, ys)
    rs = [(0.0026 + 0.0036 * math.sin(math.pi * i / (n - 1)) ** 0.55) * Q(1.0, 1.25, 1.55) for i in range(n)]
    p = tube([(x, float(y), z + Q(-0.0006, 0.0008, 0.0022)) for x, y, z in zip(xs, ys, zs)], rs, Q(5, 4, 3))
    zc = np.interp(p["v"][:, 0], xs, zs)
    p["v"][:, 2] = zc + (p["v"][:, 2] - zc) * 0.55
    paint(p, "pupil", fam="clay")                                  # near black, like the lid line: it must read on every skin tone
    return p


def open_mouth(lod, H0):
    """The open mouth: a rounded dark shape, one soft band of upper teeth, a tongue. Three flat pieces that are
    slivers under the lip line when the mouth is shut; `x_open` unfolds them. No cavity, no single teeth."""
    def piece(nu, nv, hw, y_open, colour, dz):
        u = np.tile(np.arange(nu + 1) / nu, nv + 1)
        v = np.repeat(np.linspace(0, 1, nv + 1), nu + 1)
        x = lerp(-hw, hw, u)
        z = surf_z(H0, x, mouth_y(x))
        shut = np.stack([x, mouth_y(x) - 0.0010 - 0.0012 * v, z - 0.0030], 1)
        yo = y_open(x, v)
        deep = np.clip((mouth_y(x) - yo) / OPEN_D, 0, 1)             # the shape curves back a little toward the bottom
        opened = np.stack([x, yo, z + dz - 0.012 * deep * deep], 1)
        p = surf(nu, nv, lambda a, b: np.stack([lerp(-hw, hw, a), -b * 0.01, np.zeros_like(a)], 1))
        p["v"], p["n"] = opened, np.tile(A(0, 0, 1.0), (len(x), 1))
        p = _tidy(p)
        p["v"] = shut
        p["morph"]["x_open"] = opened - shut
        p["ao"] = np.ones(len(x))
        return paint(p, colour, fam="clay")
    prof = lambda x: np.maximum(1 - (x / MHW) ** 2, 0) ** 0.62
    bottom = lambda x: mouth_y(x) - OPEN_D * prof(x)
    cavity = piece(Q(8, 6), 3, MHW * 0.97, lambda x, v: lerp(mouth_y(x) - 0.001, bottom(x), v), "mouth", 0.0020)
    cavity["ao"][:] = 0.55
    tw = MHW * 0.74
    teeth = piece(Q(6, 4), 1, tw, lambda x, v: mouth_y(x) - 0.0025 - v * (0.004 + 0.0105 * np.maximum(1 - (x / tw) ** 2, 0) ** 0.5), "tooth", 0.0032)
    gw = 0.023
    tongue = piece(Q(6, 4), 2, gw, lambda x, v: bottom(x) + 0.0025 + (1 - v) * 0.015 * np.maximum(1 - (x / gw) ** 2, 0) ** 0.5, "tongue", 0.0030)
    return [cavity, teeth, tongue]


# ---- shapes: each is a function points -> moved points ---------------------------------------------------------
def w_smile(v):
    """Corners up and out, the middle dips a touch, the cheeks push up. (The lower lids rise in their own shape.)"""
    o = v.copy()
    for s in (1, -1):
        g = np.exp(-(np.linalg.norm(v - A(MHW * s, MY + MUP, 0.200), axis=1) / 0.034) ** 2)[:, None]
        o += g * A(0.009 * s, 0.013, -0.004)
        g2 = np.exp(-(np.linalg.norm(v - A(0.118 * s, 0.006, 0.140), axis=1) / 0.052) ** 2)[:, None]
        o += g2 * A(0.004 * s, 0.011, 0.006)
    mid = np.exp(-(np.linalg.norm(v - A(0, MY, 0.212), axis=1) / 0.024) ** 2)[:, None]
    o += mid * A(0, -0.003, 0)
    return o


def w_open(v):
    """The jaw drops: everything below the smile line goes down, most right under the line and at the chin."""
    o = v.copy()
    x = np.abs(v[:, 0])
    d = mouth_y(v[:, 0]) - v[:, 1]                                  # > 0 below the smile line
    prof = np.maximum(1 - (v[:, 0] / MHW) ** 2, 0) ** 0.62
    drop = lerp(0.030, OPEN_D * prof, np.exp(-np.maximum(d, 0) / 0.016))
    m = (d > 0) * sstep(0.165, 0.070, x) * sstep(-0.23, -0.125, v[:, 1]) * sstep(-0.02, 0.08, v[:, 2])
    o[:, 1] -= drop * m
    o[:, 2] -= drop * m * 0.22
    return o


def w_brow_up(v):
    o = v.copy()
    g = np.exp(-((v[:, 1] - 0.168) / 0.030) ** 2) * sstep(0.10, 0.17, v[:, 2]) * sstep(0.19, 0.12, np.abs(v[:, 0]))
    o[:, 1] += 0.015 * g
    return o


def w_band(young):
    """The two other grade bands as moves of the g23 head. The cranium, the ears and the eye centres stay put, so every
    hat, pair of glasses and device fits all three. Younger: rounder, fuller cheeks, a shorter chin and BIGGER eyes.
    Older: a slightly longer face, slimmer cheeks, smaller eyes for the face."""
    def w(v):
        o = v.copy()
        below = sstep(0.035, -0.020, v[:, 1])                                  # 0 under the eyes, 1 from the mouth down
        face = sstep(-0.06, 0.04, v[:, 2])
        chin_y = K.HEAD_BAND_ANCHORS["chin"]["k1" if young else "g45"][1]
        k = (chin_y - 0.035) / (K.HEAD_BAND_ANCHORS["chin"]["g23"][1] - 0.035)      # stretch of the lower face
        o[:, 1] = np.where(v[:, 1] < 0.035, lerp(v[:, 1], 0.035 + (v[:, 1] - 0.035) * k, below * face), o[:, 1])
        ck = np.exp(-(((np.abs(v[:, 0]) - 0.110) / 0.060) ** 2 + ((v[:, 1] - 0.000) / 0.060) ** 2 + ((v[:, 2] - 0.11) / 0.08) ** 2))
        o[:, 0] += np.sign(v[:, 0]) * ck * (0.008 if young else -0.008)
        o[:, 2] += ck * (0.004 if young else -0.003)
        jaw = np.exp(-(((np.abs(v[:, 0]) - 0.120) / 0.050) ** 2 + ((v[:, 1] + 0.045) / 0.035) ** 2 + ((v[:, 2] - 0.03) / 0.07) ** 2))
        o[:, 0] += np.sign(v[:, 0]) * jaw * (-0.006 if young else 0.006)
        tip = np.exp(-(np.linalg.norm(v - A(0, 0.030, 0.228), axis=1) / 0.030) ** 2)
        o[:, 1] += tip * (0.004 if young else -0.004)
        o[:, 2] += tip * (-0.004 if young else 0.004)
        s = 1.08 if young else 0.93                                            # eyes: scaled about their own centres
        for sd_ in (1, -1):
            dx, dy = v[:, 0] - EYE[0] * sd_, v[:, 1] - EYE[1]
            wt = sstep(0.096, 0.068, np.hypot(dx, dy)) * (v[:, 0] * sd_ > 0) * (v[:, 2] > 0.05)
            o[:, 0] += (s - 1) * dx * wt
            o[:, 1] += (s - 1) * dy * wt
        nk = sstep(-0.09, -0.15, v[:, 1])[:, None] * (0.93 if young else 1.07) + (1 - sstep(-0.09, -0.15, v[:, 1])[:, None])
        o[:, [0, 2]] = (o[:, [0, 2]] - A(0, -0.045)) * nk + A(0, -0.045)        # neck: thinner when young
        return o
    return w


def build(lod):
    H0, Hd, H = head_fields(lod)
    head = mesh(H, (-0.27, -0.33, -0.28), (0.27, 0.41, 0.27), Q(1800, 760, 124), vox=Q(0.0050, 0.0060, 0.0075))
    v = head["v"]
    # ---- paint: skin with blush on the cheeks, warm ears and nose tip, a warmer lower lip ---------------------
    warm = np.zeros(len(v))
    for s in (1, -1):
        warm += 0.85 * np.exp(-(np.linalg.norm((v - A(0.124 * s, 0.012, 0.130)) / A(1.0, 0.72, 1.4), axis=1) / 0.050) ** 2)
        warm += 0.40 * np.exp(-(np.linalg.norm(v - A(0.226 * s, 0.085, -0.015), axis=1) / 0.045) ** 2)
    warm += 0.28 * np.exp(-(np.linalg.norm(v - A(0, 0.024, 0.236), axis=1) / 0.026) ** 2)
    warm += 0.34 * np.exp(-(np.linalg.norm((v - A(0, MY - 0.017, 0.210)) / A(2.0, 0.6, 1.0), axis=1) / 0.016) ** 2)
    paint(head, slot="skin", slot2="skin_warm", mix=np.clip(warm, 0, 1), fam="skin")
    skin = [head]
    line = smile_line(lod, H0)
    face = [line]
    if lod < 2:
        face += open_mouth(lod, H0)
    for s in (1, -1):
        face.append(eye_patch(s, lod, Hd))
        if lod < 2:
            face += [lid(s, lod, Hd, True), lid(s, lod, Hd, False)]
        face += [lash(s, lod, Hd), brow(s, lod, H0)]
    brows = [q for i, q in enumerate(face) if q["sd"][0, 0] == P.SLOT_ID["hair"]]
    # ---- shapes ------------------------------------------------------------------------------------------------
    add_morph(head, "x_open", w_open)                              # only the clay drops; the mouth pieces unfold by themselves
    for p in skin + face:
        own_smile = p["morph"].get("x_smile")                      # the lower lids already carry their part of the smile
        add_morph(p, "x_smile", w_smile)
        add_morph(p, "x_browUp", w_brow_up)
        if own_smile is not None:
            p["morph"]["x_smile"] = p["morph"]["x_smile"] + own_smile
    for p in brows:
        p["morph"]["x_browUp"] *= 1.6
    for nm, young in (("v_bandK1", True), ("v_band45", False)):
        for p in skin + face:
            add_morph(p, nm, w_band(young))
    n_head = len(head["v"])
    out = join(skin + face)
    ao0 = out["ao"].copy()
    bake_ao(out, dist=0.10, rays=Q(40, 32, 24), strength=0.55)
    smooth_ao(out, 2, np.arange(len(out["v"])) < n_head)
    out["ao"][n_head:] = ao0[n_head:]                              # the face pieces keep the shade they were given
    for sd_ in (1, -1):                                            # no grey round the eyes: it reads as tired
        ex, ey = eye_local(out["v"], sd_)
        near = sstep(0.110, 0.070, np.hypot(ex, ey)) * (np.arange(len(out["v"])) < n_head) * (out["v"][:, 0] * sd_ > 0)
        out["ao"] = lerp(out["ao"], np.maximum(out["ao"], 0.95), near)
    if lod == 2:                                                   # far heads keep only the grade-band shapes
        out["morph"] = {k: d for k, d in out["morph"].items() if k.startswith("v_")}
    return out


def sockets():
    s = dict(K.HEAD_ANCHORS)
    s["chin"] = K.HEAD_BAND_ANCHORS["chin"]["g23"]
    return s
