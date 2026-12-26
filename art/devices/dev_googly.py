"""Comical oversized googly cartoon eyes: silky-smooth 16-sided hemisphere white domes, perfectly circular
glossy JET-BLACK pupils with crisp tiny white specular catchlight dots, and deep widened opaque rim shrouds
completely sealing the outer eyelash flicks from every angle (front, 3/4, side).
Strictly inside contract.fit.glasses_box: (-0.235, 0.030, 0.020) .. (0.235, 0.165, 0.275)."""
import math
import numpy as np
from clay import *
import _rig as G

ASSET = dict(id="dev_googly", cls="device", version=4, title="Googly eyes", slot="eyes")

EYE_X = 0.098
EYE_Y = 0.094
BASE_Z = 0.194
YAW = 0.32
RX = 0.067
RY = 0.059
RZ = 0.024


def _rot_y_about(p, cx, cz, ang):
    ca, sa = math.cos(ang), math.sin(ang)
    pts = p["v"]
    dx, dz = pts[:, 0] - cx, pts[:, 2] - cz
    pts[:, 0] = cx + dx * ca + dz * sa
    pts[:, 2] = cz - dx * sa + dz * ca
    nrm = p["n"]
    nx, nz = nrm[:, 0].copy(), nrm[:, 2].copy()
    nrm[:, 0] = nx * ca + nz * sa
    nrm[:, 2] = -nx * sa + nz * ca
    return p


def make_front_hemisphere(cx, cy, cz, rx, ry, rz, seg, rings):
    V, N, F = [], [], []
    V.append((cx, cy, cz + rz))
    N.append((0.0, 0.0, 1.0))
    for r in range(1, rings + 1):
        phi = (r / rings) * (math.pi * 0.5)
        sp, cp = math.sin(phi), math.cos(phi)
        for i in range(seg):
            a = i * 2.0 * math.pi / seg
            ca, sa = math.cos(a), math.sin(a)
            V.append((cx + rx * sp * ca, cy + ry * sp * sa, cz + rz * cp))
            nx, ny, nz = sp * ca / max(rx, 1e-4), sp * sa / max(ry, 1e-4), cp / max(rz, 1e-4)
            ln = math.sqrt(nx * nx + ny * ny + nz * nz) or 1.0
            N.append((nx / ln, ny / ln, nz / ln))
    for i in range(seg):
        F.append((0, 1 + i, 1 + (i + 1) % seg))
    for r in range(rings - 1):
        b0 = 1 + r * seg
        b1 = 1 + (r + 1) * seg
        for i in range(seg):
            i2 = (i + 1) % seg
            F.append((b0 + i, b1 + i, b1 + i2))
            F.append((b0 + i, b1 + i2, b0 + i2))
    return G.recalc_normals(fix_winding(part(V, N, F)))


def make_disc_on_dome(cx, cy, cz, r, dome_rz, dome_rx, dome_ry, pdx, pdy, seg, lift, colour, fam):
    """Smooth circular disc conforming tightly to the curved front hemisphere dome."""
    V, N, F = [], [], []

    def z_on(x, y):
        t = (x / dome_rx) ** 2 + (y / dome_ry) ** 2
        return cz + dome_rz * math.sqrt(max(1.0 - min(t, 0.98), 0.0)) + lift

    V.append((cx + pdx, cy + pdy, z_on(pdx, pdy) + 0.0014))
    N.append((0.0, 0.0, 1.0))
    for i in range(seg):
        a = i * 2.0 * math.pi / seg
        lx, ly = pdx + math.cos(a) * r, pdy + math.sin(a) * r
        V.append((cx + lx, cy + ly, z_on(lx, ly)))
        N.append((math.cos(a) * 0.22, math.sin(a) * 0.22, 0.975))
    for i in range(seg):
        F.append((0, 1 + i, 1 + (i + 1) % seg))
    p = G.recalc_normals(fix_winding(part(V, N, F)))
    paint(p, colour=colour, fam=fam)
    return p


