"""The default mittens: a thumb and one soft finger block, with a ribbed cuff that sits inside the coat sleeve.
Each is one solid piece on its hand bone. Shapes h_gripL / h_gripR close the hand round a snowball, a rod or a rope
(the held thing sits on the body's handL / handR socket). Slots: mitten, trim (cuff)."""
import numpy as np
from clay import *
import _rig as G

ASSET = dict(id="mitts_wool", cls="legwear", version=2, title="Wool mittens", slot="hands", covers=["handL", "handR"])


def build(lod):
    W = G.R["handL"]
    m = mesh(G.hand_field(1.2, True), W - 0.17, W + 0.17, Q(150, 64, 18), vox=Q(0.0045, 0.0055, 0.007))
    a = (m["v"] - W) @ G.ARM_D
    paint(m, slot="mitten", fam="wool")
    paint(m, slot="trim", fam="wool", where=a < 0.006)
    m["ao"] = m["ao"] * (1 - 0.30 * np.exp(-((a - 0.010) / 0.006) ** 2))          # the seam where mitten meets cuff
    rigid(m, "handL")
    if lod < 2:
        cuff = G.rib_cuff(lod, s0=G.UP_ARM + G.FORE - 0.034, s1=G.UP_ARM + G.FORE + 0.012, rad=0.058, ribs=Q(10, 6))
        paint(cuff, slot="trim", fam="wool")
        rigid(cuff, "handL")
        m = join(m, cuff)
    add_morph(m, "h_gripL", lambda v: G.w_grip(v, 1.2))
    bake_ao(m, dist=0.06, rays=Q(24, 16, 12), strength=0.40)
    return G.both(m)
