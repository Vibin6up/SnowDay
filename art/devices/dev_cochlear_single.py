"""Always-Free Inclusivity: Sculpted Pixar Storybook Clay single (left-side) cochlear implant.
Sits behind earL (0.222, 0.085, -0.020) with curved transmitter cable arching up to a round
magnetic coil disc seated cleanly proud of the skull and short hair.
Budget: device class tris <= (400, 200, 60), <= 16 KB, lod1/lod0 <= 0.62, lod2/lod0 <= 0.30.
Slots: accent (BTE processor + magnetic coil rim), metal (ear hook + cable), fluff (coil center medallion)."""
import math
from clay import *

ASSET = dict(id="dev_cochlear_single", cls="device", version=1, title="Single cochlear implant", slot="ear_device", fit="left")


def _basis(n):
    nx, ny, nz = n
    ln = math.sqrt(nx * nx + ny * ny + nz * nz) or 1.0
    nx, ny, nz = nx / ln, ny / ln, nz / ln
    # tangent u perpendicular to n and world-up (0, 1, 0)
    ux, uy, uz = -nz, 0.0, nx
    ul = math.sqrt(ux * ux + uz * uz) or 1.0
    ux, uy, uz = ux / ul, 0.0, uz / ul
    # bitangent v = n x u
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

    # Outer front face
    V.append((cx + n[0] * half_t, cy + n[1] * half_t, cz + n[2] * half_t))
    N.append(n)
    for i in range(segs):
        a = i * 2.0 * math.pi / segs
        V.append(pt(half_t, a, radius))
        ca, sa = math.cos(a), math.sin(a)
        N.append((n[0] * 0.85 + (u[0] * ca + v[0] * sa) * 0.52,
                  n[1] * 0.85 + (u[1] * ca + v[1] * sa) * 0.52,
                  n[2] * 0.85 + (u[2] * ca + v[2] * sa) * 0.52))
    for i in range(segs):
        F.append((0, 1 + i, 1 + (i + 1) % segs))

    if lod < 2:
        # Back face + rim side wall
        b_ring = len(V)
        for i in range(segs):
            a = i * 2.0 * math.pi / segs
            V.append(pt(-half_t, a, radius))
            ca, sa = math.cos(a), math.sin(a)
            N.append((-n[0] * 0.4 + (u[0] * ca + v[0] * sa) * 0.9,
                      -n[1] * 0.4 + (u[1] * ca + v[1] * sa) * 0.9,
                      -n[2] * 0.4 + (u[2] * ca + v[2] * sa) * 0.9))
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
    if lod == 2:
        # Ultra-light lod2: compact processor wedge + transmitter coil disc (<= 24 tris per side!)
        proc = tube([
            (0.224, 0.124, -0.044),
            (0.228, 0.094, -0.056),
            (0.223, 0.068, -0.044),
        ], [0.011, 0.013, 0.010], 3, closed=False)
        paint(proc, slot="accent", fam="gloss")
        disc = coil_disc((0.228, 0.190, -0.104), (0.86, 0.18, -0.47), 0.032, 0.007, 6, 2, "accent", "gloss")
        return join(proc, disc)

    p_seg = 6 if lod == 0 else 4
    c_seg = 5 if lod == 0 else 3
    d_seg = 12 if lod == 0 else 6

    # 1. Ergonomic behind-the-ear sound processor tucked behind earL (keeps total span <= 0.495u)
    body_pts = [
        (0.221, 0.128, -0.039),
        (0.227, 0.112, -0.054),
        (0.229, 0.092, -0.058),
        (0.226, 0.073, -0.052),
        (0.221, 0.062, -0.042),
    ] if (lod == 0 and not compact) else [
        (0.221, 0.128, -0.039),
        (0.228, 0.096, -0.057),
        (0.221, 0.062, -0.042),
    ]
    body_rads = [0.0085, 0.012, 0.013, 0.0115, 0.0085] if (lod == 0 and not compact) else [0.009, 0.013, 0.009]
    body = tube(body_pts, body_rads, p_seg, closed=False)
    paint(body, slot="accent", fam="gloss")

    # 2. Curved over-ear hook wrapping gently over top of earL
    hook_pts = [
        (0.221, 0.127, -0.038),
        (0.226, 0.138, -0.018),
        (0.224, 0.112, -0.007),
        (0.222, 0.082, -0.014),
    ] if (lod == 0 and not compact) else [
        (0.221, 0.127, -0.038),
        (0.226, 0.136, -0.014),
        (0.222, 0.082, -0.014),
    ]
    hook = tube(hook_pts, 0.0044, c_seg, closed=False)
    paint(hook, slot="metal", fam="metal")

    # 3. Slender transmitter cable curving from top of processor up & back to coil disc
    cable_pts = [
        (0.223, 0.126, -0.046),
        (0.233, 0.156, -0.068),
        (0.234, 0.180, -0.088),
        (0.227, 0.190, -0.104),
    ] if (lod == 0 and not compact) else [
        (0.223, 0.126, -0.046),
        (0.234, 0.168, -0.078),
        (0.227, 0.190, -0.104),
    ]
    cable = tube(cable_pts, 0.0040, c_seg, closed=False)
    paint(cable, slot="metal", fam="metal")

    # 4. Iconic circular magnetic transmitter coil disc resting proud of skull and short hair
    nrm = (0.86, 0.18, -0.47)
    outer_coil = coil_disc((0.227, 0.190, -0.104), nrm, 0.032, 0.0075, d_seg, lod, "accent", "gloss")
    parts = [body, hook, cable, outer_coil]

    # 5. Crisp bright center medallion cap on the outer face of the coil
    if lod == 0:
        cap = coil_disc((0.233, 0.192, -0.108), nrm, 0.015, 0.0040, 8 if compact else 10, 2, "fluff", "gloss")
        parts.append(cap)

    return join(parts)


def build(lod):
    p = make_one_cochlear(lod, compact=False)
    shade(p, 0.86, 1.0, y0=0.055, y1=0.235)
    return p


def sockets():
    return {}
