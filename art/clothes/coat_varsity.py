"""Winter varsity / letterman jacket: warm wool body, contrasting sleeves, chunky striped ribbed waistband,
striped ribbed cuffs and bomber collar, snap-button front placket, angled welt pockets, and a raised chest emblem.
Rigged to the kid skeleton (art/kid/_rig.py) so it stretches cleanly across all three grade bands.
Slots: main (varsity wool body & rib base), fluff (contrast sleeves & patch trim), trim (stripes & pocket welts), metal (snaps)."""
import numpy as np
from clay import *
import _rig as G

ASSET = dict(
    id="coat_varsity", cls="coat", version=1, title="Varsity jacket", slot="torso",
    covers=["spine", "chest", "neck", "shoulderL", "shoulderR", "armL", "armR", "foreL", "foreR"],
)

PW = 2.6
# (y, half width, half depth, z centre): crisp athletic bomber / varsity block silhouette
FULL = [
    (0.698, 0.194, 0.154, 0.004),
    (0.722, 0.205, 0.162, 0.004),
    (0.746, 0.206, 0.163, 0.005),
    (0.768, 0.215, 0.169, 0.006),
    (0.865, 0.219, 0.171, 0.007),
    (0.985, 0.216, 0.165, 0.006),
    (1.115, 0.210, 0.153, 0.002),
    (1.205, 0.196, 0.136, -0.003),
    (1.265, 0.170, 0.116, -0.006),
    (1.308, 0.124, 0.097, -0.008),
    (1.336, 0.085, 0.082, -0.008),
]


def full(y):
    return [float(np.interp(y, [r[0] for r in FULL], [r[k] for r in FULL])) for k in (1, 2, 3)]


def front(x, y, lift=0.0):
    def z(x_, y_):
        hw, hd, zc = full(y_)
        return zc + (1 - min(abs(x_) / hw, 0.999) ** PW) ** (1 / PW) * hd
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
    return p, np.array([r[0] for r in rings])[ri]


def striped_cuff(lod, s0=0.436, s1=0.488, rad=0.075):
    """Chunky ribbed varsity wrist cuff with a crisp contrast center stripe."""
    seg = Q(10, 7, 4)
    e1, e2 = -G.Z, np.cross(G.ARM_D, -G.Z)
    if lod < 2:
        S = [(s0, rad * 0.80), (s0 + 0.008, rad), (0.5 * (s0 + s1), rad * 1.015), (s1 - 0.008, rad * 0.985), (s1, rad * 0.70)]
    else:
        S = [(s0, rad), (s1, rad * 0.90)]
    p, ri, _ = G.loft([(G.R["armL"] + G.ARM_D * s, e1, e2, r_, r_) for s, r_ in S], seg, cap0=False, cap1=True)
    if lod == 0:
        k = np.arange(len(ri)) % seg
        rib = (k % 2 == 0) & (np.arange(len(ri)) < len(S) * seg) & (ri > 0) & (ri < len(S) - 1)
        c = G.R["armL"] + G.ARM_D[None, :] * np.array([x[0] for x in S])[ri][:, None]
        p["v"] = np.where(rib[:, None], c + (p["v"] - c) * 1.065, p["v"])
        G.recalc_normals(p)
        p["ao"] = np.where(rib | (ri == 0) | (ri == len(S) - 1), 1.0, 0.82)
    # Main varsity band with a crisp center stripe in trim slot
    mid_ring = (ri == 2) if lod < 2 else np.zeros(len(ri), bool)
    paint(p, slot="main", slot2="trim", mix=mid_ring.astype(float), fam="wool")
    return rigid(p, "foreL")


