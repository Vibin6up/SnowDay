"""Snow-mage wizard hat: fitted deep-indigo felt cap base, wide whimsically undulating storybook brim,
golden ribbon band, tall gracefully curving pointed wizard cone, and a gleaming sculpted 5-point
golden star emblem front-and-center.
Fit `cap`: covers the skull down to the hat line all round, clears brows above y=0.212 and ear cups (contract 9).
Slots: hat (snow-mage felt cone & brim), hat2 (golden ribbon band), metal (sculpted 5-point star emblems)."""
import numpy as np
from clay import *
import _rig as G
import kitspec as K

ASSET = dict(id="hat_wizard", cls="hat", version=1, title="Snow-mage wizard hat", slot="head_top", fit="cap", covers=["hair_top"])
C, R = A(*K.FIT_SKULL["centre"]), A(*K.FIT_SKULL["radii"])
AX = A(0.0, 1.0, -K.HAT_LINE_SLOPE)
AX /= np.linalg.norm(AX)
SIDE = A(1.0, 0.0, 0.0)
FWD = np.cross(SIDE, AX)
BASE_OFF = K.FIT["cap_outer_min"] + 0.008                          # 0.048: safely clear of cap_outer_min (0.040)
TIP_POS = A(-0.125, 0.855, -0.165)                                 # dramatic curved wizard spire tip, well inside top=1.05


def ray(d, off):
    t = 1.0 / np.linalg.norm(d / R, axis=1)
    return C + d * (t + off)[:, None]


def line_gap(p):
    return p[:, 1] - (K.HAT_LINE_Y0 + K.HAT_LINE_SLOPE * p[:, 2])


def make_star_5(outer_r=0.056, inner_r=0.025, thick=0.012):
    """Crisp faceted 5-point storybook star emblem centered at origin facing +Z (20 triangles!)."""
    V = [(0.0, 0.0, thick), (0.0, 0.0, -thick)]
    for k in range(10):
        ang = k * np.pi / 5.0
        r_ = outer_r if k % 2 == 0 else inner_r
        V.append((float(np.sin(ang) * r_), float(np.cos(ang) * r_), 0.0))
    V = np.array(V, float)
    T = []
    for k in range(10):
        i0 = 2 + k
        i1 = 2 + (k + 1) % 10
        T.append((0, i1, i0))
        T.append((1, i0, i1))
    p = part(V, np.zeros_like(V), T)
    p = fix_winding(G.recalc_normals(fix_winding(p)))
    return p


