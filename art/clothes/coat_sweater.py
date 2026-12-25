"""Chunky knit winter holiday sweater: cozy relaxed knit body with sculpted vertical cable ribs,
a festive Fair Isle / Nordic diamond yoke band across the upper chest, chunky ribbed turtleneck collar,
ribbed hem & wrist cuffs, and a raised knitted winter snowflake emblem on the chest.
Rigged to the kid skeleton (art/kid/_rig.py) so it stretches cleanly across all three grade bands.
Slots: main (cozy knit wool body), trim (ribbed cuffs, collar, hem & Fair Isle yoke), fluff (chest snowflake)."""
import numpy as np
from clay import *
import _rig as G

ASSET = dict(
    id="coat_sweater", cls="coat", version=1, title="Chunky knit sweater", slot="torso",
    covers=["spine", "chest", "neck", "shoulderL", "shoulderR", "armL", "armR", "foreL", "foreR"],
)

PW = 2.4
# Cozy chunky-knit silhouette with snug ribbed waist hem and warm rounded shoulders
FULL = [
    (0.692, 0.194, 0.152, 0.004),
    (0.718, 0.204, 0.160, 0.004),
    (0.752, 0.206, 0.162, 0.005),   # top of chunky ribbed hem
    (0.785, 0.218, 0.172, 0.006),   # cozy sweater blouse over hem
    (0.885, 0.220, 0.174, 0.007),
    (0.990, 0.218, 0.170, 0.006),
    (1.085, 0.216, 0.164, 0.004),   # Fair Isle yoke lower edge
    (1.155, 0.210, 0.155, 0.001),   # Fair Isle yoke center
    (1.220, 0.196, 0.140, -0.003),  # Fair Isle yoke upper edge
    (1.272, 0.168, 0.118, -0.006),
    (1.312, 0.122, 0.098, -0.008),
    (1.340, 0.088, 0.084, -0.008),
]


def full(y):
    return [float(np.interp(y, [r[0] for r in FULL], [r[k] for r in FULL])) for k in (1, 2, 3)]


def front(x, y, lift=0.0):
    def z(x_, y_):
        hw, hd, zc = full(y_)
        return zc + (1.0 - min(abs(x_) / hw, 0.999) ** PW) ** (1.0 / PW) * hd
    e = 0.004
    n = A(-(z(x + e, y) - z(x - e, y)) / (2 * e), -(z(x, y + e) - z(x, y - e)) / (2 * e), 1.0)
    n /= np.linalg.norm(n)
    return A(x, y, z(x, y)) + n * lift, n


def make_knit_collar(lod):
    """Chunky cozy ribbed turtleneck / rolled knit collar wrapping warmly around the neck."""
    n = Q(16, 10, 6)
    ring = [
        (np.sin(a) * 0.106, 1.338 - 0.018 * np.cos(a), -0.012 + np.cos(a) * 0.098)
        for a in np.linspace(0.0, 2.0 * np.pi, n, endpoint=False)
    ]
    col = tube(ring, 0.036, Q(6, 4, 4), closed=True)
    cy = np.interp(np.arctan2(col["v"][:, 0], col["v"][:, 2] + 0.012), [-np.pi, 0, np.pi], [1.356, 1.320, 1.356])
    col["v"][:, 1] = cy + (col["v"][:, 1] - cy) * 1.48
    if lod == 0:
        # Tactile knitted rib fluting around the collar
        az = np.arctan2(col["v"][:, 0], col["v"][:, 2] + 0.012)
        rib = np.cos(az * 16.0) * 0.0045
        rad = col["v"][:, [0, 2]] - A(0.0, -0.012)
        rn = rad / np.maximum(np.linalg.norm(rad, axis=1, keepdims=True), 1e-6)
        col["v"][:, [0, 2]] += rn * rib[:, None]
    G.recalc_normals(col)
    paint(col, slot="trim", fam="wool")
    weights(col, chest=0.72, neck=0.28)
    return col


