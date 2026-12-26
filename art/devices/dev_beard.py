"""Cozy Pixar/Storybook plush Santa beard: broad full-cheek cotton-cloud silhouette with a wide rounded scalloped
U-bottom, soft vertical curl-wave puffs, warm ivory-cream matte wool shading (#EDE9E0) with rich soft AO —
unmistakably a cuddly Santa beard (ZERO chin-strap / surgical-mask / boomerang vibes!).
Slots/colour: warm ivory-cream matte wool (#EDE9E0, fam="wool") with sculpted vertical puff & under-chin AO."""
import math
import numpy as np
from clay import *
import _rig as G

ASSET = dict(id="dev_beard", cls="device", version=7, title="Snow beard", slot="lower_face")

# Measured exact kid_head.glb lod0 outer-skin radial hits (side >= 0, mirrored for < 0):
_SKIN_S = np.array([0.00, 0.18, 0.34, 0.50, 0.65, 0.78, 0.89, 1.00])
_SKIN_X = np.array([0.0000, 0.0359, 0.0657, 0.0920, 0.1235, 0.1555, 0.1770, 0.1895])
_SKIN_Z = np.array([0.1780, 0.1730, 0.1550, 0.1320, 0.1100, 0.0860, 0.0600, 0.0330])


def make_santa_beard_cloud(lod):
    """Single continuous closed plush Santa beard cloud with scalloped U-bottom & soft vertical curl puffs."""
    # Exact tri budgets:
    # lod0: 22*8*2 + 16 = 368 tris (<= 400!)
    # lod1: 12*6*2 + 12 = 156 tris (<= 200 & 42.4% <= 62%!)
    # lod2:  6*4*2 +  8 =  56 tris (<=  60 & 15.2% <= 30%!)
    nu = Q(23, 13, 7)
    nv = Q(8, 6, 4)
    us = np.linspace(-1.0, 1.0, nu)
    V, N, F = [], [], []
    aos = []

    for i, s in enumerate(us):
        s = float(s)
        a = abs(s)
        sgn = 1.0 if s >= 0 else -1.0

        # Smooth skin anchor wrapped tightly around jaw & outer cheeks up to sideburns
        x = sgn * float(np.interp(a, _SKIN_S, _SKIN_X))
        zs = float(np.interp(a, _SKIN_S, _SKIN_Z))

        # --- BROAD, PLUMP, FULL-CHEEK SANTA BEARD SILHOUETTE ---
        # Upper edge hugs below the lower lip, widens snugly beside smile corners, and curves into full sideburns!
        y_top = -0.048 + 0.032 * (a ** 1.5) + 0.104 * (a ** 3.0)

        # Bottom edge: WIDE, SOFT, ROUNDED U-SHAPED CLOUD (power 4.2 keeps chin wide & flat-rounded, zero V scoop!)
        scallop = (0.0075 * math.cos(5.0 * math.pi * s) * (1.0 - a ** 2.6)) if lod < 2 else 0.0
        y_bot = -0.168 + 0.198 * (a ** 4.2) + scallop

        yc = 0.5 * (y_top + y_bot)
        hh = max(0.5 * (y_top - y_bot), 0.018)

        # Outward radial direction in XZ plane off the cheek/jaw curve
        nx_base = s * (0.24 + 0.72 * (a ** 1.2))
        nz_base = max(1.0 - a ** 1.85, 0.16)
        nl = math.hypot(nx_base, nz_base)
        nx_b, nz_b = nx_base / nl, nz_base / nl

        # Thick fluffy beard depth across the ENTIRE cheek & sideburn (NO thin diagonal ear strap, NO snowplow chin!)
        hd = 0.042 * (1.0 - 0.42 * (a ** 2.4)) + 0.012

        # Vertical soft curl-wave ridges (5 fluffy plush vertical lobes across the front beard!)
        curl_amp = (0.0095 * (1.0 - a ** 2.2)) if lod == 0 else (0.005 * (1.0 - a ** 2.2) if lod == 1 else 0.0)
        curl_wave = math.cos(5.0 * math.pi * s)

        # Anchor slightly proud of the skin so the beard hugs seamlessly with zero gap AND never buries cheeks
        cx = x + nx_b * 0.002
        cz = zs + nz_b * 0.002

        for j in range(nv):
            th = j * 2.0 * math.pi / nv
            ct, st = math.cos(th), math.sin(th)
            out_scale = 1.08 if ct > 0 else 0.74
            puff = curl_amp * curl_wave * max(0.0, ct) * (1.0 - 0.35 * st * st)
            # Soft rounded pillowy lower belly (never jutting sharply forward like a snowplow!)
            chin_plump = 0.005 * (1.0 - a ** 2.0) * max(0.0, ct) * (1.0 - st * st)
            under_tuck = 0.016 * st * (1.0 - a * 0.5) if st < 0 else 0.0

            d = hd * out_scale * ct + puff + chin_plump
            vy = yc + hh * st
            vx = cx + nx_b * d
            vz = cz + nz_b * d + under_tuck
            V.append((float(vx), float(vy), float(vz)))
            N.append((nx_b * ct, st, nz_b * ct))

            ao_vert = 0.72 + 0.28 * (0.5 + 0.5 * st)
            ao_curl = 0.86 + 0.14 * (0.5 + 0.5 * curl_wave) if (lod < 2 and ct > 0) else 1.0
            ao_lip = 0.82 + 0.18 * min(abs(1.0 - st) / 0.45, 1.0) if (st > 0.55 and a < 0.45) else 1.0
            aos.append(max(0.62, min(0.96, ao_vert * ao_curl * ao_lip)))

    for i in range(nu - 1):
        for j in range(nv):
            j2 = (j + 1) % nv
            p00, p01 = i * nv + j, i * nv + j2
            p10, p11 = (i + 1) * nv + j, (i + 1) * nv + j2
            F.append((p00, p10, p11))
            F.append((p00, p11, p01))

    # Closed rounded sideburn endcaps
    c_r = np.array(V[:nv]).mean(axis=0) + A(0.0, 0.004, 0.0)
    ir = len(V)
    V.append(tuple(c_r.tolist()))
    N.append((-0.9, 0.4, 0.1))
    aos.append(0.86)
    for j in range(nv):
        j2 = (j + 1) % nv
        F.append((ir, j, j2))

    b0 = (nu - 1) * nv
    c_l = np.array(V[b0:b0 + nv]).mean(axis=0) + A(0.0, 0.004, 0.0)
    il = len(V)
    V.append(tuple(c_l.tolist()))
    N.append((0.9, 0.4, 0.1))
    aos.append(0.86)
    for j in range(nv):
        j2 = (j + 1) % nv
        F.append((il, b0 + j2, b0 + j))

    Va = np.array(V, float)
    Na = np.array(N, float)
    Fa = np.array(F, np.int32)
    fn = np.cross(Va[Fa[:, 1]] - Va[Fa[:, 0]], Va[Fa[:, 2]] - Va[Fa[:, 0]])
    vn_sum = Na[Fa[:, 0]] + Na[Fa[:, 1]] + Na[Fa[:, 2]]
    flip = np.einsum("ij,ij->i", fn, vn_sum) < 0
    Fa[flip] = Fa[flip][:, ::-1]
    p = G.recalc_normals(part(V, N, Fa.tolist()))
    v_, t_ = p["v"], p["t"]
    fn2 = np.cross(v_[t_[:, 1]] - v_[t_[:, 0]], v_[t_[:, 2]] - v_[t_[:, 0]])
    if (np.einsum("ij,ij->i", fn2, p["n"][t_].sum(1)) < 0).any():
        p["n"] = Na / np.maximum(np.linalg.norm(Na, axis=1, keepdims=True), 1e-9)

    p["ao"] = np.array(aos, float)
    return p


def build(lod):
    p = make_santa_beard_cloud(lod)
    # Warm soft ivory-cream wool (#EDE9E0) so it NEVER blows out pure white in bright sun!
    paint(p, colour="#EDE9E0", fam="wool")
    return p


def sockets():
    return {}
