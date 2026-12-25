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
    ctr = C + AX * 0.10
    rad_n = cap_base["v"] - ctr
    rad_n /= np.maximum(np.linalg.norm(rad_n, axis=1, keepdims=True), 1e-12)
    surf_n = cap_base["n"]
    bad = np.linalg.norm(surf_n, axis=1) < 0.5
    surf_n[bad] = AX
    cap_base["n"] = surf_n * 0.50 + rad_n * 0.50
    cap_base["n"] /= np.maximum(np.linalg.norm(cap_base["n"], axis=1, keepdims=True), 1e-12)
    cap_base = fix_winding(cap_base)

    row = np.repeat(np.arange(len(rows)), seg)
    kind = np.array([r[1] for r in rows])[row]
    h = np.array([r[0] for r in rows])[row]
    paint(cap_base, slot="hat", fam="wool")
    paint(cap_base, slot="fluff", fam="wool", where=kind >= 1.0)
    fold_ao = np.where((kind == 0.0) & (h >= 0.68), 0.72, 1.0)
    cuff_ao = np.where(kind == 1.0, 0.84 + 0.16 * np.sin(np.pi * np.clip((h - 0.75) / 0.25, 0, 1)), 1.0)
    cap_base["ao"] = np.where(kind == 2.0, 0.50, 1.0) * fold_ao * cuff_ao

    # 2. Festive curving drooping tail arching up from the crown and flopping playfully to the right-back
    # Start cleanly above fit_skull crown + cap_outer_min (0.395 + 0.040 = 0.435) and keep every ring >= 0.045 outside skull!
    spine_pts = [
        (0.000,  0.468, -0.020),
        (-0.025, 0.522, -0.024),
        (-0.085, 0.564, -0.030),
        (-0.172, 0.548, -0.036),
        (-0.246, 0.474, -0.034),
        (-0.280, 0.388, -0.030),
        tuple(TIP_POS),
    ]
    spine_rads = [0.145, 0.128, 0.106, 0.082, 0.062, 0.044, 0.024]
    if lod == 1:
        spine_pts = [spine_pts[i] for i in (0, 2, 4, 6)]
        spine_rads = [spine_rads[i] for i in (0, 2, 4, 6)]
    elif lod == 2:
        spine_pts = [spine_pts[i] for i in (0, 2, 6)]
        spine_rads = [spine_rads[i] for i in (0, 2, 6)]

    # Use loft with cap0=False so there is no downward end-cap poking into the skull!
    Pt = np.array(spine_pts, float)
    T_vec = np.gradient(Pt, axis=0)
    T_vec /= np.linalg.norm(T_vec, axis=1, keepdims=True)
    rings = []
    for i in range(len(Pt)):
        t_v = T_vec[i]
        ref = A(0.0, 0.0, 1.0) if abs(t_v[2]) < 0.9 else A(1.0, 0.0, 0.0)
        e1 = np.cross(ref, t_v)
        e1 /= np.linalg.norm(e1)
        e2 = np.cross(t_v, e1)
        rings.append((Pt[i], e1, e2, spine_rads[i], spine_rads[i]))
    tail, _, _ = G.loft(rings, Q(12, 8, 5), cap0=False, cap1=True)
    # Push any tail vertex that happens to dip close to the skull gently outward beyond cap_outer_min + 0.006
    rel_c = tail["v"] - C
    d_dir = rel_c / np.maximum(np.linalg.norm(rel_c, axis=1, keepdims=True), 1e-9)
    sd_val = np.array([K.fit_skull_sd(tuple(q)) for q in tail["v"]])
    need = np.maximum(0.0, (K.FIT["cap_outer_min"] + 0.006) - sd_val)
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
