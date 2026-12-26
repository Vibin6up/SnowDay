"""The kid's head (packages A-14 and A-16): a sculpted head that carries a designed face.

What changed from the second head study, and why (the full record is in art/DIRECTION.md section 15):
  outline   the skin is no longer a decimated blob. It is a regular grid of points found by casting rays from the
            middle of the head onto the clay, with more rows and columns where the face is. A jaw, a cheek and a chin
            now turn in even steps, so the outline is a curve at every size.
  lids      the eyes are real openings in the skin with a rim, and the lids are that skin. A blink is the rim
            closing (the skin above it stretches down); nothing lies on top of anything.
  gaze      behind each opening sits a shallow eyeball: a white that never moves and an iris on its own bone
            (eyeL, eyeR) that turns about the eyeball's centre, so the rim hides whatever turns out of view.
  mouth     the smile line is a real slit. Behind it is a mouth with depth: upper teeth that stay with the skull,
            a tongue and a dark back that drop with the jaw.
  far level its own face (no openings): bigger simple eyes on the surface and a thick smile ribbon.

Head space: origin at the head pivot, Y up, +Z out of the face. The cranium IS the contract's fit skull.
Everything is rigid on the `head` bone except the two irises (and half of each highlight).
"""
import math
import numpy as np
from clay import *
import kitspec as K
import palette as P

ASSET = dict(id="kid_head", cls="head", version=2, title="Kid head", anchors={"chin": K.HEAD_BAND_ANCHORS["chin"]},
             notes="Sculpted head, designed face. 12 expression channels, 2 grade-band shapes, eyes that turn on the eyeL / eyeR bones.")

SK = K.FIT_SKULL
EYE = K.HEAD_ANCHORS["eyeL"]           # centre of the left eye opening
PIV = A(*K.EYE_BALL["pivot"])          # centre of the left eyeball: the eyeL bone sits here
EA, EB_TOP, EB_BOT, EPOW = 0.057, 0.037, 0.046, 2.4     # eye opening: half width, height above and below the centre
EYE_TILT = math.radians(6.0)           # outer corners a little higher: friendly, never sad
DISH = 0.0040                          # the eye lies in a shallow soft dish, not in a socket with a brow ridge
GAP = 0.0050                           # the white sits this far behind the rim
IRIS_R, PUPIL_R = 0.0365, 0.0165       # a big iris: it nearly fills the opening from lid to lid
IRIS_C = (-0.003, -0.004)              # iris centre in the eye's own frame: a touch toward the nose and down
CLOSE = 0.24                           # a blink meets this far up from the lower rim (the upper lid does the travelling)
MY, MHW, MUP = -0.034, 0.050, 0.012    # mouth: height of the middle, half width, soft resting corner lift
OPEN_D = 0.044                         # how far the open mouth drops in the middle
_C, _S = math.cos(EYE_TILT), math.sin(EYE_TILT)
O_RAY = A(0, 0.085, 0.0)


def eye_local(p, side):
    """Point -> (ex, ey) in the plane of one eye (ex grows outward). side = +1 left, -1 right."""
    x, y = (p[:, 0] * side - EYE[0]), p[:, 1] - EYE[1]
    return x * _C + y * _S, -x * _S + y * _C


def eye_xy(ex, ey):
    """Eye frame -> head x (for the LEFT eye; mirror for the right) and y."""
    return EYE[0] + ex * _C - ey * _S, EYE[1] + ex * _S + ey * _C


def lid_shape(ex, ey):
    """< 1 inside the eye opening. Flatter on top (the lid rests on the iris), deep and round below."""
    b = np.where(ey > 0, EB_TOP, EB_BOT)
    return (np.abs(ex / EA) ** EPOW + np.abs(ey / b) ** EPOW) ** (1 / EPOW)


def rim(ex):
    """Upper and lower edge of the opening at ex (both 0 beyond the corners)."""
    k = np.maximum(1 - np.abs(np.asarray(ex, float) / EA) ** EPOW, 0) ** (1 / EPOW)
    return EB_TOP * k, -EB_BOT * k


def outline(a, k=1.0):
    """Points of the eye outline (scaled by k) at angles a: -> ex, ey."""
    ca, sa = np.cos(a), np.sin(a)
    return k * EA * np.sign(ca) * np.abs(ca) ** (2 / EPOW), k * np.where(sa > 0, EB_TOP, EB_BOT) * np.sign(sa) * np.abs(sa) ** (2 / EPOW)


def mouth_y(x):
    """The smile line: a clean arc, corners higher than the middle."""
    return MY + MUP * (np.clip(np.asarray(x, float), -MHW * 1.3, MHW * 1.3) / MHW) ** 2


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


def tidy(p):
    """Drop triangles with no area and make every triangle face the way its normals point."""
    v, t = p["v"], p["t"]
    t = t[np.linalg.norm(np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]), axis=1) > 1e-11]
    flip = np.einsum("ij,ij->i", np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]), p["n"][t].sum(1)) < 0
    t[flip] = t[flip][:, ::-1]
    p["t"] = t
    return p


