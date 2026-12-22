"""clay.py: tiny signed-distance "clay" modeller for Blender headless.
Game axes everywhere (Y up, +Z = front, units = game units); converted to Blender axes only when a mesh object is made.
A shape is a function f(p[N,3]) -> signed distance (negative inside). mesh() = OpenVDB surface -> quadric decimate ->
re-project on the field -> normals from the field gradient (so a low triangle count still shades smooth)."""
import bpy, bmesh, math, numpy as np, openvdb as vdb
from mathutils import Vector
from mathutils.bvhtree import BVHTree
A = lambda *v: np.array(v, dtype=np.float64)
sstep = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
lerp = lambda a, b, t: a + (b - a) * t

# ---------- fields ----------
def rotm(rx=0, ry=0, rz=0):
    cx, sx, cy, sy, cz, sz = math.cos(rx), math.sin(rx), math.cos(ry), math.sin(ry), math.cos(rz), math.sin(rz)
    return (A([1,0,0],[0,cx,-sx],[0,sx,cx]) @ A([cy,0,sy],[0,1,0],[-sy,0,cy]) @ A([cz,-sz,0],[sz,cz,0],[0,0,1]))
def ell(c, r, rot=None):
    c, r = A(*c), A(*(r if hasattr(r, '__len__') else (r, r, r))); R = rotm(*rot) if rot else None
    def f(p):
        q = p - c
        if R is not None: q = q @ R
        k0 = np.linalg.norm(q / r, axis=1); k1 = np.linalg.norm(q / (r * r), axis=1)
        return np.where(k1 > 1e-9, k0 * (k0 - 1) / np.maximum(k1, 1e-9), -r.min())
    return f
def cap(a, b, ra, rb=None):
    a, b = A(*a), A(*b); rb = ra if rb is None else rb; ab = b - a; L = ab @ ab
    def f(p):
        t = np.clip((p - a) @ ab / L, 0, 1); return np.linalg.norm(p - a - t[:, None] * ab, axis=1) - lerp(ra, rb, t)
    return f
def box(c, h, r=0.02, rot=None):
    c, h = A(*c), A(*h) - r; R = rotm(*rot) if rot else None
    def f(p):
        q = p - c
        if R is not None: q = q @ R
        q = np.abs(q) - h
        return np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(q.max(axis=1), 0) - r
    return f
def torus(c, R, r, rot=None, sq=(1, 1, 1)):
    """ring around local Y"""
    c = A(*c); M = rotm(*rot) if rot else None; sq = A(*sq)
    def f(p):
        q = p - c
        if M is not None: q = q @ M
        q = q / sq
        return np.hypot(np.hypot(q[:, 0], q[:, 2]) - R, q[:, 1]) - r
    return f
def path(pts, rs, k=0.0):
    """smooth tube through points with radii"""
    pts = [A(*p) for p in pts]; n = len(pts)
    if n > 2:                                    # Catmull-Rom resample
        P, Rr = [], []; ext = [2 * pts[0] - pts[1]] + pts + [2 * pts[-1] - pts[-2]]
        rs = list(rs); 
        for i in range(n - 1):
            for s in range(5):
                t = s / 5; a, b, c, d = ext[i:i + 4]
                P.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)); Rr.append(lerp(rs[i], rs[i + 1], t))
        P.append(pts[-1]); Rr.append(rs[-1]); pts, rs = P, Rr
    segs = [cap(pts[i], pts[i + 1], rs[i], rs[i + 1]) for i in range(len(pts) - 1)]
    def f(p):
        d = segs[0](p)
        for s in segs[1:]: d = np.minimum(d, s(p))
        return d
    return f
