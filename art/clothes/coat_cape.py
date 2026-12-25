"""Flowing aurora / starlight winter cape: cozy fitted under-tunic & sleeves draped beneath a grand
pleated winter mantle that sweeps gracefully over the shoulders and down the back, topped with a plush
standing fur collar and a sculpted golden star collar clasp.
Rigged to the kid skeleton (art/kid/_rig.py) so it stretches cleanly across all three grade bands.
Slots: main (flowing cape & inner tunic), trim (cape border hem & tunic cuffs), fluff (plush fur collar),
metal (golden star clasp & chain)."""
import numpy as np
from clay import *
import _rig as G

ASSET = dict(
    id="coat_cape", cls="coat", version=1, title="Winter aurora cape", slot="torso",
    covers=["spine", "chest", "neck", "shoulderL", "shoulderR", "armL", "armR", "foreL", "foreR"],
)

PW = 2.4
# Fitted winter under-tunic beneath the flowing mantle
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


def make_cape_mantle(lod):
    """Grand pleated winter cape sweeping over the shoulders and billowing gracefully down the back,
    parting cleanly across the front chest so arms swing freely without clipping."""
    # u in [0, 1] sweeps from right front lapel -> around back (-Z) -> left front lapel
    nu = Q(16, 10, 6)
    # (y, base_rx, base_rz_back, z_shift, open_half_angle_rad, pleat_amp)
    rows = [
        (1.318, 0.128, 0.118, -0.012, 2.38, 0.000),   # snug mantle neckline
        (1.275, 0.228, 0.168, -0.022, 2.24, 0.006),   # broad draped shoulder yoke
        (1.165, 0.258, 0.208, -0.050, 1.92, 0.014),   # clears shoulder joints cleanly behind arms
        (1.010, 0.285, 0.252, -0.085, 1.72, 0.020),   # mid-back flowing drape
        (0.840, 0.318, 0.296, -0.118, 1.62, 0.026),   # sweeping flare
        (0.680, 0.348, 0.338, -0.148, 1.54, 0.030),   # upper hem band
        (0.578, 0.366, 0.362, -0.166, 1.48, 0.032),   # bottom flowing cape hem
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
        # Angle th = 0 is straight back (-Z); th = +/- ang_max are left/right front edges
        s = u_arr * 2.0 - 1.0
        th = s * ang_max
        # Graceful storybook vertical cape pleats (5 soft undulations across the back)
        pleat = np.cos(s * np.pi * 4.0) * pamp
        # Taper thickness cleanly at the edges so outer and inner sheets meet neatly
        edge_t = 1.0 - (np.abs(s) ** 6)
        rad_x = rx + pleat - inward * edge_t
        rad_z = rz + pleat - inward * edge_t
        x = np.sin(th) * rad_x
        z = zc - np.cos(th) * rad_z
        # Slight upward curve at the front corners of the hem for a regal silhouette
        y = ys + (np.abs(s) ** 2.2) * (1.0 - np.clip((ys - 0.58) / 0.72, 0.0, 1.0)) * 0.055
        return np.stack([x, y, z], 1)

    outer = surf(nu, len(rows) - 1, lambda u, v: eval_layer(u, v, 0.0), wrap_u=False)
    outer = fix_winding(G.recalc_normals(outer))
    # Verify outward normals point away from spine center (0, y, 0.05)
    test_dot = np.sum(outer["n"] * (outer["v"] - A(0.0, 0.95, 0.08)), axis=1).mean()
    if test_dot < 0:
        outer["t"] = outer["t"][:, ::-1]
        outer = G.recalc_normals(outer)

    paint(outer, slot="main", fam="wool")
    # Regal contrast starlight/aurora trim band along the sweeping bottom hem!
    hem_band = outer["v"][:, 1] < 0.690
    paint(outer, slot="trim", fam="wool", where=hem_band)

    parts = [outer]
    if lod < 2:
        # Volumetric inner cape lining with reversed winding so the cape looks lush from the front & underneath!
        inner = surf(nu, len(rows) - 1, lambda u, v: eval_layer(u, v, thick), wrap_u=False)
        inner = G.recalc_normals(inner)
        test_in = np.sum(inner["n"] * (inner["v"] - A(0.0, 0.95, 0.08)), axis=1).mean()
        if test_in > 0:
            inner["t"] = inner["t"][:, ::-1]
            inner = G.recalc_normals(inner)
        paint(inner, slot="trim", fam="wool")
        inner["ao"] = np.full(len(inner["v"]), 0.72)
        parts.append(inner)

    cape = join(parts)
    # Weight smoothly: shoulders rigidly follow chest, sweeping lower mantle gently follows spine & hips
    v = cape["v"]
    y = v[:, 1]
    w_chest = sstep(0.92, 1.24, y)
    w_hips = (1.0 - sstep(0.62, 0.96, y)) * 0.55
    w_spine = np.clip(1.0 - w_chest - w_hips, 0.0, 1.0)
    # Add gentle thigh follow on far outer hem edges so legs never clip when striding
    t_share = (1.0 - sstep(0.58, 0.84, y)) * 0.22
    wL = t_share * sstep(-0.04, 0.14, v[:, 0])
    wR = t_share * sstep(-0.04, 0.14, -v[:, 0])
    rem = np.clip(1.0 - wL - wR, 0.0, 1.0)
    weights(cape, chest=w_chest * rem, spine=w_spine * rem, hips=w_hips * rem, thighL=wL, thighR=wR)
    return cape


def make_fur_collar(lod):
    """Plush royal faux-fur mantle collar wrapping around the neck and framing the shoulders."""
    n = Q(14, 9, 6)
    ring = [
        (np.sin(a) * 0.132, 1.330 - 0.032 * np.cos(a), -0.016 + np.cos(a) * 0.122)
        for a in np.linspace(0.0, 2.0 * np.pi, n, endpoint=False)
    ]
    rads = [0.046 + 0.012 * (1.0 - np.cos(a)) * 0.5 for a in np.linspace(0.0, 2.0 * np.pi, n, endpoint=False)]
    col = tube(ring, rads, Q(6, 4, 4), closed=True)
    if lod == 0:
        wobble(col, 0.005, 0.055, 1401)
        G.recalc_normals(col)
    paint(col, slot="fluff", fam="wool")
    weights(col, chest=0.80, neck=0.20)
    return col


def make_star_clasp(lod):
    """Sculpted gleaming golden star/medallion collar clasp with twin shoulder rivets & braided chain."""
    parts = []
    if lod < 2:
        # Central golden starlight medallion at upper chest (y=1.248, z=0.140)
        med = ball((0.0, 1.248, 0.142), (0.032, 0.032, 0.014), Q(8, 6), Q(4, 3))
        paint(med, slot="metal", fam="metal")
        parts.append(med)
        # Twin clasp medallions fastening the cape lapels across the collarbones
        for sx in (1.0, -1.0):
            riv = ball((sx * 0.088, 1.274, 0.116), (0.020, 0.020, 0.012), Q(6, 5), 3)
            paint(riv, slot="metal", fam="metal")
            parts.append(riv)
        # Sweeping golden clasp chain linking both lapels through the central star medallion
        chain = tube(
            [(-0.086, 1.272, 0.118), (-0.044, 1.254, 0.136), (0.0, 1.248, 0.142), (0.044, 1.254, 0.136), (0.086, 1.272, 0.118)],
            [0.008, 0.007, 0.008, 0.007, 0.008],
            Q(5, 4),
        )
        paint(chain, slot="metal", fam="metal")
        parts.append(chain)
    if lod == 0:
        # Raised 4-point star cross gleam on the front of the clasp medallion
        for pts in ([(0.0, 1.224, 0.152), (0.0, 1.272, 0.152)], [(-0.024, 1.248, 0.152), (0.024, 1.248, 0.152)]):
            ray = tube(pts, [0.007, 0.007], 4)
            paint(ray, slot="metal", fam="metal")
            parts.append(ray)
    if not parts:
        return []
    clasp = join(parts)
    weights(clasp, chest=0.92, neck=0.08)
    return [clasp]


def build(lod):
    # 1. Fitted warm winter under-tunic
    t_seg = Q(14, 9, 6)
    if lod == 0:
        t_rows = [(0.696, 0.120, 0.098, 0.004)] + TUNIC
    elif lod == 1:
        t_rows = [(0.696, 0.120, 0.098, 0.004)] + [TUNIC[i] for i in (0, 2, 4, 5, 7)]
    else:
        t_rows = [TUNIC[i] for i in (0, 3, 5, 7)]
    tunic = G.trunk(t_rows, t_seg, pw=PW)
    paint(tunic, slot="main", fam="wool")
    paint(tunic, slot="trim", fam="wool", where=tunic["v"][:, 1] < 0.745)
    G.trunk_weights(tunic, hem_follows_thighs=0.45)

    # 2. Sleek winter sleeves with trim wrist cuffs
    if lod < 2:
        arm, _ = G.sleeve(lod, 0.92, cuff=False, quilt=0.0, seg=Q(8, 6, 4))
        paint(arm, slot="main", fam="wool")
        cuff = G.rib_cuff(lod, rad=0.070, ribs=Q(8, 6, 4))
        paint(cuff, slot="trim", fam="wool")
        arms = G.both(join(arm, cuff))
    else:
        arm, s = G.sleeve(lod, 0.92, seg=4)
        paint(arm, slot="main", fam="wool")
        paint(arm, slot="trim", fam="wool", where=s > 0.440)
        arms = G.both(arm)

    # 3. Grand flowing pleated cape mantle + fur collar + star clasp
    cape = make_cape_mantle(lod)
    collar = make_fur_collar(lod)
    parts = [tunic, arms, cape, collar] + make_star_clasp(lod)

    p = join(parts)
    keep = p["ao"].copy()
    bake_ao(p, dist=0.16, rays=Q(36, 24, 12), strength=0.42)
    smooth_ao(p, 1)
    p["ao"] = p["ao"] * keep / np.maximum(keep.max(), 1e-9)
    return p


def sockets():
    return {}