# ---- the clay ----------------------------------------------------------------------------------------------------
def head_fields(lod):
    """-> (H0, Hd, ear): the head without ears and neck; the same with the eye dishes pressed in; one ear.
    Sculpted as soft, continuous Pixar Storybook child planes (Luca / Turning Red proportions): a smooth oval cranium
    flowing seamlessly into gentle, high rounded apple cheeks and a small sweet rounded chin with zero jowls or creases."""
    cran = ell(SK["centre"], SK["radii"])
    # Clean, continuous tapering child oval from the temples down toward the chin.
    face = ell((0, 0.066, 0.030), (0.172, 0.140, 0.152))
    # Gentle, high rounded malar (apple) cheeks — never saggy lower jowls.
    cheeks = sym(ell((0.082, 0.036, 0.126), (0.064, 0.048, 0.060)))
    # Soft unified lower-face muzzle cushion (wide smooth blend prevents cheek-mouth creases).
    muzzle = ell((0, -0.022, 0.148), (0.072, 0.048, 0.060))
    # Sweet, smooth diagonal jawline sweeping cleanly from under the ear to the chin.
    jawline = sym(cap((0.122, 0.022, 0.008), (0.026, -0.056, 0.132), 0.044, 0.030))
    # Small, soft rounded child chin tucked slightly behind the lower lip.
    chin = ell((0, -0.058, 0.136), (0.050, 0.030, 0.048))
    # Soft gentle brow plane (stays well inside the fit-skull tolerance above the hat line).
    brow = ell((0, 0.164, 0.172), (0.138, 0.022, 0.034))
    # Soft rounded Pixar button nose: gentle concave bridge, cute compact tip, soft wings, NO sharp cliff underneath.
    bridge = cap((0, 0.094, 0.194), (0, 0.046, 0.210), 0.016, 0.019)
    tip = ell((0, 0.032, 0.220), (0.0225, 0.0185, 0.0220))
    wings = sym(ell((0.0175, 0.025, 0.209), (0.0125, 0.0115, 0.0135)))
    # Delicate pillowy upper & lower lip volumes.
    upper_lip = ell((0, MY + 0.010, 0.201), (0.030, 0.009, 0.010))
    lip = ell((0, MY - 0.016, 0.198), (0.026, 0.010, 0.011))
    f = U(0.072, cran, face)
    f = U(0.060, f, cheeks, muzzle)
    f = U(0.048, f, jawline)
    f = U(0.042, f, chin)
    f = U(0.032, f, brow)
    f = U(0.036, f, bridge)
    f = U(0.024, f, tip)
    f = U(0.016, f, wings)
    H0 = U(0.020, f, lip, upper_lip)
    ear = cut(0.008, ell((0.217, 0.085, -0.022), (0.021, 0.054, 0.038), rot=(0, 0.42, 0.10)), ell((0.234, 0.088, -0.012), (0.012, 0.034, 0.021), rot=(0, 0.42, 0.10)))

    def dish(p):                                                   # press a shallow dish where each eye lies
        m = 0.0
        for s in (1, -1):
            ex, ey = eye_local(p, s)
            m = m + sstep(1.50, 0.85, lid_shape(ex, ey)) * (p[:, 0] * s > 0)
        return m * sstep(0.02, 0.07, p[:, 2])
    Hd = lambda p: H0(p) + DISH * dish(p)
    return H0, Hd, ear


def _spread(n, lo, hi, centre, width, gain, through=None):
    """n numbers from lo to hi, closer together round `centre`."""
    x = np.linspace(lo, hi, 4001)
    c = np.cumsum(1 + gain * np.exp(-((x - centre) / width) ** 2))
    c = (c - c[0]) / (c[-1] - c[0])
    return x, c


def skin_grid(F, nu, nv):
    """The skin as a grid: rays from the middle of the head, more of them toward the face. -> points, triangles."""
    x, c = _spread(0, -np.pi, np.pi, 0.0, 0.62, Q(2.9, 2.2, 0.8))
    phi = np.interp((np.arange(nu) / nu + 0.5) % 1.0, c, x)                       # one column runs down the middle of the face
    x, c = _spread(0, 0.0, np.pi, 1.82, 0.60, Q(2.1, 1.6, 0.9))
    th = np.interp(np.arange(1, nv) / nv, c, x)
    d = np.array([[math.sin(t) * math.sin(f), math.cos(t), math.sin(t) * math.cos(f)] for t in th for f in phi] + [[0, 1, 0], [0, -1, 0]])
    a, b = np.full(len(d), 0.02), np.full(len(d), 0.50)
    for _ in range(24):
        m = (a + b) * 0.5
        ins = F(O_RAY + d * m[:, None]) < 0
        a, b = np.where(ins, m, a), np.where(ins, b, m)
    V = O_RAY + d * ((a + b) * 0.5)[:, None]
    T, top, bot = [], (nv - 1) * nu, (nv - 1) * nu + 1
    for j in range(nv - 2):
        for i in range(nu):
            p, q, r, s = j * nu + i, j * nu + (i + 1) % nu, (j + 1) * nu + i, (j + 1) * nu + (i + 1) % nu
            T += [(p, q, s), (p, s, r)] if phi[i] >= 0 else [(p, q, r), (q, s, r)]       # diagonals mirror each other left and right
    for i in range(nu):
        T += [(top, i, (i + 1) % nu), (bot, (nv - 2) * nu + i, (nv - 2) * nu + (i + 1) % nu)]
    return V, np.array(T)


def punch(V, T, inside, rim_pts, ang, ang_rim):
    """Cut an opening: drop the triangles that touch `inside` points, then sew the ragged edge to the clean rim loop.
    ang = an angle round the opening for every point of V; ang_rim = the same for the rim points (rising, from -pi)."""
    kill = inside[T].any(1)
    dead, T = T[kill], T[~kill]
    kept = set()
    for a, b, c in T:
        kept.update(((min(a, b), max(a, b)), (min(b, c), max(b, c)), (min(a, c), max(a, c))))
    nxt = {}
    for tri in dead:
        for a, b in ((tri[0], tri[1]), (tri[1], tri[2]), (tri[2], tri[0])):
            if not inside[a] and not inside[b] and (min(a, b), max(a, b)) in kept:
                nxt.setdefault(a, []).append(b)
                nxt.setdefault(b, []).append(a)
    start = min(nxt, key=lambda i: ang[i])
    loop, prev = [start], None
    while True:
        cand = [q for q in nxt[loop[-1]] if q != prev]
        if len(loop) == 1:                                         # walk the way the angle rises
            cand.sort(key=lambda q: (ang[q] - ang[start]) % (2 * np.pi))
        q = cand[0]
        if q == start or len(loop) > len(nxt):
            break
        prev = loop[-1]
        loop.append(q)
    ah = np.unwrap([ang[i] for i in loop])
    r0 = len(V)
    V = np.vstack([V, rim_pts])
    h, r, ar = loop, list(range(r0, r0 + len(rim_pts))), np.asarray(ang_rim, float)
    ah2, ar2 = np.append(ah, ah[0] + 2 * np.pi), np.append(ar, ar[0] + 2 * np.pi)
    i = j = 0
    new = []
    while i < len(h) or j < len(r):
        if j >= len(r) or (i < len(h) and ah2[i + 1] <= ar2[j + 1]):
            new.append((h[i % len(h)], h[(i + 1) % len(h)], r[j % len(r)]))
            i += 1
        else:
            new.append((h[i % len(h)], r[(j + 1) % len(r)], r[j % len(r)]))
            j += 1
    return V, np.vstack([T, np.array(new)]), r


