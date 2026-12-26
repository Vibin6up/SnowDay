"""Festive drooping pom-pom winter cap (Santa / holiday cap): plush pillowy fur-trim cuff around the hat line,
a sculpted soft cone curving playfully down to one side, and a big fluffy tufted pom-pom at the tip.
Fit `cap`: covers the skull down to the hat line all round, clears brows above y=0.212 and ear cups (contract 9).
Slots: hat (festive velvet/wool cap body), fluff (plush white fur cuff & tufted pom-pom)."""
import numpy as np
from clay import *
import kitspec as K

ASSET = dict(id="hat_santa", cls="hat", version=1, title="Festive winter cap", slot="head_top", fit="cap", covers=["hair_top"])
C, R = A(*K.FIT_SKULL["centre"]), A(*K.FIT_SKULL["radii"])
AX = A(0.0, 1.0, -K.HAT_LINE_SLOPE)
AX /= np.linalg.norm(AX)
SIDE = A(1.0, 0.0, 0.0)
FWD = np.cross(SIDE, AX)
BASE_OFF = K.FIT["cap_outer_min"] + 0.008                          # 0.048: safely clear of cap_outer_min (0.040)
CUFF_OFF = 0.036
POM_R = 0.064
TIP_POS = A(-0.302, 0.315, -0.028)                                 # jaunty right-side droop with front-visible pom-pom, clear of ear cups!
TOP_POS = A(-0.045, 0.565, -0.045)


def ray(d, off):
    t = 1.0 / np.linalg.norm(d / R, axis=1)
    return C + d * (t + off)[:, None]


def line_gap(p):
    return p[:, 1] - (K.HAT_LINE_Y0 + K.HAT_LINE_SLOPE * p[:, 2])


def orient_and_normals(p, kind_v):
    """Ensure consistent outward winding across every dome + cuff band and compute smooth vertex normals."""
    v, t = p["v"], p["t"]
    ctr = C + AX * 0.08
    e1, e2 = v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]
    fn = np.cross(e1, e2)
    tc = (v[t[:, 0]] + v[t[:, 1]] + v[t[:, 2]]) / 3.0
    outer_mask = (kind_v[t[:, 0]] < 2.0) & (kind_v[t[:, 1]] < 2.0) & (kind_v[t[:, 2]] < 2.0)
    if np.einsum("ij,ij->i", fn[outer_mask], (tc - ctr)[outer_mask]).mean() < 0:
        t = t[:, ::-1].copy()
        fn = -fn
    p["t"] = t
    vn = np.zeros_like(v)
    np.add.at(vn, t[:, 0], fn)
    np.add.at(vn, t[:, 1], fn)
    np.add.at(vn, t[:, 2], fn)
    ln = np.linalg.norm(vn, axis=1, keepdims=True)
    rad = v - ctr
    rad /= np.maximum(np.linalg.norm(rad, axis=1, keepdims=True), 1e-12)
    vn = np.where(ln > 1e-8, vn / np.maximum(ln, 1e-12), rad)
    blend = np.where(kind_v == 1.0, 0.72, np.where(kind_v == 2.0, 1.0, 0.50))[:, None]
    n_mix = vn * blend + rad * (1.0 - blend)
    p["n"] = n_mix / np.maximum(np.linalg.norm(n_mix, axis=1, keepdims=True), 1e-12)
    return p


