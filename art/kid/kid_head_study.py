"""Sculpted head STUDY (not the production head: packages A-14 to A-16 own that).

What it tries: a head with real structure instead of a balloon with a drawn face: cranium, cheeks, jaw and chin, a
modelled nose, lids set over real eyeballs, ears, lips, a neck. One mesh, one draw call, no texture.
How it is made: two groups of clay forms, SKULL (everything that stays still) and JAW (everything that drops when the
mouth opens). The mesh is made with the mouth OPEN, so the lips and the inside of the mouth get their own
triangles, then closed by turning the jaw points back. "Open" is therefore a true shape of the same mesh.
Every other shape (smile, blink, squint, brows, the two other grade bands) is a smooth move of the same points.

Head space: origin at the head pivot, Y up, +Z out of the face. The cranium IS the contract's fit skull.
"""
import math
import numpy as np
from clay import *
import kitspec as K
import palette as P

ASSET = dict(id="kid_head_study", cls="head", version=1, title="Sculpted head study", study=True,
             anchors={"chin": K.HEAD_BAND_ANCHORS["chin"]},
             notes="Study for the art direction (A-10). Eyes do not turn yet (no eye bones); shapes: smile, open, blink L/R, squint, brow up, two grade bands.")

SK = K.FIT_SKULL
EYE = K.HEAD_ANCHORS["eyeL"]           # (x, y, z) of the left eye centre on the lid plane
EYE_C = (EYE[0], EYE[1], 0.094)        # centre of the eyeball
EYE_R = 0.072                          # eyeball radius: big and flat reads friendlier than small and bulging
HINGE = (0.035, -0.025)                # jaw hinge axis: (y, z), in front of the ear lobe
OPEN = math.radians(17.0)              # how far the jaw is open in the pose the mesh is made in ( = x_open 1.0)
EYE_TILT = math.radians(5.0)           # outer corners a little higher: friendly, never sad


def eye_local(p, side):
    """Point -> (ex, ey) in the plane of one eye, turned by the tilt. side = +1 left, -1 right."""
    x, y = (p[:, 0] * side - EYE[0]), p[:, 1] - EYE[1]
    c, s = math.cos(EYE_TILT), math.sin(EYE_TILT)
    return x * c + y * s, -x * s + y * c


def lid_shape(ex, ey):
    """< 1 inside the eye opening. Flatter on top (the upper lid rests on the iris), rounder below."""
    a = 0.047
    b = np.where(ey > 0, 0.037, 0.041)
    return (np.abs(ex / a) ** 2.6 + np.abs(ey / b) ** 2.6) ** (1 / 2.6)


def eye_hole(side):
    def f(p):
        ex, ey = eye_local(p, side)
        d2 = (lid_shape(ex, ey) - 1.0) * 0.040          # roughly a distance
        return np.maximum(d2, 0.112 - p[:, 2])          # the hole goes forward from z = 0.112
    return f


MOUTH_HW = 0.056                       # half width of the mouth opening
MOUTH_BACK = 0.105                     # how deep the mouth goes (z)
SLIT = 0.0030                          # half height of the closed mouth line


def mouth_y(x):
    """The mouth line: corners a little higher than the middle, so the resting face is friendly."""
    return -0.026 + 0.010 * (x / 0.050) ** 2


