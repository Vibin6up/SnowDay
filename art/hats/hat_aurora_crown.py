"""Northern Lights Aurora Crown: shimmering crystalline northern-lights circlet swept with glowing
aurora wave ribbons, crowned by a grand 5-point starlight crest and golden royal pearls.
Fit `perch`: sits cleanly atop the fit skull crown (hair shows its `perch` variant underneath).
Slots: hat (iridescent violet crystal crown), hat2 (glowing aurora-mint ribbon waves & star crest),
metal (gleaming golden filigree pearls)."""
import numpy as np
from clay import *
import _rig as G
import kitspec as K

ASSET = dict(id="hat_aurora_crown", cls="hat", version=1, title="Northern lights aurora crown", slot="head_top", fit="perch")
CROWN = A(*K.HEAD_ANCHORS["crown"])                                # (0.0, 0.395, -0.015)
BASE_Y = float(CROWN[1]) + 0.022                                   # 0.417: clears fit skull & perch hair
BASE_Z = float(CROWN[2]) + 0.004
ARCHES = 5


def make_star_5(outer_r=0.058, inner_r=0.024, thick=0.014):
    """Crisp faceted 5-point northern-lights star crest centered at origin facing +Z (20 triangles!)."""
    V = [(0.0, 0.0, thick), (0.0, 0.0, -thick)]
    for k in range(10):
        ang = k * np.pi / 5.0
        r_ = outer_r if k % 2 == 0 else inner_r
        V.append((float(np.sin(ang) * r_), float(np.cos(ang) * r_), 0.0))
    V = np.array(V, float)
    T = []
    for k in range(10):
        i0 = 2 + k
        i1 = 2 + (k + 1) % 10
        T.append((0, i1, i0))
        T.append((1, i0, i1))
    p = part(V, np.zeros_like(V), T)
    return fix_winding(G.recalc_normals(fix_winding(p)))


def build(lod):
    r_bot = 0.125
    r_top = 0.152
    thick = 0.018
    seg = Q(25, 15, 10)                                            # multiple of 5 for sinuous aurora arches!

    prof = [
        (r_bot - thick, 0.002, 0.0),
        (r_bot - 0.004, -0.005, 0.0),
        (r_bot + 0.010, 0.006, 0.0),
        (lerp(r_bot, r_top, 0.60), 0.048, 0.55),
        (r_top, 0.074, 1.0),
        (r_top - thick, 0.070, 1.0),
        (r_bot - thick, 0.002, 0.0),
    ] if lod == 0 else ([
        (r_bot - thick, 0.002, 0.0),
        (r_bot + 0.010, 0.006, 0.0),
        (r_top, 0.074, 1.0),
        (r_top - thick, 0.070, 1.0),
        (r_bot - thick, 0.002, 0.0),
    ] if lod == 1 else [
        (r_bot - thick, 0.002, 0.0),
        (r_bot + 0.010, 0.006, 0.0),
        (r_top, 0.074, 1.0),
        (r_bot - thick, 0.002, 0.0),
    ])

    def fn(u, v):
        a = u * 2.0 * np.pi
        j = np.clip(np.round(v * (len(prof) - 1)).astype(int), 0, len(prof) - 1)
        rad = np.array([p[0] for p in prof])[j]
        y0 = np.array([p[1] for p in prof])[j]
        wk = np.array([p[2] for p in prof])[j]
        # Flowing northern-lights curtain waves rising tallest at the front crest!
        wave = (0.5 + 0.5 * np.cos(a * ARCHES)) ** 1.25
        front_rise = (np.maximum(0.0, np.cos(a)) ** 2) * 0.036
        # Gentle organic northern-lights ribbon sway
        sway = np.sin(a * ARCHES) * 0.006 * wk
        y = BASE_Y + y0 + wk * (0.068 * wave + front_rise)
        x = np.sin(a) * (rad + sway)
        z = BASE_Z + np.cos(a) * (rad + sway)
        return np.stack([x, y, z], 1)

    band = surf(seg, len(prof) - 1, fn, wrap_u=True)
    band = fix_winding(G.recalc_normals(fix_winding(band)))
    paint(band, slot="hat", fam="ice")
    shade(band, 0.86, 1.0, y0=BASE_Y - 0.01, y1=BASE_Y + 0.19)
    parts = [band]

    # Glowing northern-lights aurora ribbon tracing the undulating upper crest of the crown!
    if lod < 2:
        n_rib = Q(20, 15)
        r_pts = []
        for a in np.linspace(0.0, 2.0 * np.pi, n_rib, endpoint=False):
            wave = (0.5 + 0.5 * np.cos(a * ARCHES)) ** 1.25
            front_rise = (max(0.0, float(np.cos(a))) ** 2) * 0.036
            ry = BASE_Y + 0.074 + 0.068 * wave + front_rise + 0.008
            rr = r_top - thick * 0.42
            r_pts.append((float(np.sin(a) * rr), float(ry), BASE_Z + float(np.cos(a) * rr)))
        ribbon = tube(r_pts, 0.012, Q(5, 4), closed=True)
        paint(ribbon, slot="hat2", fam="glow")
        parts.append(ribbon)

    # Grand glowing 5-point northern-lights star crest perched proudly atop the front arch!
    star_y = BASE_Y + 0.074 + 0.068 + 0.036 + 0.048
    star = xf(make_star_5(0.056, 0.024, 0.014), t=(0.0, star_y, BASE_Z + r_top - 0.004), rot=(0.06, 0.0, 0.0))
    paint(star, slot="hat2", fam="glow")
    parts.append(star)

    # Gleaming golden filigree orbs accenting the 4 side/back aurora arches (LOD0/1)
    if lod < 2:
        orb_ks = (1, 2, 3, 4) if lod == 0 else (1, 4)
        for k in orb_ks:
            a = k * 2.0 * np.pi / ARCHES
            front_rise = (max(0.0, float(np.cos(a))) ** 2) * 0.036
            rr = r_top - thick * 0.42
            ox = float(np.sin(a) * rr)
            oz = BASE_Z + float(np.cos(a) * rr)
            oy = BASE_Y + 0.074 + 0.068 + front_rise + 0.022
            orb = ball((ox, oy, oz), 0.016, Q(6, 5), Q(4, 3))
            paint(orb, slot="metal", fam="metal")
            parts.append(orb)

    if lod == 0:
        # Shimmering glowing aurora gem centered on the forehead circlet
        gem = xf(ball((0.0, 0.0, 0.0), (0.020, 0.026, 0.014), 6, 3), t=(0.0, BASE_Y + 0.034, BASE_Z + r_bot + 0.015))
        paint(gem, slot="hat2", fam="glow")
        parts.append(gem)

    p = join(parts)
    p = xf(p, t=(0.0, -BASE_Y, -BASE_Z))
    p = xf(p, t=(0.0, BASE_Y, BASE_Z), rot=(-0.06, 0.0, 0.0))
    return p


def sockets():
    return {"top": (0.0, round(BASE_Y + 0.280, 4), round(BASE_Z, 4))}
