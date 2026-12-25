"""Regal midnight-blue velvet starlight cloak: fitted royal velvet tunic & tailored sleeves with
braided golden wrist cuffs, dramatic flared royal-velvet high standing collar edged in gold trim,
sweeping pleated midnight-blue velvet cloak edged with a broad golden hem & lapel border, golden
star studs sparkling across the back cloak skirt, and an unmistakable sculpted 5-point golden star
clasp with double-draped golden chain across the front chest.
Rigged to the kid skeleton (art/kid/_rig.py) across all three grade bands.
Slots: main (midnight-blue velvet cloak & tunic), trim (golden braided borders, collar edge & hem),
metal (5-point golden star clasp, draped chain & celestial star studs)."""
import numpy as np
from clay import *
import _rig as G

ASSET = dict(
    id="coat_star_cloak", cls="coat", version=1, title="Starlight velvet cloak", slot="torso",
    covers=["spine", "chest", "neck", "shoulderL", "shoulderR", "armL", "armR", "foreL", "foreR"],
)

PW = 2.4
TUNIC = [
    (0.700, 0.190, 0.150, 0.004),
    (0.750, 0.200, 0.158, 0.005),
    (0.865, 0.206, 0.162, 0.006),
    (1.000, 0.204, 0.158, 0.005),
    (1.135, 0.198, 0.146, 0.001),
    (1.230, 0.184, 0.130, -0.004),
    (1.290, 0.144, 0.106, -0.007),
    (1.334, 0.085, 0.082, -0.008),
]


def make_star_mantle(lod):
    """Regal midnight-blue velvet cloak with broad structured shoulders, sweeping deep pleats,
    and gleaming golden trim bordering both front lapels AND the bottom hem."""
    nu = Q(16, 10, 6)
    rows = [
        (1.318, 0.132, 0.120, -0.012, 2.42, 0.000),
        (1.278, 0.238, 0.172, -0.022, 2.28, 0.005),   # regal broad velvet shoulders
        (1.168, 0.264, 0.214, -0.052, 1.96, 0.015),
        (1.005, 0.292, 0.260, -0.088, 1.76, 0.024),
        (0.830, 0.326, 0.306, -0.122, 1.66, 0.030),
        (0.665, 0.356, 0.348, -0.152, 1.58, 0.034),
        (0.558, 0.376, 0.374, -0.172, 1.52, 0.036),   # grand sweeping royal cloak hem
    ]
    if lod == 1:
        rows = [rows[0], rows[1], rows[2], rows[4], rows[6]]
    elif lod == 2:
        rows = [rows[0], rows[1], rows[3], rows[6]]

    thick = 0.015

    def eval_layer(u_arr, v_arr, inward=0.0):
        j = np.clip(np.round(v_arr * (len(rows) - 1)).astype(int), 0, len(rows) - 1)
        ys = np.array([r[0] for r in rows])[j]
        rx = np.array([r[1] for r in rows])[j]
        rz = np.array([r[2] for r in rows])[j]
        zc = np.array([r[3] for r in rows])[j]
        ang_max = np.array([r[4] for r in rows])[j]
        pamp = np.array([r[5] for r in rows])[j]
        s = u_arr * 2.0 - 1.0
        th = s * ang_max
        pleat = np.cos(s * np.pi * 3.0) * pamp
        edge_t = 1.0 - (np.abs(s) ** 6)
        rad_x = rx + pleat - inward * edge_t
        rad_z = rz + pleat - inward * edge_t
        x = np.sin(th) * rad_x
        z = zc - np.cos(th) * rad_z
        y = ys + (np.abs(s) ** 2.0) * (1.0 - np.clip((ys - 0.56) / 0.74, 0.0, 1.0)) * 0.065
        return np.stack([x, y, z], 1)

    outer = surf(nu, len(rows) - 1, lambda u, v: eval_layer(u, v, 0.0), wrap_u=False)
    outer = fix_winding(G.recalc_normals(outer))
    if np.sum(outer["n"] * (outer["v"] - A(0.0, 0.95, 0.08)), axis=1).mean() < 0:
        outer["t"] = outer["t"][:, ::-1]
        outer = G.recalc_normals(outer)

    # Golden royal border along bottom hem AND front lapel edges!
    cols = nu + 1
    col_i = np.arange(len(outer["v"])) % cols
    is_lapel = (col_i == 0) | (col_i == nu)
    is_hem = outer["v"][:, 1] < 0.675
    paint(outer, slot="main", fam="wool")
    paint(outer, slot="trim", fam="wool", where=(is_hem | is_lapel))

    parts = [outer]
    if lod < 2:
        inner = surf(nu, len(rows) - 1, lambda u, v: eval_layer(u, v, thick), wrap_u=False)
        inner = G.recalc_normals(inner)
        if np.sum(inner["n"] * (inner["v"] - A(0.0, 0.95, 0.08)), axis=1).mean() > 0:
            inner["t"] = inner["t"][:, ::-1]
            inner = G.recalc_normals(inner)
        paint(inner, slot="trim", fam="wool")
        inner["ao"] = np.full(len(inner["v"]), 0.74)
        parts.append(inner)

    cape = join(parts)
    v = cape["v"]
    y = v[:, 1]
    w_chest = sstep(0.92, 1.24, y)
    w_hips = (1.0 - sstep(0.60, 0.96, y)) * 0.55
    w_spine = np.clip(1.0 - w_chest - w_hips, 0.0, 1.0)
    t_share = (1.0 - sstep(0.56, 0.84, y)) * 0.22
    wL = t_share * sstep(-0.04, 0.14, v[:, 0])
    wR = t_share * sstep(-0.04, 0.14, -v[:, 0])
    rem = np.clip(1.0 - wL - wR, 0.0, 1.0)
    weights(cape, chest=w_chest * rem, spine=w_spine * rem, hips=w_hips * rem, thighL=wL, thighR=wR)
    return cape