def head_field():
    """The closed head as one piece of clay. No mouth yet: the mouth is opened by `open_field`."""
    cran = ell(SK["centre"], SK["radii"])
    face = ell((0, 0.040, 0.040), (0.180, 0.132, 0.160))                         # the lower face: one wide soft mass
    cheeks = sym(ell((0.102, 0.026, 0.098), (0.078, 0.078, 0.074)))             # full child cheeks, under the eyes
    muzzle = ell((0, -0.016, 0.150), (0.074, 0.050, 0.066))                      # brings the mouth forward of the chin
    chin = ell((0, -0.056, 0.136), (0.058, 0.036, 0.046))
    lids = sym(ell((EYE[0], EYE[1] + 0.004, 0.114), (0.074, 0.066, 0.060)))     # the mound the eye opening is cut in
    brow = ell((0, 0.174, 0.172), (0.150, 0.030, 0.045))                         # a soft brow bone: sets the eyes back
    bridge = cap((0, 0.112, 0.192), (0, 0.058, 0.218), 0.015, 0.016)
    tip = ell((0, 0.046, 0.226), (0.0235, 0.0200, 0.0215))                       # a button nose: small, round, a little up
    lip_u = ell((0, -0.0155, 0.2060), (0.040, 0.0095, 0.011))
    lip_l = ell((0, -0.0350, 0.2020), (0.031, 0.0105, 0.011))
    ear = sym(cut(0.008, ell((0.217, 0.085, -0.022), (0.021, 0.054, 0.038), rot=(0, 0.42, 0.10)),
                  ell((0.234, 0.088, -0.012), (0.012, 0.034, 0.021), rot=(0, 0.42, 0.10))))
    neck = cap((0, 0.02, -0.032), (0, -0.25, -0.048), 0.082, 0.086)
    f = U(0.070, cran, face)
    f = U(0.062, f, cheeks, muzzle)
    f = U(0.036, f, chin, brow)
    f = U(0.030, f, lids)
    f = U(0.030, f, bridge)
    f = U(0.020, f, tip)
    f = U(0.012, f, lip_u, lip_l)
    f = U(0.018, f, ear)
    f = U(0.050, f, neck)
    return cut(0.006, f, eye_hole(1), eye_hole(-1))


def jaw_weight(c):
    """How much of the jaw's turn each point of the CLOSED head takes: 0 skull, 1 chin and lower lip.
    Across the mouth line the weight jumps (that jump IS the mouth opening); everywhere else it is smooth, so the
    cheeks stretch instead of tearing."""
    x, y, z = np.abs(c[:, 0]), c[:, 1], c[:, 2]
    d = mouth_y(c[:, 0]) - y                                                     # > 0 below the mouth line
    soft = 1.0 / (1.0 + np.exp(-np.clip(d / 0.026, -30, 30)))
    hard = np.clip(0.5 + d / (2 * SLIT * 0.8), 0.0, 1.0)
    J = sstep(MOUTH_HW, MOUTH_HW - 0.022, x) * sstep(MOUTH_BACK - 0.02, MOUTH_BACK + 0.02, z)
    m = sstep(0.175, 0.070, x) * sstep(-0.20, -0.115, y) * sstep(-0.04, 0.07, z)
    return np.clip(m * (soft + J * (hard - soft)), 0.0, 1.0), J


def mouth_gap(c):
    """< 0 inside the thin sheet of clay that is taken out along the mouth line (it becomes the open mouth)."""
    w, J = jaw_weight(c)
    return np.maximum(np.abs(mouth_y(c[:, 0]) - c[:, 1]) - SLIT, (0.04 - J) * 0.05)


def close_points(o):
    """Open-pose points -> (the same points with the mouth closed, the share of the jaw turn each one took)."""
    lo, hi = np.zeros(len(o)), np.ones(len(o))
    for _ in range(18):                                                          # solve  weight(closed point) = s
        s = (lo + hi) * 0.5
        w, _ = jaw_weight(rot_jaw(o, -OPEN * s))
        up = w > s
        lo, hi = np.where(up, s, lo), np.where(up, hi, s)
    s = (lo + hi) * 0.5
    return rot_jaw(o, -OPEN * s), s


def rot_jaw(p, ang):
    """Turn points about the jaw hinge (an axis along X) by one angle each."""
    ang = np.broadcast_to(np.asarray(ang, dtype=np.float64), (len(p),))
    y, z = p[:, 1] - HINGE[0], p[:, 2] - HINGE[1]
    c, s = np.cos(ang), np.sin(ang)
    return np.stack([p[:, 0], HINGE[0] + y * c - z * s, HINGE[1] + y * s + z * c], 1)


def tooth_band(lod):
    """Upper teeth: a small curved band fixed to the skull. Hidden inside the closed mouth; seen when it opens."""
    n = Q(8, 6, 4)
    pts_top, pts_bot = [], []
    for i in range(n + 1):
        a = (i / n - 0.5) * 1.9
        x, z = math.sin(a) * 0.043, 0.150 + math.cos(a) * 0.040
        pts_top.append((x, 0.010, z))
        pts_bot.append((x * 0.96, -0.006, z - 0.002))
    v = np.array(pts_top + pts_bot)
    nrm = np.array([(math.sin((i / n - 0.5) * 1.9), 0.15, math.cos((i / n - 0.5) * 1.9)) for i in range(n + 1)] * 2)
    t = []
    for i in range(n):
        t += [(i, i + 1, n + 1 + i), (i + 1, n + 2 + i, n + 1 + i)]
    p = part(v, nrm / np.linalg.norm(nrm, axis=1, keepdims=True), t)
    return paint(fix_winding(p), "tooth", fam="gloss")


