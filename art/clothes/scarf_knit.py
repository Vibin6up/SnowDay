"""The default scarf: a chunky knitted ring round the neck, low under the chin and higher at the back, with a short
striped tail with a knot and a fringe on one side that swings on the `scarf` spring bone. Slots: accent, fluff (stripes)."""
import numpy as np
from clay import *
import _rig as G

ASSET = dict(id="scarf_knit", cls="legwear", version=2, title="Knitted scarf", slot="neck")


def build(lod):
    n, m = Q(16, 9, 5), Q(6, 4, 3)
    ring = [(np.sin(a) * 0.112, 1.288 - 0.036 * np.cos(a), -0.008 + np.cos(a) * 0.106) for a in np.linspace(0, 2 * np.pi, n, endpoint=False)]
    wrap = tube(ring, 0.042, m, closed=True)
    cy = 1.288 - 0.036 * np.cos(np.arctan2(wrap["v"][:, 0], wrap["v"][:, 2] + 0.008))
    wrap["v"][:, 1] = cy + (wrap["v"][:, 1] - cy) * 1.22                          # a wrapped band: taller than it is thick
    if lod == 0:                                                   # two turns of the scarf: a pressed line runs round the middle
        mid = np.abs(wrap["v"][:, 1] - cy) < 0.008
        wrap["ao"] = wrap["ao"] * np.where(mid & (np.hypot(wrap["v"][:, 0], wrap["v"][:, 2] + 0.008) > 0.12), 0.62, 1.0)
    paint(G.recalc_normals(wrap), slot="accent", fam="wool")
    pts = [(0.070, 1.285, 0.118), (0.082, 1.235, 0.146), (0.088, 1.170, 0.156), (0.090, 1.105, 0.158)]
    if lod == 2:
        pts = [pts[0], pts[2], pts[3]]
    tail = tube(pts, [0.036, 0.041, 0.042, 0.040][:len(pts)], Q(6, 5, 3))
    zc = np.interp(tail["v"][:, 1], [q[1] for q in pts][::-1], [q[2] for q in pts][::-1])
    tail["v"][:, 2] = zc + (tail["v"][:, 2] - zc) * 0.50                          # a flat knitted strip, not a sausage
    ty = tail["v"][:, 1]
    stripe = ((np.abs(ty - 1.150) < 0.016) | (np.abs(ty - 1.110) < 0.010)) * 1.0  # two crisp stripes near the end
    paint(tail, slot="accent", slot2="fluff", mix=stripe, fam="wool")
    parts = [wrap, G.recalc_normals(tail)]
    if lod < 2:                                                    # the knot the tail hangs from, and a fringe of three tassels
        knot = ball((0.074, 1.290, 0.118), 0.046, Q(8, 6), Q(5, 4))
        knot["v"][:, 2] = 0.118 + (knot["v"][:, 2] - 0.118) * 0.72
        parts.append(paint(knot, slot="accent", fam="wool"))
        for dx in ((-0.026, 0.0, 0.026) if lod == 0 else (-0.016, 0.016)):
            t_ = tube([(0.090 + dx, 1.108, 0.160), (0.090 + dx * 1.15, 1.062, 0.161)], [0.011, 0.007], Q(4, 3))
            paint(t_, slot="accent", fam="wool")
            t_["ao"] = t_["ao"] * 0.80                             # the fringe is the scarf's own wool, a shade deeper
            parts.append(t_)
    p = join(parts)
    sw = sstep(1.27, 1.19, p["v"][:, 1]) * (p["v"][:, 2] > 0.09) * (p["v"][:, 0] > 0.03)
    low = (p["v"][:, 1] < 1.262) & (p["v"][:, 2] > 0.09)
    weights(p, chest=np.where(low, 1 - sw, 0.8), neck=np.where(low, 0.0, 0.2), scarf=np.where(low, sw, 0.0))
    keep = p["ao"].copy()
    bake_ao(p, dist=0.10, rays=Q(24, 16, 12), strength=0.45)
    p["ao"] = p["ao"] * keep
    return p
