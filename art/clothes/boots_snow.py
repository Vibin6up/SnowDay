"""The default snow boots: chunky, round-toed, with a thick darker sole that stands proud, a welt line, a toe cap seam,
a strap with a buckle and a turned-down fleece cuff the trouser leg tucks into.
Each boot is one solid piece on its foot bone. Slots: boot (upper), fluff (cuff)."""
import numpy as np
from clay import *
import _rig as G

ASSET = dict(id="boots_snow", cls="legwear", version=2, title="Snow boots", slot="feet", covers=["footL", "footR"])


def build(lod):
    x = float(G.R["footL"][0])
    b = mesh(G.foot_field(True), (x - 0.11, -0.03, -0.15), (x + 0.11, 0.27, 0.22), Q(210, 84, 24), vox=Q(0.006, 0.007, 0.009))
    paint(b, slot="boot", fam="shell")
    y = b["v"][:, 1]
    sole = y < 0.030
    paint(b, "timber_dark", fam="clay", where=sole)
    b["v"][:, [0, 2]] += b["n"][:, [0, 2]] * (0.011 * sole)[:, None]              # a thick sole that stands proud of the upper all round: a real ledge
    b["v"][:, 1] = np.where(sole & (y > 0.012), 0.030, y)                         # with a flat top edge (the welt)
    G.recalc_normals(b)
    shade(b, 0.90, 1.0, 0.0, 0.12)
    if lod < 2:                                                    # the welt line, the toe cap seam and the strap seam: crisp lines of shade
        v = b["v"]
        b["ao"] = b["ao"] * (1 - 0.40 * np.exp(-((v[:, 1] - 0.040) / 0.007) ** 2))
        toe = np.exp(-((v[:, 2] - 0.085 - 0.9 * (v[:, 1] - 0.05)) / 0.008) ** 2) * (v[:, 1] > 0.04) * (v[:, 1] < 0.125)
        b["ao"] = b["ao"] * (1 - 0.30 * toe)
    parts = [b]
    if lod < 2:
        n = Q(10, 7)
        ring = [(x + np.sin(a) * 0.079, 0.224, -0.006 + np.cos(a) * 0.079) for a in np.linspace(0, 2 * np.pi, n, endpoint=False)]
        cuff = tube(ring, 0.033, Q(6, 4), closed=True)
        cuff["v"][:, 1] = 0.224 + (cuff["v"][:, 1] - 0.224) * 1.25               # a turned-down fleece cuff: a band, not a ring
        parts.append(paint(G.recalc_normals(cuff), slot="fluff", fam="wool"))
        if lod == 0:                                               # a strap across the instep with a buckle
            ang = np.linspace(-1.9, 1.9, 6)
            pts = [(x + np.sin(a) * 0.080, 0.128 + 0.012 * np.cos(a), 0.004 + np.cos(a) * 0.088) for a in ang]
            strap = tube(pts, 0.011, 4)
            paint(strap, "timber_dark", fam="clay")
            bk, _, _ = G.loft([((x + dx, 0.140, 0.093), (0, 0, 1.0), (0, 1.0, 0), 0.006, 0.016, 5.0) for dx in (-0.014, 0.014)], 4, phase=0.5)
            parts += [strap, paint(bk, "brass", fam="metal")]
    p = rigid(join(parts), "footL")
    keep = p["ao"].copy()
    bake_ao(p, dist=0.10, rays=Q(24, 16, 12), strength=0.45)
    p["ao"] = p["ao"] * (0.5 + 0.5 * keep)
    return G.both(p)
