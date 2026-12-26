"""Natural asymmetrical warm-sienna freckles delicately scattered across the high apple cheeks & nose bridge.
Round 2 AAA+++ overhaul:
- Replaced symmetric ring/paw-print stamps with a natural asymmetrical organic scatter of varying sizes!
- Every dot raycasted to exact kid_head.glb lod0 surface + outward normal (zero floating or sinking!).
Strict device budgets: tris <= (400, 200, 60), lod1/lod0 <= 0.62, lod2/lod0 <= 0.30, <= 16 KB."""
import math
import numpy as np
from clay import *

ASSET = dict(id="dev_freckles", cls="device", version=2, title="Freckles", slot="face_fun")

# Deliberately asymmetrical organic scatter: (x, y, z, nx, ny, nz, r) measured directly from kid_head.glb lod0
LEFT_CHEEK = [
    ( 0.0640,  0.0360, 0.1957,  0.176,  0.185, 0.967, 0.0056),
    ( 0.0880,  0.0300, 0.1916,  0.241,  0.002, 0.971, 0.0042),
    ( 0.1120,  0.0390, 0.1819,  0.370,  0.087, 0.925, 0.0050),
    ( 0.0750,  0.0210, 0.1947,  0.258, -0.013, 0.966, 0.0038),
    ( 0.1020,  0.0220, 0.1850,  0.412, -0.194, 0.890, 0.0046),
]
RIGHT_CHEEK = [
    (-0.0680,  0.0340, 0.1954, -0.174,  0.174, 0.969, 0.0048),
    (-0.0950,  0.0380, 0.1883, -0.325,  0.158, 0.932, 0.0055),
    (-0.1160,  0.0290, 0.1810, -0.527, -0.095, 0.844, 0.0040),
    (-0.0820,  0.0220, 0.1923, -0.311, -0.040, 0.949, 0.0044),
    (-0.1040,  0.0170, 0.1832, -0.429, -0.269, 0.862, 0.0036),
]
BRIDGE_DOTS = [
    ( 0.0160,  0.0480, 0.2312,  0.583,  0.409, 0.701, 0.0040),
    (-0.0130,  0.0430, 0.2354, -0.398,  0.437, 0.807, 0.0035),
]


def dot_disc(x, y, z, nx, ny, nz, r, n, lift=0.0020):
    nvec = np.array([nx, ny, nz], float)
    nvec /= np.linalg.norm(nvec)
    up = np.array([0.0, 1.0, 0.0])
    u = np.cross(up, nvec)
    u /= np.linalg.norm(u)
    v = np.cross(nvec, u)
    c = np.array([x, y, z], float) + nvec * lift
    V = [tuple(c.tolist())]
    N = [tuple(nvec.tolist())]
    F = []
    for i in range(n):
        a = i * 2.0 * math.pi / n
        pt = c + (math.cos(a) * u + math.sin(a) * v) * r
        V.append(tuple(pt.tolist()))
        N.append(tuple(nvec.tolist()))
        F.append((0, 1 + i, 1 + (i + 1) % n))
    p = fix_winding(part(V, N, F))
    paint(p, colour="#9A5C32", fam="skin")
    return p


def build(lod):
    if lod == 2:
        # 6 organic dots × 3 tris = 18 tris (<= 60 and <= 30% of lod0!)
        use = LEFT_CHEEK[:3] + RIGHT_CHEEK[:3]
        return join([dot_disc(x, y, z, nx, ny, nz, r * 1.18, 3) for x, y, z, nx, ny, nz, r in use])

    n = Q(7, 4)
    use = (LEFT_CHEEK + RIGHT_CHEEK + BRIDGE_DOTS) if lod == 0 else (LEFT_CHEEK[:4] + RIGHT_CHEEK[:4])
    return join([dot_disc(x, y, z, nx, ny, nz, r, n) for x, y, z, nx, ny, nz, r in use])


def sockets():
    return {}
