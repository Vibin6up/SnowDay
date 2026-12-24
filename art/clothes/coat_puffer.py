"""The default winter coat: a short puffer jacket. Puffy bands across the body, a knitted hem and cuffs, a soft collar,
a front placket. Rigged to the kid skeleton; the sleeves are ball-jointed into the body (art/kid/_rig.py).
Slots: main (body), trim (hem, cuffs, collar, placket). A-23 replaces it with the full coat set on the same bones."""
import numpy as np
from clay import *
import _rig as G

ASSET = dict(id="coat_puffer", cls="coat", version=1, title="Puffer jacket", slot="torso",
             covers=["spine", "chest", "neck", "shoulderL", "shoulderR", "armL", "armR", "foreL", "foreR"])


def build(lod):
    seg = Q(16, 11, 7)
    # (y, half width, half depth, z centre): hem roll, three puffy bands with pressed seams between them, shoulders, collar base
    # (y, half width, half depth, z centre): hem band, then three puffy bands with a pressed seam between each
    rows = [(0.700, 0.120, 0.100, 0.004), (0.703, 0.196, 0.156, 0.004), (0.722, 0.208, 0.165, 0.004), (0.742, 0.206, 0.163, 0.005), (0.752, 0.192, 0.150, 0.005),
            (0.766, 0.212, 0.168, 0.006), (0.815, 0.220, 0.174, 0.007), (0.868, 0.218, 0.172, 0.008), (0.904, 0.210, 0.166, 0.008), (0.918, 0.192, 0.151, 0.008),
            (0.932, 0.208, 0.163, 0.008), (0.985, 0.212, 0.165, 0.007), (1.035, 0.208, 0.160, 0.005), (1.066, 0.200, 0.153, 0.004), (1.080, 0.183, 0.139, 0.003),
            (1.094, 0.198, 0.149, 0.002), (1.150, 0.198, 0.144, -0.001), (1.210, 0.187, 0.130, -0.004), (1.262, 0.164, 0.113, -0.006), (1.305, 0.124, 0.096, -0.008),
            (1.336, 0.084, 0.082, -0.008)]
    SEAMS = (0.752, 0.918, 1.080)
    if lod == 1:
        rows = [r for i, r in enumerate(rows) if i not in (2, 6, 8, 11, 13, 16, 18)]
    if lod == 2:
        rows = [rows[i] for i in (1, 6, 11, 16, 20)]
        SEAMS = ()
    body = G.trunk(rows, seg, pw=2.6)
    v = body["v"]
    hem = v[:, 1] < 0.753
    paint(body, slot="main", fam="clay")
    paint(body, slot="trim", fam="wool", where=hem)
    G.trunk_weights(body, hem_follows_thighs=0.5)
    arm, s = G.sleeve(lod, 1.0, quilt=1.0 if lod < 2 else 0.0)
    paint(arm, slot="main", fam="clay")
    paint(arm, slot="trim", fam="wool", where=s > 0.449)
    arm["ao"] = arm["ao"] * (1 - 0.16 * np.exp(-((s - 0.452) / 0.010) ** 2))
    arms = G.both(arm)
    parts = [body, arms]
    if lod < 2:                                                    # a soft stand-up collar the chin tucks into, and the zip strip
        n = Q(14, 10)
        ring = [(np.sin(a) * 0.098, 1.335 - 0.020 * np.cos(a), -0.012 + np.cos(a) * 0.092) for a in np.linspace(0, 2 * np.pi, n, endpoint=False)]
        collar = tube(ring, 0.034, Q(6, 5), closed=True)
        paint(collar, slot="trim", fam="wool")
        weights(collar, chest=0.75, neck=0.25)
        ys = [0.760, 0.850, 0.920, 1.010, 1.080, 1.170, 1.240, 1.300]
        full = [r for r in rows if min(abs(r[0] - sy) for sy in SEAMS) > 0.012]      # the strip lies on the puffs and bridges the seams
        zf = np.interp(ys, [r[0] for r in full], [r[2] + r[3] for r in full]) + 0.002
        strip = tube([(0.0, y, z) for y, z in zip(ys, zf)], 0.013, Q(5, 4))
        strip["v"][:, 0] *= 1.25
        paint(strip, slot="trim", fam="wool")
        G.trunk_weights(strip, hem_follows_thighs=0.5)
        parts += [collar, strip]
    p = join(parts)
    bake_ao(p, dist=0.16, rays=Q(48, 32, 16), strength=0.50)
    smooth_ao(p, 2)
    if SEAMS:
        seam = sum(np.exp(-((p["v"][:, 1] - sy) / 0.011) ** 2) for sy in SEAMS) * (np.abs(p["v"][:, 0]) < 0.24) * (np.abs(p["v"][:, 0]) > 0.02)
        p["ao"] = p["ao"] * (1 - 0.42 * np.clip(seam, 0, 1))
    return p


def sockets():
    return {"hood": (0.0, 1.33, -0.10)}
