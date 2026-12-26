"""Always-Free Inclusivity: Sculpted Pixar Storybook Clay single (left-side) cochlear implant.
Round 2 AAA+++ overhaul:
- Compact beveled magnetic transmitter coil disc (r=0.020, ~38% smaller) seated flush against the skull/hair_crop contour
- Smooth multi-segment flexible cable hugging the head curvature cleanly from processor up to coil
- Sleek ergonomic curved over-ear hook ending cleanly inside the ear canal opening (zero zigzag!)
- Behind-the-ear processor tucked cleanly behind pinna (clear of hair_crop & glasses temples)
Budget: device class tris <= (400, 200, 60), <= 16 KB, size <= 0.50, lod1/lod0 <= 0.62, lod2/lod0 <= 0.30.
Slots: accent (BTE processor + magnetic coil rim), metal (ear hook + flexible cable), fluff (coil center medallion)."""
import math
from clay import *

ASSET = dict(id="dev_cochlear_single", cls="device", version=2, title="Single cochlear implant", slot="ear_device", fit="left")


def _basis(n):
    nx, ny, nz = n
    ln = math.sqrt(nx * nx + ny * ny + nz * nz) or 1.0
    nx, ny, nz = nx / ln, ny / ln, nz / ln
    ux, uy, uz = -nz, 0.0, nx
    ul = math.sqrt(ux * ux + uz * uz) or 1.0
    ux, uy, uz = ux / ul, 0.0, uz / ul
    vx = ny * uz - nz * uy
    vy = nz * ux - nx * uz
    vz = nx * uy - ny * ux
    return (nx, ny, nz), (ux, uy, uz), (vx, vy, vz)


def coil_disc(center, normal, radius, half_t, segs, lod, slot_name, fam_name):
    cx, cy, cz = center
    n, u, v = _basis(normal)
    V, N, F = [], [], []

    def pt(d, a, r):
        ca, sa = math.cos(a), math.sin(a)
        return (
            cx + n[0] * d + (u[0] * ca + v[0] * sa) * r,
            cy + n[1] * d + (u[1] * ca + v[1] * sa) * r,
            cz + n[2] * d + (u[2] * ca + v[2] * sa) * r,
        )

    # Outer domed front face (soft bevel edge!)
    V.append((cx + n[0] * (half_t + 0.002), cy + n[1] * (half_t + 0.002), cz + n[2] * (half_t + 0.002)))
    N.append(n)
    for i in range(segs):
        a = i * 2.0 * math.pi / segs
        V.append(pt(half_t * 0.72, a, radius))
        ca, sa = math.cos(a), math.sin(a)
        N.append((n[0] * 0.78 + (u[0] * ca + v[0] * sa) * 0.62,
                  n[1] * 0.78 + (u[1] * ca + v[1] * sa) * 0.62,
                  n[2] * 0.78 + (u[2] * ca + v[2] * sa) * 0.62))
    for i in range(segs):
        F.append((0, 1 + i, 1 + (i + 1) % segs))

    if lod < 2:
        b_ring = len(V)
        for i in range(segs):
            a = i * 2.0 * math.pi / segs
            V.append(pt(-half_t, a, radius * 0.94))
            ca, sa = math.cos(a), math.sin(a)
            N.append((-n[0] * 0.35 + (u[0] * ca + v[0] * sa) * 0.93,
                      -n[1] * 0.35 + (u[1] * ca + v[1] * sa) * 0.93,
                      -n[2] * 0.35 + (u[2] * ca + v[2] * sa) * 0.93))
        b_ctr = len(V)
        V.append((cx - n[0] * half_t, cy - n[1] * half_t, cz - n[2] * half_t))
        N.append((-n[0], -n[1], -n[2]))
        for i in range(segs):
            i2 = (i + 1) % segs
            f1, f2 = 1 + i, 1 + i2
            r1, r2 = b_ring + i, b_ring + i2
            F.append((f1, r1, r2))
            F.append((f1, r2, f2))
            F.append((b_ctr, r2, r1))

    p = fix_winding(part(V, N, F))
    paint(p, slot=slot_name, fam=fam_name)
    return p


