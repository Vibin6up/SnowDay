"""Cozy faux-fur lined winter trapper hat (ushanka) with plush turned-up forehead fur visor, quilted dome crown,
and dangling fur-lined ear flaps with braided tie cords.
Fit `band`: covers the ears warmly (so headphones are hidden by contract.hat_needs_ear['band'] = None),
clears brows above y = 0.212 in front, and stays clear of the fit skull everywhere (contract 9).
Slots: hat (trapper shell), fluff (plush front visor & inner ear-flap fur), hat2 (ear-flap tie cords)."""
import numpy as np
from clay import *
import kitspec as K

ASSET = dict(id="hat_trapper", cls="hat", version=1, title="Trapper hat", slot="head_top", fit="band", covers=["hair_top"])
C, R = A(*K.FIT_SKULL["centre"]), A(*K.FIT_SKULL["radii"])
AX = A(0.0, 1.0, -K.HAT_LINE_SLOPE)
AX /= np.linalg.norm(AX)
SIDE = A(1.0, 0.0, 0.0)
FWD = np.cross(SIDE, AX)
BASE_OFF = 0.082                                                   # generous cozy ushanka loft enclosing hair.band cleanly


def ray(d, off):
    t = 1.0 / np.linalg.norm(d / R, axis=1)
    return C + d * (t + off)[:, None]


def line_gap(p):
    return p[:, 1] - (K.HAT_LINE_Y0 + K.HAT_LINE_SLOPE * p[:, 2])


def make_dome(lod):
    seg = Q(20, 12, 8)
    hs = Q([0.0, 0.20, 0.42, 0.64, 0.84, 1.0], [0.0, 0.34, 0.68, 1.0], [0.0, 0.50, 1.0])
    rows = [(h, 0.0) for h in hs]
    if lod < 2:
        rows.append((1.0, 1.0))

    def fn(u, v):
        a = u * 2 * np.pi
        j = np.clip(np.round(v * (len(rows) - 1)).astype(int), 0, len(rows) - 1)
        h = np.array([r[0] for r in rows])[j]
        inner = np.array([r[1] for r in rows])[j]
        ring = np.cos(a)[:, None] * SIDE + np.sin(a)[:, None] * FWD
        lo, hi = np.full(len(a), 0.3), np.full(len(a), 2.4)
        for _ in range(30):
            mid = (lo + hi) / 2
            g = line_gap(ray(np.cos(mid)[:, None] * AX + np.sin(mid)[:, None] * ring, np.full(len(a), BASE_OFF)))
            lo, hi = np.where(g > 0, mid, lo), np.where(g > 0, hi, mid)
        phi = np.maximum(h, 0.03 if lod == 2 else 0.0) * lo
        # Generous boxy-plush ushanka crown fullness so hair.band never pokes through front/sides
        box_loft = np.sin(np.pi * np.clip(h, 0, 1)) * 0.026 + (1 - h) ** 1.4 * 0.026
        off = np.where(inner > 0.5, 0.026, BASE_OFF + box_loft)
        return ray(np.cos(phi)[:, None] * AX + np.sin(phi)[:, None] * ring, off)

    dome = surf(seg, len(rows) - 1, fn, wrap_u=True)
    ctr = C + AX * 0.09
    rad_n = dome["v"] - ctr
    rad_n /= np.maximum(np.linalg.norm(rad_n, axis=1, keepdims=True), 1e-12)
    surf_n = dome["n"]
    bad = np.linalg.norm(surf_n, axis=1) < 0.5
    surf_n[bad] = AX
    dome["n"] = (surf_n * 0.45 + rad_n * 0.55)
    dome["n"] /= np.maximum(np.linalg.norm(dome["n"], axis=1, keepdims=True), 1e-12)
    dome = fix_winding(dome)
    paint(dome, slot="hat", fam="shell")
    row = np.repeat(np.arange(len(rows)), seg)
    col = np.tile(np.arange(seg), len(rows))
    a_v = (col / seg) * 2 * np.pi
    inner = np.array([r[1] for r in rows])[row]
    # Subtle four-panel crown stitch shading
    seam = np.exp(-((np.sin(a_v * 2.0)) / 0.18) ** 2) * (1.0 - inner)
    dome["ao"] = np.where(inner > 0.5, 0.48, 1.0 - 0.16 * seam)
    return dome


