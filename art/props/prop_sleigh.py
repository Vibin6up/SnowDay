"""Santa's ornate curved-runner sleigh: Storybook Clay crimson holiday sleigh with sweeping scrolled
brass runners, gleaming brass rim rails, plush tufted cushioned seat, warm prow lantern, and festive
bundled gift silhouette in the rear."""
import math
import numpy as np
from clay import *

ASSET = dict(id="prop_sleigh", cls="prop_small", version=1, title="Santa's ornate curved-runner sleigh")


def _soft_box(c, h, rot=None):
    """Lightweight 12-triangle soft-normal box (super lean for prop_small 800-tri budget)."""
    hx, hy, hz = h
    V, N = [], []
    for sx in (-1, 1):
        for sy in (-1, 1):
            for sz in (-1, 1):
                V.append([sx * hx, sy * hy, sz * hz])
                ln = math.sqrt(3.0)
                N.append([sx / ln, sy / ln, sz / ln])
    # 6 faces x 2 tris = 12 tris
    T = [
        (4, 6, 7), (4, 7, 5),  # +X
        (0, 1, 3), (0, 3, 2),  # -X
        (2, 3, 7), (2, 7, 6),  # +Y
        (0, 4, 5), (0, 5, 1),  # -Y
        (1, 5, 7), (1, 7, 3),  # +Z
        (0, 2, 6), (0, 6, 4),  # -Z
    ]
    p = fix_winding(part(np.array(V, float), np.array(N, float), np.array(T, np.int64)))
    return xf(p, c, rot=rot)


def _side_panel(sx, lod):
    """Curved sleigh hull side panel (extruded profile along X at x = sx * 0.50)."""
    # Side silhouette in (z, y): scrolled front prow (+Z) sweeping back to high curled backrest (-Z)
    if lod == 0:
        prof = [
            (0.95, 0.36), (1.06, 0.66), (0.86, 0.84), (0.48, 0.66),
            (0.05, 0.62), (-0.42, 0.72), (-0.86, 1.04), (-1.04, 0.88),
            (-0.92, 0.34), (0.76, 0.30),
        ]
    elif lod == 1:
        prof = [
            (0.96, 0.36), (1.02, 0.72), (0.46, 0.64), (-0.36, 0.68),
            (-0.92, 1.00), (-0.94, 0.34), (0.76, 0.30),
        ]
    else:
        prof = [(0.98, 0.36), (0.98, 0.74), (-0.90, 0.96), (-0.90, 0.34)]
    m = len(prof)
    t = 0.045
    x_in, x_out = sx * (0.50 - t), sx * (0.50 + t)
    cz = sum(z for z, _ in prof) / m
    cy = sum(y for _, y in prof) / m
    V, N, T = [], [], []
    # Outer and inner faces
    for side, xval in ((sx, x_out), (-sx, x_in)):
        bi = len(V)
        V.append([xval, cy, cz])
        N.append([side, 0.0, 0.0])
        for z, y in prof:
            V.append([xval, y, z])
            N.append([side, 0.0, 0.0])
        for k in range(m):
            kn = (k + 1) % m
            tri = (bi, bi + 1 + k, bi + 1 + kn)
            T.append(tri if side > 0 else tri[::-1])
    # Rim edge quads
    for k in range(m):
        kn = (k + 1) % m
        za, ya = prof[k]
        zb, yb = prof[kn]
        dz, dy = zb - za, yb - ya
        ln = math.hypot(dz, dy) or 1.0
        ny, nz = dz / ln, -dy / ln
        b0 = len(V)
        V += [[x_out, ya, za], [x_out, yb, zb], [x_in, yb, zb], [x_in, ya, za]]
        N += [[0.0, ny, nz]] * 4
        T += [(b0, b0 + 1, b0 + 2), (b0, b0 + 2, b0 + 3)]
    return fix_winding(part(np.array(V, float), np.array(N, float), np.array(T, np.int64)))