def mouth_rim(n, H0):
    """The slit's rim as one loop: left corner, the lower lip left to right, right corner, the upper lip back. The two
    lips lie on the same line (a hair apart), so the closed mouth is closed."""
    xs = np.linspace(-MHW, MHW, n)
    zs = surf_z(H0, xs, mouth_y(xs))
    low = [(xs[k], mouth_y(xs[k]) - 1e-4, zs[k]) for k in range(1, n - 1)]
    up = [(xs[k], mouth_y(xs[k]) + 1e-4, zs[k]) for k in range(n - 2, 0, -1)]
    pts = np.array([(xs[0], mouth_y(xs[0]), zs[0])] + low + [(xs[-1], mouth_y(xs[-1]), zs[-1])] + up)
    vx = pts[:, 0] / MHW
    vy = np.sign(pts[:, 1] - mouth_y(pts[:, 0])) * 0.35 * (1 - vx ** 2)
    ang = np.arctan2(vy, vx)
    ang[0] = -np.pi
    return pts, ang


def build_skin(lod, H0, Hd):
    nu, nv = Q(36, 22, 12), Q(29, 18, 8)
    V, T = skin_grid(Hd, nu, nv)
    if lod == 2:
        return tidy(part(V, grad(Hd, V), T)), {}
    marks = {}
    for s in (1, -1):                                              # the eye openings
        ex, ey = eye_local(V, s)
        inside = (lid_shape(ex, ey) < 1.20) & (V[:, 0] * s > 0) & (V[:, 2] > 0.05)
        n = Q(16, 12)
        a = (np.arange(n) + 0.5) / n * 2 * np.pi - np.pi
        rx, ry = outline(a)
        x, y = eye_xy(rx, ry)
        pts = np.stack([x * s, y, surf_z(Hd, x, y)], 1)
        ang_v = np.arctan2(ey + 0.005, ex)
        ang_r = np.arctan2(ry + 0.005, rx)
        if s < 0:                                                  # the mirrored eye runs the other way round
            pts, ang_v, ang_r = pts[::-1], -ang_v, -ang_r[::-1]
        V, T, marks["eye%d" % s] = punch(V, T, inside, pts, ang_v, ang_r)
    n = Q(11, 7)                                                   # the mouth slit
    inside = (np.abs(V[:, 0]) < MHW + 0.010) & (np.abs(V[:, 1] - mouth_y(V[:, 0])) < 0.011) & (V[:, 2] > 0.10)
    pts, ang_r = mouth_rim(n, H0)
    ang_v = np.arctan2((V[:, 1] - mouth_y(V[:, 0])) / 0.030, V[:, 0] / MHW)
    V, T, marks["mouth"] = punch(V, T, inside, pts, ang_v, ang_r)
    return tidy(part(V, grad(Hd, V), T)), marks


# ---- the eye: what lies behind the opening --------------------------------------------------------------------
def eye_frame(Hd):
    """The left eyeball: -> (point of the skin at the eye centre, unit axis out of the eye, radius of the white, t1, t2)."""
    p0 = A(EYE[0], EYE[1], float(surf_z(Hd, EYE[0], EYE[1])[0]))
    ax = (p0 - PIV) / np.linalg.norm(p0 - PIV)
    t1 = np.cross(A(0, 1.0, 0), ax)
    t1 /= np.linalg.norm(t1)
    return p0, ax, float(np.linalg.norm(p0 - PIV)) - GAP, t1, np.cross(ax, t1)


def on_ball(pts, r):
    d = pts - PIV
    return PIV + d / np.linalg.norm(d, axis=1, keepdims=True) * r


def eye_white(lod, Hd):
    """The white: a shallow cap of the eyeball, a little larger than the opening. It never moves."""
    p0, ax, rw, t1, t2 = eye_frame(Hd)
    seg, rings = Q(12, 10), [0.0, 0.55, 1.0]

    def fn(u, v):
        ex, ey = outline(u * 2 * np.pi, 1.30)
        f = np.interp(v, np.linspace(0, 1, len(rings)), rings)
        x, y = eye_xy(ex * f, ey * f)
        return on_ball(np.stack([x, y, surf_z(Hd, x, y)], 1), rw)
    p = surf(seg, len(rings) - 1, fn, wrap_u=True)
    p["n"] = (p["v"] - PIV) / np.linalg.norm(p["v"] - PIV, axis=1, keepdims=True)
    ex, ey = eye_local(p["v"], 1)
    paint(tidy(p), "eye_white", fam="eye")
    p["ao"] = 1.0 - 0.16 * sstep(0.004, EB_TOP, ey)              # the upper lid shades the top of the eye
    return rigid(p, "head")


