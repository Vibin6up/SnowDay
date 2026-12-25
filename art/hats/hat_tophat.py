"""Snowy stove-pipe top hat (Snowman top hat): classic gently-flared dapper charcoal top hat with a softly
curved rolled brim, festive crimson ribbon band, sculpted holly leaves & glossy berries, and a pillowy
layer of freshly fallen snow resting atop the crown.
Fit `perch`: sits jauntily atop the fit skull crown (hair shows its `perch` variant underneath).
Slots: hat (top-hat felt body), accent (festive ribbon band), fluff (snowy top drift)."""
import numpy as np
from clay import *
import _rig as G
import kitspec as K

ASSET = dict(id="hat_tophat", cls="hat", version=1, title="Snowman top hat", slot="head_top", fit="perch")
CROWN = A(*K.HEAD_ANCHORS["crown"])                                # (0.0, 0.395, -0.015)
BASE_Y = float(CROWN[1]) + 0.022                                   # 0.417: safely clear of fit skull & perch hair
BASE_Z = float(CROWN[2]) + 0.004


def make_tophat_body(lod):
    """Dapper flared stove-pipe top hat with softly rolled brim and crimson ribbon band."""
    seg = Q(20, 12, 8)
    if lod == 0:
        prof = [
            (0.000, 0.008),
            (0.118, 0.006),
            (0.214, 0.014),
            (0.228, 0.024),
            (0.220, 0.036),
            (0.140, 0.032),
            (0.136, 0.088),                                        # top of ribbon band
            (0.146, 0.195),
            (0.160, 0.282),                                        # classic flared stove-pipe rim
            (0.154, 0.296),
            (0.000, 0.300),
        ]
    elif lod == 1:
        prof = [
            (0.000, 0.008),
            (0.224, 0.018),
            (0.220, 0.036),
            (0.138, 0.032),
            (0.136, 0.088),
            (0.158, 0.286),
            (0.000, 0.298),
        ]
    else:
        prof = [
            (0.000, 0.010),
            (0.222, 0.022),
            (0.138, 0.034),
            (0.156, 0.288),
            (0.000, 0.296),
        ]
    body = lathe(prof, seg=seg)
    v = body["v"]
    # Classic jaunty saddle curl along the outer brim (lifts slightly at sides, dips softly at front/back)
    r_xz = np.hypot(v[:, 0], v[:, 2])
    brim_k = sstep(0.138, 0.225, r_xz) * (1.0 - sstep(0.045, 0.075, v[:, 1]))
    az = np.arctan2(v[:, 0], v[:, 2])
    v[:, 1] += brim_k * (0.018 * (np.sin(az) ** 2) - 0.004 * (np.cos(az) ** 2))
    G.recalc_normals(body)

    paint(body, slot="hat", fam="wool")
    is_ribbon = (v[:, 1] >= 0.028) & (v[:, 1] <= 0.092) & (r_xz < 0.146)
    paint(body, slot="accent", fam="wool", where=is_ribbon)
    shade(body, 0.80, 1.0, y0=0.0, y1=0.31)
    # Crisp crease shadow right above the brim
    G.line_ao(body, v[:, 1], 0.034, 0.010, 0.26)
    return body


def make_snow_cap(lod):
    """Pillowy freshly-fallen snow drift resting atop the stove-pipe crown."""
    seg = Q(14, 9, 6)
    prof = [
        (0.000, 0.296),
        (0.142, 0.295),
        (0.168, 0.302),
        (0.164, 0.324),
        (0.118, 0.342),
        (0.000, 0.348),
    ] if lod == 0 else [
        (0.000, 0.296),
        (0.164, 0.304),
        (0.130, 0.338),
        (0.000, 0.346),
    ]
    snow = lathe(prof, seg=seg)
    if lod == 0:
        wobble(snow, 0.006, 0.055, 1301)
        G.recalc_normals(snow)
    paint(snow, slot="fluff", fam="snow")
    shade(snow, 0.86, 1.0, y0=0.29, y1=0.36)
    return snow


def make_holly(lod):
    """Festive sculpted holly leaves & glossy berries tucked into the front-left ribbon band."""
    parts = []
    if lod < 2:
        for ang, dx, dy, dz in ((-0.38, 0.106, 0.072, 0.102), (0.35, 0.078, 0.068, 0.122)):
            leaf = ball((0.0, 0.0, 0.0), (0.036, 0.015, 0.012), Q(6, 5), Q(4, 3))
            leaf = xf(leaf, t=(dx, dy, dz), rot=(0.15, -0.65, ang))
            paint(leaf, colour="pine_light", fam="wool")
            parts.append(leaf)
        # Plump glossy holly berries clustered at the ribbon knot
        berry_pos = [(0.096, 0.064, 0.112), (0.114, 0.056, 0.098), (0.088, 0.052, 0.118)] if lod == 0 else [(0.098, 0.062, 0.110)]
        for bx, by, bz in berry_pos:
            b = ball((bx, by, bz), 0.015, Q(6, 5), Q(4, 3))
            paint(b, colour="berry", fam="gloss")
            parts.append(b)
    return parts


def build(lod):
    parts = [make_tophat_body(lod)]
    if lod < 2:
        parts.append(make_snow_cap(lod))
        parts += make_holly(lod)
    else:
        # Lightweight snow puff on lod2 so silhouette reads cleanly from afar
        cap = ball((0.0, 0.312, 0.0), (0.158, 0.032, 0.158), 6, 3)
        paint(cap, slot="fluff", fam="snow")
        parts.append(cap)

    p = join(parts)
    # Perch with a playful slight back-right tilt centered cleanly on the crown
    p = xf(p, t=(0.0, BASE_Y, BASE_Z), rot=(-0.06, 0.0, -0.07))
    return p


def sockets():
    return {"top": (0.025, round(BASE_Y + 0.352, 4), round(BASE_Z - 0.020, 4))}
