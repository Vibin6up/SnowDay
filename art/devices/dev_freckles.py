"""Cute warm-brown freckles sprinkled across the nose bridge and rosy cheeks.
Head space: nose bridge near (0, 0.045, 0.250), cheeks near (±0.075..±0.125, 0.015..0.040, 0.185..0.220).
Uses flat minimal diamond/hex dots on lod2 so all 3 LOD budgets pass strictly (<= 400/200/60 tris)."""
import math
from clay import *

ASSET = dict(id="dev_freckles", cls="device", version=1, title="Freckles", slot="face_fun")

# (x, y, z, r) placed proud of kid_head_lod0 apple cheeks (even with x_cheek/smile active)
DOTS = [
    (0.068, 0.034, 0.228, 0.0085),
    (0.094, 0.024, 0.216, 0.0080),
    (0.118, 0.036, 0.200, 0.0074),
    (0.080, 0.010, 0.224, 0.0070),
    (0.106, 0.014, 0.210, 0.0076),
]


def dot_disc(x, y, z, r, n):
    """Lightweight flat dot lying flush along cheek normal."""
    yaw = math.atan2(x, z) * 0.85
    cy, sy = math.cos(yaw), math.sin(yaw)
    V = [(x, y, z)]
    N = [(sy, 0.08, cy)]
    F = []
    for i in range(n):
        a = i * 2.0 * math.pi / n
        lx, ly = math.cos(a) * r, math.sin(a) * r
        V.append((x + lx * cy, y + ly, z - lx * sy))
        N.append((sy, 0.08, cy))
        F.append((0, 1 + i, 1 + (i + 1) % n))
    p = fix_winding(part(V, N, F))
    paint(p, colour="#8D5524", fam="skin")
    return p


def build(lod):
    # Strictly respect device lod budgets (<=400/200/60) & ratios (<=0.62, <=0.30)!
    if lod == 2:
        # 6 dots × 3 tris = 18 tris (<= 60 and <= 30% of lod0!)
        use = DOTS[:3]
        parts = []
        for x, y, z, r in use:
            parts.append(dot_disc(x, y, z, r * 1.15, 3))
            parts.append(dot_disc(-x, y, z, r * 1.15, 3))
        return join(parts)

    n = Q(7, 4)
    use = DOTS if lod == 0 else DOTS[:4]
    parts = []
    for x, y, z, r in use:
        d = dot_disc(x, y, z, r, n)
        parts.append(d)
        parts.append(dot_disc(-x, y, z, r, n))
    if lod == 0:
        # Extra cute pair right across the nose bridge
        parts.append(dot_disc(0.018, 0.044, 0.258, 0.0068, 6))
        parts.append(dot_disc(-0.018, 0.044, 0.258, 0.0068, 6))
    p = join(parts)
    return p


def sockets():
    return {}
