"""Porch lantern: a chunky iron lantern that stands on a step or hangs by its ring. The warm focal point of a porch.
Glows by itself (family `glow`); a scene may add one lamp or glow sprite at `sock_light`.
Storybook rules it follows: fat posts, a roof that curves and overhangs, a heavy foot, snow that droops over one eave."""
import math
import numpy as np
from clay import *

ASSET = dict(id="prop_lantern", cls="prop_small", version=2, title="Porch lantern")
W = 0.155         # half width of the body (a grade 2-3 kid is 1.80 tall; the lantern is 0.66)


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
    """Height of the roof at footprint radius r (0 = centre): a curve that sweeps up to the knob."""
    t = np.clip(r / (W * 1.36), 0, 1)
    return 0.430 + 0.125 * (1 - t) ** 1.7


def build(lod):
    seg = Q(8, 8, 4)                                            # 8 = corners and face centres; 4 = corners only
    turn = 0.0 if lod < 2 else math.pi / 4
    parts = []
    base = sq_lathe([(0.0, 0.0), (W * 1.12, 0.0), (W * 1.20, 0.022), (W * 1.16, 0.062), (W * 0.92, 0.086)] if lod < 2 else
                    [(W * 1.20, 0.0), (W * 1.16, 0.070), (W * 0.90, 0.086)], seg)
    parts.append(paint(base, "iron", fam="metal"))
    # the light: one warm block; hottest where the candle is, amber toward the glass edges and the top
    y0, y1 = 0.080, 0.418
    ys = Q([y0, 0.150, 0.215, 0.300, 0.370, y1], [y0, 0.170, 0.270, y1], [y0, 0.215, y1])
    glass = sq_lathe([(W * (0.80 + 0.03 * math.sin(math.pi * (y - y0) / (y1 - y0))), y) for y in ys], seg, n=5.5)
    flame, amber, ember = A(*P.ROLE_RGB["flame"]), A(*P.ROLE_RGB["window_glow"]), A(*P.ROLE_RGB["ember"])

    def glow_col(v):
        h = gauss(v[:, 1], 0.205, 0.085)[:, None]
        corner = sstep(0.80, 1.05, np.hypot(v[:, 0], v[:, 2]) / (W * 0.86))[:, None]
        c = lerp(lerp(amber, ember, 0.55), flame, h)
        return lerp(c, ember, np.clip(corner * 0.55 + sstep(0.30, 0.42, v[:, 1])[:, None] * 0.35, 0, 1))
    parts.append(paint(glass, glow_col, fam="glow"))
    if lod < 2:
        r = 0.023
        for sx in (1, -1):
            for sz in (1, -1):
                x, z = sx * W * 0.90, sz * W * 0.90
                post = tube([(x * 1.03, 0.070, z * 1.03), (x * 0.97, 0.250, z * 0.97), (x * 1.02, 0.432, z * 1.02)], [r, r * 0.86, r], Q(4, 3))
                parts.append(paint(post, "iron", fam="metal"))
        if lod == 0:                                            # the cross bars that make window panes
            for a in range(4):
                c, s = math.cos(a * math.pi / 2), math.sin(a * math.pi / 2)
                bar = tube([(c * W * 0.90 - s * W * 0.84, 0.268, s * W * 0.90 + c * W * 0.84), (c * W * 0.93, 0.262, s * W * 0.93),
                            (c * W * 0.90 + s * W * 0.84, 0.268, s * W * 0.90 - c * W * 0.84)], 0.0125, 3)
                parts.append(paint(bar, "iron", fam="metal"))
    rr = Q([1.36, 1.30, 0.95, 0.55, 0.20], [1.36, 1.28, 0.75, 0.20], [1.36, 0.70, 0.20])
    prof = [(W * 0.80, 0.418), (W * 1.36, 0.418)] + [(W * k, float(roof_y(W * k)) + (0.016 if i == 0 else 0.0)) for i, k in enumerate(rr)][1:] + \
           [(W * 0.17, 0.585), (W * 0.20, 0.612), (0.0, 0.640)]
    roof = sq_lathe(prof, seg, n=3.6)
    parts.append(paint(roof, "iron", fam="metal"))
    if lod < 2:
        n = Q(9, 6)
        hoop = [(math.sin(a) * 0.052, 0.668 + math.cos(a) * 0.050, 0.0) for a in np.linspace(0, 2 * math.pi, n, endpoint=False)]
        parts.append(paint(wobble(tube(hoop, 0.0105, Q(4, 3), closed=True), 0.001, 0.05, 2), "brass", fam="metal"))
    # snow: one pillow that sags over the front-left eave and thins out toward the back. Never symmetrical.
    pillow = U(0.045, ell((-0.020, 0.530, 0.025), (W * 1.02, 0.062, W * 0.98)), ell((-0.105, 0.468, 0.105), (0.112, 0.058, 0.110)),
               ell((0.110, 0.478, -0.085), (0.085, 0.040, 0.080)), ell((-0.188, 0.412, 0.130), (0.050, 0.046, 0.058)))
    roof_solid = lambda p: (p[:, 1] - roof_y(np.hypot(p[:, 0], p[:, 2]) * 0.86)) * 0.7 - 0.004
    snow_f = handmade(cut(0.014, pillow, roof_solid), 0.006, 0.11, 7)
    snow = mesh(snow_f, (-0.30, 0.34, -0.30), (0.30, 0.64, 0.30), Q(250, 96, 52), vox=0.0065)
    snow = compact(drop_hidden(snow, lambda v: roof_solid(v) - 0.004, 0.0))
    parts.append(shade(paint(snow, "snow_lit", fam="snow"), 0.88, 1.0))
    if lod == 0:                                                # two icicles under the heavy eave
        for (x, z, h) in ((-0.205, 0.150, 0.085), (-0.150, 0.208, 0.055)):
            ice = tube([(x, 0.425, z), (x + 0.004, 0.425 - h * 0.5, z), (x, 0.425 - h, z)], [0.016, 0.010, 0.002], 3)
            parts.append(paint(ice, "ice", fam="ice"))
    p = join(parts)
    bake_ao(p, ground=0.0, dist=0.22, rays=Q(32, 24, 16), strength=0.7)
    return p


def sockets():
    return {"light": (0.0, 0.230, 0.0), "top": (0.0, 0.640, 0.0), "hold": (0.0, 0.716, 0.0)}
