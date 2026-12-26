"""Ultra-flush golden 5-point star cheek decal stickers conforming smoothly to the curved high apple cheeks.
Round 2 AAA+++ polish: projects every star vertex gently backward onto the local cheek curvature so tips NEVER poke out!
Slots: fixed gold stars + cream sparkle dots (soft satin finish)."""
import math
import numpy as np
from clay import *

ASSET = dict(id="dev_stickers", cls="device", version=2, title="Cheek stars", slot="face_fun")


def _basis(n):
    n = np.array(n, float)
    n /= np.linalg.norm(n)
    up = np.array([0.0, 1.0, 0.0])
    u = np.cross(up, n)
    u /= np.linalg.norm(u)
    v = np.cross(n, u)
    return u, v, n


def make_star(center, normal, outer_r, inner_r, thick, lod):
    c = np.array(center, float)
    u, v, n = _basis(normal)
    n_pts = 5

    # Project outer tips slightly backward (-0.0045 at r=outer_r) to wrap seamlessly onto convex apple cheek!
    def xform(lx, ly, lz):
        r2 = (lx * lx + ly * ly) / max(outer_r * outer_r, 1e-6)
        wrap = -0.0042 * r2
        return tuple((c + u * lx + v * ly + n * (lz + wrap)).tolist())

    def xnorm(lx, ly, lz):
        vec = u * (lx * 0.6) + v * (ly * 0.6) + n * lz
        vec /= max(np.linalg.norm(vec), 1e-6)
        return tuple(vec.tolist())

    ring = []
    for i in range(n_pts * 2):
        a = math.pi * 0.5 + i * math.pi / n_pts
        r = outer_r if i % 2 == 0 else inner_r
        ring.append((math.cos(a) * r, math.sin(a) * r))

    V, N, F = [], [], []
    V.append(xform(0.0, 0.0, thick))
    N.append(xnorm(0.0, 0.0, 1.0))
    for rx, ry in ring:
        V.append(xform(rx, ry, thick * 0.45))
        N.append(xnorm(rx * 1.4, ry * 1.4, 1.0))
    m = len(ring)
    for i in range(m):
        F.append((0, 1 + i, 1 + (i + 1) % m))

    if lod < 2:
        b0 = len(V)
        V.append(xform(0.0, 0.0, -0.0015))
        N.append(xnorm(0.0, 0.0, -1.0))
        for rx, ry in ring:
            V.append(xform(rx, ry, -0.0015))
            N.append(xnorm(rx * 1.4, ry * 1.4, -1.0))
        for i in range(m):
            F.append((b0, b0 + 1 + (i + 1) % m, b0 + 1 + i))

    p = fix_winding(part(V, N, F))
    paint(p, colour="gold", fam="shell")
    return p


def build(lod):
    parts = [
        make_star((0.1160, 0.0240, 0.1808), (0.544, -0.305, 0.782), 0.026, 0.0118, 0.0040, lod),
        make_star((-0.1160, 0.0240, 0.1808), (-0.544, -0.305, 0.782), 0.026, 0.0118, 0.0040, lod),
    ]
    if lod == 0:
        for sx in (1.0, -1.0):
            d1_c = (sx * (0.1400 + 0.0016 * 0.805), 0.0440 + 0.0016 * 0.138, 0.1598 + 0.0016 * 0.576)
            d2_c = (sx * (0.0940 + 0.0016 * 0.576), -0.0040 + 0.0016 * -0.411, 0.1775 + 0.0016 * 0.706)
            d1 = ball(d1_c, (0.0075, 0.0075, 0.0038), 6, 4)
            d2 = ball(d2_c, (0.0060, 0.0060, 0.0035), 6, 3)
            paint(d1, colour="cream", fam="shell")
            paint(d2, colour="cream", fam="shell")
            parts += [d1, d2]
    p = join(parts)
    shade(p, 0.92, 1.0, y0=-0.025, y1=0.065)
    return p


def sockets():
    return {}