def make_cap_and_brim(lod):
    """Fitted wizard cap base + wide softly undulating storybook wizard brim along the hat line."""
    seg = Q(18, 12, 6)
    dome = Q([0.0, 0.35, 0.72, 1.0], [0.0, 0.50, 1.0], [0.0, 0.52, 1.0])
    rows = [(h, 0.0) for h in dome]
    if lod < 2:
        rows.append((1.0, 2.0))                                    # inner tuck toward skull

    def fn_cap(u, v):
        a = u * 2.0 * np.pi
        j = np.clip(np.round(v * (len(rows) - 1)).astype(int), 0, len(rows) - 1)
        h = np.array([r[0] for r in rows])[j]
        kind = np.array([r[1] for r in rows])[j]
        ring = np.cos(a)[:, None] * SIDE + np.sin(a)[:, None] * FWD
        lo, hi = np.full(len(a), 0.3), np.full(len(a), 2.4)
        for _ in range(30):
            mid = (lo + hi) / 2
            g = line_gap(ray(np.cos(mid)[:, None] * AX + np.sin(mid)[:, None] * ring, np.full(len(a), BASE_OFF)))
            lo, hi = np.where(g > 0, mid, lo), np.where(g > 0, hi, mid)
        phi = np.maximum(h, 0.04 if lod == 2 else 0.0) * lo
        dome_loft = (1.0 - h) ** 1.3 * 0.026
        off = np.where(kind == 2.0, K.FIT["cap_hair_max"] + 0.002, BASE_OFF + dome_loft)
        return ray(np.cos(phi)[:, None] * AX + np.sin(phi)[:, None] * ring, off) + AX * np.where(kind == 2.0, 0.004, 0.0)[:, None]

    cap_base = surf(seg, len(rows) - 1, fn_cap, wrap_u=True)
    ctr = C + AX * 0.10
    rad_n = cap_base["v"] - ctr
    rad_n /= np.maximum(np.linalg.norm(rad_n, axis=1, keepdims=True), 1e-12)
    surf_n = cap_base["n"]
    bad = np.linalg.norm(surf_n, axis=1) < 0.5
    surf_n[bad] = AX
    cap_base["n"] = surf_n * 0.52 + rad_n * 0.48
    cap_base["n"] /= np.maximum(np.linalg.norm(cap_base["n"], axis=1, keepdims=True), 1e-12)
    cap_base = fix_winding(cap_base)
    paint(cap_base, slot="hat", fam="wool")
    row = np.repeat(np.arange(len(rows)), seg)
    kind = np.array([r[1] for r in rows])[row]
    cap_base["ao"] = np.where(kind == 2.0, 0.50, 1.0)

    # Wide softly waving wizard brim flaring cleanly around the hat line (never dips below hat_line_y!)
    bseg = Q(18, 12, 6)
    # Cross-section (rad_out_from_hat, lift_along_AX)
    bprof = [
        (0.004, 0.012),
        (0.085, 0.018),
        (0.168, 0.022),
        (0.172, 0.008),
        (0.085, 0.006),
        (0.004, 0.004),
    ] if lod == 0 else [
        (0.004, 0.014),
        (0.165, 0.020),
        (0.165, 0.006),
        (0.004, 0.004),
    ]

    def fn_brim(u, v):
        a = u * 2.0 * np.pi
        j = np.clip(np.round(v * (len(bprof) - 1)).astype(int), 0, len(bprof) - 1)
        dr = np.array([p[0] for p in bprof])[j]
        dy = np.array([p[1] for p in bprof])[j]
        ring = np.cos(a)[:, None] * SIDE + np.sin(a)[:, None] * FWD
        lo, hi = np.full(len(a), 0.3), np.full(len(a), 2.4)
        for _ in range(30):
            mid = (lo + hi) / 2
            g = line_gap(ray(np.cos(mid)[:, None] * AX + np.sin(mid)[:, None] * ring, np.full(len(a), BASE_OFF)))
            lo, hi = np.where(g > 0, mid, lo), np.where(g > 0, hi, mid)
        base_p = ray(np.cos(lo)[:, None] * AX + np.sin(lo)[:, None] * ring, np.full(len(a), BASE_OFF))
        # Whimsical storybook brim wave (strictly >= 0 so it never dips over brows or ear cups!)
        wave = (0.5 + 0.5 * np.cos(a * 2.0 - 0.35)) * 0.026 * np.clip(dr / 0.17, 0.0, 1.0)
        return base_p + ring * dr[:, None] + AX * (dy + wave)[:, None]

    brim = surf(bseg, len(bprof) - 1, fn_brim, wrap_u=True)
    brim = fix_winding(G.recalc_normals(fix_winding(brim)))
    paint(brim, slot="hat", fam="wool")
    shade(brim, 0.80, 1.0, y0=0.14, y1=0.36)
    return cap_base, brim


def make_hat_band(lod):
    """Golden ribbon band wrapping snugly right above the wizard brim."""
    if lod == 2:
        return []
    seg = Q(18, 12)
    # Stand crisply proud of both the cap dome and cone base so the golden band reads unmistakably!
    bprof = [(0.016, 0.014), (0.028, 0.022), (0.024, 0.064), (0.010, 0.072)]

    def fn_band(u, v):
        a = u * 2.0 * np.pi
        j = np.clip(np.round(v * (len(bprof) - 1)).astype(int), 0, len(bprof) - 1)
        dr = np.array([p[0] for p in bprof])[j]
        dy = np.array([p[1] for p in bprof])[j]
        ring = np.cos(a)[:, None] * SIDE + np.sin(a)[:, None] * FWD
        lo, hi = np.full(len(a), 0.3), np.full(len(a), 2.4)
        for _ in range(30):
            mid = (lo + hi) / 2
            g = line_gap(ray(np.cos(mid)[:, None] * AX + np.sin(mid)[:, None] * ring, np.full(len(a), BASE_OFF)))
            lo, hi = np.where(g > 0, mid, lo), np.where(g > 0, hi, mid)
        base_p = ray(np.cos(lo)[:, None] * AX + np.sin(lo)[:, None] * ring, np.full(len(a), BASE_OFF))
        return base_p + ring * (dr - dy * 0.18)[:, None] + AX * dy[:, None]

    band = surf(seg, len(bprof) - 1, fn_band, wrap_u=True)
    band = fix_winding(G.recalc_normals(fix_winding(band)))
    rel_b = band["v"] - C
    d_b = rel_b / np.maximum(np.linalg.norm(rel_b, axis=1, keepdims=True), 1e-9)
    sd_b = np.array([K.fit_skull_sd(tuple(q)) for q in band["v"]])
    need_b = np.maximum(0.0, (K.FIT["cap_outer_min"] + 0.014) - sd_b)
    if (need_b > 0).any():
        band["v"] = band["v"] + d_b * need_b[:, None]
        G.recalc_normals(band)
    paint(band, slot="hat2", fam="wool")
    return [band]