def eyeball(side, lod):
    """The visible front of one eyeball: white, iris (palette slot `eye`), pupil and two catch lights. No texture."""
    R = EYE_R
    gaze = (-0.004 * side, 0.002)                                  # a touch toward the nose and up: looks at you, not past you
    rings = [(0.0, "pupil"), (0.0150, "pupil"), (0.0150, "iris"), (0.0325, "iris"), (0.0325, "limbus"), (0.0360, "limbus"), (0.0360, "white"), (0.062, "white")]
    seg = Q(14, 10, 6)
    if lod == 2:
        rings = [(0.0, "pupil"), (0.017, "pupil"), (0.017, "iris"), (0.035, "iris"), (0.035, "white"), (0.060, "white")]
        seg = 5
    prof = [(r, math.sqrt(R * R - r * r) - R) for r, _ in rings]

    def fn(u, v):
        x = np.clip(v, 0, 1) * (len(prof) - 1)
        i = np.minimum(x.astype(int), len(prof) - 2)
        t = x - i
        r = lerp(np.array([q[0] for q in prof])[i], np.array([q[0] for q in prof])[i + 1], t)
        z = lerp(np.array([q[1] for q in prof])[i], np.array([q[1] for q in prof])[i + 1], t)
        a = u * 2 * np.pi
        return np.stack([r * np.cos(a), r * np.sin(a), z], 1)
    p = surf(seg, len(prof) - 1, fn, wrap_u=True)
    rr = np.hypot(p["v"][:, 0], p["v"][:, 1])
    row = np.repeat(np.arange(len(rings)), seg)
    kind = np.array([k for _, k in rings])[row]
    p["n"] = p["v"] - A(0, 0, -R)
    p["n"] /= np.linalg.norm(p["n"], axis=1, keepdims=True)
    paint(p, "eye_white", fam="gloss")
    paint(p, slot="eye", fam="gloss", where=(kind == "iris") | (kind == "limbus"))
    paint(p, "pupil", fam="gloss", where=kind == "pupil")
    # lid shadow on the top of the iris and a dark rim: painted into the shade channel, so any iris colour works
    top = sstep(-0.010, 0.034, p["v"][:, 1])
    p["ao"] = np.where(kind == "iris", 1.0 - 0.45 * top, p["ao"])
    p["ao"] = np.where(kind == "limbus", 0.42, p["ao"])
    p["ao"] = np.where(kind == "white", 1.0 - 0.12 * sstep(0.0, 0.05, p["v"][:, 1]) - 0.08 * sstep(0.040, 0.062, rr), p["ao"])
    p = _clean_part(p)
    # move the iris for the gaze, then seat the eyeball
    p["v"][:, 0] += gaze[0] * (rr < 0.045)
    p["v"][:, 1] += gaze[1] * (rr < 0.045)
    parts = [xf(p, (EYE_C[0] * side, EYE_C[1], EYE_C[2] + R))]
    if lod < 2:                                                    # catch lights: what makes an eye look alive
        for (cx, cy, cr) in ((-0.012, 0.013, 0.0075), (0.009, -0.010, 0.0038)):
            k = Q(7, 5)
            a = np.linspace(0, 2 * np.pi, k, endpoint=False)
            v = np.vstack([[cx, cy, 0], np.stack([cx + np.cos(a) * cr, cy + np.sin(a) * cr, np.zeros(k)], 1)])
            v[:, 2] = np.sqrt(R * R - v[:, 0] ** 2 - v[:, 1] ** 2) - R + 0.0025
            hl = part(v, np.tile(A(0, 0, 1), (k + 1, 1)), [(0, 1 + i, 1 + (i + 1) % k) for i in range(k)])
            parts.append(xf(paint(hl, "#FFFFFF", fam="glow"), (EYE_C[0] * side + gaze[0], EYE_C[1] + gaze[1], EYE_C[2] + R)))
    e = join(parts)
    back = np.tile(A(0, 0, -1.0), (len(e["v"]), 1))             # a shut lid lies where the ball was: the ball steps back
    e["morph"]["x_blinkL" if side > 0 else "x_blinkR"] = back * 0.019
    e["morph"]["x_squint"] = back * 0.004
    return e


