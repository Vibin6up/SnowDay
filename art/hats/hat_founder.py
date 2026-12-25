"""Founding Snow Friends winter cap-crown (A-18): regal midnight-blue plush winter cap with a pillowy
ermine fur cuff, a gleaming golden royal crown circlet encircling the brim, a sculpted 6-pointed
Golden Snowflake emblem with an icy crystal center gem front-and-center, and a crowned finial star.
Fit `cap`: covers the skull down to the hat line all round, clears brows above y=0.212 and ear cups (contract 9).
Slots: hat (royal velvet cap), fluff (snowy ermine cuff), metal (golden crown circlet & 6-point snowflake emblem),
accent (crystalline starlight center gem)."""
import numpy as np
from clay import *
import _rig as G
import kitspec as K

ASSET = dict(id="hat_founder", cls="hat", version=1, title="Founding Snow Friends cap", slot="head_top", fit="cap", covers=["hair_top"])
C, R = A(*K.FIT_SKULL["centre"]), A(*K.FIT_SKULL["radii"])
AX = A(0.0, 1.0, -K.HAT_LINE_SLOPE)
AX /= np.linalg.norm(AX)
SIDE = A(1.0, 0.0, 0.0)
FWD = np.cross(SIDE, AX)
BASE_OFF = K.FIT["cap_outer_min"] + 0.010                          # 0.050: plush velvet loft safely above 0.040
CUFF_OFF = 0.032


def ray(d, off):
    t = 1.0 / np.linalg.norm(d / R, axis=1)
    return C + d * (t + off)[:, None]


def line_gap(p):
    return p[:, 1] - (K.HAT_LINE_Y0 + K.HAT_LINE_SLOPE * p[:, 2])


def make_cap_dome(lod):
    """Regal plush winter cap dome with snowy ermine rolled cuff down to the hat line."""
    seg = Q(20, 12, 8)
    dome = Q([0.0, 0.25, 0.50, 0.74], [0.0, 0.38, 0.74], [0.0, 0.52, 0.78])
    cuff = Q([0.78, 0.89, 1.0], [0.80, 1.0], [0.82, 1.0])
    rows = [(h, 0.0) for h in dome] + [(h, 1.0) for h in cuff]
    if lod < 2:
        rows.append((1.0, 2.0))                                    # inner tuck toward skull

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
        k = np.clip((h - 0.78) / 0.22, 0, 1)
        puff = np.sin(np.pi * np.clip(k * 0.88 + 0.12, 0, 1)) ** 0.55
        dome_loft = (1.0 - h) ** 1.3 * 0.036 + np.sin(np.pi * np.clip(h / 0.80, 0, 1)) * 0.016
        off = BASE_OFF + dome_loft + np.where(kind == 1.0, CUFF_OFF * puff, 0.0)
        off = np.where(kind == 2.0, K.FIT["cap_hair_max"] + 0.002, off)
        return (
            ray(np.cos(phi)[:, None] * AX + np.sin(phi)[:, None] * ring, off)
            + AX * np.where(kind == 2.0, 0.004, 0.0)[:, None]
        )

    cap = surf(seg, len(rows) - 1, fn, wrap_u=True)
    ctr = C + AX * 0.10
    rad_n = cap["v"] - ctr
    rad_n /= np.maximum(np.linalg.norm(rad_n, axis=1, keepdims=True), 1e-12)
    surf_n = cap["n"]
    bad = np.linalg.norm(surf_n, axis=1) < 0.5
    surf_n[bad] = AX
    cap["n"] = surf_n * 0.50 + rad_n * 0.50
    cap["n"] /= np.maximum(np.linalg.norm(cap["n"], axis=1, keepdims=True), 1e-12)
    cap = fix_winding(cap)

    row = np.repeat(np.arange(len(rows)), seg)
    kind = np.array([r[1] for r in rows])[row]
    h = np.array([r[0] for r in rows])[row]
    paint(cap, slot="hat", fam="wool")
    paint(cap, slot="fluff", fam="wool", where=kind >= 1.0)
    cap["ao"] = np.where(kind == 2.0, 0.50, np.where((kind == 0.0) & (h >= 0.70), 0.74, 1.0))
    return cap


