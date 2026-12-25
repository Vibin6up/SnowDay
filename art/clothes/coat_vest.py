"""Quilted winter puffer vest layered over contrast ribbed knit sweater sleeves:
chunky horizontal baffled vest torso with puffed shoulder yokes, sculpted armhole piping rings
that clearly separate the sleeveless vest from the sleeker knit under-sleeves, layered stand-up
puffer collar over a warm knit turtleneck rim, front zip placket with metallic pull, and slanted
handwarmer welt pockets.
Rigged to the kid skeleton (art/kid/_rig.py) across all three grade bands.
Slots: main (quilted puffer vest shell), trim (contrast knit sleeves, cuffs, collar liner & hem),
metal (zipper pull & snap studs)."""
import numpy as np
from clay import *
import _rig as G

ASSET = dict(
    id="coat_vest", cls="coat", version=1, title="Quilted puffer vest", slot="torso",
    covers=["spine", "chest", "neck", "shoulderL", "shoulderR", "armL", "armR", "foreL", "foreR"],
)

PW = 2.6
SEAMS = (0.758, 0.920, 1.082)
# Chunky insulated puffer vest profile (broader at chest/shoulders than knit sleeves underneath)
FULL = [
    (0.702, 0.198, 0.158, 0.004),
    (0.726, 0.212, 0.168, 0.005),
    (0.752, 0.215, 0.171, 0.006),
    (0.822, 0.229, 0.181, 0.008),
    (0.876, 0.226, 0.178, 0.008),
    (0.990, 0.220, 0.172, 0.007),
    (1.040, 0.216, 0.166, 0.005),
    (1.152, 0.208, 0.150, -0.001),
    (1.218, 0.198, 0.136, -0.004),
    (1.272, 0.176, 0.118, -0.006),
    (1.310, 0.128, 0.098, -0.008),
    (1.338, 0.088, 0.084, -0.008),
]


def full(y):
    return [float(np.interp(y, [r[0] for r in FULL], [r[k] for r in FULL])) for k in (1, 2, 3)]


def front(x, y, lift=0.0):
    def z(x_, y_):
        hw, hd, zc = full(y_)
        return zc + (1.0 - min(abs(x_) / hw, 0.999) ** PW) ** (1.0 / PW) * hd
    e = 0.004
    n = A(-(z(x + e, y) - z(x - e, y)) / (2 * e), -(z(x, y + e) - z(x, y - e)) / (2 * e), 1.0)
    n /= np.linalg.norm(n)
    return A(x, y, z(x, y)) + n * lift, n


def strip(pts, half_w, thick, lift=0.0, seg=4):
    rings = []
    for i, (x, y) in enumerate(pts):
        a, b = pts[max(i - 1, 0)], pts[min(i + 1, len(pts) - 1)]
        c, n = front(x, y, lift)
        along = front(b[0], b[1])[0] - front(a[0], a[1])[0]
        side = np.cross(along, n)
        side /= np.linalg.norm(side)
        rings.append((c, n, side, thick, half_w, 4.5))
    p, ri, _ = G.loft(rings, seg, phase=0.5 if seg == 4 else 0.0)
    k = np.where(np.arange(len(ri)) < len(rings) * seg, np.arange(len(ri)) % seg, -1)
    return p, k, np.array([r[0] for r in rings])[ri]


def make_armhole_piping(lod):
    """Sculpted puffer-vest armhole trim rings framing where the sleeveless vest meets the knit sleeves."""
    if lod == 2:
        return []
    n = Q(10, 7)
    # Encircle the left shoulder opening cleanly just outside the knit sleeve root
    pts = []
    for a in np.linspace(0.0, 2.0 * np.pi, n, endpoint=False):
        y = 1.224 + np.sin(a) * 0.094
        z = -0.002 + np.cos(a) * 0.098
        hw, _, _ = full(np.clip(y, 1.12, 1.31))
        x = max(0.168, hw - 0.012 + 0.014 * np.sin(a))
        pts.append((float(x), float(y), float(z)))
    ring_l = tube(pts, 0.016, Q(4, 3), closed=True)
    paint(ring_l, slot="main", fam="shell")
    weights(ring_l, chest=0.45, shoulderL=0.55)
    return [G.both(ring_l)]