def _clean_part(p):
    v, t = p["v"], p["t"]
    fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    p["t"] = t[np.linalg.norm(fn, axis=1) > 1e-11]
    flip = np.einsum("ij,ij->i", np.cross(v[p["t"][:, 1]] - v[p["t"][:, 0]], v[p["t"][:, 2]] - v[p["t"][:, 0]]), p["n"][p["t"]].sum(1)) < 0
    p["t"][flip] = p["t"][flip][:, ::-1]
    return p


def lid_z(x_abs, y):
    """Depth of the lid surface in front of the eyeball (used to lay lashes and to slide lids)."""
    r2 = (x_abs - EYE_C[0]) ** 2 + (y - EYE_C[1]) ** 2
    return EYE_C[2] + np.sqrt(np.maximum(EYE_R ** 2 - r2, 1e-6))


def lid(side, lod):
    """The upper eyelid as its own small piece. At rest it is folded away inside the brow; the blink shape brings it
    down over the eye as part of a ball a little bigger than the eyeball. (Moving the face skin alone cannot shut an
    eye at this triangle count: there are too few points to wrap a ball.)"""
    nu, nv = Q(6, 4), Q(3, 2)
    R2 = EYE_R + 0.007
    c, s = math.cos(EYE_TILT), math.sin(EYE_TILT)

    def at(ex, ey, dz=0.0):
        x, y = EYE[0] + ex * c - ey * s, EYE[1] + ex * s + ey * c
        return np.stack([x * side, y, EYE_C[2] + np.sqrt(np.maximum(R2 ** 2 - (x - EYE_C[0]) ** 2 - (y - EYE_C[1]) ** 2, 1e-6)) + dz], 1)

    def fn(u, v):
        ex = lerp(-0.052, 0.052, u)
        prof = np.maximum(1 - np.abs(ex / 0.0525) ** 2.6, 0) ** (1 / 2.6)
        return at(ex, 0.037 * prof + 0.0045 - 0.0015 * v, -0.003 * v)       # folded: a thin strip above the opening
    p = surf(nu, nv, fn)
    u = np.tile(np.arange(nu + 1) / nu, nv + 1)
    v = np.repeat(np.linspace(0, 1, nv + 1), nu + 1)
    ex = lerp(-0.052, 0.052, u)
    prof = np.maximum(1 - np.abs(ex / 0.0525) ** 2.6, 0) ** (1 / 2.6)
    shut = at(ex, lerp(0.037 * prof + 0.004, -0.041 * prof - 0.003, v))
    p["n"] = shut - A(EYE_C[0] * side, EYE_C[1], EYE_C[2])
    p["n"] /= np.linalg.norm(p["n"], axis=1, keepdims=True)
    folded, p["v"] = p["v"], shut                                  # face the triangles the way the SHUT lid faces
    p = fix_winding(p)
    p["v"] = folded
    p["morph"]["x_blinkL" if side > 0 else "x_blinkR"] = shut - folded
    paint(p, slot="skin", slot2="skin_warm", mix=0.25 + 0.45 * v, fam="skin")
    p["ao"] = 0.97 - 0.10 * v
    return p


def lash(side, lod):
    """The upper lid line: a dark tapered strip on the edge of the lid. Defines the eye at small sizes."""
    n = Q(9, 6, 4)
    pts, rs = [], []
    for i in range(n):
        t = i / (n - 1)
        ex = lerp(-0.047, 0.050, t)
        ey = 0.037 * (1 - abs(ex / 0.047) ** 2.6) ** (1 / 2.6) if abs(ex) < 0.047 else 0.0
        ey = max(ey, 0.0) + 0.002 + (0.006 * max(0.0, t - 0.8) / 0.2)          # a small flick at the outer corner
        c, s = math.cos(EYE_TILT), math.sin(EYE_TILT)
        x, y = EYE[0] + ex * c - ey * s, EYE[1] + ex * s + ey * c
        pts.append((x * side, y, float(lid_z(x, y)) + 0.0125))
        rs.append(0.0035 + 0.0042 * math.sin(math.pi * min(1.0, t * 1.15)) ** 0.7 + 0.002 * t)
    p = tube(pts, rs, Q(5, 4, 3))
    return paint(p, slot="hair", fam="hair")


