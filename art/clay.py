"""clay.py: the modelling toolkit. Runs inside Blender's Python (numpy, bpy, openvdb): `tools/art.sh build`.

Game axes everywhere (Y up, +Z front, units = game units). Two ways to make a form, freely mixed:
  * FIELDS: a function f(points[N,3]) -> signed distance (negative inside). Forms melt together like pressed clay
    (U = smooth union). `mesh()` turns a field into triangles: OpenVDB surface -> quadric decimate -> pull the points
    back on the true surface -> normals from the field, so a low triangle count still shades round.
  * PARTS made directly: lathe, tube, ball, slab. Cheapest per triangle; use them for thin and turned things.

A part is a dict of per-vertex arrays: v position, n normal, rgb fixed colour (sRGB 0-1), ao baked shade (1 = open),
sd = [slot A, slot B, mix 0-255, family], and t = triangles. Optional `morph` = {name: delta[N,3]}.

Everything here is deterministic: no clocks, no random state. Wobble comes from an integer hash of position.
"""
import math
import numpy as np

import palette as P

try:                                    # the checker's tests import this file's pure parts without Blender
    import bpy
    import openvdb as vdb
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    from mathutils.kdtree import KDTree
except ImportError:                     # pragma: no cover
    bpy = None

A = lambda *v: np.array(v, dtype=np.float64)
lerp = lambda a, b, t: a + (b - a) * t


def sstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def gauss(x, c, w):
    return np.exp(-((x - c) / w) ** 2)


# ---------------------------------------------------------------------------------------------------------------
# Detail levels. An asset's build(lod) is called for lod 0, 1, 2. Q(a, b, c) picks the value for the level in work.
# ---------------------------------------------------------------------------------------------------------------
LOD = 0


def Q(a, b=None, c=None):
    b = a if b is None else b
    c = b if c is None else c
    return (a, b, c)[LOD]


# ---------------------------------------------------------------------------------------------------------------
# Fields
# ---------------------------------------------------------------------------------------------------------------
def rotm(rx=0.0, ry=0.0, rz=0.0):
    cx, sx, cy, sy, cz, sz = math.cos(rx), math.sin(rx), math.cos(ry), math.sin(ry), math.cos(rz), math.sin(rz)
    return A([1, 0, 0], [0, cx, -sx], [0, sx, cx]) @ A([cy, 0, sy], [0, 1, 0], [-sy, 0, cy]) @ A([cz, -sz, 0], [sz, cz, 0], [0, 0, 1])


def ell(c, r, rot=None):
    """Ellipsoid (or ball when r is one number)."""
    c = A(*c)
    r = A(*(r if hasattr(r, "__len__") else (r, r, r)))
    R = rotm(*rot) if rot else None

    def f(p):
        q = p - c
        if R is not None:
            q = q @ R
        k0 = np.linalg.norm(q / r, axis=1)
        k1 = np.linalg.norm(q / (r * r), axis=1)
        return np.where(k1 > 1e-9, k0 * (k0 - 1) / np.maximum(k1, 1e-9), -r.min())
    return f


def cap(a, b, ra, rb=None):
    """Capsule from a to b; radius ra at a, rb at b."""
    a, b = A(*a), A(*b)
    rb = ra if rb is None else rb
    ab = b - a
    L = ab @ ab

    def f(p):
        t = np.clip((p - a) @ ab / L, 0, 1)
        return np.linalg.norm(p - a - t[:, None] * ab, axis=1) - lerp(ra, rb, t)
    return f


def box(c, h, r=0.02, rot=None):
    """Box with half sizes h and every edge rounded by r (the hand-made bevel: never 0)."""
    c, h = A(*c), A(*h) - r
    R = rotm(*rot) if rot else None

    def f(p):
        q = p - c
        if R is not None:
            q = q @ R
        q = np.abs(q) - h
        return np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(axis=1), 0) - r
    return f


def torus(c, R, r, rot=None, sq=(1, 1, 1)):
    """Ring round the local Y axis; sq squashes it."""
    c = A(*c)
    M = rotm(*rot) if rot else None
    sq = A(*sq)

    def f(p):
        q = p - c
        if M is not None:
            q = q @ M
        q = q / sq
        return (np.hypot(np.hypot(q[:, 0], q[:, 2]) - R, q[:, 1]) - r) * sq.min()
    return f