def smin(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k; return np.minimum(a, b) - h * h * k * 0.25
smax = lambda a, b, k: -smin(-a, -b, k)
def U(k, *fs):
    def f(p):
        d = fs[0](p)
        for g in fs[1:]: d = smin(d, g(p), k) if k > 0 else np.minimum(d, g(p))
        return d
    return f
def I(k, *fs):
    def f(p):
        d = fs[0](p)
        for g in fs[1:]: d = smax(d, g(p), k)
        return d
    return f
neg = lambda g: (lambda p: -g(p))
off = lambda g, t: (lambda p: g(p) - t)
disp = lambda g, h: (lambda p: g(p) - h(p))
mir = lambda g: (lambda p: g(p * A(-1, 1, 1)))
sym = lambda g: (lambda p: g(np.stack([np.abs(p[:, 0]), p[:, 1], p[:, 2]], 1)))
mv = lambda g, t, s=1.0: (lambda p: g((p - A(*t)) / s) * s)
plane = lambda n, d: (lambda p: p @ (A(*n) / np.linalg.norm(n)) - d)     # inside = below
def grad(f, p, e=2e-3):
    g = np.empty_like(p)
    for i in range(3):
        o = np.zeros(3); o[i] = e; g[:, i] = f(p + o) - f(p - o)
    return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-12)

# ---------- meshes: dict(v, n, t(tris), c(rgb shade), s(slot id), w(weights or None)) ----------
def _dec(v, faces, tris):
    me = bpy.data.meshes.new("d"); me.from_pydata([tuple(x) for x in v], [], [tuple(int(i) for i in q) for q in faces]); ob = bpy.data.objects.new("d", me)
    bpy.context.scene.collection.objects.link(ob); n = sum(len(f) - 2 for f in faces)
    if n > tris:
        m = ob.modifiers.new("d", "DECIMATE"); m.ratio = tris / n; m.use_collapse_triangulate = True
    else: ob.modifiers.new("t", "TRIANGULATE")
    e = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    V = np.empty(len(e.vertices) * 3); e.vertices.foreach_get("co", V); T = np.array([p.vertices[:] for p in e.polygons], dtype=np.int64)
    bpy.data.objects.remove(ob); bpy.data.meshes.remove(me); return V.reshape(-1, 3), T
def mesh(f, lo, hi, vox, tris, slot=0, col=None, proj=1.0):
    lo, hi = A(*lo), A(*hi); n = np.ceil((hi - lo) / vox).astype(int) + 1
    ax = [lo[i] + vox * np.arange(n[i]) for i in range(3)]
    G = np.stack(np.meshgrid(*ax, indexing="ij"), -1).reshape(-1, 3); D = np.concatenate([f(G[i:i + 400000]) for i in range(0, len(G), 400000)])
    g = vdb.FloatGrid(1.0); g.copyFromArray(D.reshape(n).astype(np.float32)); V, Q = g.convertToQuads(0.0)
    if not len(V): raise RuntimeError("empty field")
    V = V * vox + lo; Q = Q[:, ::-1]
    v, t = _dec(V, Q, tris)
    for _ in range(2):                                  # pull vertices back on the true surface
        d = f(v); v = v - np.clip(d, -vox * 2, vox * 2)[:, None] * grad(f, v, vox * 0.5) * proj
    a, b, c = v[t[:, 0]], v[t[:, 1]], v[t[:, 2]]; fn = np.cross(b - a, c - a); nn = grad(f, v, vox * 0.7)
    if (np.einsum("ij,ij->i", fn, nn[t[:, 0]]) > 0).mean() < 0.5: t = t[:, ::-1]
    return part(v, nn, t, slot, col)
def part(v, n, t, slot=0, col=None):
    c = np.ones((len(v), 3))
    if col is not None: c = np.clip(np.broadcast_to(np.asarray(col(v)), (len(v), 3)) if callable(col) else np.tile(A(*col), (len(v), 1)), 0, 1).copy()
    return dict(v=v, n=n, t=np.asarray(t), c=c, s=np.full(len(v), slot), w=None, uv=np.zeros((len(v), 2)))