def make_crown_circlet(lod):
    """Gleaming golden royal crown circlet with 6 scalloped crest peaks wrapping around the cap dome."""
    seg = Q(18, 12, 6)                                             # multiple of 6 for crisp 6-point golden crown peaks!
    # Tilted along the cap's hat-line axis so it sits snugly right above the ermine cuff!
    ring_y_base = 0.255
    r_bot = 0.278
    r_top = 0.272

    def c_pt(a, r_xy, h_up, tilt_z=0.0):
        # Local coordinates around the cap's tilted crown axis
        x = np.sin(a) * r_xy
        z_local = np.cos(a) * (r_xy * 1.07)
        y_local = ring_y_base + h_up + K.HAT_LINE_SLOPE * z_local * 0.55
        return np.stack([x, y_local, -0.015 + z_local + tilt_z], 1)

    prof = [
        (r_bot - 0.014, 0.000, 0.0),
        (r_bot + 0.010, 0.004, 0.0),
        (r_top + 0.012, 0.040, 0.6),
        (r_top + 0.006, 0.072, 1.0),
        (r_top - 0.014, 0.068, 1.0),
        (r_bot - 0.014, 0.000, 0.0),
    ] if lod < 2 else [
        (r_bot - 0.010, 0.002, 0.0),
        (r_bot + 0.012, 0.008, 0.0),
        (r_top + 0.008, 0.070, 1.0),
        (r_bot - 0.010, 0.002, 0.0),
    ]

    def fn(u, v):
        a = u * 2.0 * np.pi
        j = np.clip(np.round(v * (len(prof) - 1)).astype(int), 0, len(prof) - 1)
        rad = np.array([p[0] for p in prof])[j]
        h0 = np.array([p[1] for p in prof])[j]
        wk = np.array([p[2] for p in prof])[j]
        wave = (0.5 + 0.5 * np.cos(a * 6.0)) ** 1.4
        # Front crest peak (cos(a) > 0) rises slightly taller to frame the golden snowflake emblem!
        front_boost = np.maximum(0.0, np.cos(a)) ** 2 * 0.022
        return c_pt(a, rad, h0 + wk * (0.046 * wave + front_boost))

    circ = surf(seg, len(prof) - 1, fn, wrap_u=True)
    circ = fix_winding(G.recalc_normals(fix_winding(circ)))
    # Ensure every vertex clears fit_skull by >= cap_outer_min + 0.006
    rel_c = circ["v"] - C
    d_dir = rel_c / np.maximum(np.linalg.norm(rel_c, axis=1, keepdims=True), 1e-9)
    sd_val = np.array([K.fit_skull_sd(tuple(q)) for q in circ["v"]])
    need = np.maximum(0.0, (K.FIT["cap_outer_min"] + 0.008) - sd_val)
    if (need > 0).any():
        circ["v"] = circ["v"] + d_dir * need[:, None]
        G.recalc_normals(circ)
    paint(circ, slot="metal", fam="metal")
    shade(circ, 0.82, 1.0, y0=0.22, y1=0.48)
    return circ


def make_golden_snowflake(lod):
    """Unmistakable sculpted 6-pointed Golden Snowflake emblem mounted front-and-center on the crown!"""
    # Center sits cleanly on the forehead crest at y=0.355, z=0.290 (well above brow_clear_y=0.212!)
    parts = []
    if lod == 2:
        # Compact golden hexagonal medallion for far LOD
        med = ball((0.0, 0.352, 0.286), (0.056, 0.056, 0.018), 6, 3)
        paint(med, slot="metal", fam="metal")
        return [med]

    # 3 crossed golden snowflake beams at 0, 60, 120 degrees (forming a bold 6-pointed snowflake star!)
    r_arm = 0.068
    arm_w = 0.012
    for k in range(3):
        ang = k * np.pi / 3.0
        ca, sa = float(np.cos(ang)), float(np.sin(ang))
        p0 = (-sa * r_arm, -ca * r_arm, 0.0)
        p1 = (sa * r_arm, ca * r_arm, 0.0)
        bar = tube([p0, p1], [arm_w, arm_w], 4)
        paint(bar, slot="metal", fam="metal")
        parts.append(bar)

    if lod == 0:
        # Six delicate golden snowflake tip pearls at the 6 points!
        for k in range(6):
            ang = k * np.pi / 3.0
            tx, ty = float(np.sin(ang) * (r_arm + 0.004)), float(np.cos(ang) * (r_arm + 0.004))
            tip = ball((tx, ty, 0.002), 0.013, 5, 3)
            paint(tip, slot="metal", fam="metal")
            parts.append(tip)

    # Radiant icy-crystal center gem inside the golden snowflake!
    gem = ball((0.0, 0.0, 0.012), (0.024, 0.024, 0.014), Q(6, 5), 3)
    paint(gem, slot="accent", fam="ice")
    parts.append(gem)

    emblem = join(parts)
    # Tilt slightly back to follow the forehead crown slope cleanly
    emblem = xf(emblem, t=(0.0, 0.355, 0.288), rot=(-0.22, 0.0, 0.0))
    return [emblem]


def make_crown_finial(lod):
    """Royal golden orb & star finial perched at the apex of the Founder's cap."""
    top_c = C + AX * (R[1] + BASE_OFF + 0.062)
    orb = ball(tuple(top_c), 0.036, Q(8, 6, 4), Q(5, 4, 3))
    paint(orb, slot="metal", fam="metal")
    shade(orb, 0.84, 1.0)
    return orb


def build(lod):
    cap = make_cap_dome(lod)
    circ = make_crown_circlet(lod)
    flake = make_golden_snowflake(lod)
    finial = make_crown_finial(lod)
    p = join([cap, circ, finial] + flake)
    keep = p["ao"].copy()
    bake_ao(p, dist=0.09, rays=Q(28, 18, 10), strength=0.35)
    p["ao"] = p["ao"] * keep / np.maximum(keep.max(), 1e-9)
    return p


def sockets():
    top_c = C + AX * (R[1] + BASE_OFF + 0.100)
    return {"top": tuple(round(float(x), 4) for x in top_c)}