def cone(c, h, r0, r1, round_=0.01):
    """Upright cone frustum: base centre c, height h, radius r0 at the base and r1 at the top; rounded."""
    c = A(*c)

    def f(p):
        q = p - c
        t = np.clip(q[:, 1] / h, 0, 1)
        d_side = (np.hypot(q[:, 0], q[:, 2]) - lerp(r0, r1, t)) * math.cos(math.atan2(abs(r0 - r1), h))
        d_cap = np.maximum(-q[:, 1], q[:, 1] - h)
        return np.minimum(np.maximum(d_side, d_cap), 0) + np.linalg.norm(np.maximum(np.stack([d_side, d_cap], 1), 0), axis=1) - round_
    return f


def path(pts, rs):
    """Smooth tube through points (Catmull-Rom), with a radius at each point."""
    pts = [A(*p) for p in pts]
    rs = list(rs) if hasattr(rs, "__len__") else [rs] * len(pts)
    n = len(pts)
    if n > 2:
        Pn, Rn = [], []
        ext = [2 * pts[0] - pts[1]] + pts + [2 * pts[-1] - pts[-2]]
        for i in range(n - 1):
            for s in range(5):
                t = s / 5
                a, b, c, d = ext[i:i + 4]
                Pn.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
                Rn.append(lerp(rs[i], rs[i + 1], t))
        Pn.append(pts[-1])
        Rn.append(rs[-1])
        pts, rs = Pn, Rn
    segs = [cap(pts[i], pts[i + 1], rs[i], rs[i + 1]) for i in range(len(pts) - 1)]

    def f(p):
        d = segs[0](p)
        for s in segs[1:]:
            d = np.minimum(d, s(p))
        return d
    return f


def smin(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * 0.25


def smax(a, b, k):
    return -smin(-a, -b, k)


def U(k, *fs):
    """Union. k = how far the pieces melt into each other (0 = a sharp seam)."""
    def f(p):
        d = fs[0](p)
        for g in fs[1:]:
            d = smin(d, g(p), k) if k > 0 else np.minimum(d, g(p))
        return d
    return f


def I(k, *fs):
    """Intersection."""
    def f(p):
        d = fs[0](p)
        for g in fs[1:]:
            d = smax(d, g(p), k) if k > 0 else np.maximum(d, g(p))
        return d
    return f


def cut(k, f0, *holes):
    """f0 with the holes carved out."""
    def f(p):
        d = f0(p)
        for g in holes:
            d = smax(d, -g(p), k) if k > 0 else np.maximum(d, -g(p))
        return d
    return f


off = lambda g, t: (lambda p: g(p) - t)                                   # grow (t > 0) or shrink
sym = lambda g: (lambda p: g(np.stack([np.abs(p[:, 0]), p[:, 1], p[:, 2]], 1)))      # mirror across x = 0
mv = lambda g, t, s=1.0: (lambda p: g((p - A(*t)) / s) * s)               # move and scale
warp = lambda g, w: (lambda p: g(w(p)))                                   # sample g through a space warp


def plane(n, d):
    """Half space: inside where p . n < d."""
    n = A(*n) / np.linalg.norm(n)
    return lambda p: p @ n - d


def grad(f, p, e=2e-3):
    g = np.empty_like(p)
    for i in range(3):
        o = np.zeros(3)
        o[i] = e
        g[:, i] = f(p + o) - f(p - o)
    return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-12)


# ---------------------------------------------------------------------------------------------------------------
# Hand-made wobble: value noise from an integer hash (identical on every machine)
# ---------------------------------------------------------------------------------------------------------------
def _hash3(i, seed):
    h = (i[:, 0].astype(np.int64) * 73856093) ^ (i[:, 1].astype(np.int64) * 19349663) ^ (i[:, 2].astype(np.int64) * 83492791) ^ (seed * 2654435761)
    h = (h ^ (h >> 13)) * 1274126177
    h = h ^ (h >> 16)
    return (h & 0xFFFF) / 65535.0


