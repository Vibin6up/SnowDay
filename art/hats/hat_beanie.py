"""Chunky fisherman-ribbed cuffed winter beanie with deep folded knit brim, gathered crown apex, and side woven patch.
Fit `cap`: covers the skull down to the hat line all round and clears brows & ear-cup zone (contract 9).
Distinct silhouette from hat_wool (no giant pom-pom; full-crown vertical knit ribs + deep cuffed watch-cap fold).
Slots: hat (ribbed body & cuff), hat2 (cuff rim accent & crown button), accent (woven patch tab)."""
import numpy as np
from clay import *
import kitspec as K

ASSET = dict(id="hat_beanie", cls="hat", version=1, title="Ribbed beanie", slot="head_top", fit="cap", covers=["hair_top"])
C, R = A(*K.FIT_SKULL["centre"]), A(*K.FIT_SKULL["radii"])
AX = A(0.0, 1.0, -K.HAT_LINE_SLOPE)
AX /= np.linalg.norm(AX)
SIDE = A(1.0, 0.0, 0.0)
FWD = np.cross(SIDE, AX)
RIBS = 14
BASE_OFF = K.FIT["cap_outer_min"] + 0.007                          # 0.047: safely outside cap_outer_min (0.040)
CUFF_OFF = 0.031
CROWN_LIFT = 0.024


def ray(d, off):
    t = 1.0 / np.linalg.norm(d / R, axis=1)
    return C + d * (t + off)[:, None]


def line_gap(p):
    return p[:, 1] - (K.HAT_LINE_Y0 + K.HAT_LINE_SLOPE * p[:, 2])


def meridian_lo(a):
    """Angle from AX to the hat line along azimuth(s) a."""
    ring = np.cos(a)[:, None] * SIDE + np.sin(a)[:, None] * FWD
    lo, hi = np.full(len(a), 0.3), np.full(len(a), 2.4)
    for _ in range(30):
        mid = (lo + hi) / 2
        g = line_gap(ray(np.cos(mid)[:, None] * AX + np.sin(mid)[:, None] * ring, np.full(len(a), BASE_OFF)))
        lo, hi = np.where(g > 0, mid, lo), np.where(g > 0, hi, mid)
    return lo, ring


def surface_pt(a, h, kind, lod):
    """Evaluate a point on the beanie shell for azimuth array a, normalized meridian h, and section kind."""
    lo, ring = meridian_lo(a)
    phi = np.maximum(h, 0.02 if lod == 2 else 0.0) * lo
    k = np.clip((h - 0.77) / 0.23, 0, 1)
    # Full-height vertical knit ribs (all the way up the dome and deeper on the folded cuff)
    rib_wave = 0.5 + 0.5 * np.cos(a * RIBS)
    dome_rib = rib_wave * (0.0055 if lod == 0 else 0.0) * np.sin(np.pi * np.clip(h / 0.80, 0, 1))
    cuff_rib = rib_wave * (0.0085 if lod == 0 else 0.0) * (0.30 + 0.70 * np.sin(np.pi * k))
    cuff_roll = CUFF_OFF * (np.sin(np.pi * np.clip(k * 0.86 + 0.14, 0, 1)) ** 0.52)
    dome_loft = np.sin(np.pi * np.clip(h / 0.78, 0, 1)) * 0.011
    off = BASE_OFF + dome_loft + np.where(kind == 0.0, dome_rib, 0.0) + np.where(kind == 1.0, cuff_roll + cuff_rib, 0.0)
    off = np.where(kind == 2.0, K.FIT["cap_hair_max"] + 0.002, off)
    lift = (1.0 - h) ** 1.7 * CROWN_LIFT
    return (
        ray(np.cos(phi)[:, None] * AX + np.sin(phi)[:, None] * ring, off)
        + AX * lift[:, None]
        + AX * np.where(kind == 2.0, 0.004, 0.0)[:, None]
    )


def orient_and_normals(p, kind_v):
    """Ensure consistent outward winding across every row band and compute true smooth vertex normals.
    (The stepped row lookup in surf() zeroed dP/dv, which previously caused fix_winding() to flip the lower cuff inside out.)"""
    v, t = p["v"], p["t"]
    # Every band in our dome -> cuff -> inner tuck sweep has consistent orientation matching band 1 (upper dome).
    # First check one-sidedness of the entire connected strip: flip ALL tris if the upper dome faces inward.
    ctr = C + AX * 0.08
    e1, e2 = v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]
    fn = np.cross(e1, e2)
    tc = (v[t[:, 0]] + v[t[:, 1]] + v[t[:, 2]]) / 3.0
    outer_mask = (kind_v[t[:, 0]] < 2.0) & (kind_v[t[:, 1]] < 2.0) & (kind_v[t[:, 2]] < 2.0)
    if np.einsum("ij,ij->i", fn[outer_mask], (tc - ctr)[outer_mask]).mean() < 0:
        t = t[:, ::-1].copy()
        fn = -fn
    p["t"] = t
    # Area-weighted smooth vertex normals from the consistently wound triangles
    vn = np.zeros_like(v)
    np.add.at(vn, t[:, 0], fn)
    np.add.at(vn, t[:, 1], fn)
    np.add.at(vn, t[:, 2], fn)
    ln = np.linalg.norm(vn, axis=1, keepdims=True)
    # Closed crown apex fallback
    rad = v - ctr
    rad /= np.maximum(np.linalg.norm(rad, axis=1, keepdims=True), 1e-12)
    vn = np.where(ln > 1e-8, vn / np.maximum(ln, 1e-12), rad)
    # Soften normals slightly with radial direction for a plush knitted silhouette
    blend = np.where(kind_v == 1.0, 0.78, np.where(kind_v == 2.0, 1.0, 0.62))[:, None]
    n_mix = vn * blend + rad * (1.0 - blend)
    p["n"] = n_mix / np.maximum(np.linalg.norm(n_mix, axis=1, keepdims=True), 1e-12)
    return p


