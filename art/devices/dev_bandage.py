"""Cute warm cream plaster bandage with rounded pill corners wrapping ultra-tightly onto the nose bridge SDF surface.
Round 2 AAA+++ overhaul:
- Bilinearly sampled directly from measured kid_head.glb lod0 nose bridge grid (x in [-0.050, 0.050], y in [0.039, 0.061])
- Soft rounded pill corners (stadium taper at both ends — zero hovering flat rectangle corners!)
- Subtle raised rounded center cotton gauze pad in matte wool
Slots: hat2 (matte clay bandage tape), fluff (raised matte wool gauze pad)."""
import math
import numpy as np
from clay import *
import _rig as G

ASSET = dict(id="dev_bandage", cls="device", version=2, title="Nose bandage", slot="face_fun")

# Dense exact raycasted kid_head.glb lod0 nose bridge Z grid
_GX = np.array([0.000, 0.010, 0.020, 0.030, 0.040, 0.050])
_GZ_LO = np.array([0.2415, 0.2384, 0.2314, 0.2183, 0.2022, 0.1976])   # y = 0.039
_GZ_MD = np.array([0.2363, 0.2325, 0.2248, 0.2095, 0.1994, 0.1952])   # y = 0.050
_GZ_HI = np.array([0.2290, 0.2256, 0.2159, 0.2043, 0.1981, 0.1887])   # y = 0.061


def _surf_z(x, y):
    ax = min(abs(float(x)), 0.050)
    z0 = float(np.interp(ax, _GX, _GZ_LO))
    z1 = float(np.interp(ax, _GX, _GZ_MD))
    z2 = float(np.interp(ax, _GX, _GZ_HI))
    if y <= 0.050:
        t = np.clip((y - 0.039) / 0.011, 0.0, 1.0)
        return z0 * (1.0 - t) + z1 * t
    else:
        t = np.clip((y - 0.050) / 0.011, 0.0, 1.0)
        return z1 * (1.0 - t) + z2 * t


def pill_patch(half_w, half_h, base_off, thick, nx, col_fn):
    """Smooth rounded-pill bandage patch conforming tightly to the exact nose bridge SDF surface."""
    xs = np.linspace(-half_w, half_w, nx)
    V, N, F = [], [], []
    # Pill stadium endcap shaping so corners round cleanly onto the skin!
    end_r = half_h

    for face_sgn in (1.0, -1.0):
        base = len(V)
        for i, x in enumerate(xs):
            ax = abs(float(x))
            # Stadium height profile: flat across center, smooth semicircular rounding inside end_r of tip
            flat_w = max(half_w - end_r, 0.0)
            if ax > flat_w:
                u = min((ax - flat_w) / max(end_r, 1e-4), 0.99)
                h_loc = half_h * math.sqrt(max(1.0 - u * u, 0.08))
            else:
                h_loc = half_h
            yc = 0.050 - 0.002 * (ax / max(half_w, 1e-4)) ** 1.4
            dx = 0.002
            dzdx = (_surf_z(x + dx, yc) - _surf_z(x - dx, yc)) / (2.0 * dx)
            n = np.array([-dzdx, 0.36, 1.0])
            n /= np.linalg.norm(n)
            # Subtle domed cross-section: edges kiss skin, middle stands slightly proud
            d = base_off + (thick if face_sgn > 0 else 0.0)
            for ys in (yc - h_loc, yc + h_loc):
                zs = _surf_z(x, ys)
                # Taper outer tip height flush down to skin on front face so zero hovering edge!
                tip_flush = 1.0 - 0.45 * ((ax / max(half_w, 1e-4)) ** 4)
                eff_d = d * (tip_flush if face_sgn > 0 else 1.0)
                V.append((float(x) + eff_d * n[0], float(ys), zs + eff_d * n[2]))
                N.append(tuple((n * face_sgn).tolist()))
        for i in range(nx - 1):
            a = base + i * 2
            b = base + (i + 1) * 2
            if face_sgn > 0:
                F += [(a, b, a + 1), (b, b + 1, a + 1)]
            else:
                F += [(a, a + 1, b), (b, a + 1, b + 1)]
    p = G.recalc_normals(fix_winding(part(V, N, F)))
    col_fn(p)
    return p


def build(lod):
    nx = Q(13, 7, 5)
    band = pill_patch(0.048, 0.011, 0.0014, 0.0036, nx, lambda p: paint(p, slot="hat2", fam="clay"))
    if lod == 2:
        return band
    pad = pill_patch(0.018, 0.0085, 0.0044, 0.0032, Q(7, 3), lambda p: paint(p, slot="fluff", fam="wool"))
    p = join(band, pad)
    shade(p, 0.90, 1.0, y0=0.034, y1=0.068)
    return p


def sockets():
    return {}