def build(lod):
    seg = Q(16, 10, 6)
    if lod == 0:
        rows = [(0.694, 0.120, 0.100, 0.004)] + FULL
    elif lod == 1:
        rows = [(0.694, 0.120, 0.100, 0.004)] + [FULL[i] for i in (0, 1, 3, 4, 6, 7, 8, 10)]
    else:
        rows = [FULL[i] for i in (0, 3, 5, 8, 10)]

    body = G.trunk(rows, seg, pw=PW)
    v = body["v"]
    y = v[:, 1]
    hem = y < 0.760
    hem_stripe = (y > 0.714) & (y < 0.748)
    paint(body, slot="main", fam="wool")
    paint(body, slot="main", slot2="trim", mix=hem_stripe.astype(float), fam="wool", where=hem)
    if lod == 0:
        col = np.arange(len(v)) % seg
        rib = hem & (y > 0.697) & (y < 0.758) & (col % 2 == 0) & (np.arange(len(v)) < len(rows) * seg)
        v[:, [0, 2]] = np.where(rib[:, None], v[:, [0, 2]] * 1.024, v[:, [0, 2]])
        G.recalc_normals(body)
    G.trunk_weights(body, hem_follows_thighs=0.48)

    # Classic contrast letterman sleeves (fluff cream shell) + striped varsity cuffs
    if lod < 2:
        arm, _ = G.sleeve(lod, 0.96, cuff=False, quilt=0.0)
        paint(arm, slot="fluff", fam="shell")
        cuff = striped_cuff(lod)
        arms = G.both(join(arm, cuff))
    else:
        arm, s = G.sleeve(lod, 0.96)
        paint(arm, slot="fluff", fam="shell")
        paint(arm, slot="trim", fam="wool", where=s > 0.440)
        arms = G.both(arm)

    parts = [body, arms]

    if lod < 2:
        # Striped varsity bomber collar
        n = Q(14, 9)
        ring = [(np.sin(a) * 0.104, 1.334 - 0.020 * np.cos(a), -0.012 + np.cos(a) * 0.096) for a in np.linspace(0, 2 * np.pi, n, endpoint=False)]
        collar = tube(ring, 0.030, Q(6, 4), closed=True)
        cy = np.interp(np.arctan2(collar["v"][:, 0], collar["v"][:, 2] + 0.012), [-np.pi, 0, np.pi], [1.354, 1.314, 1.354])
        collar["v"][:, 1] = cy + (collar["v"][:, 1] - cy) * 1.38
        G.recalc_normals(collar)
        mid_col = (np.abs(collar["v"][:, 1] - cy) < 0.013).astype(float)
        paint(collar, slot="main", slot2="trim", mix=mid_col, fam="wool")
        weights(collar, chest=0.76, neck=0.24)
        parts.append(collar)

        # Front button placket strip
        py = [0.762, 0.875, 0.990, 1.110, 1.225, 1.300] if lod == 0 else [0.762, 0.990, 1.190, 1.298]
        plk, _ = strip([(0.0, yy) for yy in py], 0.021, 0.007, lift=0.001, seg=4)
        paint(plk, slot="trim", fam="wool")
        G.trunk_weights(plk, hem_follows_thighs=0.45)
        parts.append(plk)

        # Two slanted varsity contrast pocket welts
        for sx in (1, -1):
            pts = [(sx * 0.095, 0.892), (sx * 0.132, 0.850), (sx * 0.162, 0.808)]
            if lod == 1:
                pts = [pts[0], pts[2]]
            w, cen = strip(pts, 0.015, 0.008, lift=0.001)
            paint(w, slot="fluff", fam="wool")
            w["ao"] = w["ao"] * np.where(w["v"][:, 1] < cen[:, 1] - 0.002, 0.56, 1.0)
            G.trunk_weights(w, hem_follows_thighs=0.48)
            parts.append(w)

        # Raised varsity crest patch on left chest
        pc, pn = front(0.095, 1.135, 0.008)
        patch = ball(tuple(pc), (0.044, 0.048, 0.014), Q(8, 6), Q(4, 3))
        paint(patch, slot="fluff", fam="wool")
        G.trunk_weights(patch)
        parts.append(patch)

    if lod == 0:
        # Four metallic snap buttons down the varsity placket
        for sy in (0.835, 0.965, 1.095, 1.220):
            sc, _ = front(0.0, sy, 0.011)
            snap = ball(tuple(sc), (0.011, 0.011, 0.006), 6, 3)
            paint(snap, slot="metal", fam="metal")
            G.trunk_weights(snap, hem_follows_thighs=0.35)
            parts.append(snap)

        # Inner bold emblem letter/diamond inlay on the chest patch
        ic, _ = front(0.095, 1.135, 0.017)
        inlay = ball(tuple(ic), (0.025, 0.028, 0.008), 6, 3)
        paint(inlay, slot="trim", fam="wool")
        G.trunk_weights(inlay)
        parts.append(inlay)

    p = join(parts)
    keep = p["ao"].copy()
    bake_ao(p, dist=0.16, rays=Q(40, 28, 14), strength=0.42)
    smooth_ao(p, 1)
    p["ao"] = p["ao"] * keep / np.maximum(keep.max(), 1e-9)
    if lod < 2:
        G.line_ao(p, p["v"][:, 1], 0.760, 0.006, 0.36)
    return p


def sockets():
    return {}