def build(lod):
    seg = Q(28, 16, 8)
    dome = Q([0.0, 0.16, 0.34, 0.52, 0.67, 0.77], [0.0, 0.28, 0.54, 0.75], [0.0, 0.44, 0.76])
    cuff = Q([0.79, 0.85, 0.93, 1.0], [0.79, 0.89, 1.0], [0.80, 1.0])
    rows = [(h, 0.0) for h in dome] + [(h, 1.0) for h in cuff]
    if lod < 2:
        rows.append((1.0, 2.0))                                    # inner cuff tuck seals bottom cleanly to hair

    def fn(u, v):
        a = u * 2 * np.pi
        j = np.clip(np.round(v * (len(rows) - 1)).astype(int), 0, len(rows) - 1)
        h = np.array([r[0] for r in rows])[j]
        kind = np.array([r[1] for r in rows])[j]
        return surface_pt(a, h, kind, lod)

    hat = surf(seg, len(rows) - 1, fn, wrap_u=True)
    row = np.repeat(np.arange(len(rows)), seg)
    col = np.tile(np.arange(seg), len(rows))
    a_v = (col / seg) * 2 * np.pi
    kind = np.array([r[1] for r in rows])[row]
    h = np.array([r[0] for r in rows])[row]
    hat = orient_and_normals(hat, kind)

    # Cozy ribbed beanie paint: main hat color with contrast cuff edge lip
    cuff_edge = ((kind == 1.0) & (h <= 0.86)).astype(float)
    paint(hat, slot="hat", slot2="hat2", mix=cuff_edge, fam="wool")
    # Crisp rib trough AO + deep cuff-fold shadow
    fold_ao = np.where((kind == 0.0) & (h >= 0.72), 0.70, np.where((kind == 0.0) & (h >= 0.62), 0.88, 1.0))
    rib_ao = np.where(lod == 0, 0.82 + 0.18 * (0.5 + 0.5 * np.cos(a_v * RIBS)), 1.0)
    hat["ao"] = np.where(kind == 2.0, 0.50, 1.0) * fold_ao * rib_ao

    parts = [hat]
    # Neat gathered knit button seated flush on the crown apex (aligned with AX)
    apex_surf = ray(AX[None, :], np.full(1, BASE_OFF))[0] + AX * CROWN_LIFT
    btn = ball((0.0, 0.0, 0.0), (0.028, 0.014, 0.028), Q(8, 6, 4), Q(4, 3, 2))
    btn = xf(btn, t=tuple(apex_surf + AX * 0.002), rot=(np.arctan2(-K.HAT_LINE_SLOPE, 1.0), 0.0, 0.0))
    paint(btn, slot="hat2", fam="wool")
    shade(btn, 0.78, 1.0)
    parts.append(btn)

    # Cute woven snow-day tag patch seated flush on the front-left side of the folded cuff (lod0 & lod1)
    if lod < 2:
        tag_a = 0.68                                               # front-left side of the cuff (~39 deg forward of ear)
        tag_h = 0.895
        p0 = surface_pt(np.array([tag_a]), np.array([tag_h]), np.array([1.0]), lod)[0]
        pa = surface_pt(np.array([tag_a + 0.02]), np.array([tag_h]), np.array([1.0]), lod)[0]
        ph = surface_pt(np.array([tag_a]), np.array([tag_h + 0.015]), np.array([1.0]), lod)[0]
        t_u = pa - p0
        t_u /= np.maximum(np.linalg.norm(t_u), 1e-12)
        t_v = ph - p0
        t_v /= np.maximum(np.linalg.norm(t_v), 1e-12)
        t_n = np.cross(t_u, t_v)
        if np.dot(t_n, p0 - (C + AX * 0.08)) < 0:
            t_n = -t_n
        t_n /= np.maximum(np.linalg.norm(t_n), 1e-12)
        t_v = np.cross(t_n, t_u)
        t_v /= np.maximum(np.linalg.norm(t_v), 1e-12)
        # Build flat woven patch in local frame (X=along cuff, Y=up cuff, Z=outward) and seat flush (embedded 0.003)
        tag = ball((0.0, 0.0, 0.0), (0.024, 0.018, 0.009), Q(8, 6), Q(4, 3))
        B = np.stack([t_u, t_v, t_n], axis=1)
        tag_c = p0 + t_n * 0.0025
        tag["v"] = tag["v"] @ B.T + tag_c[None, :]
        tag["n"] = tag["n"] @ B.T
        tag["n"] /= np.maximum(np.linalg.norm(tag["n"], axis=1, keepdims=True), 1e-12)
        paint(tag, slot="accent", fam="wool")
        shade(tag, 0.84, 1.0)
        parts.append(tag)

    return join(parts)


def sockets():
    top = C + AX * (R[1] + BASE_OFF + CROWN_LIFT + 0.018)
    return {"top": tuple(round(float(x), 4) for x in top)}