def noise(p, scale=1.0, seed=1):
    """Smooth value noise in 0..1 for points p."""
    q = p / scale
    i = np.floor(q).astype(np.int64)
    f = q - i
    f = f * f * (3 - 2 * f)
    out = 0.0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (f[:, 0] if dx else 1 - f[:, 0]) * (f[:, 1] if dy else 1 - f[:, 1]) * (f[:, 2] if dz else 1 - f[:, 2])
                out = out + w * _hash3(i + np.array([dx, dy, dz]), seed)
    return out


def handmade(g, amount=0.006, scale=0.35, seed=1):
    """Field g pushed in and out by a slow wobble: the thumb-pressed look. amount is in units (rule: 0.5-1.5 % of size)."""
    return lambda p: g(p) - (noise(p, scale, seed) - 0.5) * 2 * amount


# ---------------------------------------------------------------------------------------------------------------
# Parts
# ---------------------------------------------------------------------------------------------------------------
def part(v, n, t):
    v = np.asarray(v, float)
    N = len(v)
    return dict(v=v, n=np.asarray(n, float), t=np.asarray(t, np.int64).reshape(-1, 3), rgb=np.ones((N, 3)), ao=np.ones(N),
                sd=np.zeros((N, 4), np.int64), morph={})


def _decimate(v, faces, tris):
    """Blender's quadric collapse; returns (v, triangles)."""
    me = bpy.data.meshes.new("d")
    me.from_pydata(np.asarray(v).tolist(), [], [tuple(int(i) for i in q) for q in faces])
    ob = bpy.data.objects.new("d", me)
    bpy.context.scene.collection.objects.link(ob)
    n = sum(len(f) - 2 for f in faces)
    if n > tris:
        m = ob.modifiers.new("d", "DECIMATE")
        m.ratio = tris / n
        m.use_collapse_triangulate = True
    else:
        ob.modifiers.new("t", "TRIANGULATE")
    e = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    V = np.empty(len(e.vertices) * 3)
    e.vertices.foreach_get("co", V)
    T = np.array([p.vertices[:] for p in e.polygons], dtype=np.int64).reshape(-1, 3)
    bpy.data.objects.remove(ob)
    bpy.data.meshes.remove(me)
    return V.reshape(-1, 3), T


def mesh(f, lo, hi, tris, vox=None, proj=1.0):
    """Field -> part with about `tris` triangles. lo/hi = box that holds the form. vox = sampling step (default: box/90)."""
    lo, hi = A(*lo), A(*hi)
    if vox is None:
        vox = float((hi - lo).max()) / 90.0
    n = np.ceil((hi - lo) / vox).astype(int) + 1
    ax = [lo[i] + vox * np.arange(n[i]) for i in range(3)]
    G = np.stack(np.meshgrid(*ax, indexing="ij"), -1).reshape(-1, 3)
    D = np.concatenate([f(G[i:i + 300000]) for i in range(0, len(G), 300000)])
    g = vdb.FloatGrid(1.0)
    g.copyFromArray(D.reshape(n).astype(np.float32))
    V, Qd = g.convertToQuads(0.0)
    if not len(V):
        raise RuntimeError("mesh(): the field is empty inside the box")
    V = V.astype(np.float64) * vox + lo
    Qd = Qd[:, ::-1]
    v, t = _decimate(V, Qd, tris)
    for _ in range(2):                                      # pull the points back on the true surface
        d = f(v)
        v = v - np.clip(d, -vox * 2, vox * 2)[:, None] * grad(f, v, vox * 0.5) * proj
    nn = grad(f, v, vox * 0.7)
    a, b, c = v[t[:, 0]], v[t[:, 1]], v[t[:, 2]]
    fn = np.cross(b - a, c - a)
    if (np.einsum("ij,ij->i", fn, nn[t[:, 0]]) > 0).mean() < 0.5:
        t = t[:, ::-1]
    area = np.linalg.norm(fn, axis=1)
    t = t[area > 1e-12]                                     # collapse leftovers
    return _fix_winding(part(v, nn, t))


