"""The default winter coat: a short puffer jacket with every form modelled, none painted as noise.
Three quilted bands and a yoke with a pressed seam between each (a narrow groove with a full shoulder on both sides),
a flat zip placket with a pull, two slanted pocket welts, a ribbed knitted hem, ribbed cuffs and a stand-up collar.
Rigged to the kid skeleton; the sleeves are ball-jointed into the body (art/kid/_rig.py).
Slots: main (the padded shell), trim (hem, cuffs, collar, placket). A-23 builds the full coat set on the same bones."""
import numpy as np
from clay import *
import _rig as G

ASSET = dict(id="coat_puffer", cls="coat", version=2, title="Puffer jacket", slot="torso",
             covers=["spine", "chest", "neck", "shoulderL", "shoulderR", "armL", "armR", "foreL", "foreR"])

PW = 2.6
SEAMS = (0.752, 0.918, 1.080)
# (y, half width, half depth, z centre) of the FULL coat, without the seams: hem, three bands, yoke, neck
FULL = [(0.703, 0.196, 0.156, 0.004), (0.722, 0.207, 0.164, 0.004), (0.746, 0.209, 0.166, 0.005),
        (0.815, 0.223, 0.176, 0.008), (0.868, 0.219, 0.173, 0.008), (0.985, 0.213, 0.166, 0.007), (1.035, 0.209, 0.161, 0.005),
        (1.150, 0.198, 0.144, -0.001), (1.210, 0.184, 0.130, -0.004), (1.262, 0.162, 0.113, -0.006), (1.305, 0.120, 0.096, -0.008), (1.336, 0.084, 0.082, -0.008)]


def full(y):
    """Half width, half depth, z centre of the full coat at height y."""
    return [float(np.interp(y, [r[0] for r in FULL], [r[k] for r in FULL])) for k in (1, 2, 3)]


def front(x, y, lift=0.0):
    """The point on the coat's front at (x, y), `lift` off the surface, and the outward direction there."""
    def z(x_, y_):
        hw, hd, zc = full(y_)
        return zc + (1 - min(abs(x_) / hw, 0.999) ** PW) ** (1 / PW) * hd
    e = 0.004
    n = A(-(z(x + e, y) - z(x - e, y)) / (2 * e), -(z(x, y + e) - z(x, y - e)) / (2 * e), 1.0)
    n /= np.linalg.norm(n)
    return A(x, y, z(x, y)) + n * lift, n


def strip(pts, half_w, thick, lift=0.0, seg=4):
    """A flat-topped bar lying on the coat's front through the (x, y) points: placket, pocket welt."""
    rings = []
    for i, (x, y) in enumerate(pts):
        a, b = pts[max(i - 1, 0)], pts[min(i + 1, len(pts) - 1)]
        c, n = front(x, y, lift)
        along = front(b[0], b[1])[0] - front(a[0], a[1])[0]
        side = np.cross(along, n)
        side /= np.linalg.norm(side)
        rings.append((c, n, side, thick, half_w, 5.0))
    p, ri, ca = G.loft(rings, seg, phase=0.5 if seg == 4 else 0.0)
    k = np.where(np.arange(len(ri)) < len(rings) * seg, np.arange(len(ri)) % seg, -1)
    return p, k, np.array([r[0] for r in rings])[ri]