def brow(side, lod):
    n = Q(7, 5, 3)
    pts, rs = [], []
    for i in range(n):
        t = i / (n - 1)
        x = lerp(0.040, 0.140, t)
        y = 0.181 + 0.007 * (1 - t) ** 2 + 0.006 * math.sin(math.pi * min(1.0, t * 1.15)) - 0.012 * max(0.0, t - 0.6) / 0.4
        zc = SK["centre"][2] + SK["radii"][2] * math.sqrt(max(1e-6, 1 - (x / SK["radii"][0]) ** 2 - ((y - SK["centre"][1]) / SK["radii"][1]) ** 2))
        zb = 0.172 + 0.045 * math.sqrt(max(0.0, 1 - (x / 0.150) ** 2 - ((y - 0.174) / 0.030) ** 2))
        pts.append((x * side, y, max(zc, zb) + 0.006))
        rs.append(0.0064 * (0.50 + 0.50 * math.sin(math.pi * (0.25 + 0.60 * (1 - t)))))
    p = tube(pts, rs, Q(5, 4, 3))
    zs = np.interp(np.abs(p["v"][:, 0]), [abs(q[0]) for q in pts], [q[2] for q in pts])
    p["v"][:, 2] = zs + (p["v"][:, 2] - zs) * 0.55                  # a flat strip that hugs the brow bone, not a sausage
    return paint(p, slot="hair", fam="hair")


# ---- shapes: each is a function points -> moved points, on the CLOSED head --------------------------------------
def w_smile(v):
    o = v.copy()
    for s in (1, -1):
        c = A(0.052 * s, -0.019, 0.190)
        g = np.exp(-(np.linalg.norm(v - c, axis=1) / 0.050) ** 2)[:, None]
        o += g * A(0.024 * s, 0.018, -0.012)                                   # corners up, out and back
        ck = A(0.108 * s, 0.030, 0.128)
        g2 = np.exp(-(np.linalg.norm(v - ck, axis=1) / 0.062) ** 2)[:, None]
        o += g2 * A(0.005 * s, 0.011, 0.007)                                   # cheeks lift and fill
    mid = np.exp(-(np.linalg.norm(v - A(0, -0.026, 0.205), axis=1) / 0.030) ** 2)[:, None]
    o += mid * A(0, -0.004, -0.003)                                            # the middle of the mouth dips: a curve, not a slide
    return o


def w_lids(upper, lower):
    """Slide the lids over the eyeball: upper 1 = fully shut from above, lower 1 = lower lid a third of the way up."""
    def w(v, side_only=0):
        o = v.copy()
        for s in (1, -1):
            if side_only and s != side_only:
                continue
            ex, ey = eye_local(v, s)
            top = 0.037 * np.maximum(1 - np.abs(ex / 0.047) ** 2.6, 0) ** (1 / 2.6)
            bot = -0.041 * np.maximum(1 - np.abs(ex / 0.047) ** 2.6, 0) ** (1 / 2.6)
            near = (np.abs(ex) < 0.062) & (v[:, 2] > 0.10)
            # upper lid: the rim (ey = top) travels to the lower rim; skin above follows less and less
            reach_u = np.clip(1 - (ey - top) / 0.030, 0, 1) * (ey > top - 0.012)
            dy_u = -(top - bot - 0.003) * upper * reach_u ** 2
            reach_l = np.clip(1 - (bot - ey) / 0.040, 0, 1) * (ey < bot + 0.012)
            dy_l = (top - bot) * 0.34 * lower * reach_l ** 2
            side_fall = sstep(0.062, 0.040, np.abs(ex))
            dy = (dy_u + dy_l) * near * side_fall
            ny = ey + dy
            c, sn = math.cos(EYE_TILT), math.sin(EYE_TILT)
            # where a lid has moved over the opening it must lie on the eyeball, not hang in front of it
            xa, ya = EYE[0] + ex * c - ny * sn, EYE[1] + ex * sn + ny * c
            over = (lid_shape(ex, ny) < 1.05) & near & (np.abs(dy) > 1e-5)
            zt = lid_z(xa, ya) + 0.004
            o[:, 1] = np.where(near, o[:, 1] + dy * c, o[:, 1])
            o[:, 0] = np.where(near, o[:, 0] - dy * sn * s, o[:, 0])
            o[:, 2] = np.where(over, np.maximum(lerp(v[:, 2], zt, np.clip(np.abs(dy) / 0.02, 0, 1)), zt - 0.004), o[:, 2])
        return o
    return w