def make_one_cochlear(lod, compact=False):
    # Measured hair_crop.open X at coil site (y=0.180, z=-0.092) = 0.223; head X = 0.200.
    # Compact beveled coil sits snugly right against the outer hair/skull contour!
    coil_c = (0.222, 0.178, -0.094)
    coil_n = (0.88, 0.14, -0.45)

    if lod == 2:
        proc = tube([
            (0.228, 0.122, -0.044),
            (0.233, 0.094, -0.056),
            (0.228, 0.068, -0.046),
        ], [0.0095, 0.0115, 0.0085], 3, closed=False)
        paint(proc, slot="accent", fam="gloss")
        disc = coil_disc(coil_c, coil_n, 0.020, 0.005, 6, 2, "accent", "gloss")
        return join(proc, disc)

    p_seg = 6 if (lod == 0 and not compact) else (5 if lod == 0 else 3)
    c_seg = 5 if (lod == 0 and not compact) else (4 if lod == 0 else 3)
    d_seg = 12 if (lod == 0 and not compact) else (8 if lod == 0 else 5)

    # 1. Ergonomic BTE sound processor tucked cleanly behind pinna (clear of hair_crop!)
    body_pts = [
        (0.226, 0.125, -0.042),
        (0.232, 0.110, -0.055),
        (0.235, 0.092, -0.059),
        (0.232, 0.074, -0.054),
        (0.226, 0.062, -0.045),
    ] if (lod == 0 and not compact) else [
        (0.226, 0.125, -0.042),
        (0.234, 0.096, -0.058),
        (0.226, 0.062, -0.045),
    ]
    body_rads = [0.008, 0.011, 0.012, 0.0105, 0.0075] if (lod == 0 and not compact) else [0.0085, 0.012, 0.008]
    body = tube(body_pts, body_rads, p_seg, closed=False)
    paint(body, slot="accent", fam="gloss")

    # 2. Smooth ergonomic curved over-ear hook ending neatly inside the ear canal opening
    hook_pts = [
        (0.226, 0.124, -0.040),
        (0.229, 0.135, -0.029),
        (0.231, 0.136, -0.016),
        (0.231, 0.122, -0.006),
        (0.228, 0.102, -0.006),
        (0.223, 0.082, -0.015),
    ] if (lod == 0 and not compact) else (
        [
            (0.226, 0.124, -0.040),
            (0.230, 0.136, -0.020),
            (0.229, 0.114, -0.006),
            (0.223, 0.082, -0.015),
        ] if lod == 0 else [
            (0.226, 0.124, -0.040),
            (0.230, 0.136, -0.016),
            (0.223, 0.082, -0.015),
        ]
    )
    hook = tube(hook_pts, 0.0040, c_seg, closed=False)
    paint(hook, slot="metal", fam="metal")

    # 3. Smooth multi-segment flexible cable curving flush along the head contour up to the compact coil
    cable_pts = [
        (0.228, 0.124, -0.048),
        (0.230, 0.135, -0.058),
        (0.231, 0.147, -0.068),
        (0.230, 0.158, -0.076),
        (0.228, 0.168, -0.083),
        (0.226, 0.174, -0.088),
        (0.224, 0.177, -0.091),
        coil_c,
    ] if (lod == 0 and not compact) else (
        [
            (0.228, 0.124, -0.048),
            (0.230, 0.140, -0.062),
            (0.230, 0.156, -0.074),
            (0.227, 0.170, -0.085),
            coil_c,
        ] if lod == 0 else [
            (0.228, 0.124, -0.048),
            (0.230, 0.156, -0.074),
            coil_c,
        ]
    )
    cable = tube(cable_pts, 0.0036, c_seg, closed=False)
    paint(cable, slot="metal", fam="metal")

    # 4. Compact beveled magnetic transmitter coil disc (r=0.020, ~38% smaller than before!)
    outer_coil = coil_disc(coil_c, coil_n, 0.020, 0.0052, d_seg, lod, "accent", "gloss")
    parts = [body, hook, cable, outer_coil]

    # 5. Subtle bright center medallion cap nestled cleanly on the outer coil face
    if lod == 0:
        cap = coil_disc((0.2265, 0.1788, -0.0965), coil_n, 0.0095, 0.0026, 8 if compact else 10, 2, "fluff", "gloss")
        parts.append(cap)

    return join(parts)


def build(lod):
    p = make_one_cochlear(lod, compact=False)
    shade(p, 0.86, 1.0, y0=0.055, y1=0.215)
    return p


def sockets():
    return {}