def surf(nu, nv, fn, wrap_u=False):
    """Patch from fn(u, v) -> [N,3], u and v in 0..1. wrap_u joins the u = 0 and u = 1 edges (a closed ring)."""
    cols = nu if wrap_u else nu + 1
    u, v = np.meshgrid(np.arange(cols) / nu, np.linspace(0, 1, nv + 1))
    u, v = u.ravel(), v.ravel()
    Pt = fn(u, v)
    e = 1e-4
    N = np.cross(fn(u + e, v) - fn(u - e, v), fn(u, np.minimum(v + e, 1)) - fn(u, np.maximum(v - e, 0)))
    ln = np.linalg.norm(N, axis=1, keepdims=True)
    N = N / np.maximum(ln, 1e-12)
    T = []
    for j in range(nv):
        for i in range(nu):
            a = j * cols + i
            b = j * cols + (i + 1) % cols
            c, d = a + cols, b + cols
            T += [(a, b, c), (b, d, c)]
    return part(Pt, N, T)


def lathe(prof, seg=14, c=(0, 0, 0), squash=(1, 1)):
    """Turned form: (radius, y) profile from bottom to top, spun round Y. Radius 0 at an end closes it to a point."""
    pr = np.array(prof, float)
    m = len(pr) - 1

    def fn(u, v):
        x = np.clip(v, 0, 1) * m
        i = np.minimum(x.astype(int), m - 1)
        t = x - i
        r, y = lerp(pr[i, 0], pr[i + 1, 0], t), lerp(pr[i, 1], pr[i + 1, 1], t)
        a = u * 2 * np.pi
        return np.stack([r * np.sin(a) * squash[0], y, r * np.cos(a) * squash[1]], 1) + A(*c)
    p = surf(seg, m, fn, wrap_u=True)
    # normals at a closed pole point straight along the axis; fix the zero-length ones
    bad = np.linalg.norm(p["n"], axis=1) < 0.5
    if bad.any():
        p["n"][bad] = np.where(p["v"][bad, 1:2] > (pr[:, 1].mean() + c[1]), A(0, 1, 0), A(0, -1, 0))
    return _clean(p)


def ball(c, r, seg=12, rings=7):
    """Ball or egg (r may be three radii)."""
    r3 = A(*(r if hasattr(r, "__len__") else (r, r, r)))
    prof = [(math.sin(math.pi * j / rings), -math.cos(math.pi * j / rings)) for j in range(rings + 1)]
    prof[0], prof[-1] = (0.0, -1.0), (0.0, 1.0)
    p = lathe(prof, seg)
    p["n"] = p["v"] / r3
    p["n"] /= np.linalg.norm(p["n"], axis=1, keepdims=True)
    p["v"] = p["v"] * r3 + A(*c)
    return p


def tube(pts, r, seg=6, closed=False):
    """Swept tube through points; r = one radius or one per point. Ends are capped with a point."""
    Pt = np.array(pts, float)
    m = len(Pt)
    r = np.broadcast_to(np.asarray(r, float), (m,))
    T = (np.roll(Pt, -1, 0) - np.roll(Pt, 1, 0)) if closed else np.gradient(Pt, axis=0)
    T /= np.linalg.norm(T, axis=1, keepdims=True)
    ref = A(0, 0, 1) if abs(T[0] @ A(0, 0, 1)) < 0.9 else A(1, 0, 0)
    X = np.zeros_like(Pt)
    x = np.cross(ref, T[0])
    for i in range(m):
        x = x - T[i] * (x @ T[i])
        x = x / np.linalg.norm(x)
        X[i] = x
    Y = np.cross(T, X)
    a = np.arange(seg) / seg * 2 * np.pi
    ring = X[:, None] * np.cos(a)[None, :, None] + Y[:, None] * np.sin(a)[None, :, None]
    V = (Pt[:, None] + ring * r[:, None, None]).reshape(-1, 3)
    N = ring.reshape(-1, 3)
    F = []
    for i in range(m if closed else m - 1):
        j = (i + 1) % m
        for k in range(seg):
            l = (k + 1) % seg
            F += [(i * seg + k, j * seg + k, i * seg + l), (i * seg + l, j * seg + k, j * seg + l)]
    if not closed:
        for e, s in ((0, -1), (m - 1, 1)):
            b = len(V)
            V = np.vstack([V, Pt[e] + T[e] * s * r[e] * 0.6])
            N = np.vstack([N, T[e] * s])
            for k in range(seg):
                l = (k + 1) % seg
                tri = (e * seg + k, e * seg + l, b)
                F.append(tri if s < 0 else tri[::-1])
    p = part(V, N, F)
    return _fix_winding(p)