def make_regal_collar(lod):
    """High flared royal velvet standing collar (open at the front throat) edged in golden trim."""
    nu = Q(14, 9, 6)
    # Open horseshoe standing collar sweeping behind the neck and flaring outward like a royal cape collar!
    rows = [
        (1.310, 0.118, 0.106, -0.014, 2.25),
        (1.356, 0.138, 0.124, -0.018, 2.20),
        (1.402, 0.168, 0.150, -0.026, 2.12),
    ] if lod < 2 else [
        (1.312, 0.120, 0.108, -0.014, 2.24),
        (1.398, 0.164, 0.146, -0.024, 2.12),
    ]

    def eval_col(u, v, inset=0.0):
        j = np.clip(np.round(v * (len(rows) - 1)).astype(int), 0, len(rows) - 1)
        ys = np.array([r[0] for r in rows])[j]
        rx = np.array([r[1] for r in rows])[j] - inset
        rz = np.array([r[2] for r in rows])[j] - inset
        zc = np.array([r[3] for r in rows])[j]
        am = np.array([r[4] for r in rows])[j]
        th = (u * 2.0 - 1.0) * am
        return np.stack([np.sin(th) * rx, ys, zc - np.cos(th) * rz], 1)

    outer = surf(nu, len(rows) - 1, lambda u, v: eval_col(u, v, 0.0), wrap_u=False)
    outer = G.recalc_normals(outer)
    if np.sum(outer["n"] * (outer["v"] - A(0.0, 1.35, 0.0)), axis=1).mean() < 0:
        outer["t"] = outer["t"][:, ::-1]
        outer = G.recalc_normals(outer)
    paint(outer, slot="main", fam="wool")
    paint(outer, slot="trim", fam="wool", where=outer["v"][:, 1] > 1.385)

    parts = [outer]
    if lod < 2:
        inner = surf(nu, len(rows) - 1, lambda u, v: eval_col(u, v, 0.014), wrap_u=False)
        inner = G.recalc_normals(inner)
        if np.sum(inner["n"] * (inner["v"] - A(0.0, 1.35, 0.0)), axis=1).mean() > 0:
            inner["t"] = inner["t"][:, ::-1]
            inner = G.recalc_normals(inner)
        paint(inner, slot="trim", fam="wool")
        parts.append(inner)

    col = join(parts)
    weights(col, chest=0.80, neck=0.20)
    return col


