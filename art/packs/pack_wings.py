"""Sculpted Storybook Clay Crystal Frost Wings backpack (A-24): sweeping multi-feathered glacier-cyan & pearl
faceted ice wings anchored into a sculpted spine-hugging central harness mounting plate & crystal heart clasp,
paired with frosted glacier-cyan ergonomic shoulder straps anchored straight into the mounting plate.
Origin is the `chest` bone frame (contract 2 & 9: wear_slots.back.frame = 'chest')."""
import math
import os
import sys
import numpy as np
from clay import *
import _rig as G

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _pack as PK

ASSET = dict(id="pack_wings", cls="pack", version=2, title="Frost wings pack", slot="back")


def make_feather(root_pt, tip_pt, w_max, th_max, arch_z, lod):
    p0, p1 = A(*root_pt), A(*tip_pt)
    axis = p1 - p0
    L = float(np.linalg.norm(axis))
    d = axis / max(L, 1e-9)
    e_z = A(0.0, 0.0, 1.0)
    e_w = np.cross(d, e_z)
    e_w /= max(float(np.linalg.norm(e_w)), 1e-9)
    e_z = np.cross(e_w, d)
    e_z /= max(float(np.linalg.norm(e_z)), 1e-9)

    ts = Q((0.0, 0.28, 0.62, 0.88, 1.0), (0.0, 0.42, 0.82, 1.0), (0.0, 0.52, 1.0))
    rings = []
    pw = Q(1.4, 1.9, 2.0)
    for t in ts:
        if t <= 0.001:
            sc = 0.34
        elif t >= 0.999:
            sc = 0.12
        else:
            sc = max(0.14, math.sin(math.pow(t, 0.68) * math.pi))
        c = p0 + axis * t + A(0.0, 0.0, -arch_z * math.sin(t * math.pi))
        rings.append((c, e_z, e_w, th_max * sc, w_max * sc, pw))
    blade, _, _ = G.loft(rings, Q(5, 4, 3), cap0=True, cap1=True)
    blade = fix_winding(G.recalc_normals(blade))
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

    # 1. Clear spine-hugging central harness mounting plate (curved flush against coat back!)
    parts.append(PK.backing_plate(lod, hw=0.104, y0=-0.108, y1=0.108, depth=0.040, colour="#4A8EB8", fam="shell", sink=0.018))

    # Sculpted crystal diamond/heart clasp crowning the center mounting plate
    clasp_rows = [
        (-0.088, 0.036, 0.022, -0.184),
        ( 0.004, 0.068, 0.034, -0.194),
        ( 0.092, 0.034, 0.022, -0.180),
    ]
    if lod == 2:
        clasp_rows = [clasp_rows[0], clasp_rows[2]]
    c_rings = [((0.0, y, zc), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), hd, hw, 1.4) for y, hw, hd, zc in clasp_rows]
    clasp, _, _ = G.loft(c_rings, Q(8, 6, 3), cap0=True, cap1=True)
    paint(clasp, colour="ice", fam="ice")
    parts.append(clasp)

    # 2. Sweeping multi-feathered crystal frost wings rooted straight INTO the central mounting plate
    feathers_lod0 = [
        ((0.040,  0.048, -0.182), (0.475,  0.340, -0.320), 0.066, 0.020, 0.035),
        ((0.048,  0.022, -0.188), (0.445,  0.172, -0.334), 0.062, 0.018, 0.030),
        ((0.048, -0.008, -0.190), (0.365,  0.016, -0.322), 0.054, 0.016, 0.025),
        ((0.042, -0.035, -0.186), (0.305, -0.132, -0.296), 0.052, 0.016, 0.022),
        ((0.030, -0.058, -0.182), (0.208, -0.238, -0.268), 0.045, 0.014, 0.018),
    ]
    if lod == 1:
        feathers = [
            ((0.040,  0.045, -0.182), (0.470,  0.330, -0.320), 0.078, 0.020, 0.032),
            ((0.048,  0.005, -0.188), (0.415,  0.102, -0.328), 0.072, 0.018, 0.028),
            ((0.036, -0.042, -0.184), (0.278, -0.198, -0.285), 0.064, 0.016, 0.020),
        ]
    elif lod == 2:
        feathers = [
            ((0.040,  0.032, -0.182), (0.455,  0.290, -0.320), 0.092, 0.022, 0.024),
            ((0.036, -0.038, -0.184), (0.278, -0.188, -0.282), 0.072, 0.018, 0.018),
        ]
    else:
        feathers = feathers_lod0

    for root_pt, tip_pt, w_max, th_max, arch_z in feathers:
        f_l = make_feather(root_pt, tip_pt, w_max, th_max, arch_z, lod)
        parts += [f_l, flipx(f_l)]

    # 3. Ergonomic frosted-cyan shoulder straps anchored directly into the central mounting plate
    parts += PK.make_straps(lod, top_anchor=(0.068, 0.088), bot_anchor=(0.068, -0.088), colour="#68B8E0", fam="shell")

    p = join(parts)
    bake_ao(p, dist=0.14, rays=Q(28, 18, 10), strength=0.30)
    smooth_ao(p, 1)
    shade(p, 0.88, 1.0, y0=-0.26, y1=0.35)
    return p


def sockets():
    return {"charm": (0.0, -0.105, -0.195)}