def make_visor(lod):
    """Plush turned-up faux-fur forehead cuff sitting proudly above y = 0.228 (clear of brows!)."""
    pts = []
    for t in np.linspace(-1.0, 1.0, Q(9, 6, 4)):
        a = t * 1.05
        rr = 0.292 + 0.010 * np.cos(a)
        x = np.sin(a) * rr
        z = -0.015 + np.cos(a) * rr
        y = 0.288 - 0.020 * t * t                                  # bottom stays >= 0.288 - 0.020 - 0.052 = 0.216 > 0.212!
        rad_h = 0.052 * (1.0 - 0.26 * t * t)
        rad_t = 0.036 * (1.0 - 0.22 * t * t)
        nrm = A(np.sin(a), 0.15, np.cos(a))
        nrm /= np.linalg.norm(nrm)
        pts.append(((x, y, z), nrm, A(0.0, 1.0, 0.0), rad_t, rad_h, 2.4))
    import _rig as G
    vis, _, _ = G.loft(pts, Q(8, 6, 4), cap0=True, cap1=True)
    if lod == 0:
        wobble(vis, 0.005, 0.05, 31)
        G.recalc_normals(vis)
    paint(vis, slot="fluff", fam="wool")
    shade(vis, 0.78, 1.0, y0=0.22, y1=0.35)
    return vis


def make_flap(lod):
    """LEFT cozy fur-lined ear flap hanging warmly over the ear (outside the 55-deg front cone!)."""
    import _rig as G
    # Positioned at x >= 0.245, z centered at -0.025 (z/hypot(x,z) <= 0.22 << cos(55)=0.573)
    steps = [
        ((0.256, 0.195, -0.026), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0), 0.022, 0.068, 2.5),
        ((0.270, 0.115, -0.026), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0), 0.024, 0.066, 2.5),
        ((0.266, 0.035, -0.024), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0), 0.022, 0.058, 2.4),
        ((0.254, -0.025, -0.020), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0), 0.017, 0.040, 2.2),
    ]
    if lod == 1:
        steps = [steps[0], steps[1], steps[3]]
    elif lod == 2:
        steps = [steps[0], steps[3]]
    flap, _, _ = G.loft(steps, Q(8, 6, 4), cap0=True, cap1=True)
    # Outer shell in `hat` slot, thick inner & lower face in `fluff` wool fur!
    paint(flap, slot="hat", fam="shell")
    is_fur = (flap["v"][:, 0] < 0.260) | (flap["v"][:, 1] < 0.015)
    paint(flap, slot="fluff", fam="wool", where=is_fur)
    if lod == 0:
        wobble(flap, 0.003, 0.04, 41)
        G.recalc_normals(flap)
    shade(flap, 0.80, 1.0, y0=-0.03, y1=0.20)
    parts = [flap]
    if lod == 0:
        # Cute dangling chin-tie cord + pom bead at the flap tip
        cord = tube([(0.256, -0.030, -0.020), (0.250, -0.072, -0.016), (0.242, -0.105, -0.012)], [0.008, 0.007, 0.006], 4)
        paint(cord, slot="hat2", fam="wool")
        bead = ball((0.242, -0.112, -0.012), 0.014, 6, 4)
        paint(bead, slot="fluff", fam="wool")
        parts += [cord, bead]
    return join(parts)


def build(lod):
    dome = make_dome(lod)
    visor = make_visor(lod)
    flap_l = make_flap(lod)
    flap_r = flipx(flap_l)
    p = join(dome, visor, flap_l, flap_r)
    keep = p["ao"].copy()
    bake_ao(p, dist=0.10, rays=Q(32, 20, 12), strength=0.38)
    p["ao"] = p["ao"] * keep / np.maximum(keep.max(), 1e-9)
    return p


def sockets():
    top = C + AX * (R[1] + BASE_OFF + 0.022)
    return {"top": tuple(round(float(x), 4) for x in top)}
