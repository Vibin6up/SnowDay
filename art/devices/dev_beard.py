"""Fluffy snow-white winter beard framing the chin and lower jawline.
Head space: chin bottom around (0, -0.097, 0.127), jaw wrapping out to |x| ≈ 0.145, z ≈ 0.08.
Slots: fluff (soft sculpted beard tufts)."""
import math
from clay import *

ASSET = dict(id="dev_beard", cls="device", version=1, title="Snow beard", slot="lower_face")


def build(lod):
    if lod == 2:
        # Ultra-light lod2 plush beard shell (<= 60 tris)
        b_mid = ball((0.0, -0.095, 0.168), (0.098, 0.068, 0.060), 5, 3)
        b_jaw = ball((0.0, -0.062, 0.162), (0.118, 0.042, 0.046), 5, 2)
        p = join(paint(b_mid, slot="fluff", fam="wool"), paint(b_jaw, slot="fluff", fam="wool"))
        return p

    seg = Q(7, 5)
    lat = Q(5, 3)
    parts = []
    # Main plush sculpted chin & lower-face beard body (continuous cozy curve, no floating upper-lip dot)
    parts.append(ball((0.0, -0.102, 0.172), (0.088, 0.064, 0.062), seg, lat))
    # Lower rounded beard tip
    parts.append(ball((0.0, -0.140, 0.156), (0.056, 0.044, 0.044), Q(6, 4), Q(4, 3)))
    # Side cheek/jaw fluffy tufts curving up smoothly toward sideburns
    for sx in (1.0, -1.0):
        parts.append(ball((sx * 0.074, -0.076, 0.164), (0.058, 0.056, 0.052), Q(6, 4), Q(4, 3)))
        if lod == 0:
            parts.append(ball((sx * 0.118, -0.042, 0.140), (0.044, 0.048, 0.044), 5, 3))
            parts.append(ball((sx * 0.132, -0.008, 0.118), (0.030, 0.036, 0.034), 5, 2))

    for pt in parts:
        paint(pt, slot="fluff", fam="wool")
    p = join(parts)
    shade(p, 0.85, 1.0, y0=-0.180, y1=0.025)
    return p


def sockets():
    return {}