def make_wizard_cone(lod):
    """Tall whimsically curved snow-mage cone rising cleanly above the cap crown."""
    pts = [
        (0.000,  0.340, -0.020),
        (-0.008, 0.480, -0.048),
        (-0.022, 0.618, -0.082),
        (-0.058, 0.742, -0.118),
        (-0.104, 0.818, -0.146),
        tuple(TIP_POS),
    ]
    rads = [0.228, 0.174, 0.118, 0.068, 0.032, 0.010]
    if lod == 1:
        pts = [pts[0], pts[1], pts[3], pts[5]]
        rads = [rads[0], rads[1], rads[3], rads[5]]
    elif lod == 2:
        pts = [pts[0], pts[2], pts[5]]
        rads = [rads[0], rads[2], rads[5]]

    Pt = np.array(pts, float)
    T_vec = np.gradient(Pt, axis=0)
    T_vec /= np.linalg.norm(T_vec, axis=1, keepdims=True)
    rings = []
    for i in range(len(Pt)):
        t_v = T_vec[i]
        ref = A(0.0, 0.0, 1.0) if abs(t_v[2]) < 0.85 else A(1.0, 0.0, 0.0)
        e1 = np.cross(ref, t_v)
        e1 /= np.linalg.norm(e1)
        e2 = np.cross(t_v, e1)
        rings.append((Pt[i], e1, e2, rads[i], rads[i]))
    cone, _, _ = G.loft(rings, Q(12, 8, 5), cap0=False, cap1=True)

    # Guarantee every cone vertex clears fit_skull by >= cap_outer_min + 0.006
    rel_c = cone["v"] - C
    d_dir = rel_c / np.maximum(np.linalg.norm(rel_c, axis=1, keepdims=True), 1e-9)
    sd_val = np.array([K.fit_skull_sd(tuple(q)) for q in cone["v"]])
    need = np.maximum(0.0, (K.FIT["cap_outer_min"] + 0.006) - sd_val)
    if (need > 0).any():
        cone["v"] = cone["v"] + d_dir * need[:, None]
        G.recalc_normals(cone)
    paint(cone, slot="hat", fam="wool")
    shade(cone, 0.78, 1.0, y0=0.34, y1=0.86)
    return cone


def make_star_emblems(lod):
    """Gleaming sculpted 5-point golden star emblem front-and-center (+ twin arcane stars on LOD0)."""
    parts = []
    # Sit crisply proud on the front face of the snow-mage cone right above the golden band!
    main_star = xf(make_star_5(0.068, 0.030, 0.016), t=(-0.004, 0.478, 0.162), rot=(-0.44, 0.0, 0.0))
    paint(main_star, slot="metal", fam="metal")
    parts.append(main_star)

    if lod == 0:
        for pos, rot, sc in (
            ((0.118, 0.562, 0.056), (-0.36, 0.85, 0.16), 0.58),
            ((-0.116, 0.612, 0.026), (-0.32, -0.88, -0.14), 0.52),
        ):
            st = xf(make_star_5(0.064 * sc, 0.028 * sc, 0.012), t=pos, rot=rot)
            paint(st, slot="metal", fam="metal")
            parts.append(st)
    return parts


def build(lod):
    cap_base, brim = make_cap_and_brim(lod)
    parts = [cap_base, brim] + make_hat_band(lod) + [make_wizard_cone(lod)] + make_star_emblems(lod)
    return join(parts)


def sockets():
    return {
        "tip": tuple(round(float(x), 4) for x in TIP_POS),
        "top": (round(float(TIP_POS[0]), 4), round(float(TIP_POS[1]) + 0.02, 4), round(float(TIP_POS[2]), 4)),
    }