def build(lod):
    seg = Q(16, 11, 7)
    ys = [0.703, 0.722]                                            # the hem band
    for a, b in zip((0.752,) + SEAMS[1:], SEAMS[1:] + (None,)):    # each quilted band: seam, shoulder, belly, belly, shoulder
        if b is None:
            ys += [a, a + 0.010, 1.150, 1.210, 1.262, 1.305, 1.336]
        else:
            ys += [a, a + 0.010, a + (b - a) * 0.38, a + (b - a) * 0.70, b - 0.010]
    rows = []
    for y in ys:
        hw, hd, zc = full(y)
        k = 0.900 if y == SEAMS[1] else (0.915 if y in SEAMS else (1.004 if min(abs(y - s) for s in SEAMS) < 0.011 else 1.0))       # the pressed seam, and the puff that stands up beside it
        rows.append((y, hw * k, hd * k, zc))
    rows = [(0.700, 0.120, 0.100, 0.004)] + rows
    if lod == 1:
        rows = [r for i, r in enumerate(rows) if i not in (2, 6, 11, 16, 18)]
    if lod == 2:
        rows = [rows[i] for i in (1, 5, 10, 15, 19)]
    body = G.trunk(rows, seg, pw=PW)
    v = body["v"]
    hem = v[:, 1] < 0.7525
    paint(body, slot="main", fam="shell")
    paint(body, slot="trim", fam="wool", where=hem)
    if lod == 0:                                                   # the hem is knitted: every other column stands proud
        col = np.arange(len(v)) % seg
        rib = hem & (v[:, 1] > 0.701) & (v[:, 1] < 0.75) & (col % 2 == 0) & (np.arange(len(v)) < len(rows) * seg)
        v[:, [0, 2]] = np.where(rib[:, None], v[:, [0, 2]] * 1.022, v[:, [0, 2]])
        G.recalc_normals(body)
    G.trunk_weights(body, hem_follows_thighs=0.5)
    if lod < 2:
        arm, s = G.sleeve(lod, 1.0, cuff=False, quilt=1.0)
        paint(arm, slot="main", fam="shell")
        cuff = paint(G.rib_cuff(lod), slot="trim", fam="wool")
        arms = G.both(join(arm, cuff))
    else:
        arm, s = G.sleeve(lod, 1.0)
        paint(arm, slot="main", fam="shell")
        paint(arm, slot="trim", fam="wool", where=s > 0.449)
        arms = G.both(arm)
    parts = [body, arms]
    if lod < 2:
        # a stand-up collar: a band that is taller than it is thick, open at the front where the zip ends
        n = Q(12, 9)
        ring = [(np.sin(a) * 0.100, 1.340 - 0.022 * np.cos(a), -0.012 + np.cos(a) * 0.094) for a in np.linspace(0, 2 * np.pi, n, endpoint=False)]
        collar = tube(ring, 0.032, Q(5, 4), closed=True)
        cy = np.interp(np.arctan2(collar["v"][:, 0], collar["v"][:, 2] + 0.012), [-np.pi, 0, np.pi], [1.362, 1.318, 1.362])
        collar["v"][:, 1] = cy + (collar["v"][:, 1] - cy) * 1.55
        G.recalc_normals(collar)
        paint(collar, slot="trim", fam="wool")
        weights(collar, chest=0.75, neck=0.25)
        # the zip: a flat placket from hem to collar, a dark tooth line down its middle, a pull at the top
        py = [0.760, 0.835, 0.918, 1.000, 1.080, 1.170, 1.240, 1.296]
        if lod == 1:
            py = [0.760, 0.918, 1.080, 1.200, 1.296]
        plk, k, _ = strip([(0.0, y) for y in py], 0.020, 0.0080, lift=0.001, seg=6)
        paint(plk, slot="trim", fam="wool")
        plk["ao"] = plk["ao"] * np.where(k == 0, 0.50, 1.0)        # corner 0 runs down the middle of the top face: the teeth
        G.trunk_weights(plk, hem_follows_thighs=0.5)
        parts += [collar, plk]
        if lod == 0:
            c, nrm = front(0.0, 1.215, 0.013)
            pull, _, _ = G.loft([(c + A(0, d, 0), nrm, A(1.0, 0, 0), 0.006, r, 5.0) for d, r in ((0.004, 0.008), (-0.012, 0.012), (-0.040, 0.011))], 4, phase=0.5)
            paint(pull, "iron", fam="metal")
            G.trunk_weights(pull)
            parts.append(pull)
        # two slanted pocket welts on the middle band: a raised bar with its own shadow under it
        for sx in (1, -1):
            pts = [(sx * 0.092, 0.884), (sx * 0.128, 0.846), (sx * 0.160, 0.806)]
            if lod == 1:
                pts = [pts[0], pts[2]]
            w, k, cen = strip(pts, 0.014, 0.0075, lift=0.0005)
            paint(w, slot="main", fam="shell")
            w["ao"] = w["ao"] * np.where(w["v"][:, 1] < cen[:, 1] - 0.002, 0.52, 1.0)      # the welt's lower edge is in its own shadow
            G.trunk_weights(w, hem_follows_thighs=0.5)
            parts.append(w)
    p = join(parts)
    keep = p["ao"].copy()
    bake_ao(p, dist=0.16, rays=Q(48, 32, 16), strength=0.42)
    smooth_ao(p, 1)
    p["ao"] = p["ao"] * keep / np.maximum(keep.max(), 1e-9)
    if lod < 2:                                                    # the seams: a crisp line, full strength, right in the groove
        vv = p["v"]
        seam = sum(np.exp(-((vv[:, 1] - sy) / 0.0045) ** 2) for sy in SEAMS) * (np.abs(vv[:, 0]) < 0.235) * (np.abs(vv[:, 0]) > 0.021)
        p["ao"] = p["ao"] * (1 - 0.50 * np.clip(seam, 0, 1))
    return p


def sockets():
    return {"hood": (0.0, 1.33, -0.10)}
