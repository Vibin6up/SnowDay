"""Sculpted Storybook Clay Crystal Frost Wings backpack (A-24): sweeping sculpted multi-feathered glacier-cyan &
pearl faceted ice fairy wings fanning gracefully from a central crystal heart clasp, catching bright Pixar sky-rim
sparkles (`ice` surface family), paired with frosted glacier-cyan contoured shoulder straps.
Origin is the `chest` bone frame (contract 2 & 9: wear_slots.back.frame = 'chest')."""
import math
import numpy as np
from clay import *
import _rig as G

ASSET = dict(id="pack_wings", cls="pack", version=1, title="Frost wings pack", slot="back")


def make_straps(lod):
    st_pts = [
        (0.032,  0.068, -0.200),
        (0.118,  0.184, -0.065),
        (0.130,  0.162,  0.062),
        (0.140,  0.060,  0.148),
        (0.172, -0.088,  0.060),
        (0.140, -0.092, -0.178),
        (0.028, -0.062, -0.200),
    ]
    if lod == 1:
        st_pts = [st_pts[i] for i in (0, 1, 3, 4, 6)]
    elif lod == 2:
        st_pts = [st_pts[i] for i in (0, 2, 6)]
    s_l = tube(st_pts, Q(0.015, 0.014, 0.013), Q(5, 4, 3), closed=False)
    paint(s_l, colour="#68B8E0", fam="shell")
    return [s_l, flipx(s_l)]


def make_feather(root_pt, tip_pt, w_max, th_max, arch_z, lod):
    """One sculpted faceted crystal ice feather blade tapering smoothly to a crystalline point."""
    p0, p1 = A(*root_pt), A(*tip_pt)
    axis = p1 - p0
    L = float(np.linalg.norm(axis))
    d = axis / max(L, 1e-9)
    # Cross-section axes: e_z perpendicular to wing plane (slightly tilted back), e_w across feather width
    e_z = A(0.0, 0.0, 1.0)
    e_w = np.cross(d, e_z)
    e_w /= max(float(np.linalg.norm(e_w)), 1e-9)
    e_z = np.cross(e_w, d)
    e_z /= max(float(np.linalg.norm(e_z)), 1e-9)

    ts = Q((0.0, 0.28, 0.62, 0.88, 1.0), (0.0, 0.42, 0.82, 1.0), (0.0, 0.52, 1.0))
    rings = []
    pw = Q(1.4, 1.9, 2.0)
    for t in ts:
        # Faceted diamond crystal taper: fullest around t=0.45, crisp crystalline tip at t=1
        if t <= 0.001:
            sc = 0.30
        elif t >= 0.999:
            sc = 0.12
        else:
            sc = max(0.14, math.sin(math.pow(t, 0.68) * math.pi))
        c = p0 + axis * t + A(0.0, 0.0, -arch_z * math.sin(t * math.pi))
        rings.append((c, e_z, e_w, th_max * sc, w_max * sc, pw))
    blade, _, _ = G.loft(rings, Q(6, 5, 4), cap0=True, cap1=True)
    blade = fix_winding(G.recalc_normals(blade))
    # Gradient paint from glacier ice_deep at root -> luminous pearl snow_lit at tips (all fam="ice")
    v = blade["v"]
    proj = np.clip(((v - p0) @ d) / max(L, 1e-9), 0.0, 1.0)
    c_root = A(*P.hx("#5CC2F0"))
    c_mid = A(*P.hx("#B8EBFF"))
    c_tip = A(*P.hx("#F2FAFF"))
    col = np.where(
        proj[:, None] < 0.55,
        c_root + (c_mid - c_root) * (proj[:, None] / 0.55),
        c_mid + (c_tip - c_mid) * ((proj[:, None] - 0.55) / 0.45),
    )
    paint(blade, colour=col, fam="ice")
    return blade


def build(lod):
    parts = []

    # 1. Central sculpted crystal spine clasp mount between the wings
    clasp_rows = [
        (-0.088, 0.030, 0.022, -0.195),
        ( 0.005, 0.062, 0.036, -0.205),
        ( 0.095, 0.032, 0.022, -0.195),
    ]
    if lod == 2:
        clasp_rows = [clasp_rows[0], clasp_rows[2]]
    c_rings = [((0.0, y, zc), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), hd, hw, 1.4) for y, hw, hd, zc in clasp_rows]
    clasp, _, _ = G.loft(c_rings, Q(8, 6, 4), cap0=True, cap1=True)
    paint(clasp, colour="ice", fam="ice")
    parts.append(clasp)

    # 2. Sweeping multi-feathered crystal frost wings (3 upper primary + 2 lower secondary blades per side)
    # Bounding span: x in [-0.49, +0.49] (~0.98 <= 1.2), y in [-0.26, +0.36] (~0.62 <= 1.2)!
    feathers_lod0 = [
        # (root, tip, half_width, half_thick, sweep_back_z)
        ((0.042,  0.048, -0.205), (0.485,  0.345, -0.340), 0.066, 0.020, 0.035),  # Upper primary 1 (tallest sweep)
        ((0.052,  0.022, -0.212), (0.455,  0.175, -0.355), 0.062, 0.018, 0.030),  # Upper primary 2
        ((0.050, -0.008, -0.214), (0.375,  0.018, -0.342), 0.054, 0.016, 0.025),  # Mid feather 3
        ((0.044, -0.035, -0.210), (0.315, -0.135, -0.315), 0.052, 0.016, 0.022),  # Lower trailing 4
        ((0.032, -0.058, -0.204), (0.215, -0.245, -0.285), 0.045, 0.014, 0.018),  # Lower inner 5
    ]
    if lod == 1:
        # 3 crisp blades per side on mid LOD
        feathers = [
            ((0.042,  0.045, -0.205), (0.480,  0.335, -0.340), 0.078, 0.020, 0.032),
            ((0.050,  0.005, -0.212), (0.425,  0.105, -0.350), 0.072, 0.018, 0.028),
            ((0.038, -0.042, -0.208), (0.285, -0.205, -0.305), 0.064, 0.016, 0.020),
        ]
    elif lod == 2:
        # 2 bold wing silhouettes per side on far LOD
        feathers = [
            ((0.042,  0.032, -0.205), (0.465,  0.295, -0.340), 0.092, 0.022, 0.024),
            ((0.038, -0.038, -0.208), (0.285, -0.195, -0.300), 0.072, 0.018, 0.018),
        ]
    else:
        feathers = feathers_lod0

    for root_pt, tip_pt, w_max, th_max, arch_z in feathers:
        f_l = make_feather(root_pt, tip_pt, w_max, th_max, arch_z, lod)
        parts += [f_l, flipx(f_l)]

    # 3. Contoured frosted-cyan shoulder straps
    parts += make_straps(lod)

    p = join(parts)
    bake_ao(p, dist=0.14, rays=Q(28, 18, 10), strength=0.30)
    smooth_ao(p, 1)
    shade(p, 0.88, 1.0, y0=-0.26, y1=0.35)
    return p


def sockets():
    return {"charm": (0.0, -0.105, -0.210)}