def _fix_winding(p):
    """Make every triangle face the way its vertex normals point."""
    v, t = p["v"], p["t"]
    fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    flip = np.einsum("ij,ij->i", fn, p["n"][t].sum(1)) < 0
    t[flip] = t[flip][:, ::-1]
    return p


fix_winding = _fix_winding


def _clean(p):
    """Drop triangles with no area (lathe poles) and fix winding."""
    v, t = p["v"], p["t"]
    fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    p["t"] = t[np.linalg.norm(fn, axis=1) > 1e-10]
    return _fix_winding(p)


def join(*ps):
    ps = [p for q in ps for p in (q if isinstance(q, (list, tuple)) else [q])]
    o, T = 0, []
    for p in ps:
        T.append(p["t"] + o)
        o += len(p["v"])
    r = {k: np.concatenate([p[k] for p in ps]) for k in ("v", "n", "rgb", "ao", "sd")}
    r["t"] = np.concatenate(T)
    if any("w" in p for p in ps):                           # bone weights: every joined part must have them
        missing = [i for i, p in enumerate(ps) if "w" not in p]
        if missing:
            raise ValueError(f"join(): parts {missing} have no bone weights; call rigid() or give them weights first")
        r["w"] = np.concatenate([p["w"] for p in ps])
    names = sorted({k for p in ps for k in p["morph"]})
    r["morph"] = {k: np.concatenate([p["morph"].get(k, np.zeros_like(p["v"])) for p in ps]) for k in names}
    return r


def xf(p, t=(0, 0, 0), rot=None, s=1.0):
    """Move / turn / scale a copy of a part. s may be one number or three."""
    R = rotm(*rot) if rot else np.eye(3)
    s3 = A(*(s if hasattr(s, "__len__") else (s, s, s)))
    q = {k: (x.copy() if hasattr(x, "copy") else x) for k, x in p.items()}
    q["v"] = (p["v"] * s3) @ R.T + A(*t)
    n = (p["n"] / s3) @ R.T
    q["n"] = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
    q["morph"] = {k: (d * s3) @ R.T for k, d in p["morph"].items()}
    return q


def flipx(p):
    q = xf(p)
    q["v"][:, 0] *= -1
    q["n"][:, 0] *= -1
    q["t"] = q["t"][:, ::-1].copy()
    for d in q["morph"].values():
        d[:, 0] *= -1
    if "w" in q:                                            # left bones <-> right bones
        import kitspec as _K
        names = [n for n, _ in _K.KID_BONES]
        swap = [names.index(n[:-1] + ("R" if n[-1] == "L" else "L")) if n[-1] in "LR" and n[:-1] + ("R" if n[-1] == "L" else "L") in names else i for i, n in enumerate(names)]
        q["w"] = q["w"][:, swap]
    sw = {}
    for k, d in q["morph"].items():                         # and the shapes that are named for a side
        k2 = k[:-1] + ("R" if k[-1] == "L" else "L") if k[-1] in "LR" and k[:2] in ("x_", "h_") else k
        sw[k2] = d
    q["morph"] = sw
    return q


def wobble(p, amount=0.004, scale=0.3, seed=1):
    """Push a made part's points along their normals by the slow wobble (for lathes and balls, so nothing is machine-perfect)."""
    p["v"] = p["v"] + p["n"] * ((noise(p["v"], scale, seed) - 0.5) * 2 * amount)[:, None]
    return p


def floor_cut(p, y=0.0, eps=0.006):
    """A form that was cut flat to stand on the ground: drop the hidden underside and put its rim exactly on y."""
    low = p["v"][:, 1] < y + eps
    p["t"] = p["t"][~low[p["t"]].all(1)]
    p["v"][:, 1] = np.maximum(p["v"][:, 1], y)
    return compact(p)


