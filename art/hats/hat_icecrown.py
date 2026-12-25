"""Frosted Glacier Ice Crown: sculpted crystalline glacier circlet ringed with seven dramatic
faceted crystal icicle spikes, a snow-frosted base rim, and a gleaming frost-diamond crest jewel.
Fit `perch`: sits cleanly atop the fit skull crown (hair shows its `perch` variant underneath).
Slots: hat (glacier-blue ice crystal circlet & spires), hat2 (frosted snow-white ice facets & rim)."""
import numpy as np
from clay import *
import _rig as G
import kitspec as K

ASSET = dict(id="hat_icecrown", cls="hat", version=1, title="Frosted glacier ice crown", slot="head_top", fit="perch")
CROWN = A(*K.HEAD_ANCHORS["crown"])                                # (0.0, 0.395, -0.015)
BASE_Y = float(CROWN[1]) + 0.022                                   # 0.417: clears fit skull & perch hair
BASE_Z = float(CROWN[2]) + 0.004
SPIKES = 7


def make_crystal_spire(height, rx, rz, tilt_out=0.14):
    """Crisp 4-faceted diamond crystal icicle spire rising along +Y (16 triangles!)."""
    # Cross section: sharp diamond prism tapering cleanly to a glacier crystal tip
    rings = [
        ((0.0, 0.000, 0.0), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0), rx * 0.85, rz * 0.85, 1.2),
        ((0.0, height * 0.28, height * tilt_out * 0.25), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0), rx, rz, 1.2),
        ((0.0, height * 0.72, height * tilt_out * 0.70), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0), rx * 0.55, rz * 0.55, 1.2),
        ((0.0, height, height * tilt_out), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0), rx * 0.08, rz * 0.08, 1.2),
    ]
    p, _, _ = G.loft(rings, 4, cap0=True, cap1=True)
    return p


def build(lod):
    r_bot = 0.126
    r_top = 0.144
    thick = 0.018
    seg = Q(21, 14, 7)                                             # multiple of 7 for crisp glacier wave alignment

    prof = [
        (r_bot - thick, 0.002, 0.0),
        (r_bot - 0.004, -0.005, 0.0),
        (r_bot + 0.010, 0.006, 0.0),
        (r_top + 0.004, 0.052, 1.0),
        (r_top - thick, 0.050, 1.0),
        (r_bot - thick, 0.002, 0.0),
    ] if lod < 2 else [
        (r_bot - thick, 0.002, 0.0),
        (r_bot + 0.010, 0.006, 0.0),
        (r_top + 0.004, 0.052, 1.0),
        (r_bot - thick, 0.002, 0.0),
    ]

    def fn(u, v):
        a = u * 2.0 * np.pi
        j = np.clip(np.round(v * (len(prof) - 1)).astype(int), 0, len(prof) - 1)
        rad = np.array([p[0] for p in prof])[j]
        y0 = np.array([p[1] for p in prof])[j]
        wk = np.array([p[2] for p in prof])[j]
        wave = (0.5 + 0.5 * np.cos(a * SPIKES)) ** 1.6
        front_lift = (np.maximum(0.0, np.cos(a)) ** 2) * 0.022
        y = BASE_Y + y0 + wk * (0.032 * wave + front_lift)
        x = np.sin(a) * rad
        z = BASE_Z + np.cos(a) * rad
        return np.stack([x, y, z], 1)

    band = surf(seg, len(prof) - 1, fn, wrap_u=True)
    band = fix_winding(G.recalc_normals(fix_winding(band)))
    paint(band, slot="hat", fam="ice")
    shade(band, 0.86, 1.0, y0=BASE_Y - 0.01, y1=BASE_Y + 0.14)
    parts = [band]

    # Frosted crystalline icicle spikes rising around the circlet
    spike_ks = range(SPIKES) if lod == 0 else ([0, 1, 6, 3, 4] if lod == 1 else [0, 2, 5])
    for k in spike_ks:
        a = k * 2.0 * np.pi / SPIKES
        ca = float(np.cos(a))
        # Tallest dramatic glacier spire right in front (k=0), graduated around the sides & back
        h = 0.172 if k == 0 else (0.132 if k in (1, 6) else 0.104)
        rx = 0.024 if k == 0 else 0.018
        rz = 0.018 if k == 0 else 0.014
        pr = r_top - thick * 0.35
        sx = float(np.sin(a) * pr)
        sz = BASE_Z + float(ca * pr)
        sy = BASE_Y + 0.044 + (0.018 if k == 0 else 0.004)
        spire = xf(make_crystal_spire(h, rx, rz, tilt_out=0.14), t=(sx, sy, sz), rot=(0.0, a, 0.0))
        paint(spire, slot="hat" if k % 2 == 0 else "hat2", fam="ice")
        shade(spire, 0.88, 1.0, y0=BASE_Y + 0.04, y1=BASE_Y + 0.24)
        parts.append(spire)

    # Frosted inner crystal frost shard flanking the main spire + snowy glacier rim trim (LOD0/1)
    if lod == 0:
        for sx in (1.0, -1.0):
            mini = xf(make_crystal_spire(0.115, 0.015, 0.013, tilt_out=0.18), t=(sx * 0.056, BASE_Y + 0.046, BASE_Z + r_top - 0.014), rot=(0.0, sx * 0.38, -sx * 0.14))
            paint(mini, slot="hat2", fam="ice")
            parts.append(mini)

        # Snow-frosted rim bead along the bottom edge of the glacier circlet
        r_ring = [
            (float(np.sin(a) * (r_bot + 0.008)), BASE_Y + 0.006, BASE_Z + float(np.cos(a) * (r_bot + 0.008)))
            for a in np.linspace(0.0, 2.0 * np.pi, 14, endpoint=False)
        ]
        frost = tube(r_ring, 0.010, 4, closed=True)
        paint(frost, slot="hat2", fam="snow")
        parts.append(frost)

    if lod < 2:
        # Radiant frosted ice-diamond brooch at the center of the forehead circlet
        gem = xf(ball((0.0, 0.0, 0.0), (0.020, 0.032, 0.014), 4, 3), t=(0.0, BASE_Y + 0.036, BASE_Z + r_bot + 0.014))
        paint(gem, slot="hat2", fam="ice")
        parts.append(gem)

    p = join(parts)
    p = xf(p, t=(0.0, -BASE_Y, -BASE_Z))
    p = xf(p, t=(0.0, BASE_Y, BASE_Z), rot=(-0.06, 0.0, 0.0))
    return p


def sockets():
    return {"top": (0.0, round(BASE_Y + 0.240, 4), round(BASE_Z, 4))}
