"""The default snow trousers: a rounded seat and two padded legs with a soft knee, a knee panel,
a pressed hem seam over the boot and two pocket slits. Rigged; the legs are ball-jointed
into the seat so sitting keeps its volume. Slot: legs."""
import numpy as np
from clay import *
import _rig as G

ASSET = dict(id="legs_snowpants", cls="legwear", version=2, title="Snow trousers", slot="legs", covers=["hips", "thighL", "thighR", "shinL", "shinR"])


def build(lod):
    seg = Q(14, 9, 5)
    rows = [(0.664, 0.050, 0.060), (0.684, 0.124, 0.108), (0.730, 0.172, 0.134), (0.790, 0.184, 0.142), (0.850, 0.178, 0.138), (0.895, 0.160, 0.124), (0.905, 0.100, 0.085)]
    if lod == 2:
        rows = [rows[i] for i in (1, 3, 5)]
    seat = G.trunk(rows, seg, pw=2.5, z0=0.002)
    weights(seat, hips=1.0)
    lg, s = G.leg(lod, 1.0, grooves=(0.520,))                      # a pressed hem seam above the boot; the cuff below it stands a little proud
    cuffed = s > 0.528
    if lod < 2:
        ax = lg["v"][:, [0, 2]] - A(float(G.R["thighL"][0]), 0.0)
        lg["v"][:, [0, 2]] += ax * (0.065 * cuffed)[:, None]
        G.recalc_normals(lg)
    p = join(seat, G.both(lg))
    paint(p, slot="legs", fam="shell")
    bake_ao(p, dist=0.14, rays=Q(64, 32, 16), strength=0.36)
    smooth_ao(p, 3)
    if lod < 2:                                                    # stitched lines: the knee panel (above and below the knee), the hem, the fly, two slanted pocket slits
        v = p["v"]
        sl = float(G.R["thighL"][1]) - v[:, 1]
        legs = np.abs(v[:, 0]) > 0.02
        front = v[:, 2] > 0.02
        for at, w_, d_ in ((0.265, 0.007, 0.30), (0.450, 0.007, 0.30), (0.520, 0.005, 0.45)):
            p["ao"] = p["ao"] * (1 - d_ * np.exp(-((sl - at) / w_) ** 2) * legs * (front if at < 0.5 else 1.0))
        pocket = np.exp(-(((np.abs(v[:, 0]) - 0.150) + (v[:, 1] - 0.800) * 0.55) / 0.007) ** 2) * (v[:, 1] > 0.745) * (v[:, 1] < 0.86) * front
        p["ao"] = p["ao"] * (1 - 0.34 * pocket)
    return p
