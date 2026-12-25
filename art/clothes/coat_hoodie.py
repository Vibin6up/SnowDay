"""Cozy pullover winter hoodie: soft slouchy fleece pullover torso with NO front zipper,
chunky ribbed waistband & wrist cuffs, sculpted front kangaroo pouch pocket with beveled side
hand openings, generous folded pullover hood draped behind the shoulders with crossed front
hood neckline, and playful knotted hood drawstrings emerging from metallic eyelet grommets.
Rigged to the kid skeleton (art/kid/_rig.py) across all three grade bands.
Slots: main (soft pullover fleece & hood), trim (ribbed waistband, cuffs & pocket trim),
fluff (drawstrings & cozy hood lining), metal (drawstring eyelets & aglet tips)."""
import numpy as np
from clay import *
import _rig as G

ASSET = dict(
    id="coat_hoodie", cls="coat", version=1, title="Cozy winter hoodie", slot="torso",
    covers=["spine", "chest", "neck", "shoulderL", "shoulderR", "armL", "armR", "foreL", "foreR"],
)

PW = 2.35
# Relaxed cozy pullover silhouette: snug ribbed hem, soft blousy belly, gentle rounded shoulders
FULL = [
    (0.690, 0.194, 0.152, 0.004),
    (0.718, 0.204, 0.160, 0.005),
    (0.752, 0.206, 0.162, 0.005),   # top of ribbed waistband
    (0.788, 0.222, 0.175, 0.007),   # cozy hoodie blouse overhang
    (0.880, 0.224, 0.176, 0.008),
    (0.985, 0.220, 0.172, 0.007),
    (1.095, 0.214, 0.162, 0.003),
    (1.195, 0.200, 0.144, -0.002),
    (1.265, 0.174, 0.120, -0.006),
    (1.310, 0.126, 0.098, -0.008),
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


def make_kangaroo_pocket(lod):
    """Chunky sculpted front kangaroo pouch pocket with beveled trapezoidal silhouette & hand entries."""
    if lod == 2:
        return []
    # Vertical stack of curved horizontal bars hugging the lower front belly (y=0.768..0.952)
    # Narrower at top, wider at bottom, pinched cleanly at the edges!
    ny = 4 if lod == 0 else 3
    nx = 8 if lod == 0 else 5
    ys = np.linspace(0.768, 0.946, ny)
    widths = np.linspace(0.156, 0.106, ny)

    def eval_pouch(u, v, depth):
        # u in [0,1] left-right across pouch, v in [0,1] bottom-top
        s = u * 2.0 - 1.0
        yv = lerp(0.768, 0.946, v)
        w = lerp(0.156, 0.106, v ** 1.15)
        x = s * w
        # Soft pillowy thickness that tucks inward neatly at top/bottom/sides
        edge_u = 1.0 - np.abs(s) ** 4
        edge_v = np.sin(np.clip(v, 0.0, 1.0) * np.pi) ** 0.45
        lift = 0.002 + depth * (0.28 + 0.72 * edge_u * edge_v)
        pts = np.empty((len(u), 3))
        for i in range(len(u)):
            c, _ = front(float(x[i]), float(yv[i]), float(lift[i]))
            pts[i] = c
        return pts

    pouch = surf(nx, ny - 1, lambda u, v: eval_pouch(u, v, 0.020), wrap_u=False)
    pouch = G.recalc_normals(pouch)
    if pouch["n"][:, 2].mean() < 0:
        pouch["t"] = pouch["t"][:, ::-1]
        pouch = G.recalc_normals(pouch)
    paint(pouch, slot="main", fam="wool")
    # Deep cozy pocket-opening shadow along the diagonal upper-side hand entries
    vv = pouch["v"]
    side_shade = sstep(0.085, 0.145, np.abs(vv[:, 0])) * sstep(0.80, 0.92, vv[:, 1])
    pouch["ao"] = pouch["ao"] * (1.0 - 0.36 * side_shade)
    G.trunk_weights(pouch, hem_follows_thighs=0.52)

    parts = [pouch]
    if lod == 0:
        # Raised stitched trim welts along the left & right diagonal pocket hand-openings!
        for sx in (1.0, -1.0):
            pts = [front(sx * 0.106, 0.942, 0.015)[0], front(sx * 0.132, 0.875, 0.018)[0], front(sx * 0.154, 0.805, 0.012)[0]]
            welt = tube([tuple(pt) for pt in pts], [0.0085, 0.0095, 0.0085], 4)
            paint(welt, slot="trim", fam="wool")
            G.trunk_weights(welt, hem_follows_thighs=0.50)
            parts.append(welt)
    return parts


def make_folded_hood(lod):
    """Generous folded pullover hood draped over the upper back & crossed snugly across the collarbone."""
    parts = []
    # Crossed hoodie neck collar wrapping warmly around the throat
    n = Q(14, 9, 6)
    ring = [
        (np.sin(a) * 0.118, 1.332 - 0.036 * np.cos(a), -0.018 + np.cos(a) * 0.106)
        for a in np.linspace(0.0, 2.0 * np.pi, n, endpoint=False)
    ]
    rads = [0.040 + 0.014 * (1.0 - np.cos(a)) * 0.5 for a in np.linspace(0.0, 2.0 * np.pi, n, endpoint=False)]
    collar = tube(ring, rads, Q(6, 4, 4), closed=True)
    paint(collar, slot="main", fam="wool")
    weights(collar, chest=0.76, neck=0.24)
    parts.append(collar)

    # Plump folded back hood cushion resting on the upper back/shoulders (unmistakable hoodie silhouette!)
    if lod < 2:
        hood_main = ball((0.0, 1.262, -0.138), (0.148, 0.088, 0.078), Q(10, 6), Q(6, 4))
        # Gently flatten front face of hood against back and drape lower back lip downward
        v = hood_main["v"]
        back_t = sstep(-0.14, -0.21, v[:, 2])
        v[:, 1] -= back_t * 0.038
        if lod == 0:
            wobble(hood_main, 0.005, 0.075, 311)
        G.recalc_normals(hood_main)
        paint(hood_main, slot="main", fam="wool")
        weights(hood_main, chest=0.88, neck=0.12)
        parts.append(hood_main)

        # Cozy folded outer hood rim cuff (contrast fluff lining peek!)
        if lod == 0:
            rim_pts = [
                (-0.126, 1.295, -0.105),
                (-0.105, 1.230, -0.168),
                ( 0.000, 1.202, -0.200),
                ( 0.105, 1.230, -0.168),
                ( 0.126, 1.295, -0.105),
            ]
            hrim = tube(rim_pts, [0.020, 0.025, 0.027, 0.025, 0.020], 5)
            paint(hrim, slot="trim", fam="wool")
            weights(hrim, chest=0.90, neck=0.10)
            parts.append(hrim)

        # Twin playful hoodie drawstrings hanging down the upper chest
        for sx in (1.0, -1.0):
            top_c, _ = front(sx * 0.036, 1.268, 0.012)
            mid_c, _ = front(sx * 0.044, 1.180, 0.011)
            bot_c, _ = front(sx * 0.040, 1.095, 0.011)
            cord = tube([tuple(top_c), tuple(mid_c), tuple(bot_c)], [0.0075, 0.0070, 0.0075], Q(5, 4))
            paint(cord, slot="fluff", fam="wool")
            G.trunk_weights(cord, hem_follows_thighs=0.10)
            parts.append(cord)
            if lod == 0:
                eye = ball(tuple(top_c + A(0.0, 0.004, 0.002)), (0.010, 0.010, 0.006), 6, 3)
                paint(eye, slot="metal", fam="metal")
                G.trunk_weights(eye, hem_follows_thighs=0.10)
                aglet = ball(tuple(bot_c + A(0.0, -0.008, 0.0)), (0.009, 0.014, 0.009), 5, 3)
                paint(aglet, slot="metal", fam="metal")
                G.trunk_weights(aglet, hem_follows_thighs=0.10)
                parts += [eye, aglet]
    else:
        hood_lo = ball((0.0, 1.262, -0.138), (0.145, 0.082, 0.072), 6, 3)
        paint(hood_lo, slot="main", fam="wool")
        weights(hood_lo, chest=0.88, neck=0.12)
        parts.append(hood_lo)

    return parts


def build(lod):
    seg = Q(16, 10, 6)
    if lod == 0:
        rows = [(0.686, 0.122, 0.100, 0.004)] + FULL
    elif lod == 1:
        rows = [(0.686, 0.122, 0.100, 0.004)] + [FULL[i] for i in (0, 2, 3, 5, 6, 8, 10)]
    else:
        rows = [FULL[i] for i in (0, 3, 6, 8, 10)]

    body = G.trunk(rows, seg, pw=PW)
    v = body["v"]
    hem = v[:, 1] < 0.758
    paint(body, slot="main", fam="wool")
    paint(body, slot="trim", fam="wool", where=hem)
    if lod == 0:
        col = np.arange(len(v)) % seg
        rib = hem & (v[:, 1] > 0.690) & (v[:, 1] < 0.754) & (col % 2 == 0) & (np.arange(len(v)) < len(rows) * seg)
        v[:, [0, 2]] = np.where(rib[:, None], v[:, [0, 2]] * 1.026, v[:, [0, 2]])
        G.recalc_normals(body)
    G.trunk_weights(body, hem_follows_thighs=0.46)

    # Relaxed fleece sleeves + ribbed knit cuffs
    if lod < 2:
        arm, _ = G.sleeve(lod, 1.00, cuff=False, quilt=0.0, seg=Q(10, 7, 4))
        paint(arm, slot="main", fam="wool")
        cuff = G.rib_cuff(lod, s0=0.432, s1=0.488, rad=0.076, ribs=Q(10, 6, 4))
        paint(cuff, slot="trim", fam="wool")
        arms = G.both(join(arm, cuff))
    else:
        arm, s = G.sleeve(lod, 1.00, seg=4)
        paint(arm, slot="main", fam="wool")
        paint(arm, slot="trim", fam="wool", where=s > 0.435)
        arms = G.both(arm)

    parts = [body, arms] + make_kangaroo_pocket(lod) + make_folded_hood(lod)

    p = join(parts)
    keep = p["ao"].copy()
    bake_ao(p, dist=0.16, rays=Q(36, 24, 12), strength=0.44)
    smooth_ao(p, 1)
    p["ao"] = p["ao"] * keep / np.maximum(keep.max(), 1e-9)
    if lod < 2:
        G.line_ao(p, p["v"][:, 1], 0.756, 0.008, 0.34)
    return p


def sockets():
    return {"hood": (0.0, 1.33, -0.12)}
