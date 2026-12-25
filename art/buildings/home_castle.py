"""Snow Castle Trim, the top step of the ladder: two round towers of packed snow and ice on the front corners of the
house, each with battlements, a pointed cap in the roof colour (slot legs), lit slit windows, a hanging banner in the
door colour (slot accent) and a pennant that flutters. s1 fits the one-storey body, s2 the two-storey body. The
snow-fort walls that come with this step are home_fence.fort."""
import math
import numpy as np
import clay
from clay import *
from _house import *

ASSET = dict(id="home_castle", cls="house_part", version=2, title="Snow Castle Trim", variants=["s1", "s2"])
TX, TZ, TR = 5.50, 2.78, 1.10
TOP, CAP = 3.0, 2.6                                               # how far the towers stand above the wall top, and their caps above that: both caps clear the ridge


def tower(sx, H, variant):
    lod = clay.LOD
    seg = Q(9, 6, 5)
    parts = []
    top = H + TOP
    prof = [(TR * 1.12, 0.0), (TR * 1.03, 0.5), (TR * 0.97, top - 0.55), (TR * 1.16, top - 0.30), (TR * 1.16, top), (TR * 0.86, top + 0.02), (TR * 0.86, top - 0.2)]
    if lod == 1:
        prof = [(TR * 1.12, 0.0), (TR * 0.97, top - 0.55), (TR * 1.16, top - 0.30), (TR * 1.16, top), (TR * 0.86, top + 0.02)]
    if lod == 2:
        prof = [(TR * 1.08, 0.0), (TR * 0.97, top - 0.5), (TR * 1.14, top)]
    body = lathe(prof, seg, (sx * TX, 0, TZ))
    wobble(body, 0.03, 0.7, 40 + sx)
    ice, lit, shd = A(*P.ROLE_RGB["ice"]), A(*P.ROLE_RGB["snow_lit"]), A(*P.ROLE_RGB["snow_shade"])
    k = noise(body["v"] * A(1, 2.4, 1), 0.8, 6)[:, None]
    yy = np.clip(body["v"][:, 1] / top, 0, 1)[:, None]
    parts.append(paint(body, lambda v: lerp(lerp(shd, lit, 0.35 + 0.65 * yy), ice, 0.30 * k), fam="snow"))
    if lod < 2:                                                  # battlements
        nb = Q(6, 4)
        for i in range(nb):
            a = (i + 0.5) / nb * 2 * math.pi
            b = sbox((0, top + 0.19, TR * 1.0), (TR * 0.30, 0.21, 0.17), "y-")
            parts.append(paint(turn(b, a, (sx * TX, 0, TZ)), "snow_lit", fam="snow"))
        # courses of snow blocks: thin proud bands with staggered joints read as masonry from the street
        for j, y in enumerate(np.arange(1.4, top - 0.8, 1.7) if lod == 0 else []):
            rr = TR * (1.03 - 0.06 * y / top) + 0.035
            band = lathe([(rr - 0.03, y - 0.08), (rr, y), (rr - 0.03, y + 0.08)], seg, (sx * TX, 0, TZ))
            parts.append(paint(band, mixrole("snow_shade", "ice", 0.4), fam="snow"))
    # the pointed cap with gentle storybook concave flare
    cap_h = CAP
    cp = lathe([(TR * 1.24, top + 0.10), (TR * 1.38, top + 0.20), (TR * 0.52, top + 0.2 + cap_h * 0.46), (0.0, top + 0.2 + cap_h)] if lod == 0 else
               [(TR * 1.34, top + 0.12), (0.0, top + 0.2 + cap_h)], seg, (sx * TX, 0, TZ))
    parts.append(paint(cp, slot="legs", slot2="fluff", mix=0.05 + 0.15 * noise(cp["v"], 0.7, 4)))
    if lod < 2:
        if lod == 0:
            und = lathe([(TR * 0.80, top + 0.02), (TR * 1.24, top + 0.10)], seg, (sx * TX, 0, TZ))
            und["n"][:] = A(0, -1, 0)
            parts.append(paint(fix_winding(und), slot="trim"))
        sn = lathe([(TR * 0.86, top + 0.2 + cap_h * 0.34), (TR * 0.72, top + 0.2 + cap_h * 0.45), (TR * 0.34, top + 0.2 + cap_h * 0.79), (0.0, top + 0.2 + cap_h + 0.07)] if lod == 0 else
                   [(TR * 0.88, top + 0.2 + cap_h * 0.33), (TR * 0.38, top + 0.2 + cap_h * 0.76), (0.0, top + 0.2 + cap_h + 0.07)], Q(8, 6), (sx * TX + 0.03, 0, TZ))
        wobble(sn, 0.03, 0.4, 3)
        sn["v"][:, 1] -= (noise(sn["v"], 0.5, 2) * 0.22) * (sn["v"][:, 1] < top + 0.2 + cap_h * 0.5)     # the snow's lower edge wanders
        parts.append(paint(sn, "snow_lit", fam="snow"))
        xs = [(sx * TX + math.sin(a) * TR * 1.26, top + 0.14, TZ + math.cos(a) * TR * 1.26) for a in np.linspace(-1.3, 1.3, Q(5, 3)) + (0.5 if sx > 0 else -0.5)]
        parts += icicles(xs, 3 + sx, 0.18, 0.5, 0.06)
    # lit slit windows, facing the street and outward
    for (a, y) in ((0.0, H - 0.75), (sx * 0.9, H * 0.5)) if lod == 0 else ((0.0, H - 0.75),):
        rr = TR * 1.0 + 0.02
        w = bbox((0, y, rr), (0.15, 0.42, 0.05), 0.0, "z-")
        parts.append(turn(paint(w, lambda v: lerp(A(*P.ROLE_RGB["flame"]), A(*P.ROLE_RGB["window_glow"]), 0.4), fam="glow"), a, (sx * TX, 0, TZ)))
        if lod == 0:
            fr = paint(join(bbox((0, y + 0.47, rr + 0.02), (0.24, 0.06, 0.08), 0.0, "z-"), bbox((0, y - 0.47, rr + 0.02), (0.24, 0.06, 0.08), 0.0, "z-")), slot="trim")
            parts.append(turn(fr, a, (sx * TX, 0, TZ)))
    # the banner on the tower's street face (slot accent), with a pale stripe
    if lod < 2:
        y1, y0, hw = H + 0.55, H - 0.45 - 0.9, 0.34
        a = -sx * 0.55
        rr = TR * 1.0 + 0.05
        V = [(-hw, y1, rr), (hw, y1, rr), (hw, y0 + 0.25, rr + 0.03), (0, y0, rr + 0.04), (-hw, y0 + 0.25, rr + 0.03)]
        bn = fix_winding(part(V, [(0, 0, 1)] * 5, [(0, 1, 2), (0, 2, 4), (4, 2, 3)]))
        parts.append(turn(paint(bn, slot="accent", fam="wool"), a, (sx * TX, 0, TZ)))
        st = quadpart([(-hw, y1 - 0.30, rr + 0.012), (hw, y1 - 0.30, rr + 0.012), (hw, y1 - 0.48, rr + 0.016), (-hw, y1 - 0.48, rr + 0.016)], (0, 0, 1))
        parts.append(turn(paint(st, slot="trim", fam="wool"), a, (sx * TX, 0, TZ)))
        if lod == 0:
            parts.append(turn(paint(bbox((0, y1 + 0.03, rr + 0.03), (hw + 0.07, 0.04, 0.04), 0.0), "brass", fam="metal"), a, (sx * TX, 0, TZ)))
    # the pennant on its pole: the moving piece
    tip = top + 0.2 + cap_h
    parts.append(paint(cyl((sx * TX, tip - 0.25, TZ), 0.04, 1.15, Q(5, 4, 3)), "brass", fam="metal"))
    fl = pennant((sx * TX, tip + 0.86, TZ), 1.05, 0.52)
    parts.append(mover(fl, 1 if sx < 0 else 2))
    return parts