def drop_hidden(p, inside, margin=0.0):
    """Remove triangles whose three corners are all inside the field `inside` (they can never be seen)."""
    d = inside(p["v"]) < -margin
    keep = ~d[p["t"]].all(1)
    p["t"] = p["t"][keep]
    return compact(p)


def compact(p):
    """Drop vertices no triangle uses."""
    used = np.zeros(len(p["v"]), bool)
    used[p["t"].ravel()] = True
    idx = np.cumsum(used) - 1
    q = {k: p[k][used] for k in ("v", "n", "rgb", "ao", "sd")}
    q["t"] = idx[p["t"]]
    q["morph"] = {k: d[used] for k, d in p["morph"].items()}
    if "w" in p:
        q["w"] = p["w"][used]
    return q


# ---------------------------------------------------------------------------------------------------------------
# Paint: colour, slot and surface family
# ---------------------------------------------------------------------------------------------------------------
def _rgb(c):
    if isinstance(c, str):
        return A(*(P.ROLE_RGB[c] if c in P.ROLE_RGB else P.hx(c)))
    return A(*c)


def paint(p, colour=None, slot=None, fam="clay", where=None, slot2=None, mix=None):
    """Give a part (or the vertices where `where` is true) a fixed colour or a palette slot, and a surface family.
    colour: role name, '#hex' or a function v -> rgb[N,3]. slot / slot2: palette slot names; mix: 0..1 array A -> B."""
    m = np.ones(len(p["v"]), bool) if where is None else np.asarray(where(p["v"]) if callable(where) else where, bool)
    if slot is not None:
        p["sd"][m, 0] = P.SLOT_ID[slot]
        p["sd"][m, 1] = P.SLOT_ID[slot2] if slot2 else P.SLOT_ID[slot]
        k = np.zeros(len(p["v"])) if mix is None else np.clip(np.asarray(mix(p["v"]) if callable(mix) else mix, float), 0, 1)
        p["sd"][m, 2] = np.round(np.broadcast_to(k, (len(p["v"]),))[m] * 255).astype(np.int64)
    elif colour is not None:
        p["sd"][m, 0:3] = 0
        c = colour(p["v"]) if callable(colour) else _rgb(colour)
        p["rgb"][m] = np.broadcast_to(c, (len(p["v"]), 3))[m] if np.ndim(c) == 1 else np.asarray(c)[m]
    if fam is not None:
        p["sd"][m, 3] = P.FAMILY_ID[fam]
    return p


def shade(p, lo=0.82, hi=1.0, y0=None, y1=None):
    """Painted shade: darker toward the bottom (grounds a form). Multiplies the baked shade channel."""
    y = p["v"][:, 1]
    y0 = y.min() if y0 is None else y0
    y1 = y.max() if y1 is None else y1
    p["ao"] = p["ao"] * lerp(lo, hi, sstep(y0, y1, y))
    return p


_dirs = {}


def _hemi(rays):
    if rays not in _dirs:
        i = np.arange(rays) + 0.5
        z = 1 - i / rays
        a = i * 2.39996323
        _dirs[rays] = np.stack([np.sqrt(1 - z * z) * np.cos(a), np.sqrt(1 - z * z) * np.sin(a), z], 1)
    return _dirs[rays]


def bake_ao(p, others=(), dist=0.35, rays=32, strength=0.8, ground=None):
    """Ray-cast shade per vertex into the `ao` channel (1 = open sky, lower = tucked away). others = extra occluders.
    ground = y of a floor that also shades (None = no floor). Glow surfaces are left alone."""
    V = [p["v"]] + [o["v"] for o in others]
    F, o = [], 0
    for q in [p] + list(others):
        F += (q["t"] + o).tolist()
        o += len(q["v"])
    if ground is not None:
        V.append(A([-50, ground, -50], [50, ground, -50], [50, ground, 50], [-50, ground, 50]))
        F += [[o, o + 2, o + 1], [o, o + 3, o + 2]]
    bvh = BVHTree.FromPolygons(np.concatenate(V).tolist(), F)
    D = _hemi(rays)
    occ = np.zeros(len(p["v"]))
    for i in range(len(p["v"])):
        v, n = p["v"][i], p["n"][i]
        t = np.cross(n, A(0, 0, 1) if abs(n[2]) < 0.9 else A(1, 0, 0))
        t /= np.linalg.norm(t)
        b = np.cross(n, t)
        og = Vector(v + n * 0.004)
        W = t[None] * D[:, 0:1] + b[None] * D[:, 1:2] + n[None] * D[:, 2:3]
        h = 0.0
        for d in W:
            r = bvh.ray_cast(og, Vector(d), dist)
            if r[0] is not None:
                h += (1 - r[3] / dist) ** 0.6
        occ[i] = h / rays
    k = np.clip(occ * 1.5, 0, 1) * strength
    k = np.where(p["sd"][:, 3] == P.FAMILY_ID["glow"], 0, k)
    p["ao"] = p["ao"] * (1 - k)
    return p


