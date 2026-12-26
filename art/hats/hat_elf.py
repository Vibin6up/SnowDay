"""Whimsical winter elf cap: fitted pointed holiday cap with a playful scalloped contrast cuff,
a tall gracefully curling elf cone sweeping playfully to one side, and a gleaming golden jingle bell
hanging from the curled tip.
Fit `cap`: covers the skull down to the hat line all round, clears brows above y=0.212 and ear cups (contract 9).
Slots: hat (emerald elf felt cone), hat2 (festive scalloped elf cuff), metal (golden jingle bell)."""
import numpy as np
from clay import *
import _rig as G
import kitspec as K

ASSET = dict(id="hat_elf", cls="hat", version=1, title="Winter elf cap", slot="head_top", fit="cap", covers=["hair_top"])
C, R = A(*K.FIT_SKULL["centre"]), A(*K.FIT_SKULL["radii"])
AX = A(0.0, 1.0, -K.HAT_LINE_SLOPE)
AX /= np.linalg.norm(AX)
SIDE = A(1.0, 0.0, 0.0)
FWD = np.cross(SIDE, AX)
BASE_OFF = K.FIT["cap_outer_min"] + 0.008                          # 0.048: safely clear of cap_outer_min (0.040)
CUFF_OFF = 0.026
BELL_POS = A(0.254, 0.568, -0.042)                                 # jaunty curled tip high & clear on the left!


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
    p["n"] = vn / np.maximum(np.linalg.norm(vn, axis=1, keepdims=True), 1e-12)
    return p


def build(lod):
    # 1. Fitted elf cap base + zig-zag scalloped turned-up cuff (obeys every `cap` fit rule!)
    seg = Q(24, 14, 8)
    dome = Q([0.0, 0.28, 0.54, 0.76], [0.0, 0.40, 0.76], [0.0, 0.52, 0.80])
    cuff = Q([0.80, 0.89, 1.0], [0.82, 1.0], [0.84, 1.0])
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
        k = np.clip((h - 0.80) / 0.20, 0, 1)
        # Playful 8-point upturned elf scallop wave along the cuff seam (keeps dome->cuff order monotonic -> 0 flipped tris!)
        zig = (0.5 + 0.5 * np.cos(a * 8.0)) ** 1.3
        lift_zig = np.where((kind == 1.0) & (h < 0.90), zig * (0.022 if lod == 0 else 0.016),
                            np.where((kind == 0.0) & (h >= 0.72), zig * (0.020 if lod == 0 else 0.014), 0.0))
        cuff_bump = CUFF_OFF * (np.sin(np.pi * np.clip(k * 0.85 + 0.15, 0, 1)) ** 0.65)
        dome_loft = (1.0 - h) ** 1.4 * 0.030
        off = BASE_OFF + dome_loft + np.where(kind == 1.0, cuff_bump, 0.0)
        off = np.where(kind == 2.0, K.FIT["cap_hair_max"] + 0.002, off)
        return (
            ray(np.cos(phi)[:, None] * AX + np.sin(phi)[:, None] * ring, off)
            + AX * lift_zig[:, None]
            + AX * np.where(kind == 2.0, 0.004, 0.0)[:, None]
        )

    cap_base = surf(seg, len(rows) - 1, fn, wrap_u=True)
    row = np.repeat(np.arange(len(rows)), seg)
    kind = np.array([r[1] for r in rows])[row]
    h = np.array([r[0] for r in rows])[row]
    cap_base = orient_and_normals(cap_base, kind)

    paint(cap_base, slot="hat", fam="wool")
    paint(cap_base, slot="hat2", fam="wool", where=kind >= 1.0)
    cap_base["ao"] = np.where(kind == 2.0, 0.52, np.where((kind == 0.0) & (h >= 0.72), 0.84, 1.0))

    # 2. Smoothly curving whimsical elf spire seated deeply & seamlessly into the dome (zero rear step ridge!)
    spine_pts = [
        (0.000, 0.366, -0.026),
        (0.004, 0.422, -0.032),
        (0.012, 0.474, -0.036),
        (0.028, 0.528, -0.040),
        (0.054, 0.584, -0.044),
        (0.090, 0.638, -0.047),
        (0.138, 0.686, -0.050),
        (0.192, 0.708, -0.050),
        (0.238, 0.692, -0.048),
        (0.264, 0.642, -0.045),
        tuple(BELL_POS),
    ]
    spine_rads = [0.204, 0.184, 0.158, 0.132, 0.106, 0.084, 0.062, 0.046, 0.032, 0.022, 0.012]
    if lod == 1:
        spine_pts = [spine_pts[i] for i in (0, 2, 4, 6, 8, 10)]
        spine_rads = [spine_rads[i] for i in (0, 2, 4, 6, 8, 10)]
    elif lod == 2:
        spine_pts = [spine_pts[i] for i in (0, 4, 8, 10)]
        spine_rads = [spine_rads[i] for i in (0, 4, 8, 10)]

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
    cone, _, _ = G.loft(rings, Q(14, 9, 5), cap0=False, cap1=True)
    # Guarantee every cone vertex clears fit_skull by >= cap_outer_min + 0.004
    rel_c = cone["v"] - C
    d_dir = rel_c / np.maximum(np.linalg.norm(rel_c, axis=1, keepdims=True), 1e-9)
    sd_val = np.array([K.fit_skull_sd(tuple(q)) for q in cone["v"]])
    need = np.maximum(0.0, (K.FIT["cap_outer_min"] + 0.004) - sd_val)
    if (need > 0).any():
        cone["v"] = cone["v"] + d_dir * need[:, None]
        G.recalc_normals(cone)
    paint(cone, slot="hat", fam="wool")
    shade(cone, 0.80, 1.0, y0=0.40, y1=0.74)

    # 3. Gleaming golden jingle bell dangling playfully from the curled elf tip
    bell_c = BELL_POS + A(-0.006, -0.042, 0.0)
    bell = ball(tuple(bell_c), (0.042, 0.040, 0.042), Q(10, 7, 5), Q(6, 4, 3))
    if lod == 0:
        # Classic jingle bell equatorial rib ridge
        eq = np.abs(bell["v"][:, 1] - bell_c[1]) < 0.008
        rel = bell["v"] - bell_c
        rel[:, 1] = 0.0
        bell["v"] = np.where(eq[:, None], bell["v"] + rel * 0.14, bell["v"])
        G.recalc_normals(bell)
    paint(bell, slot="metal", fam="metal")
    shade(bell, 0.82, 1.0)

    return join(cap_base, cone, bell)


def sockets():
    bell_c = BELL_POS + A(-0.006, -0.042, 0.0)
    return {
        "tip": tuple(round(float(x), 4) for x in bell_c),
        "top": (0.145, 0.745, -0.050),
    }