def w_brow_up(v):
    o = v.copy()
    g = np.exp(-((v[:, 1] - 0.170) / 0.034) ** 2) * sstep(0.10, 0.17, v[:, 2]) * sstep(0.19, 0.12, np.abs(v[:, 0]))
    o[:, 1] += 0.016 * g
    return o


def w_band(young):
    """The two other grade bands as moves of the g23 head. Nothing above the eye line moves: the fit skull, the eyes,
    the ears and the nose bridge are the same for every band, so every hat, pair of glasses and device fits all three."""
    def w(v):
        o = v.copy()
        below = sstep(0.070, -0.010, v[:, 1])                                 # 0 at the eye line, 1 from the mouth down
        face = sstep(-0.06, 0.04, v[:, 2])                                     # the face, not the back of the neck
        chin_y = K.HEAD_BAND_ANCHORS["chin"]["k1" if young else "g45"][1]
        k = (chin_y - 0.060) / (K.HEAD_BAND_ANCHORS["chin"]["g23"][1] - 0.060)      # stretch factor of the lower face
        o[:, 1] = np.where(v[:, 1] < 0.060, lerp(v[:, 1], 0.060 + (v[:, 1] - 0.060) * k, below * face + (1 - face) * 0), o[:, 1])
        ck = np.exp(-(((np.abs(v[:, 0]) - 0.105) / 0.060) ** 2 + ((v[:, 1] - 0.005) / 0.060) ** 2 + ((v[:, 2] - 0.11) / 0.08) ** 2))
        o[:, 0] += np.sign(v[:, 0]) * ck * (0.010 if young else -0.008)        # fuller cheeks when young, slimmer when older
        jaw = np.exp(-(((np.abs(v[:, 0]) - 0.120) / 0.050) ** 2 + ((v[:, 1] + 0.045) / 0.035) ** 2 + ((v[:, 2] - 0.03) / 0.07) ** 2))
        o[:, 0] += np.sign(v[:, 0]) * jaw * (-0.006 if young else 0.007)       # a little more jaw corner with age
        tip = np.exp(-(np.linalg.norm(v - A(0, 0.040, 0.232), axis=1) / 0.030) ** 2)
        o[:, 1] += tip * (0.005 if young else -0.004)                           # shorter, rounder nose when young
        o[:, 2] += tip * (-0.004 if young else 0.004)
        nk = sstep(-0.09, -0.15, v[:, 1])[:, None] * (0.93 if young else 1.07) + (1 - sstep(-0.09, -0.15, v[:, 1])[:, None])
        o[:, [0, 2]] = (o[:, [0, 2]] - A(0, -0.045)) * nk + A(0, -0.045)        # neck: thinner when young
        return o
    return w