def surf(nu, nv, fn, slot=0, col=None, closed=False, flip=False):
    """parametric patch fn(u[N], v[N]) -> [N,3]"""
    u, v = np.meshgrid(np.linspace(0, 1, nu + 1), np.linspace(0, 1, nv + 1)); u, v = u.ravel(), v.ravel(); P = fn(u, v); e = 1e-3
    N = np.cross(fn(u + e, v) - fn(u - e, v), fn(u, v + e) - fn(u, v - e)); N *= -1 if flip else 1; N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)
    i = np.arange(nu * nv) % nu + (np.arange(nu * nv) // nu) * (nu + 1); a, b, c, d = i, i + 1, i + nu + 1, i + nu + 2
    T = np.concatenate([np.stack([a, b, c], 1), np.stack([b, d, c], 1)]); 
    if flip: T = T[:, ::-1]
    p = part(P, N, T, slot, col); p["uv"] = np.stack([u, v], 1); return p
def tube(pts, r, nr=8, slot=0, col=None, closed=False, ry=None):
    """swept tube mesh for frames, wheels and bands; r number or list, ry = second radius along the local normal"""
    P = np.array(pts, float); m = len(P); r = np.broadcast_to(np.asarray(r, float), (m,)); ry = r if ry is None else np.broadcast_to(np.asarray(ry, float), (m,))
    T = np.roll(P, -1, 0) - np.roll(P, 1, 0) if closed else np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True)
    ref = A(0, 0, 1) if abs(T[0] @ A(0, 0, 1)) < 0.9 else A(1, 0, 0); X = np.zeros_like(P); x = np.cross(ref, T[0])
    for i in range(m): x = x - T[i] * (x @ T[i]); x = x / np.linalg.norm(x); X[i] = x
    Y = np.cross(T, X); a = np.arange(nr) / nr * 2 * np.pi
    V = P[:, None] + X[:, None] * (np.cos(a)[None, :, None] * r[:, None, None]) + Y[:, None] * (np.sin(a)[None, :, None] * ry[:, None, None])
    N = X[:, None] * (np.cos(a)[None, :, None] / r[:, None, None]) + Y[:, None] * (np.sin(a)[None, :, None] / ry[:, None, None]); N /= np.linalg.norm(N, axis=2, keepdims=True)
    F = []; M = m if closed else m - 1
    for i in range(M):
        j = (i + 1) % m
        for k in range(nr): l = (k + 1) % nr; F += [(i * nr + k, i * nr + l, j * nr + k), (i * nr + l, j * nr + l, j * nr + k)]
    V, N = V.reshape(-1, 3), N.reshape(-1, 3)
    if not closed:
        for e, i, s in ((0, 0, -1), (m - 1, (m - 1) * nr, 1)):
            b = len(V); V = np.vstack([V, V[i:i + nr], P[e:e + 1]]); N = np.vstack([N, np.tile(T[e] * s, (nr + 1, 1))])
            F += [(b + k, b + (k + 1) % nr, b + nr)[::s] for k in range(nr)]
    return part(V, N, F, slot, col)
def lathe(prof, nr=16, slot=0, col=None, c=(0, 0, 0), sharp=False):
    """(radius, y) profile around Y, bottom to top outside"""
    pr = np.array(prof, float)
    def fn(u, v):
        x = np.clip(v, 0, 1) * (len(pr) - 1); i = np.minimum(x.astype(int), len(pr) - 2); t = x - i; r, y = lerp(pr[i, 0], pr[i + 1, 0], t), lerp(pr[i, 1], pr[i + 1, 1], t)
        return np.stack([r * np.sin(u * 2 * np.pi), y, r * np.cos(u * 2 * np.pi)], 1) + A(*c)
    p = surf(nr, len(pr) - 1, fn, slot, col); return p
def join(*ps):
    ps = [p for q in ps for p in (q if isinstance(q, (list, tuple)) else [q])]; o = 0; T = []
    for p in ps: T.append(p["t"] + o); o += len(p["v"])
    r = {k: np.concatenate([p[k] for p in ps]) for k in ("v", "n", "c", "s", "uv")}; r["t"] = np.concatenate(T)
    r["w"] = np.concatenate([p["w"] for p in ps]) if all(p["w"] is not None for p in ps) else None; return r
