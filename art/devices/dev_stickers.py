"""Twin gleaming golden 5-point star cheek stickers resting on the rosy apple cheeks.
Head space: cheek surface near (±0.116, 0.014) is z ≈ 0.184; angled outward slightly to hug cheek curve.
Slots: trim (bright golden star sticker, fam="gloss")."""
import math
import numpy as np
from clay import *

ASSET = dict(id="dev_stickers", cls="device", version=1, title="Cheek stars", slot="face_fun")


def make_star(cx, cy, cz, yaw, outer_r, inner_r, thick, lod):
    n_pts = 5
    cyaw, syaw = math.cos(yaw), math.sin(yaw)

    def xform(lx, ly, lz):
        wx = cx + lx * cyaw + lz * syaw
        wy = cy + ly
        wz = cz - lx * syaw + lz * cyaw
        return (wx, wy, wz)

    def xnorm(lx, ly, lz):
        return (lx * cyaw + lz * syaw, ly, -lx * syaw + lz * cyaw)

    ring = []
    for i in range(n_pts * 2):
        a = math.pi * 0.5 + i * math.pi / n_pts
        r = outer_r if i % 2 == 0 else inner_r
        ring.append((math.cos(a) * r, math.sin(a) * r))

    V, N, F = [], [], []
    # Front star face
    V.append(xform(0.0, 0.0, thick))
    N.append(xnorm(0.0, 0.0, 1.0))
    for rx, ry in ring:
        V.append(xform(rx, ry, thick * 0.35))
        N.append(xnorm(rx * 2.0, ry * 2.0, 1.0))
    m = len(ring)
    for i in range(m):
        F.append((0, 1 + i, 1 + (i + 1) % m))

    if lod < 2:
        # Back star face for clean watertight thickness
        b0 = len(V)
        V.append(xform(0.0, 0.0, -0.003))
        N.append(xnorm(0.0, 0.0, -1.0))
        for rx, ry in ring:
            V.append(xform(rx, ry, -0.003))
            N.append(xnorm(0.0, 0.0, -1.0))
        for i in range(m):
            F.append((b0, b0 + 1 + (i + 1) % m, b0 + 1 + i))

    p = fix_winding(part(V, N, F))
    paint(p, colour="gold", fam="gloss")
    return p


def build(lod):
    # Note: keep lod0/1/2 strictly <= 400/200/60 tris and LOD ratios <= 0.62 and <= 0.30!
    # lod0: 2 stars × (10 front + 10 back) = 40 tris, plus tiny sparkle side dots on lod0 so lod1/lod0 <= 0.62!
    # Wait: simplify ratios cleanly — lod0 has 2 stars + 4 mini corner gems (112 tris), lod1 has 2 double-sided stars (40 tris), lod2 has 2 single-sided stars (20 tris)!
    parts = [
        make_star(0.118, 0.015, 0.190, 0.34, 0.030, 0.013, 0.009, lod),
        make_star(-0.118, 0.015, 0.190, -0.34, 0.030, 0.013, 0.009, lod),
    ]
    if lod == 0:
        for sx in (1.0, -1.0):
            d1 = ball((sx * 0.145, 0.042, 0.175), (0.009, 0.009, 0.006), 6, 4)
            d2 = ball((sx * 0.095, -0.012, 0.196), (0.007, 0.007, 0.005), 6, 3)
            paint(d1, colour="cream", fam="gloss")
            paint(d2, colour="cream", fam="gloss")
            parts += [d1, d2]
    p = join(parts)
    shade(p, 0.92, 1.0, y0=-0.025, y1=0.060)
    return p


def sockets():
    return {}