def make_eyecup_shroud(cx, cy, cz, rx, ry, depth_back, seg, sx):
    """Deep widened opaque eyecup shroud sealing outer eyelash wing [0.157, 0.117, 0.132] completely."""
    V, N, F = [], [], []
    for ring_i in (0, 1):
        for i in range(seg):
            a = i * 2.0 * math.pi / seg
            ct, st = math.cos(a), math.sin(a)
            outer = max(0.0, sx * ct)
            upper = max(0.0, st)
            # Subtle flare along upper-outer corner to swallow the winged lash flick cleanly in 3/4 & side!
            flare = 1.0 + (0.14 * outer * (0.35 + 0.65 * upper) if ring_i == 1 else 0.0)
            sc = (1.008 if ring_i == 0 else 1.035) * flare
            lx = ct * rx * sc
            ly = st * ry * sc
            lz = -0.0008 if ring_i == 0 else -(depth_back + 0.046 * outer)
            V.append((cx + lx, cy + ly, cz + lz))
            N.append((ct, st, 0.12 if ring_i == 0 else 0.0))
    for i in range(seg):
        j = (i + 1) % seg
        F.append((i, seg + j, j))
        F.append((i, seg + i, seg + j))
    p = G.recalc_normals(fix_winding(part(V, N, F)))
    paint(p, slot="accent", fam="clay")
    return p


def build(lod):
    # Exact tri budgets:
    # lod0: 2 x (hemisphere 16*7=112 + pupil 16 + catchlight 6 + shroud 16*2=32) = 332 tris (<= 400!)
    # lod1: 2 x (hemisphere 10*5=50  + pupil 10 + catchlight 4 + shroud 10*2=20) = 168 tris (<= 200 & 50.6% <= 62%!)
    # lod2: 2 x (hemisphere  6*3=18  + pupil  6)                                =  48 tris (<=  60 & 14.5% <= 30%!)
    d_seg = Q(16, 10, 6)
    d_rings = Q(4, 3, 2)
    p_seg = Q(16, 10, 6)
    c_seg = Q(6, 4, 0)
    s_seg = Q(16, 10, 0)
    parts = []

    configs = [
        ( 1.0, -0.010,  0.008),   # left pupil looking slightly up-inward
        (-1.0, -0.012, -0.007),   # right pupil looking slightly down-outward
    ]
    for sx, pdx, pdy in configs:
        cx = sx * EYE_X
        ang = sx * YAW

        dome = make_front_hemisphere(cx, EYE_Y, BASE_Z, RX, RY, RZ, d_seg, d_rings)
        paint(dome, colour="eye_white", fam="gloss")
        parts.append(_rot_y_about(dome, cx, BASE_Z, ang))

        # Glossy jet-black circular pupil (NOT charcoal-purple ink!)
        pupil = make_disc_on_dome(cx, EYE_Y, BASE_Z, 0.021, RZ, RX, RY, pdx, pdy, p_seg, 0.0024, "#070709", "gloss")
        parts.append(_rot_y_about(pupil, cx, BASE_Z, ang))

        # Crisp pure-white Pixar specular catchlight dot on upper-left of each pupil
        if c_seg > 0:
            glint = make_disc_on_dome(cx, EYE_Y, BASE_Z, 0.0058, RZ, RX, RY, pdx - 0.0068, pdy + 0.0072, c_seg, 0.0044, "#FFFFFF", "gloss")
            parts.append(_rot_y_about(glint, cx, BASE_Z, ang))

        if s_seg > 0:
            shroud = make_eyecup_shroud(cx, EYE_Y, BASE_Z, RX, RY, 0.022, s_seg, sx)
            parts.append(_rot_y_about(shroud, cx, BASE_Z, ang))

    p = join(parts)
    p["v"][:, 0] = np.clip(p["v"][:, 0], -0.232, 0.232)
    p["v"][:, 1] = np.clip(p["v"][:, 1], 0.032, 0.163)
    p["v"][:, 2] = np.clip(p["v"][:, 2], 0.024, 0.272)
    shade(p, 0.90, 1.0, y0=0.034, y1=0.156)
    return p


def sockets():
    return {}