def build(lod):
    H = head_field()
    closed_f = lambda c: np.maximum(H(c), -mouth_gap(c))

    def open_f(o):                                                 # the head with the mouth open: what gets meshed
        c, _ = close_points(o)
        return closed_f(c)
    head = mesh(open_f, (-0.27, -0.33, -0.28), (0.27, 0.41, 0.27), Q(2060, 850, 180), vox=Q(0.0050, 0.0060, 0.0075))
    v = head["v"]
    closed, _ = close_points(v)
    head["morph"]["x_open"] = v - closed
    head["v"], head["n"] = closed, grad(closed_f, closed, 0.0012)
    v = head["v"]
    # ---- paint -----------------------------------------------------------------------------------------------
    warm = np.zeros(len(v))
    for s in (1, -1):
        warm += 0.42 * np.exp(-(np.linalg.norm((v - A(0.112 * s, 0.012, 0.135)) / A(1.0, 0.8, 1.2), axis=1) / 0.050) ** 2)      # cheek blush
        warm += 0.40 * np.exp(-(np.linalg.norm(v - A(0.226 * s, 0.085, -0.015), axis=1) / 0.045) ** 2)                            # ears
    warm += 0.30 * np.exp(-(np.linalg.norm(v - A(0, 0.038, 0.236), axis=1) / 0.028) ** 2)                                         # nose tip
    lips = np.maximum(np.exp(-(np.linalg.norm((v - A(0, -0.016, 0.214)) / A(2.4, 0.50, 1.0), axis=1) / 0.020) ** 2),
                      np.exp(-(np.linalg.norm((v - A(0, -0.035, 0.210)) / A(1.9, 0.55, 1.0), axis=1) / 0.020) ** 2))
    warm = np.clip(np.maximum(warm, lips * 0.48), 0, 1)
    paint(head, slot="skin", slot2="skin_warm", mix=warm, fam="skin")
    inside = (mouth_gap(v) < 0.0012) & (H(v) < -0.0035)
    paint(head, "mouth", fam="clay", where=inside)
    parts = [head]
    lit = []                                                       # parts that live inside the closed mouth: no baked shade
    if lod < 2:
        tb = tooth_band(lod)
        tb["morph"]["x_open"] = np.tile(A(0, -0.030, 0), (len(tb["v"]), 1))     # tucked up when shut; drops into view
        parts.append(tb)
        lit.append(tb)
        tongue = paint(ball((0, -0.047, 0.158), (0.032, 0.010, 0.034), Q(8, 6), Q(4, 3)), "tongue", fam="clay")
        tongue["morph"]["x_open"] = rot_jaw(tongue["v"], OPEN) - tongue["v"]
        lit.append(tongue)
        parts.append(tongue)
    face_bits = []
    for s in (1, -1):
        parts.append(eyeball(s, lod))
        if lod < 2:
            parts.append(lid(s, lod))
            lit.append(parts[-1])
        face_bits += [lash(s, lod), brow(s, lod)]
    # ---- shapes ------------------------------------------------------------------------------------------------
    brows = face_bits[1::2]
    for p in [head] + face_bits:
        add_morph(p, "x_smile", w_smile)
        add_morph(p, "x_squint", w_lids(0.16, 1.0))
        add_morph(p, "x_browUp", w_brow_up)
    for sd_, lash_ in ((1, face_bits[0]), (-1, face_bits[2])):      # the lash line rides down with the lid: a shut eye is a curve
        add_morph(lash_, "x_blinkL" if sd_ > 0 else "x_blinkR", lambda q, sd_=sd_: w_lids(1.0, 0.0)(q, sd_))
    for p in brows:                                                # brows barely follow a squint, and rise more than the skin under them
        p["morph"]["x_squint"] *= 0.25
        p["morph"]["x_browUp"] *= 1.7
    for nm, young in (("v_bandK1", True), ("v_band45", False)):
        for p in parts + face_bits:
            add_morph(p, nm, w_band(young))
    n_head = len(head["v"])
    out = join(parts + face_bits)
    ao0 = out["ao"].copy()
    bake_ao(out, dist=0.10, rays=Q(40, 32, 24), strength=0.62)
    smooth_ao(out, 2, np.arange(len(out["v"])) < n_head)
    hid = np.zeros(len(out["v"]), bool)
    hid[:n_head] = inside                                          # the mouth is baked shut: light its inside by hand
    out["ao"] = np.where(hid, 0.88, out["ao"])
    o = n_head
    for q in parts[1:]:                                            # teeth, tongue and lids are tucked away when baked: keep their own shade
        if any(q is t_ for t_ in lit):
            out["ao"][o:o + len(q["v"])] = ao0[o:o + len(q["v"])]
        o += len(q["v"])
    if lod == 2:                                                   # far heads keep only the grade-band shapes
        out["morph"] = {k: d for k, d in out["morph"].items() if k.startswith("v_")}
    for sd_ in (1, -1):                                            # no dark rings under the eyes: they read as tired
        ex, ey = eye_local(out["v"], sd_)
        under = sstep(0.012, -0.010, ey) * sstep(0.085, 0.050, np.hypot(ex, ey)) * (out["sd"][:, 3] == P.FAMILY_ID["skin"])
        out["ao"] = lerp(out["ao"], np.maximum(out["ao"], 0.93), under)
    return out


def sockets():
    s = dict(K.HEAD_ANCHORS)
    s["chin"] = K.HEAD_BAND_ANCHORS["chin"]["g23"]
    return s
