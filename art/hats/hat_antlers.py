"""Festive reindeer antlers headband: plush winter fabric-wrapped headband arcing cleanly over the crown
in the contract band plane, crowned with bold sculpted branched reindeer antlers and festive holly accents.
Fit `band`: hair shows its `band` variant underneath (leaving the band plane clear) and hides headphones.
Slots: hat (plush headband), hat2 (sculpted warm wood antlers), accent (festive holly berries & bow)."""
import numpy as np
from clay import *
import _rig as G
import kitspec as K

ASSET = dict(id="hat_antlers", cls="hat", version=1, title="Festive antlers", slot="head_top", fit="band")
C, R = A(*K.FIT_SKULL["centre"]), A(*K.FIT_SKULL["radii"])
ZB = K.FIT["band_plane_z"]                                         # -0.020: exact contract band plane


def skull_point(a, off):
    """Point over the crown in the band plane at angle a from straight up (+X = kid's left)."""
    d = A(np.sin(a), np.cos(a), 0.0)
    c = A(C[0], C[1], ZB)
    k = 1.0 / np.sqrt((d[0] / R[0]) ** 2 + (d[1] / R[1]) ** 2) * np.sqrt(max(1.0 - ((ZB - C[2]) / R[2]) ** 2, 0.0))
    return c + d * (k + off)


def loft_branch(pts, rads, seg):
    """Rounded storybook antler branch tube with closed tip."""
    Pt = np.array(pts, float)
    T = np.gradient(Pt, axis=0)
    T /= np.linalg.norm(T, axis=1, keepdims=True)
    rings = []
    for i in range(len(Pt)):
        t_v = T[i]
        ref = A(0.0, 0.0, 1.0) if abs(t_v[2]) < 0.85 else A(1.0, 0.0, 0.0)
        e1 = np.cross(ref, t_v)
        e1 /= np.linalg.norm(e1)
        e2 = np.cross(t_v, e1)
        rings.append((Pt[i], e1, e2, rads[i], rads[i], 2.0))
    p, _, _ = G.loft(rings, seg, cap0=False, cap1=True)
    return p


def make_headband(lod):
    """Plush fabric-wrapped winter headband hugging cleanly at off=0.054 above the fit skull."""
    n = Q(17, 11, 7)
    amax = 1.72
    ang = np.linspace(-amax, amax, n)
    t_abs = np.abs(ang) / amax
    offs = lerp(0.056, 0.050, t_abs ** 1.4)
    rads = lerp(0.022, 0.014, sstep(0.40, 0.90, t_abs))
    arc = [tuple(skull_point(a, o)) for a, o in zip(ang, offs)]
    band = tube(arc, rads, Q(8, 6, 4))
    # Plush flattened ribbon profile in Z while staying safely inside band plane
    band["v"][:, 2] = ZB + (band["v"][:, 2] - ZB) * 1.45
    G.recalc_normals(band)
    paint(band, slot="hat", fam="wool")
    shade(band, 0.80, 1.0, y0=0.08, y1=0.48)
    return band


def make_antler(lod):
    """Proud chunky storybook LEFT reindeer antler rising from the plush headband."""
    seg = Q(8, 6, 4)
    # Main sweeping beam curving up & outward (strictly well inside head_top_max r=0.62, top=1.05)
    main_pts = [
        (0.112, 0.422, ZB),
        (0.168, 0.512, ZB + 0.008),
        (0.232, 0.618, ZB + 0.004),
        (0.280, 0.718, ZB - 0.006),
        (0.300, 0.768, ZB - 0.012),
    ]
    main_rads = [0.028, 0.026, 0.022, 0.016, 0.011]
    if lod == 1:
        main_pts = [main_pts[0], main_pts[2], main_pts[4]]
        main_rads = [main_rads[0], main_rads[2], main_rads[4]]
    elif lod == 2:
        main_pts = [main_pts[0], main_pts[2], main_pts[4]]
        main_rads = [main_rads[0], main_rads[2], main_rads[4]]
    beam = loft_branch(main_pts, main_rads, seg)
    parts = [beam]

    if lod < 2:
        # Upper inner fork tine
        tine_top = loft_branch(
            [(0.222, 0.600, ZB + 0.005), (0.194, 0.676, ZB + 0.026), (0.172, 0.732, ZB + 0.036)],
            [0.021, 0.016, 0.010],
            Q(6, 4),
        )
        # Forward brow tine
        tine_fwd = loft_branch(
            [(0.160, 0.498, ZB + 0.008), (0.146, 0.548, ZB + 0.072), (0.132, 0.584, ZB + 0.112)],
            [0.020, 0.015, 0.009],
            Q(6, 4),
        )
        parts += [tine_top, tine_fwd]

    if lod == 0:
        # Playful outer upper spur tine
        tine_out = loft_branch(
            [(0.258, 0.672, ZB - 0.002), (0.312, 0.706, ZB + 0.012), (0.352, 0.728, ZB + 0.018)],
            [0.016, 0.013, 0.008],
            5,
        )
        parts.append(tine_out)

    ant = join(parts)
    paint(ant, slot="hat2", fam="wood")
    shade(ant, 0.80, 1.0, y0=0.42, y1=0.78)
    return ant


def make_plush_base_ear(lod):
    """Cute cozy reindeer fleece ear tucked just below each antler base on the headband."""
    parts = []
    if lod < 2:
        ear = ball((0.186, 0.412, ZB + 0.002), (0.048, 0.028, 0.022), Q(7, 5), Q(4, 3))
        ear = xf(ear, rot=(0.0, 0.0, 0.32))
        paint(ear, slot="hat", fam="wool")
        parts.append(ear)
    return parts


def make_holly_accent(lod):
    """Festive holly sprig & gleaming berry cluster centered cleanly on the plush headband crown."""
    parts = []
    if lod == 0:
        for sx in (1.0, -1.0):
            leaf = ball((sx * 0.036, 0.464, ZB + 0.024), (0.034, 0.016, 0.012), 6, 3)
            leaf = xf(leaf, rot=(0.0, 0.0, sx * 0.25))
            paint(leaf, colour="pine_light", fam="wool")
            parts.append(leaf)
        for dx, dy in ((0.0, 0.004), (0.016, -0.006), (-0.016, -0.006)):
            berry = ball((dx, 0.462 + dy, ZB + 0.034), 0.014, 6, 3)
            paint(berry, slot="accent", fam="gloss")
            parts.append(berry)
    elif lod == 1:
        berry = ball((0.0, 0.462, ZB + 0.030), 0.018, 5, 3)
        paint(berry, slot="accent", fam="gloss")
        parts.append(berry)
    return parts


def build(lod):
    band = make_headband(lod)
    ant_l = make_antler(lod)
    ant_r = flipx(ant_l)
    parts = [band, ant_l, ant_r]
    for e in make_plush_base_ear(lod):
        parts += [e, flipx(e)]
    parts += make_holly_accent(lod)
    p = join(parts)
    keep = p["ao"].copy()
    bake_ao(p, dist=0.08, rays=Q(24, 16, 10), strength=0.34)
    p["ao"] = p["ao"] * keep / np.maximum(keep.max(), 1e-9)
    return p


def sockets():
    return {"top": (0.0, 0.775, round(ZB, 4))}