def build(lod):
    import _rig as G
    # 1. Fitted cap base + plush fluffy fur trim cuff (satisfies every `cap` fit rule!)
    seg = Q(22, 14, 8)
    dome = Q([0.0, 0.25, 0.50, 0.72], [0.0, 0.38, 0.72], [0.0, 0.50, 0.76])
    cuff = Q([0.75, 0.83, 0.92, 1.0], [0.76, 0.88, 1.0], [0.79, 1.0])
    rows = [(h, 0.0) for h in dome] + [(h, 1.0) for h in cuff]
    if lod < 2:
        rows.append((1.0, 2.0))                                    # inner tuck

    def fn(u, v):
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
        phi = np.maximum(h, 0.03 if lod == 2 else 0.0) * lo
        k = np.clip((h - 0.75) / 0.25, 0, 1)
        # Soft pillowy cloud-like fur puff along the cuff
        puff = np.sin(np.pi * np.clip(k * 0.88 + 0.12, 0, 1)) ** 0.55
        scallop = (0.5 + 0.5 * np.cos(a * 11.0)) * (0.006 if lod == 0 else 0.0) * np.sin(np.pi * k)
        cuff_bump = CUFF_OFF * puff + scallop
        dome_loft = (1.0 - h) ** 1.4 * 0.034
        off = BASE_OFF + dome_loft + np.where(kind == 1.0, cuff_bump, 0.0)
        off = np.where(kind == 2.0, K.FIT["cap_hair_max"] + 0.002, off)
        return (
            ray(np.cos(phi)[:, None] * AX + np.sin(phi)[:, None] * ring, off)
            + AX * np.where(kind == 2.0, 0.004, 0.0)[:, None]
        )

    cap_base = surf(seg, len(rows) - 1, fn, wrap_u=True)
    row = np.repeat(np.arange(len(rows)), seg)
    kind = np.array([r[1] for r in rows])[row]
    h = np.array([r[0] for r in rows])[row]
    cap_base = orient_and_normals(cap_base, kind)

    paint(cap_base, slot="hat", fam="wool")
    paint(cap_base, slot="fluff", fam="wool", where=kind >= 1.0)
    fold_ao = np.where((kind == 0.0) & (h >= 0.68), 0.72, 1.0)
    cuff_ao = np.where(kind == 1.0, 0.84 + 0.16 * np.sin(np.pi * np.clip((h - 0.75) / 0.25, 0, 1)), 1.0)
    cap_base["ao"] = np.where(kind == 2.0, 0.50, 1.0) * fold_ao * cuff_ao

    # 2. Silky-smooth drooping tail seated deeply into the dome (no triangular fold kink above brim!)
    spine_pts = [
        (0.000,  0.366, -0.026),
        (-0.004, 0.422, -0.032),
        (-0.014, 0.474, -0.036),
        (-0.038, 0.518, -0.038),
        (-0.078, 0.550, -0.039),
        (-0.128, 0.562, -0.039),
        (-0.178, 0.546, -0.038),
        (-0.222, 0.508, -0.036),
        (-0.258, 0.452, -0.034),
        (-0.284, 0.386, -0.031),
        tuple(TIP_POS),
    ]
    spine_rads = [0.204, 0.184, 0.158, 0.132, 0.110, 0.092, 0.076, 0.060, 0.048, 0.036, 0.024]
    if lod == 1:
        spine_pts = [spine_pts[i] for i in (0, 2, 4, 6, 8, 10)]
        spine_rads = [spine_rads[i] for i in (0, 2, 4, 6, 8, 10)]
    elif lod == 2:
        spine_pts = [spine_pts[i] for i in (0, 5, 10)]
        spine_rads = [spine_rads[i] for i in (0, 5, 10)]

    # Use standard right-handed parallel-transport frames starting along AX so normals face 100% outward!
    Pt = np.array(spine_pts, float)
    T_vec = np.gradient(Pt, axis=0)
    T_vec /= np.linalg.norm(T_vec, axis=1, keepdims=True)
    T_vec[0] = AX
    rings = []
    ref = A(0.0, 0.0, 1.0)
    for i in range(len(Pt)):
        t_v = T_vec[i]
        e1 = np.cross(ref, t_v)
        if np.linalg.norm(e1) < 1e-4:
            e1 = np.cross(A(1.0, 0.0, 0.0), t_v)
        e1 /= np.linalg.norm(e1)
        e2 = np.cross(t_v, e1)
        e2 /= np.linalg.norm(e2)
        ref = e2
        rings.append((Pt[i], e1, e2, spine_rads[i], spine_rads[i]))
    tail, _, _ = G.loft(rings, Q(14, 9, 5), cap0=False, cap1=True)
    # Softly ensure clearance outside cap_outer_min without creating a sharp horizontal ridge
    rel_c = tail["v"] - C
    d_dir = rel_c / np.maximum(np.linalg.norm(rel_c, axis=1, keepdims=True), 1e-9)
    sd_val = np.array([K.fit_skull_sd(tuple(q)) for q in tail["v"]])
    need = np.maximum(0.0, (K.FIT["cap_outer_min"] + 0.004) - sd_val)
    if (need > 0).any():
        tail["v"] = tail["v"] + d_dir * need[:, None]
        G.recalc_normals(tail)
    paint(tail, slot="hat", fam="wool")
    shade(tail, 0.78, 1.0, y0=0.28, y1=0.58)
    # Soft fold crease shade where the hat bends over
    bend_d = np.linalg.norm(tail["v"] - A(-0.135, 0.480, -0.055), axis=1)
    tail["ao"] = tail["ao"] * lerp(0.74, 1.0, sstep(0.02, 0.10, bend_d))

    # 3. Plump tufted white fur pom-pom hanging off the drooping tip
    pom_c = TIP_POS + A(-0.022, -0.032, -0.006)
    pom = ball(tuple(pom_c), (POM_R * 1.04, POM_R * 0.96, POM_R * 1.02), Q(9, 6, 4), Q(5, 4, 3))
    if lod == 0:
        rel = pom["v"] - pom_c
        az = np.arctan2(rel[:, 2], rel[:, 0])
        el = rel[:, 1] / np.maximum(np.linalg.norm(rel, axis=1), 1e-6)
        tuft = (np.cos(az * 5.0) * 0.0045 + np.sin(el * 5.0) * 0.0030) * (1.0 - el * el * 0.5)
        pom["v"] = pom["v"] + pom["n"] * tuft[:, None]
        pom = wobble(pom, 0.004, 0.026, 13)
        G.recalc_normals(pom)
    paint(pom, slot="fluff", fam="wool")
    shade(pom, 0.76, 1.0)

    return join(cap_base, tail, pom)


def sockets():
    pom_c = TIP_POS + A(-0.022, -0.032, -0.006)
    return {
        "tip": tuple(round(float(x), 4) for x in pom_c),
        "top": tuple(round(float(x), 4) for x in TOP_POS),
    }