def make_chest_snowflake(lod):
    """Raised knitted winter snowflake emblem centered on the sweater chest."""
    parts = []
    if lod == 2:
        return parts
    cx, cy = 0.0, 1.010
    center, cn = front(cx, cy, 0.008)
    # 3 crossed knitted yarn bars forming a crisp 6-point winter holiday snowflake
    r_arm = 0.068
    arm_r = 0.011 if lod == 0 else 0.013
    for k in range(3):
        ang = k * np.pi / 3.0
        dx, dy = float(np.sin(ang) * r_arm), float(np.cos(ang) * r_arm)
        p0, _ = front(cx - dx, cy - dy, 0.008)
        p1, _ = front(cx + dx, cy + dy, 0.008)
        bar = tube([tuple(p0), tuple(center), tuple(p1)], [arm_r * 0.85, arm_r, arm_r * 0.85], 4)
        paint(bar, slot="fluff", fam="wool")
        parts.append(bar)
    if lod == 0:
        # Plump knitted snowflake center diamond + 4 corner snow-dots around the motif
        hub = ball(tuple(center + cn * 0.004), (0.022, 0.022, 0.012), 6, 3)
        paint(hub, slot="trim", fam="wool")
        parts.append(hub)
        for sx in (1.0, -1.0):
            for sy in (1.0, -1.0):
                dc, _ = front(sx * 0.088, cy + sy * 0.044, 0.007)
                dot = ball(tuple(dc), (0.012, 0.012, 0.008), 5, 3)
                paint(dot, slot="fluff", fam="wool")
                parts.append(dot)
    motif = join(parts)
    G.trunk_weights(motif, hem_follows_thighs=0.15)
    return [motif]


def build(lod):
    seg = Q(16, 10, 6)
    if lod == 0:
        rows = [(0.688, 0.120, 0.100, 0.004)] + FULL
    elif lod == 1:
        rows = [(0.688, 0.120, 0.100, 0.004)] + [FULL[i] for i in (0, 2, 4, 6, 7, 8, 10, 11)]
    else:
        rows = [FULL[i] for i in (0, 3, 6, 8, 11)]

    body = G.trunk(rows, seg, pw=PW)
    v = body["v"]
    y = v[:, 1]
    hem = y < 0.758
    # Festive Fair Isle / Nordic diamond yoke band across upper chest & shoulders (y = 1.08..1.23)
    az = np.arctan2(v[:, 0], v[:, 2] + 0.005)
    yoke = (y > 1.080) & (y < 1.228)
    diamond = (np.abs(np.sin(az * 6.0)) * 0.045 + np.abs(y - 1.155)) < 0.052
    yoke_band = yoke & ((y < 1.105) | (y > 1.202) | diamond)

    paint(body, slot="main", fam="wool")
    paint(body, slot="trim", fam="wool", where=hem)
    paint(body, slot="main", slot2="trim", mix=yoke_band.astype(float), fam="wool", where=yoke)

    if lod == 0:
        # Tactile vertical knit ribbing on the waist hem AND gentle cable-knit ridges down the front torso!
        col = np.arange(len(v)) % seg
        in_grid = np.arange(len(v)) < len(rows) * seg
        hem_rib = hem & (y > 0.692) & (y < 0.755) & (col % 2 == 0) & in_grid
        cable = (~hem) & (y < 1.095) & (col % 2 == 0) & in_grid
        v[:, [0, 2]] = np.where(hem_rib[:, None], v[:, [0, 2]] * 1.028, v[:, [0, 2]])
        v[:, [0, 2]] = np.where(cable[:, None], v[:, [0, 2]] * 1.014, v[:, [0, 2]])
        G.recalc_normals(body)
    G.trunk_weights(body, hem_follows_thighs=0.45)

    # Cozy chunky knit sleeves with contrast Nordic band + ribbed wrist cuffs
    if lod < 2:
        arm, s = G.sleeve(lod, 0.98, cuff=False, quilt=0.0, seg=Q(10, 7, 4))
        paint(arm, slot="main", fam="wool")
        # Matching Fair Isle stripe band around upper sleeve
        arm_band = (s > 0.055) & (s < 0.135)
        paint(arm, slot="main", slot2="trim", mix=arm_band.astype(float), fam="wool", where=arm_band)
        cuff = G.rib_cuff(lod, s0=0.432, s1=0.488, rad=0.077, ribs=Q(10, 6, 4))
        paint(cuff, slot="trim", fam="wool")
        arms = G.both(join(arm, cuff))
    else:
        arm, s = G.sleeve(lod, 0.98, seg=4)
        paint(arm, slot="main", fam="wool")
        paint(arm, slot="trim", fam="wool", where=s > 0.435)
        arms = G.both(arm)

    collar = make_knit_collar(lod)
    parts = [body, arms, collar] + make_chest_snowflake(lod)

    p = join(parts)
    keep = p["ao"].copy()
    bake_ao(p, dist=0.16, rays=Q(40, 28, 14), strength=0.44)
    smooth_ao(p, 1)
    p["ao"] = p["ao"] * keep / np.maximum(keep.max(), 1e-9)
    if lod < 2:
        G.line_ao(p, p["v"][:, 1], 0.755, 0.007, 0.34)
        G.line_ao(p, p["v"][:, 1], 1.084, 0.008, 0.18)
    return p


def sockets():
    return {}