def eye_iris(lod, Hd):
    """Iris, pupil and a dark edge: a smooth circular disc on the eyeball that turns with the eyeL bone."""
    p0, ax, rw, t1, t2 = eye_frame(Hd)
    seg = Q(16, 12)
    rings = [(0.0, "pupil"), (PUPIL_R, "pupil"), (PUPIL_R, "iris"), (IRIS_R - 0.0050, "iris"), (IRIS_R - 0.0050, "limbus"), (IRIS_R, "limbus")]
    if lod == 1:
        rings = [(0.0, "pupil"), (PUPIL_R, "pupil"), (PUPIL_R, "iris"), (IRIS_R, "limbus")]
    rr = np.array([r for r, _ in rings])

    def fn(u, v):
        a = u * 2 * np.pi
        r = np.interp(v * (len(rings) - 1), np.arange(len(rings)), rr)
        return on_ball(p0 + ((IRIS_C[0] + r * np.cos(a))[:, None] * t1 + (IRIS_C[1] + r * np.sin(a))[:, None] * t2), rw + 0.0018)
    p = surf(seg, len(rings) - 1, fn, wrap_u=True)
    p["n"] = (p["v"] - PIV) / np.linalg.norm(p["v"] - PIV, axis=1, keepdims=True)
    kind = np.array([q for _, q in rings])[np.repeat(np.arange(len(rings)), seg)]
    sa = np.sin(np.tile(np.arange(seg) / seg * 2 * np.pi, len(rings)))
    paint(tidy(p), slot="eye", fam="eye")
    paint(p, "pupil", fam="eye", where=kind == "pupil")
    p["ao"] = np.where(kind == "iris", 0.64 + 0.36 * (0.5 - 0.5 * sa), 1.0)        # darker under the lid, luminous below
    p["ao"] = np.where(kind == "limbus", 0.42, p["ao"])
    return rigid(p, "eyeL")


def eye_highlight(side, lod, Hd):
    """Dual crisp specular catchlights per eye (large upper + tiny opposite sparkle) for lively Pixar eyes."""
    p0, ax, rw, t1, t2 = eye_frame(Hd)
    def disc(c, r, k):
        a = np.linspace(0, 2 * np.pi, k, endpoint=False)
        ring = c + r * (np.cos(a)[:, None] * t1 + np.sin(a)[:, None] * t2)
        v = on_ball(np.vstack([c, ring]), rw + 0.0034)
        p = part(v, (v - PIV) / np.linalg.norm(v - PIV, axis=1, keepdims=True), [(0, 1 + i, 1 + (i + 1) % k) for i in range(k)])
        paint(tidy(p), "#FFFFFF", fam="glow")
        weights(p, head=0.5, eyeL=0.5)
        return p
    c_main = p0 + IRIS_C[0] * t1 + IRIS_C[1] * t2 + 0.0145 * t2 + A(-0.0120 * side, 0, 0)
    main = disc(c_main, 0.0062, Q(8, 6))
    if lod == 0:
        c_sec = p0 + IRIS_C[0] * t1 + IRIS_C[1] * t2 - 0.0110 * t2 + A(0.0115 * side, 0, 0)
        p = join(main, disc(c_sec, 0.0030, 6))
    else:
        p = main
    return p if side > 0 else flipx(p)


def lid_edge(lod, Hd, H0):
    """The thickness of the lids: from the rim back to the eyeball. Dark along the upper lid (the lash line seen
    from below), warm along the lower. It closes the gap so nothing shows between lid and eye."""
    p0, ax, rw, t1, t2 = eye_frame(Hd)
    n = Q(16, 12)

    def fn(u, v):
        a = (u * n + 0.5) / n * 2 * np.pi - np.pi
        ex, ey = outline(a, np.where(v < 0.5, 1.0, 0.90))
        x, y = eye_xy(ex, ey)
        s = np.stack([x, y, surf_z(Hd, x, y)], 1)
        return np.where((v < 0.5)[:, None], s, on_ball(s, rw - 0.0006))
    p = surf(n, 1, fn, wrap_u=True)
    c = A(*eye_xy(0.0, -0.005), p0[2])
    inward = c - p["v"]
    ex, ey = eye_local(p["v"], 1)
    rx, ry = eye_xy(*outline(np.arctan2(ey, ex), 1.0))             # each point takes the light as the skin at the rim does: no ring round the eye
    p["n"] = grad(H0, np.stack([rx, ry, surf_z(Hd, rx, ry)], 1))
    up = (ey > -0.004) & (ex > -EA * 0.80)                         # dark along the upper lid, not into the inner corner
    paint(tidy(p), slot="skin", slot2="skin_warm", mix=0.12, fam="skin")
    paint(p, "pupil", fam="clay", where=up)
    p["ao"] = np.where(up, 1.0, 0.97)
    return rigid(p, "head")