def make_five_point_star(center, r_out, r_in, thick, face_dir=(0.0, 0.0, 1.0)):
    """Crisp sculpted 3D 5-point golden star emblem (front & back domed star fan, 40 tris!)."""
    c = A(*center)
    f = A(*face_dir)
    f /= np.linalg.norm(f)
    up = A(0.0, 1.0, 0.0)
    side = np.cross(up, f)
    if np.linalg.norm(side) < 1e-5:
        side = A(1.0, 0.0, 0.0)
    side /= np.linalg.norm(side)
    up = np.cross(f, side)

    ring = []
    for k in range(10):
        ang = np.pi * 0.5 + k * np.pi / 5.0
        r = r_out if k % 2 == 0 else r_in
        ring.append(c + side * (np.cos(ang) * r) + up * (np.sin(ang) * r))
    V = [c + f * thick, c - f * (thick * 0.55)] + ring
    N = [f, -f] + [((p - c) / max(np.linalg.norm(p - c), 1e-6)) * 0.5 + f * 0.5 for p in ring]
    F = []
    for k in range(10):
        kn = (k + 1) % 10
        F.append((0, 2 + k, 2 + kn))
        F.append((1, 2 + kn, 2 + k))
    p = G.recalc_normals(fix_winding(part(V, N, F)))
    paint(p, slot="metal", fam="metal")
    return p


def make_star_clasp(lod):
    """Unmistakable sculpted 5-point golden star clasp at the collarbone + draped golden chain + back stars."""
    if lod == 2:
        return []
    parts = []
    # Central gleaming 5-point golden star clasp!
    star = make_five_point_star((0.0, 1.246, 0.148), 0.044, 0.019, 0.015)
    parts.append(star)

    # Twin golden lapel brooches + double-draped chain linking left & right cloak lapels
    for sx in (1.0, -1.0):
        brooch = ball((sx * 0.092, 1.274, 0.118), (0.019, 0.019, 0.012), Q(6, 4), 3)
        paint(brooch, slot="metal", fam="metal")
        parts.append(brooch)
    chain = tube(
        [(-0.090, 1.272, 0.120), (-0.045, 1.250, 0.140), (0.0, 1.244, 0.146), (0.045, 1.250, 0.140), (0.090, 1.272, 0.120)],
        0.008, Q(5, 4),
    )
    paint(chain, slot="metal", fam="metal")
    parts.append(chain)

    clasp = join(parts)
    weights(clasp, chest=0.92, neck=0.08)
    out = [clasp]

    if lod == 0:
        # Three shimmering golden star emblems pinned along the sweeping back cloak hem!
        back_stars = []
        for sx, y_s, z_s, fd in (
            ( 0.000, 0.720, -0.498, (0.0, -0.15, -1.0)),
            ( 0.175, 0.745, -0.452, (0.38, -0.15, -0.92)),
            (-0.175, 0.745, -0.452, (-0.38, -0.15, -0.92)),
        ):
            st = make_five_point_star((sx, y_s, z_s), 0.036, 0.016, 0.010, face_dir=fd)
            back_stars.append(st)
        bs = join(back_stars)
        weights(bs, spine=0.45, hips=0.55)
        out.append(bs)
    return out


def build(lod):
    t_seg = Q(14, 9, 6)
    if lod == 0:
        t_rows = [(0.696, 0.120, 0.098, 0.004)] + TUNIC
    elif lod == 1:
        t_rows = [(0.696, 0.120, 0.098, 0.004)] + [TUNIC[i] for i in (0, 2, 4, 5, 7)]
    else:
        t_rows = [TUNIC[i] for i in (0, 3, 5, 7)]
    tunic = G.trunk(t_rows, t_seg, pw=PW)
    paint(tunic, slot="main", fam="wool")
    paint(tunic, slot="trim", fam="wool", where=tunic["v"][:, 1] < 0.748)
    G.trunk_weights(tunic, hem_follows_thighs=0.45)

    # Midnight-blue sleeves with golden braided wrist cuffs
    if lod < 2:
        arm, _ = G.sleeve(lod, 0.92, cuff=False, quilt=0.0, seg=Q(8, 6, 4))
        paint(arm, slot="main", fam="wool")
        cuff = G.rib_cuff(lod, rad=0.072, ribs=Q(8, 6, 4))
        paint(cuff, slot="trim", fam="wool")
        arms = G.both(join(arm, cuff))
    else:
        arm, s = G.sleeve(lod, 0.92, seg=4)
        paint(arm, slot="main", fam="wool")
        paint(arm, slot="trim", fam="wool", where=s > 0.440)
        arms = G.both(arm)

    cape = make_star_mantle(lod)
    collar = make_regal_collar(lod)
    parts = [tunic, arms, cape, collar] + make_star_clasp(lod)

    p = join(parts)
    keep = p["ao"].copy()
    bake_ao(p, dist=0.16, rays=Q(36, 24, 12), strength=0.42)
    smooth_ao(p, 1)
    p["ao"] = p["ao"] * keep / np.maximum(keep.max(), 1e-9)
    return p


def sockets():
    return {}
