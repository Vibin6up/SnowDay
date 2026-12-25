"""Porch lantern: an ornate chunky iron storybook lantern with flared pedestal foot, gently tapered glowing body,
sweeping pagoda-bell roof, beveled brass ring, plush drooping snow cap, and icicles. Glows by itself (family `glow`);
a scene may add one lamp or glow sprite at `sock_light`."""
import math
import numpy as np
from clay import *

ASSET = dict(id="prop_lantern", cls="prop_small", version=3, title="Porch lantern")
W = 0.155         # nominal half width (a grade 2-3 kid is 1.80 tall; the lantern stands ~0.68)


def squircle(a, n=4.5):
    """Radius multiplier that turns a circle into a soft square (corners on the diagonals)."""
    return (np.abs(np.cos(a)) ** n + np.abs(np.sin(a)) ** n) ** (-1.0 / n)


def sq_lathe(prof, seg, n=4.5, turn=0.0):
    p = lathe(prof, seg)
    a = np.arctan2(p["v"][:, 0], p["v"][:, 2])
    k = squircle(a + turn, n)
    p["v"][:, 0] *= k
    p["v"][:, 2] *= k
    return p


def roof_y(r):
    """Concave sweeping bell/pagoda roof profile: graceful flared eave rising briskly to the finial neck."""
    t = np.clip(r / (W * 1.46), 0.0, 1.0)
    return 0.432 + 0.132 * (1.0 - t) ** 1.95