def ribbon(pts, half, lift, nrm_field, across=(0, 1.0, 0), flat=False):
    """A soft flat strip along pts: three points across (edges on the skin, the middle raised by `lift`)."""
    pts, half = np.asarray(pts, float), np.asarray(half, float)
    n = len(pts)
    d = np.gradient(pts, axis=0)
    side = np.cross(d, A(0, 0, 1.0))
    side /= np.maximum(np.linalg.norm(side, axis=1, keepdims=True), 1e-9)
    if side[n // 2] @ A(*across) < 0:
        side = -side
    rows = [pts - side * half[:, None] + A(0, 0, 0.0004), pts + A(0, 0, lift), pts + side * half[:, None] + A(0, 0, 0.0004)]
    if flat:                                                       # the far level: one strip, lifted clear of the coarse skin
        rows = [rows[0] + A(0, 0, lift), rows[2] + A(0, 0, lift)]
    v = np.vstack(rows)
    t = []
    for r in range(len(rows) - 1):
        for i in range(n - 1):
            a, b, c, e = r * n + i, r * n + i + 1, (r + 1) * n + i, (r + 1) * n + i + 1
            t += [(a, b, e), (a, e, c)]
    p = part(v, grad(nrm_field, v - A(0, 0, lift), 0.003), t)
    return tidy(p)


def lash(lod, Hd):
    """The upper lid line: a sleek dark tapered arc with a delicate flick at the outer corner."""
    n = Q(11, 7, 4)
    pts, half = [], []
    for i in range(n):
        t = i / (n - 1)
        ex = lerp(-EA * 0.99, EA * 1.11, t)
        w = (0.0014 + 0.0044 * math.sin(math.pi * min(1.0, 0.06 + t * 0.96)) ** 0.85 * (0.55 + 0.45 * t)) * Q(1.0, 1.15, 1.45)
        top = float(rim(min(ex, EA * 0.985))[0])
        ey = top + w * 0.85 + 0.012 * max(0.0, t - 0.82) / 0.18       # delicate flick
        x, y = eye_xy(ex, ey)
        pts.append((x, y, float(surf_z(Hd, x, y)[0])))
        half.append(w)
    p = ribbon(pts, half, Q(0.0016, 0.0020, 0.0032), Hd, flat=lod == 2)
    return rigid(paint(p, "pupil", fam="clay"), "head")


def brow(lod, H0):
    """A soft, friendly, gracefully tapered Pixar child brow (no harsh blocky ends)."""
    n = Q(9, 6, 4)
    pts, half = [], []
    for i in range(n):
        t = i / (n - 1)
        x = lerp(0.048, 0.146, t)
        y = 0.167 + 0.012 * math.sin(math.pi * (t ** 0.82)) - 0.003 * t
        pts.append((x, y, float(surf_z(H0, x, y)[0])))
        half.append((0.0024 + 0.0050 * math.sin(math.pi * t) ** 0.72) * Q(1.0, 1.15, 1.35))
    p = ribbon(pts, half, Q(0.0025, 0.0028, 0.0036), H0, flat=lod == 2)
    return rigid(paint(p, slot="hair", fam="hair"), "head")


def far_eye(Hd):
    """The far level's eye: no opening. A bigger, simpler eye that lies on the skin: white, iris, pupil."""
    k, lift, seg = 1.20, 0.0034, 6
    rings = [(0.0, "pupil"), (PUPIL_R * k, "pupil"), (PUPIL_R * k, "iris"), (IRIS_R * k, "iris"), (IRIS_R * k, "white"), (None, "white")]

    def fn(u, v):
        a = u * 2 * np.pi
        ox, oy = outline(a, 1.10)
        edge = np.hypot(ox - IRIS_C[0], oy - IRIS_C[1])
        R = np.stack([np.full_like(a, r) if r is not None else edge for r, _ in rings], 0)
        R = np.minimum(R, R[-1][None, :])
        x = np.clip(v, 0, 1) * (len(rings) - 1)
        i = np.minimum(x.astype(int), len(rings) - 2)
        j = np.arange(len(a))
        r = lerp(R[i, j], R[i + 1, j], x - i)
        ang = np.arctan2(oy - IRIS_C[1], ox - IRIS_C[0])
        hx, hy = eye_xy(IRIS_C[0] + r * np.cos(ang), IRIS_C[1] + r * np.sin(ang))
        return np.stack([hx, hy, surf_z(Hd, hx, hy) + lift], 1)
    p = surf(seg, len(rings) - 1, fn, wrap_u=True)
    kind = np.array([q for _, q in rings])[np.repeat(np.arange(len(rings)), seg)]
    p["n"] = grad(Hd, p["v"] - A(0, 0, lift), 0.003)
    paint(tidy(p), "eye_white", fam="eye")
    paint(p, slot="eye", fam="eye", where=kind == "iris")
    paint(p, "pupil", fam="eye", where=kind == "pupil")
    return rigid(p, "head")


# ---- the mouth ---------------------------------------------------------------------------------------------------
def lip_line(lod, H0):
    """The closed mouth's line: a smooth, soft, warm berry-espresso arc (never a harsh black marker slit)."""
    n = Q(13, 9, 5)
    wide, up = Q(0.98, 0.98, 1.10), Q(1.0, 1.0, 1.45)               # far heads: a wider, more curved arc
    xs = np.linspace(-MHW * wide, MHW * wide, n)
    ys = MY - (up - 1) * 0.005 + MUP * up * (xs / MHW) ** 2
    zs = surf_z(H0, xs, ys)
    half = [(0.0017 + 0.0030 * math.sin(math.pi * i / (n - 1)) ** 0.65) * Q(0.95, 1.1, 1.55) if lod < 2 else (0.0030 + 0.0022 * math.sin(math.pi * i / (n - 1)) ** 0.5) * 1.5 for i in range(n)]
    p = ribbon([(x, float(y) + h * 0.45, z) for x, y, z, h in zip(xs, ys, zs, half)], half, Q(0.0015, 0.0019, 0.0030), H0, flat=lod == 2)
    lip_col = P.mix(P.hx(P.ROLE["mouth"]), P.hx(P.ROLE["pupil"]), 0.42)
    lip_hex = "#%02X%02X%02X" % tuple(int(round(c * 255)) for c in lip_col)
    return rigid(paint(p, lip_hex, fam="clay"), "head")


def mouth_inside(lod, H0):
    """Behind the lips: upper teeth as one soft band (they stay with the skull), a dark back and a tongue that drop
    with the jaw. At rest the back and the tongue are folded up behind the upper lip; `x_open` unfolds them."""
    S = lambda x: surf_z(H0, x, mouth_y(x))
    prof = lambda x: np.maximum(1 - (x / MHW) ** 2, 0) ** 0.62

    def sheet(nu, nv, hw, rest, opened, colour, ao, ooh=0.30):
        u = np.tile(np.arange(nu + 1) / nu, nv + 1)
        v = np.repeat(np.linspace(0, 1, nv + 1), nu + 1)
        x = lerp(-hw, hw, u)
        p = surf(nu, nv, lambda a, b: np.stack([lerp(-hw, hw, a), -b * 0.01, np.zeros_like(a)], 1))
        o = opened(x, v)
        p["v"], p["n"] = o, np.tile(A(0, 0.25, 0.97), (len(x), 1))
        p = tidy(p)
        if rest is not None:
            p["v"] = rest(x, v)
            p["morph"]["x_open"] = o - p["v"]
            p["morph"]["x_ooh"] = (o - p["v"]) * ooh
        paint(p, colour, fam="clay")
        p["ao"] = ao(x, v)
        return rigid(p, "head")
    bw = MHW * 1.32
    back = sheet(Q(8, 6), 3, bw,
                 lambda x, v: np.stack([x, mouth_y(x) + 0.020 - 0.018 * v, S(x) - 0.012 - 0.010 * np.sin(np.pi * v)], 1),
                 lambda x, v: np.stack([x, lerp(mouth_y(x) + 0.022, mouth_y(x) - OPEN_D * (0.35 + 0.65 * prof(x)) - 0.018, v),
                                        S(x) - 0.010 - 0.022 * v - 0.036 * np.sin(np.pi * np.clip(v, 0, 1)) ** 0.8 - 0.016 * (x / bw) ** 2], 1),      # the lower edge well behind the chin
                 "mouth", lambda x, v: 0.80 - 0.42 * np.sin(np.pi * v) ** 0.7)
    tw = MHW * 0.80
    teeth = sheet(Q(6, 4), 1, tw, None,
                  lambda x, v: np.stack([x, mouth_y(x) + 0.006 - v * (0.012 + 0.010 * np.maximum(1 - (x / tw) ** 2, 0) ** 0.5),
                                         S(x) - 0.0075 - 0.014 * (x / tw) ** 2], 1),
                  "tooth", lambda x, v: 1.0 - 0.16 * (x / tw) ** 2)
    teeth["morph"]["x_ooh"] = np.tile(A(0, 0.022, -0.014), (len(teeth["v"]), 1))      # a round "oh" is dark inside: the teeth go up behind the lip
    gw = 0.027
    tongue = sheet(Q(6, 4), 2, gw,
                   lambda x, v: np.stack([x, mouth_y(x) + 0.016 - 0.010 * v, S(x) - 0.016 - 0.004 * v], 1),
                   lambda x, v: np.stack([x, mouth_y(x) - OPEN_D * prof(x) + 0.001 + (1 - v) * 0.017 * np.maximum(1 - (x / gw) ** 2, 0) ** 0.5,
                                          S(x) - 0.013 - 0.016 * (1 - v)], 1),
                   "tongue", lambda x, v: 0.80 + 0.2 * v, ooh=0.12)
    return [back, teeth, tongue]


# ---- shapes: each is a function points -> moved points (the same function moves every piece, so they stay together)
def w_lids(up, lo, sides=(1, -1), H0=None):
    """Move the rims of the eye openings: the upper by up(top, bot) and the lower by lo(top, bot), in the eye's plane.
    The skin above and below follows and fades out; what lies between the rims keeps its place between them."""
    def w(v):
        o = v.copy()
        for s in sides:
            ex, ey = eye_local(v, s)
            top, bot = rim(ex)
            top2, bot2 = top + up(top, bot), bot + lo(top, bot)
            ey2 = np.where(ey >= top, ey + (top2 - top) * (1 - sstep(0.0, 0.050, ey - top)),
                           np.where(ey <= bot, ey + (bot2 - bot) * (1 - sstep(0.0, 0.032, bot - ey)),
                                    bot2 + (ey - bot) * (top2 - bot2) / np.maximum(top - bot, 1e-6)))
            m = (v[:, 0] * s > 0) & (v[:, 2] > 0.05) & (np.abs(ex) < EA * 1.05)
            dy = np.where(m, ey2 - ey, 0.0)
            x1, y1 = eye_xy(ex, ey)
            x2, y2 = eye_xy(ex, ey + dy)
            o[:, 0] += (x2 - x1) * s
            o[:, 1] += y2 - y1
            mv_ = np.abs(dy) > 1e-7
            if mv_.any():                                          # ride over the eyeball: follow the head's own curve
                o[mv_, 2] += surf_z(H0, x2[mv_], y2[mv_]) - surf_z(H0, x1[mv_], y1[mv_]) + 0.5 * DISH * np.clip(np.abs(dy[mv_]) / 0.03, 0, 1)
        return o
    return w


def w_smile(v):
    """Corners up and out, the middle dips a touch."""
    o = v.copy()
    for s in (1, -1):
        g = np.exp(-(np.linalg.norm(v - A(MHW * s, MY + MUP, 0.200), axis=1) / 0.036) ** 2)[:, None]
        o += g * A(0.010 * s, 0.014, -0.004)
    mid = np.exp(-(np.linalg.norm(v - A(0, MY, 0.212), axis=1) / 0.024) ** 2)[:, None]
    o += mid * A(0, -0.003, 0)
    return o


def w_cheek(v):
    """The high apple cheeks lift softly and warmly, as they do in a real smile."""
    o = v.copy()
    for s in (1, -1):
        g2 = np.exp(-(np.linalg.norm(v - A(0.098 * s, 0.032, 0.150), axis=1) / 0.056) ** 2)[:, None]
        o += g2 * A(0.003 * s, 0.009, 0.005)
    return o


def w_frown(v):
    """Corners down a little and the middle up: a small unsure mouth, never a scowl."""
    o = v.copy()
    for s in (1, -1):
        g = np.exp(-(np.linalg.norm(v - A(MHW * s, MY + MUP, 0.200), axis=1) / 0.036) ** 2)[:, None]
        o += g * A(-0.005 * s, -0.030, 0.0)
    mid = np.exp(-(np.linalg.norm(v - A(0, MY, 0.212), axis=1) / 0.026) ** 2)[:, None]
    o += mid * A(0, 0.007, 0)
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


def w_ooh(v):
    """A small round mouth: the corners come in, the lips push forward and part."""
    o = v.copy()
    d = mouth_y(v[:, 0]) - v[:, 1]
    near = np.exp(-((v[:, 0] / 0.075) ** 2 + ((v[:, 1] - MY) / 0.045) ** 2)) * sstep(0.08, 0.16, v[:, 2])
    o[:, 0] -= v[:, 0] * 0.50 * near
    o[:, 2] += 0.007 * near
    prof = np.maximum(1 - (v[:, 0] / MHW) ** 2, 0) ** 0.6
    part_ = np.where(d > 0, -0.020 * np.exp(-np.maximum(d, 0) / 0.022), 0.011 * np.exp(-np.maximum(-d, 0) / 0.014)) * prof
    o[:, 1] += part_ * sstep(0.10, 0.16, v[:, 2])
    o[:, 1] += -0.018 * (MUP * (v[:, 0] / MHW) ** 2) / MUP * near * (np.abs(v[:, 0]) < MHW * 1.2)      # flatten the arc: corners level with the middle
    return o


def w_brow(kind, H0):
    """Brows: up, down-and-in (set, not angry), or inner ends up (unsure). The forehead skin follows a little."""
    def w(v):
        o = v.copy()
        ax = np.abs(v[:, 0])
        t = np.clip((ax - 0.046) / 0.106, 0, 1)                    # 0 at the inner end, 1 at the outer
        g = np.exp(-((v[:, 1] - 0.170) / 0.030) ** 2) * sstep(0.10, 0.17, v[:, 2]) * sstep(0.20, 0.13, ax)
        if kind == "up":
            dy, dx = 0.017 * (1 - 0.25 * t), 0.0
        elif kind == "down":
            dy, dx = -0.013 * (1 - 0.75 * t), -0.004 * (1 - t)
        else:
            dy, dx = 0.014 * (1 - 1.5 * t), 0.0
        o[:, 1] += dy * g
        o[:, 0] += np.sign(v[:, 0]) * dx * g
        m = g > 1e-4
        if m.any():
            o[m, 2] += surf_z(H0, np.abs(o[m, 0]), o[m, 1]) - surf_z(H0, ax[m], v[m, 1])
        return o
    return w


def w_band(young):
    """The two other grade bands as moves of the middle band's head. The cranium, the ears and the eye centres stay
    put, so every hat, pair of glasses and device fits all three. Younger: rounder, fuller cheeks, a shorter chin, a
    smaller nose, slightly bigger eyes. Older: a slightly longer face, slimmer cheeks, a firmer jaw."""
    def w(v):
        o = v.copy()
        below = sstep(0.035, -0.020, v[:, 1])                                  # 0 under the eyes, 1 from the mouth down
        face = sstep(-0.06, 0.04, v[:, 2])
        chin_y = K.HEAD_BAND_ANCHORS["chin"]["k1" if young else "g45"][1]
        k = (chin_y - 0.035) / (K.HEAD_BAND_ANCHORS["chin"]["g23"][1] - 0.035)      # stretch of the lower face
        o[:, 1] = np.where(v[:, 1] < 0.035, lerp(v[:, 1], 0.035 + (v[:, 1] - 0.035) * k, below * face), o[:, 1])
        ck = np.exp(-(((np.abs(v[:, 0]) - 0.110) / 0.060) ** 2 + ((v[:, 1] - 0.000) / 0.060) ** 2 + ((v[:, 2] - 0.11) / 0.08) ** 2))
        o[:, 0] += np.sign(v[:, 0]) * ck * (0.009 if young else -0.008)
        o[:, 2] += ck * (0.004 if young else -0.003)
        jaw = np.exp(-(((np.abs(v[:, 0]) - 0.120) / 0.050) ** 2 + ((v[:, 1] + 0.045) / 0.035) ** 2 + ((v[:, 2] - 0.03) / 0.07) ** 2))
        o[:, 0] += np.sign(v[:, 0]) * jaw * (-0.006 if young else 0.006)
        tip = np.exp(-(np.linalg.norm(v - A(0, 0.030, 0.228), axis=1) / 0.030) ** 2)
        o[:, 1] += tip * (0.004 if young else -0.004)
        o[:, 2] += tip * (-0.004 if young else 0.004)
        s = 1.045 if young else 0.96                                           # eyes: scaled about their own centres
        for sd_ in (1, -1):
            dx, dy = v[:, 0] - EYE[0] * sd_, v[:, 1] - EYE[1]
            wt = sstep(0.100, 0.072, np.hypot(dx, dy)) * (v[:, 0] * sd_ > 0) * (v[:, 2] > 0.05)
            o[:, 0] += (s - 1) * dx * wt
            o[:, 1] += (s - 1) * dy * wt
        nk = sstep(-0.09, -0.15, v[:, 1])[:, None] * (0.93 if young else 1.07) + (1 - sstep(-0.09, -0.15, v[:, 1])[:, None])
        o[:, [0, 2]] = (o[:, [0, 2]] - A(0, -0.018)) * nk + A(0, -0.018)        # neck: thinner when young
        return o
    return w


def build(lod):
    H0, Hd, ear_f = head_fields(lod)
    skin, marks = build_skin(lod, H0, Hd)
    ear = mesh(ear_f, (0.17, 0.0, -0.09), (0.27, 0.17, 0.05), Q(84, 40, 12), vox=Q(0.004, 0.005, 0.008))
    neck = tube(
        [(0, 0.015, -0.012), (0, -0.065, -0.014), (0, -0.155, -0.020), (0, -0.245, -0.026)] if lod < 2 else [(0, 0.010, -0.012), (0, -0.245, -0.026)],
        [0.056, 0.054, 0.062, 0.076] if lod < 2 else [0.055, 0.074],
        Q(12, 10, 6),
    )
    skin = join(skin, ear, flipx(ear), neck)
    v = skin["v"]
    # ---- paint: skin with rosy warmth on the high apple cheeks, ears, nose tip, and soft lower lip ----------
    warm = np.zeros(len(v))
    for s in (1, -1):
        warm += 0.72 * np.exp(-(np.linalg.norm((v - A(0.106 * s, 0.034, 0.150)) / A(1.05, 0.72, 1.35), axis=1) / 0.052) ** 2)
        warm += 0.45 * np.exp(-(np.linalg.norm(v - A(0.226 * s, 0.085, -0.015), axis=1) / 0.045) ** 2)
    warm += 0.42 * np.exp(-(np.linalg.norm(v - A(0, 0.028, 0.224), axis=1) / 0.025) ** 2)
    warm += 0.42 * np.exp(-(np.linalg.norm((v - A(0, MY - 0.015, 0.206)) / A(2.0, 0.65, 1.0), axis=1) / 0.016) ** 2)
    paint(skin, slot="skin", slot2="skin_warm", mix=np.clip(warm, 0, 1), fam="skin")
    rigid(skin, "head")
    g0 = grad(H0, v)
    g0 /= np.maximum(np.linalg.norm(g0, axis=1, keepdims=True), 1e-9)
    for sd_ in (1, -1):                                            # the dish round an eye is felt, not seen: it takes the light as the plain head would
        ex, ey = eye_local(v, sd_)
        k = (0.85 * sstep(0.125, 0.075, np.hypot(ex, ey)) * (v[:, 0] * sd_ > 0) * (v[:, 2] > 0.05))[:, None]
        skin["n"] = skin["n"] * (1 - k) + g0 * k
    skin["n"] /= np.linalg.norm(skin["n"], axis=1, keepdims=True)
    line = lip_line(lod, H0)
    left = [lash(lod, Hd), brow(lod, H0)]                          # pieces made for the left side and mirrored
    still = []                                                     # pieces no expression moves (they lie behind the skin)
    if lod < 2:
        left.append(lid_edge(lod, Hd, H0))
        still += [eye_white(lod, Hd), eye_iris(lod, Hd)]
        inner = mouth_inside(lod, H0)
    else:
        still.append(far_eye(Hd))
        inner = []
    # ---- shapes ------------------------------------------------------------------------------------------------
    span = lambda t, b: t - b
    blink_up = lambda t, b: -(1 - CLOSE) * span(t, b) - 0.0035 * (span(t, b) > 0.004)      # a touch past the meeting line: shut at every band
    blink_lo = lambda t, b: CLOSE * span(t, b)
    W = {
        "x_smile": [w_smile, w_lids(lambda t, b: 0 * t, lambda t, b: 0.10 * span(t, b), H0=H0)],
        "x_cheek": [w_cheek, w_lids(lambda t, b: 0 * t, lambda t, b: 0.20 * span(t, b), H0=H0)],
        "x_open": [w_open], "x_ooh": [w_ooh], "x_frown": [w_frown],
        "x_wide": [w_lids(lambda t, b: 0.20 * span(t, b), lambda t, b: -0.05 * span(t, b), H0=H0)],
        "x_squint": [w_lids(lambda t, b: -0.20 * span(t, b), lambda t, b: 0.30 * span(t, b), H0=H0)],
        "x_browUp": [w_brow("up", H0)], "x_browDown": [w_brow("down", H0)], "x_browSad": [w_brow("sad", H0)],
    }

    def shapes(p, only=None, blink=(1, -1)):
        if lod == 2:
            return
        v0 = p["v"]
        for nm, fs in W.items():
            if only is not None and nm not in only:
                continue
            q = v0
            d = np.zeros_like(v0)
            for f in fs:
                d += f(v0) - v0
            if np.abs(d).max() > 2e-5:
                p["morph"][nm] = d
        if only is None:
            for s in blink:
                d = w_lids(blink_up, blink_lo, sides=(s,), H0=H0)(v0) - v0
                if np.abs(d).max() > 2e-5:
                    p["morph"]["x_blinkL" if s > 0 else "x_blinkR"] = d
    shapes(skin)
    for p in left:
        shapes(p, blink=(1,))
    # the lip line belongs to the upper lip: it takes every mouth shape as if it lay just above the slit
    if lod < 2:
        v0 = line["v"].copy()
        up = v0.copy()
        up[:, 1] = np.maximum(up[:, 1], mouth_y(up[:, 0]) + 3e-4)
        for nm in ("x_smile", "x_frown", "x_ooh"):
            d = sum(f(up) - up for f in W[nm])
            if nm == "x_ooh":
                d[:, 1] = np.minimum(d[:, 1], 0.011)
            line["morph"][nm] = d
    mirrored = [flipx(_copy(p)) for p in left + still]
    hl = [eye_highlight(1, lod, Hd), eye_highlight(-1, lod, Hd)] if lod < 2 else []
    pieces = [line] + left + still + mirrored + hl + inner
    for nm, young in (("v_bandK1", True), ("v_band45", False)):
        for p in [skin] + pieces:
            add_morph(p, nm, w_band(young))
    n_skin = len(skin["v"])
    out = join([skin] + pieces)
    ao0 = out["ao"].copy()
    bake_ao(out, dist=0.10, rays=Q(40, 32, 24), strength=0.55)
    smooth_ao(out, 2, np.arange(len(out["v"])) < n_skin)
    out["ao"][n_skin:] = ao0[n_skin:]                              # the face pieces keep the shade they were given
    is_skin = np.arange(len(out["v"])) < n_skin
    for sd_ in (1, -1):                                            # no grey round the eyes or in the mouth corners: it reads as tired
        ex, ey = eye_local(out["v"], sd_)
        near = sstep(0.115, 0.070, np.hypot(ex, ey)) * is_skin * (out["v"][:, 0] * sd_ > 0) * (out["v"][:, 2] > 0.05)
        out["ao"] = lerp(out["ao"], np.maximum(out["ao"], 0.96), near)
    near = np.exp(-((out["v"][:, 0] / 0.09) ** 2 + ((out["v"][:, 1] - MY) / 0.03) ** 2)) * is_skin * (out["v"][:, 2] > 0.1)
    out["ao"] = lerp(out["ao"], np.maximum(out["ao"], 0.94), near)
    under = np.exp(-((out["v"][:, 0] / 0.021) ** 2 + ((out["v"][:, 1] - 0.011) / 0.010) ** 2)) * is_skin * (out["v"][:, 2] > 0.17)
    out["ao"] = out["ao"] * (1 - 0.24 * under)                     # a soft shadow under the button nose tip: reads gently from the front
    # Subtle soft jawline shadow on the upper throat so the chin separates cleanly from the slender neck in 3D light
    under_chin = is_skin * sstep(-0.020, -0.065, out["v"][:, 1]) * sstep(-0.135, -0.085, out["v"][:, 1]) * sstep(0.085, 0.058, np.hypot(out["v"][:, 0], out["v"][:, 2] + 0.016))
    out["ao"] = out["ao"] * (1 - 0.16 * under_chin)
    return out


def _copy(p):
    q = {k: (v.copy() if hasattr(v, "copy") else v) for k, v in p.items()}
    q["morph"] = {k: d.copy() for k, d in p["morph"].items()}
    return q


def sockets():
    s = dict(K.HEAD_ANCHORS)
    s["chin"] = K.HEAD_BAND_ANCHORS["chin"]["g23"]
    return s