def smooth_ao(p, iters=2, where=None):
    """Average the baked shade with the neighbours' (a coarse mesh makes baked shade blotchy; faces need it smooth)."""
    t = p["t"]
    e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]])
    e = np.concatenate([e, e[:, ::-1]])
    m = np.ones(len(p["v"]), bool) if where is None else np.asarray(where, bool)
    for _ in range(iters):
        acc, cnt = np.zeros(len(p["v"])), np.zeros(len(p["v"]))
        np.add.at(acc, e[:, 0], p["ao"][e[:, 1]])
        np.add.at(cnt, e[:, 0], 1.0)
        p["ao"] = np.where(m & (cnt > 0), 0.5 * p["ao"] + 0.5 * acc / np.maximum(cnt, 1), p["ao"])
    return p


# ---------------------------------------------------------------------------------------------------------------
# Shapes (morph targets)
# ---------------------------------------------------------------------------------------------------------------
def add_morph(p, name, w):
    """Record a shape: w(v) -> new positions. Stored as the difference, so it adds to other shapes."""
    p["morph"][name] = w(p["v"]) - p["v"]
    return p


# ---------------------------------------------------------------------------------------------------------------
# Automatic lower detail (for forms that have no hand-made simpler version)
# ---------------------------------------------------------------------------------------------------------------
def reduce(p, tris):
    """Decimate a finished part to about `tris` triangles; colour, shade, slots and shapes come from the nearest old point."""
    if len(p["t"]) <= tris:
        return p
    v, t = _decimate(p["v"], p["t"], max(8, int(tris)))
    k = KDTree(len(p["v"]))
    for i, x in enumerate(p["v"]):
        k.insert(x, i)
    k.balance()
    ix = np.array([k.find(x)[1] for x in v])
    q = dict(v=v, t=t, n=p["n"][ix], rgb=p["rgb"][ix], ao=p["ao"][ix], sd=p["sd"][ix], morph={m: d[ix] for m, d in p["morph"].items()})
    if "w" in p:
        q["w"] = p["w"][ix]
    return _fix_winding(q)


# ---------------------------------------------------------------------------------------------------------------
# Bones. A rigged part carries p["w"]: one weight per vertex and bone (kitspec.KID_BONES order). The writer keeps
# the four largest per vertex. Parts that do not bend follow one bone: rigid(part, "handL").
# ---------------------------------------------------------------------------------------------------------------
def bone_id(name):
    import kitspec as _K
    return [n for n, _ in _K.KID_BONES].index(name)


def rigid(p, bone):
    import kitspec as _K
    p["w"] = np.zeros((len(p["v"]), len(_K.KID_BONES)))
    p["w"][:, bone_id(bone)] = 1.0
    return p


def weights(p, **by_bone):
    """weights(part, hips=array, spine=array ...): per-vertex weights by bone name, normalised to sum 1."""
    import kitspec as _K
    w = np.zeros((len(p["v"]), len(_K.KID_BONES)))
    for k, a in by_bone.items():
        w[:, bone_id(k)] = np.clip(np.broadcast_to(np.asarray(a, float), (len(p["v"]),)), 0, None)
    w /= np.maximum(w.sum(1, keepdims=True), 1e-9)
    p["w"] = w
    return p


def stats(p):
    return dict(tris=int(len(p["t"])), verts=int(len(p["v"])))
