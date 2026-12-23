"""The default snow boots: chunky, round-toed, with a darker sole and a fleece cuff the trouser leg tucks into.
Each boot is one solid piece on its foot bone. Slots: boot (upper), fluff (cuff)."""
import numpy as np
from clay import *
import _rig as G

ASSET = dict(id="boots_snow", cls="legwear", version=1, title="Snow boots", slot="feet", covers=["footL", "footR"])


def build(lod):
    x = float(G.R["footL"][0])
    b = mesh(G.foot_field(True), (x - 0.11, -0.03, -0.15), (x + 0.11, 0.27, 0.22), Q(190, 80, 24), vox=Q(0.006, 0.007, 0.009))
    paint(b, slot="boot", fam="clay")
    sole = b["v"][:, 1] < 0.026
    paint(b, "timber_dark", fam="clay", where=sole)
    b["v"][:, [0, 2]] += b["n"][:, [0, 2]] * (0.005 * sole)[:, None]              # the sole stands a little proud of the upper
    shade(b, 0.86, 1.0, 0.0, 0.12)
    parts = [b]
    if lod < 2:
        n = Q(10, 7)
        ring = [(x + np.sin(a) * 0.074, 0.222, -0.006 + np.cos(a) * 0.074) for a in np.linspace(0, 2 * np.pi, n, endpoint=False)]
        cuff = wobble(tube(ring, 0.030, Q(6, 4), closed=True), 0.004, 0.03, 7)
        parts.append(paint(cuff, slot="fluff", fam="wool"))
    p = rigid(join(parts), "footL")
    bake_ao(p, dist=0.10, rays=Q(24, 16, 12), strength=0.5)
    return G.both(p)