def pennant(c, L, h, slot="accent", nseg=None):
    """A two-sided pennant that flies toward +X from the pole point c, with a gentle wave built in."""
    nseg = nseg or Q(4, 3, 2)
    out = []
    for sz in (1, -1):
        V, N, T = [], [], []
        for j in range(nseg + 1):
            t = j / nseg
            x = c[0] + L * t
            z = c[2] + 0.10 * math.sin(t * 4.2) * t + sz * 0.006
            hh = h * (1 - t * 0.95) / 2
            V += [(x, c[1] + hh - 0.07 * t, z), (x, c[1] - hh - 0.07 * t, z)]
            N += [(0, 0, sz)] * 2
        for j in range(nseg):
            q = j * 2
            T += [(q, q + 1, q + 2), (q + 1, q + 3, q + 2)]
        out.append(paint(fix_winding(part(np.array(V), np.array(N, float), T)), slot=slot, fam="wool"))
    return join(out)


def build(lod, variant):
    H = K.HOUSE_WALL_TOP[variant]
    parts = tower(-1, H, variant) + tower(1, H, variant)
    if lod < 2:                                                  # battlements of packed snow along the ridge: the roofline itself turns castle
        ry = H + ROOF_RISE + ROOF_EAVE
        for i, x in enumerate(np.arange(-5.2, 5.21, 1.3)):
            if abs(x) < 1.2 or abs(x - 2.9) < 0.75:
                continue                                         # the star tower and the chimney stand there
            parts.append(paint(sbox((x, ry + 0.30, 0), (0.36, 0.34, 0.30), "y-"), "snow_lit", fam="snow"))
    return finish(parts, ao_dist=1.0, lean_amount=0.02, seed=37, strength=0.55)


def motion(variant):
    H = K.HOUSE_WALL_TOP[variant]
    tip = H + TOP + 0.2 + CAP
    return {"move1": dict(kind="sway", pivot=[-TX, round(tip + 0.86, 3), TZ], axis=[0, 1, 0], deg=16, period=2.6, phase=0.0),
            "move2": dict(kind="sway", pivot=[TX, round(tip + 0.86, 3), TZ], axis=[0, 1, 0], deg=16, period=2.9, phase=0.4)}


def sockets(variant):
    H = K.HOUSE_WALL_TOP[variant]
    return {"window_20": (-TX, round(H - 0.75, 3), TZ + TR), "window_21": (TX, round(H - 0.75, 3), TZ + TR)}