def build(lod):
    parts = []

    # 1. Dual sweeping curved brass runners with scrolled front curls (grounded at y = 0.0)
    for sx in (-1, 1):
        rx = sx * 0.56
        if lod == 0:
            r_pts = [(rx, 0.04, -1.04), (rx, 0.04, -0.35), (rx, 0.04, 0.50),
                     (rx, 0.16, 0.96), (rx, 0.44, 1.18), (rx, 0.62, 1.08), (rx, 0.56, 0.94)]
        elif lod == 1:
            r_pts = [(rx, 0.04, -1.02), (rx, 0.04, 0.52), (rx, 0.22, 1.02), (rx, 0.54, 1.14)]
        else:
            r_pts = [(rx, 0.04, -1.00), (rx, 0.04, 0.55), (rx, 0.46, 1.12)]
        runner = tube(r_pts, Q(0.036, 0.038, 0.042), Q(6, 4, 3))
        runner["v"][:, 1] = np.maximum(runner["v"][:, 1], 0.0)
        parts.append(paint(runner, "brass", fam="metal"))

        # Runner upright struts (2 per side at lod0, 1 at lod1, omitted at lod2)
        if lod < 2:
            strut_zs = (-0.64, 0.46) if lod == 0 else (0.0,)
            for sz in strut_zs:
                st = _soft_box((rx, 0.19, sz), (0.032, 0.16, 0.036))
                parts.append(paint(st, "brass", fam="metal"))

        # Ornate crimson hull side panel (lod0/1; lod2 uses single solid hull box)
        if lod < 2:
            parts.append(paint(_side_panel(sx, lod), slot="main", fam="gloss"))

        # Gleaming upper brass trim rail along top curve (lod0 only)
        if lod == 0:
            rail_pts = [(sx * 0.54, 0.82, 0.84), (sx * 0.54, 0.65, 0.20), (sx * 0.54, 0.72, -0.40), (sx * 0.54, 1.02, -0.88)]
            parts.append(paint(tube(rail_pts, 0.030, 5), "brass", fam="metal"))

    # 2. Crimson sleigh floor, curved front dashboard prow, and high curved backrest
    if lod == 2:
        parts.append(paint(_soft_box((0.0, 0.50, -0.04), (0.52, 0.22, 0.90)), slot="main", fam="gloss"))
        parts.append(paint(_soft_box((0.0, 0.78, -0.84), (0.52, 0.22, 0.12)), slot="main", fam="gloss"))
    else:
        parts.append(paint(_soft_box((0.0, 0.34, -0.04), (0.50, 0.06, 0.90)), slot="main", fam="gloss"))
        parts.append(paint(_soft_box((0.0, 0.60, 0.90), (0.52, 0.24, 0.07), rot=(-0.38, 0.0, 0.0)), slot="main", fam="gloss"))
        parts.append(paint(_soft_box((0.0, 0.68, -0.90), (0.52, 0.34, 0.07), rot=(0.24, 0.0, 0.0)), slot="main", fam="gloss"))
        # Brass front & rear crown trim bars
        parts.append(paint(_soft_box((0.0, 0.84, 0.86), (0.55, 0.04, 0.05)), "brass", fam="metal"))
        parts.append(paint(_soft_box((0.0, 1.01, -0.84), (0.55, 0.045, 0.055)), "brass", fam="metal"))

    # 3. Cozy plush cushioned bench seat & backrest bolster
    parts.append(paint(_soft_box((0.0, 0.52 if lod < 2 else 0.74, -0.22), (0.45, 0.12, 0.36)), slot="accent", fam="wool"))
    if lod == 0:
        parts.append(paint(_soft_box((0.0, 0.76, -0.58), (0.44, 0.17, 0.09), rot=(0.18, 0.0, 0.0)), slot="accent", fam="wool"))

    # 4. Festive bundled toy sack tucked behind the backrest (lod0/1)
    if lod < 2:
        sack = ball((0.0, 0.72, -0.76), (0.34, 0.26, 0.22), Q(8, 5), Q(5, 3))
        parts.append(paint(sack, "timber_light", fam="wool"))

    # 5. Warm glowing brass prow lantern on front nose
    parts.append(paint(ball((0.0, 0.86, 1.00), (0.09, 0.11, 0.09), Q(7, 5, 3), Q(4, 3, 2)), "flame", fam="glow"))

    p = join(parts)
    lo_y = p["v"][:, 1].min()
    if abs(lo_y) > 1e-4:
        p["v"][:, 1] -= lo_y
    bake_ao(p, ground=0.0, dist=0.45, rays=Q(22, 16, 10), strength=0.62)
    return p


def sockets():
    return {
        "top": (0.0, 0.64, -0.22),
        "light": (0.0, 0.86, 1.00),
    }