def build(lod):
    seg = Q(16, 10, 6)
    ys = [0.702, 0.726]
    for a, b in zip((SEAMS[0],) + SEAMS[1:], SEAMS[1:] + (None,)):
        if b is None:
            ys += [a, a + 0.010, 1.152, 1.218, 1.272, 1.310, 1.338]
        else:
            ys += [a, a + 0.010, a + (b - a) * 0.38, a + (b - a) * 0.70, b - 0.010]
    rows = []
    for y in ys:
        hw, hd, zc = full(y)
        k = 0.895 if y == SEAMS[1] else (0.910 if y in SEAMS else (1.008 if min(abs(y - s) for s in SEAMS) < 0.011 else 1.0))
        rows.append((y, hw * k, hd * k, zc))
    rows = [(0.698, 0.122, 0.102, 0.004)] + rows
    if lod == 1:
        rows = [r for i, r in enumerate(rows) if i not in (2, 6, 11, 16, 18)]
    elif lod == 2:
        rows = [rows[i] for i in (1, 5, 10, 15, 19)]

    body = G.trunk(rows, seg, pw=PW)
    v = body["v"]
    hem = v[:, 1] < 0.7585
    paint(body, slot="main", fam="shell")
    paint(body, slot="trim", fam="shell", where=hem)
    if lod == 0:
        col = np.arange(len(v)) % seg
        rib = hem & (v[:, 1] > 0.700) & (v[:, 1] < 0.755) & (col % 2 == 0) & (np.arange(len(v)) < len(rows) * seg)
        v[:, [0, 2]] = np.where(rib[:, None], v[:, [0, 2]] * 1.022, v[:, [0, 2]])
        G.recalc_normals(body)
    G.trunk_weights(body, hem_follows_thighs=0.48)

    # Contrast cozy knit sweater sleeves underneath the vest (sleeker radius 0.86 vs puffy 1.0!)
    if lod < 2:
        arm, _ = G.sleeve(lod, 0.86, cuff=False, quilt=0.0, seg=Q(8, 6, 4))
        paint(arm, slot="trim", fam="wool")
        cuff = G.rib_cuff(lod, s0=0.436, s1=0.488, rad=0.068, ribs=Q(8, 6, 4))
        paint(cuff, slot="trim", fam="wool")
        arms = G.both(join(arm, cuff))
    else:
        arm, _ = G.sleeve(lod, 0.86, seg=4)
        paint(arm, slot="trim", fam="wool")
        arms = G.both(arm)

    parts = [body, arms] + make_armhole_piping(lod)

    if lod < 2:
        # Puffed stand-up vest collar (main shell)
        n = Q(12, 8)
        ring = [(np.sin(a) * 0.112, 1.336 - 0.022 * np.cos(a), -0.012 + np.cos(a) * 0.104) for a in np.linspace(0, 2 * np.pi, n, endpoint=False)]
        collar = tube(ring, 0.032, Q(5, 4), closed=True)
        cy = np.interp(np.arctan2(collar["v"][:, 0], collar["v"][:, 2] + 0.012), [-np.pi, 0, np.pi], [1.358, 1.314, 1.358])
        collar["v"][:, 1] = cy + (collar["v"][:, 1] - cy) * 1.48
        G.recalc_normals(collar)
        paint(collar, slot="main", fam="shell")
        weights(collar, chest=0.75, neck=0.25)
        parts.append(collar)

        # Inner cozy knit sweater collar peeking slightly above the vest collar
        if lod == 0:
            iring = [(np.sin(a) * 0.090, 1.368 - 0.014 * np.cos(a), -0.012 + np.cos(a) * 0.086) for a in np.linspace(0, 2 * np.pi, 10, endpoint=False)]
            inner_col = tube(iring, 0.020, 4, closed=True)
            paint(inner_col, slot="trim", fam="wool")
            weights(inner_col, chest=0.45, neck=0.55)
            parts.append(inner_col)

        # Front zip placket with crisp tooth groove
        py = [0.762, 0.840, 0.920, 1.000, 1.082, 1.170, 1.245, 1.298] if lod == 0 else [0.762, 0.920, 1.082, 1.298]
        plk, k, _ = strip([(0.0, y) for y in py], 0.019, 0.0080, lift=0.001, seg=6 if lod == 0 else 4)
        paint(plk, slot="trim", fam="wool")
        plk["ao"] = plk["ao"] * np.where(k == 0, 0.52, 1.0)
        G.trunk_weights(plk, hem_follows_thighs=0.48)
        parts.append(plk)

        # Slanted puffer vest handwarmer pockets
        for sx in (1, -1):
            pts = [(sx * 0.094, 0.888), (sx * 0.130, 0.848), (sx * 0.162, 0.808)] if lod == 0 else [(sx * 0.094, 0.888), (sx * 0.162, 0.808)]
            w, _, cen = strip(pts, 0.015, 0.0085, lift=0.0005)
            paint(w, slot="main", fam="shell")
            w["ao"] = w["ao"] * np.where(w["v"][:, 1] < cen[:, 1] - 0.002, 0.52, 1.0)
            G.trunk_weights(w, hem_follows_thighs=0.48)
            parts.append(w)

    if lod == 0:
        # Metallic zipper pull at upper chest
        c, nrm = front(0.0, 1.220, 0.013)
        pull, _, _ = G.loft(
            [(c + A(0, d, 0), nrm, A(1.0, 0, 0), 0.006, r, 4.5) for d, r in ((0.004, 0.008), (-0.012, 0.012), (-0.038, 0.011))],
            4, phase=0.5,
        )
        paint(pull, slot="metal", fam="metal")
        G.trunk_weights(pull)
        parts.append(pull)

    p = join(parts)
    keep = p["ao"].copy()
    bake_ao(p, dist=0.16, rays=Q(40, 26, 12), strength=0.42)
    smooth_ao(p, 1)
    p["ao"] = p["ao"] * keep / np.maximum(keep.max(), 1e-9)
    if lod < 2:
        vv = p["v"]
        seam = sum(np.exp(-((vv[:, 1] - sy) / 0.0045) ** 2) for sy in SEAMS) * (np.abs(vv[:, 0]) < 0.240) * (np.abs(vv[:, 0]) > 0.020)
        p["ao"] = p["ao"] * (1.0 - 0.50 * np.clip(seam, 0.0, 1.0))
    return p


def sockets():
    return {"hood": (0.0, 1.33, -0.10)}
