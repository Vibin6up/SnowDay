"""The default snow trousers: a rounded seat and two padded legs with a soft knee. Rigged; the legs are ball-jointed
into the seat so sitting keeps its volume. Slot: legs."""
import numpy as np
from clay import *
import _rig as G

ASSET = dict(id="legs_snowpants", cls="legwear", version=1, title="Snow trousers", slot="legs", covers=["hips", "thighL", "thighR", "shinL", "shinR"])


def build(lod):
    seg = Q(14, 9, 5)
    rows = [(0.664, 0.050, 0.060), (0.684, 0.124, 0.108), (0.730, 0.172, 0.134), (0.790, 0.184, 0.142), (0.850, 0.178, 0.138), (0.895, 0.160, 0.124), (0.905, 0.100, 0.085)]
    if lod == 2:
        rows = [rows[i] for i in (1, 3, 5)]
    seat = G.trunk(rows, seg, pw=2.5, z0=0.002)
    weights(seat, hips=1.0)
    lg, s = G.leg(lod, 1.0)
    p = join(seat, G.both(lg))
    paint(p, slot="legs", fam="clay")
    bake_ao(p, dist=0.14, rays=Q(48, 32, 16), strength=0.5)
    smooth_ao(p, 2)
    return p