def build(lod):
    seg = Q(8, 8, 4)                                            # 8 = corners and face centres; 4 = corners only
    turn = 0.0 if lod < 2 else math.pi / 4
    parts = []

    # Ornate stepped/beveled pedestal foot with pinched waist cove and flared resting plinth
    if lod == 0:
        base_prof = [
            (0.0, 0.0), (W * 1.18, 0.0), (W * 1.24, 0.020), (W * 1.08, 0.044),
            (W * 0.90, 0.064), (W * 0.96, 0.088), (W * 0.78, 0.098),
        ]
    elif lod == 1:
        base_prof = [(W * 1.24, 0.0), (W * 1.10, 0.044), (W * 0.94, 0.094)]
    else:
        base_prof = [(W * 1.26, 0.0), (W * 1.12, 0.056), (W * 0.80, 0.096)]
    base = sq_lathe(base_prof, seg, n=4.2, turn=turn)
    parts.append(paint(base, "iron", fam="metal"))

    # Gently tapered warm glowing body (narrower waist at bottom, wider welcoming crown) with plump belly bulge
    y0, y1 = 0.090, 0.422
    ys = Q([y0, 0.175, 0.265, 0.355, y1], [y0, 0.255, y1], [y0, 0.255, y1])
    g_prof = []
    for y in ys:
        t = (y - y0) / (y1 - y0)
        rad = W * (0.68 + 0.19 * t + 0.04 * math.sin(math.pi * t))
        g_prof.append((rad, y))
    glass = sq_lathe(g_prof, seg, n=5.2, turn=turn)
    flame, amber, ember = A(*P.ROLE_RGB["flame"]), A(*P.ROLE_RGB["window_glow"]), A(*P.ROLE_RGB["ember"])

    def glow_col(v):
        h = gauss(v[:, 1], 0.215, 0.090)[:, None]
        t_y = np.clip((v[:, 1] - y0) / (y1 - y0), 0.0, 1.0)
        rad_here = W * (0.68 + 0.19 * t_y + 0.04)
        corner = sstep(0.76, 1.04, np.hypot(v[:, 0], v[:, 2]) / rad_here)[:, None]
        c = lerp(lerp(amber, ember, 0.50), flame, h)
        return lerp(c, ember, np.clip(corner * 0.58 + sstep(0.31, 0.425, v[:, 1])[:, None] * 0.36, 0.0, 1.0))
    parts.append(paint(glass, glow_col, fam="glow"))

    # Tapered corner iron posts flaring outward to meet the wide eaves
    if lod < 2:
        r = 0.023
        for sx in (1, -1):
            for sz in (1, -1):
                x, z = sx * W, sz * W
                post = tube(
                    [(x * 0.80, 0.078, z * 0.80), (x * 0.88, 0.255, z * 0.88), (x * 1.02, 0.436, z * 1.02)],
                    [r * 1.15, r * 0.82, r * 1.18], Q(4, 3)
                )
                parts.append(paint(post, "iron", fam="metal"))
        if lod == 0:
            # Subtle brass-touched mid cross-mullions hugging the tapered lantern panes
            for a in range(4):
                c, s = math.cos(a * math.pi / 2), math.sin(a * math.pi / 2)
                w_m, d_m = W * 0.84, W * 0.89
                bar = tube(
                    [(c * d_m - s * w_m, 0.278, s * d_m + c * w_m), (c * (d_m + 0.012), 0.268, s * (d_m + 0.012)),
                     (c * d_m + s * w_m, 0.278, s * d_m - c * w_m)],
                    0.012, 3
                )
                parts.append(paint(bar, "iron", fam="metal"))

    # Ornate sweeping pagoda-bell roof with rolled rounded drip lip and sculpted acorn finial
    rr = Q([1.46, 1.38, 1.02, 0.60, 0.22], [1.46, 1.32, 0.78, 0.22], [1.46, 0.72, 0.22])
    r_prof = [(W * 0.76, 0.418), (W * 1.46, 0.414), (W * 1.48, 0.434)] + [
        (W * k, float(roof_y(W * k)) + (0.012 if i == 0 else 0.0)) for i, k in enumerate(rr)
    ][1:] + [(W * 0.16, 0.588), (W * 0.23, 0.614), (W * 0.16, 0.634), (0.0, 0.646)]
    roof = sq_lathe(r_prof, seg, n=3.5, turn=turn)
    parts.append(paint(roof, "iron", fam="metal"))

    if lod < 2:
        # Warm brass collar ring accenting the finial base (mid/near) or thick sturdy brass hanging hoop
        n = Q(9, 6)
        hoop = [(math.sin(a) * 0.056, 0.674 + math.cos(a) * 0.054, 0.0) for a in np.linspace(0, 2 * math.pi, n, endpoint=False)]
        parts.append(paint(wobble(tube(hoop, 0.012, Q(4, 3), closed=True), 0.001, 0.05, 2), "brass", fam="metal"))

    # Plush asymmetric snow pillow sagging cozily over the front-left flared eave
    pillow = U(
        0.048,
        ell((-0.022, 0.538, 0.024), (W * 1.06, 0.066, W * 1.02)),
        ell((-0.118, 0.470, 0.116), (0.122, 0.064, 0.118)),
        ell((0.112, 0.482, -0.092), (0.088, 0.044, 0.084)),
        ell((-0.205, 0.412, 0.140), (0.056, 0.050, 0.062)),
    )
    roof_solid = lambda p: (p[:, 1] - roof_y(np.hypot(p[:, 0], p[:, 2]) * 0.88)) * 0.72 - 0.003
    snow_f = handmade(cut(0.014, pillow, roof_solid), 0.006, 0.11, 7)
    snow = mesh(snow_f, (-0.32, 0.34, -0.32), (0.32, 0.65, 0.32), Q(216, 74, 46), vox=0.0065)
    snow = compact(drop_hidden(snow, lambda v: roof_solid(v) - 0.004, 0.0))
    parts.append(shade(paint(snow, "snow_lit", fam="snow"), 0.88, 1.0))

    if lod == 0:
        # Three varied translucent icicles under the heavy drooping eave
        for (x, z, h, ir) in ((-0.218, 0.158, 0.092, 0.017), (-0.156, 0.220, 0.062, 0.014), (-0.236, 0.092, 0.052, 0.012)):
            ice = tube([(x, 0.422, z), (x + 0.004, 0.422 - h * 0.5, z), (x, 0.422 - h, z)], [ir, ir * 0.62, 0.002], 3)
            parts.append(paint(ice, "ice", fam="ice"))

    p = join(parts)
    bake_ao(p, ground=0.0, dist=0.22, rays=Q(32, 24, 16), strength=0.72)
    return p


def sockets():
    return {"light": (0.0, 0.240, 0.0), "top": (0.0, 0.646, 0.0), "hold": (0.0, 0.728, 0.0)}