def flipx(p):
    q = {k: (x.copy() if hasattr(x, "copy") else x) for k, x in p.items()}; q["v"][:, 0] *= -1; q["n"][:, 0] *= -1; q["t"] = q["t"][:, ::-1]; return q
def xf(p, t=(0, 0, 0), rot=None, s=1.0):
    R = rotm(*rot) if rot else np.eye(3); q = dict(p); q["v"] = (p["v"] * s) @ R.T + A(*t); q["n"] = p["n"] @ R.T; return q

# ---------- baked light ----------
_dirs = None
def ao(p, others=(), dist=0.35, rays=48, strength=0.75, ground=False, tint=(0.62, 0.66, 0.86)):
    """Ray-cast vertex AO; occluded areas go toward a cool tint (never grey). others = extra occluders."""
    global _dirs
    if _dirs is None or len(_dirs) != rays:
        i = np.arange(rays) + 0.5; z = 1 - i / rays; a = i * 2.39996; _dirs = np.stack([np.sqrt(1 - z * z) * np.cos(a), np.sqrt(1 - z * z) * np.sin(a), z], 1)
    V = [p["v"]] + [o["v"] for o in others]; F, o = [], 0
    for q, vv in zip([p] + list(others), V): F += (q["t"] + o).tolist(); o += len(vv)
    if ground: V.append(A([-9, 0, -9], [9, 0, -9], [9, 0, 9], [-9, 0, 9])); F += [[o, o + 2, o + 1], [o, o + 3, o + 2]]
    bvh = BVHTree.FromPolygons(np.concatenate(V).tolist(), F); occ = np.zeros(len(p["v"]))
    for i, (v, n) in enumerate(zip(p["v"], p["n"])):
        t = np.cross(n, A(0, 0, 1) if abs(n[2]) < 0.9 else A(1, 0, 0)); t /= np.linalg.norm(t); b = np.cross(n, t); og = Vector(v + n * 0.006); h = 0.0
        for d in _dirs:
            r = bvh.ray_cast(og, Vector(t * d[0] + b * d[1] + n * d[2]), dist)
            if r[0] is not None: h += (1 - r[3] / dist) ** 0.6 
        occ[i] = h / rays
    k = np.clip(occ * 1.5, 0, 1)[:, None] * strength * (p["s"] != 254)[:, None]; p["c"] = p["c"] * (1 - k + k * A(*tint) * 0.55); return p
def grade_y(p, lo=0.86, hi=1.0, y0=None, y1=None):
    y = p["v"][:, 1]; y0 = y.min() if y0 is None else y0; y1 = y.max() if y1 is None else y1; p["c"] *= lerp(lo, hi, sstep(y0, y1, y))[:, None]; return p

# ---------- Blender objects ----------
def to_obj(name, p, mats=None, bones=None, uv=False, arm=None):
    v = p["v"]; co = np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1); n = p["n"]; no = np.stack([n[:, 0], -n[:, 2], n[:, 1]], 1)
    me = bpy.data.meshes.new(name); me.from_pydata(co.tolist(), [], p["t"].tolist()); me.validate(clean_customdata=False); me.shade_smooth()
    me.normals_split_custom_set_from_vertices(no.tolist())
    at = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT"); at.data.foreach_set("color", np.column_stack([p["c"], p["s"] / 255.0]).astype(np.float32).ravel()); me.color_attributes.active_color = at
    if uv:
        l = me.uv_layers.new(name="UVMap"); li = np.empty(len(me.loops), int); me.loops.foreach_get("vertex_index", li); l.data.foreach_set("uv", p["uv"][li].ravel())
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    if p["w"] is not None and bones:
        for bi, b in enumerate(bones):
            w = p["w"][:, bi]; ix = np.nonzero(w > 0.004)[0]
            if not len(ix): continue
            g = ob.vertex_groups.new(name=b)
            for i in ix: g.add([int(i)], float(w[i]), "REPLACE")
        if arm: ob.parent = arm; m = ob.modifiers.new("arm", "ARMATURE"); m.object = arm
    if mats: me.materials.append(mats)
    return ob
