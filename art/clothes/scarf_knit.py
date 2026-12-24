"""The default scarf: a chunky knitted ring round the neck, low under the chin and higher at the back, with a short
striped tail on one side that swings on the `scarf` spring bone. Slots: accent, fluff (stripes)."""
import numpy as np
from clay import *
import _rig as G

ASSET = dict(id="scarf_knit", cls="legwear", version=1, title="Knitted scarf", slot="neck")


def build(lod):
    n, m = Q(14, 8, 5), Q(6, 4, 3)
    ring = [(np.sin(a) * 0.112, 1.288 - 0.036 * np.cos(a), -0.008 + np.cos(a) * 0.106) for a in np.linspace(0, 2 * np.pi, n, endpoint=False)]
    wrap = tube(ring, 0.044, m, closed=True)
    paint(wrap, slot="accent", fam="wool")
    weights(wrap, chest=0.8, neck=0.2)
    pts = [(0.070, 1.285, 0.118), (0.082, 1.235, 0.146), (0.088, 1.170, 0.156), (0.090, 1.105, 0.158)]
    if lod == 2:
        pts = [pts[0], pts[2], pts[3]]
    tail = tube(pts, [0.036, 0.040, 0.040, 0.034][:len(pts)], Q(6, 5, 3))
    tail["v"][:, 2] = 0.10 + (tail["v"][:, 2] - 0.10) * 1.0
    zc = np.interp(tail["v"][:, 1], [q[1] for q in pts][::-1], [q[2] for q in pts][::-1])
    tail["v"][:, 2] = zc + (tail["v"][:, 2] - zc) * 0.55                          # a flat knitted strip, not a sausage
    stripe = (np.abs(tail["v"][:, 1] - 1.135) < 0.022) * 1.0
    paint(tail, slot="accent", slot2="fluff", mix=stripe, fam="wool")
    sw = sstep(1.27, 1.19, tail["v"][:, 1])
    weights(tail, chest=1 - sw, scarf=sw)
    p = join(wrap, G.recalc_normals(tail))
    wobble(p, 0.003, 0.05, 17)
    bake_ao(p, dist=0.10, rays=Q(24, 16, 12), strength=0.5)
    return p
