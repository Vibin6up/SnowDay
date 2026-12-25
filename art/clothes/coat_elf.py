"""Workshop Elf Tunic: festive spruce-green workshop tunic with playful crimson scalloped zig-zag
collar points tipped with golden jingle beads, scalloped crimson skirt hem trim, turned crimson
wrist cuffs, and a gleaming sculpted golden workshop belt with a bold center buckle.
Rigged to the kid skeleton (art/kid/_rig.py) across all three grade bands.
Slots: main (spruce-green elf tunic), trim (crimson scalloped collar, cuffs & hem),
metal (gleaming golden belt, buckle & jingle buttons)."""
import numpy as np
from clay import *
import _rig as G

ASSET = dict(
    id="coat_elf", cls="coat", version=1, title="Workshop elf tunic", slot="torso",
    covers=["spine", "chest", "neck", "shoulderL", "shoulderR", "armL", "armR", "foreL", "foreR"],
)

PW = 2.4
FULL = [
    (0.625, 0.238, 0.184, 0.002),
    (0.672, 0.234, 0.180, 0.003),
    (0.740, 0.224, 0.172, 0.004),
    (0.825, 0.212, 0.164, 0.005),
    (0.880, 0.198, 0.154, 0.005),
    (0.910, 0.190, 0.148, 0.005),   # belt cinch waist
    (0.945, 0.204, 0.158, 0.005),
    (1.045, 0.210, 0.160, 0.004),
    (1.155, 0.198, 0.146, -0.001),
    (1.230, 0.184, 0.130, -0.004),
    (1.280, 0.158, 0.112, -0.006),
    (1.315, 0.120, 0.096, -0.008),
    (1.342, 0.086, 0.084, -0.008),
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


def make_scalloped_collar(lod):
    """Playful crimson 8-point scalloped elf collar capelet draped crisply over the shoulders."""
    seg = Q(16, 12, 6)                                             # multiple of 8 at lod0 so all 8 points are sharp!
    pts_n = 8 if lod == 0 else 6
    # Outer skirt of collar capelet from snug neck ring out over shoulders with crisp zig-zag points
    # (r_x, r_z, y_base, drop_amp, thick_y)
    prof = [
        (0.096, 0.092, 1.344, 0.000),
        (0.148, 0.132, 1.318, 0.010),
        (0.228, 0.180, 1.242, 0.082),                              # crisp scalloped downward collar tips!
        (0.214, 0.168, 1.236, 0.078),                              # tucked underside lip
        (0.096, 0.092, 1.334, 0.000),
    ] if lod < 2 else [
        (0.100, 0.094, 1.342, 0.000),
        (0.224, 0.176, 1.242, 0.072),
        (0.100, 0.094, 1.334, 0.000),
    ]

    def fn(u, v):
        a = u * 2.0 * np.pi
        j = np.clip(np.round(v * (len(prof) - 1)).astype(int), 0, len(prof) - 1)
        rx = np.array([p[0] for p in prof])[j]
        rz = np.array([p[1] for p in prof])[j]
        yb = np.array([p[2] for p in prof])[j]
        amp = np.array([p[3] for p in prof])[j]
        # Crisp triangular/scalloped elf collar points (a = 0 is front center +Z)
        wave = (0.5 + 0.5 * np.cos(a * pts_n)) ** 1.35
        x = np.sin(a) * rx
        z = -0.008 + np.cos(a) * rz
        y = yb - amp * wave
        return np.stack([x, y, z], 1)

    col = surf(seg, len(prof) - 1, fn, wrap_u=True)
    col = fix_winding(G.recalc_normals(fix_winding(col)))
    paint(col, slot="trim", fam="wool")
    # Smoothly follow chest, neck, and shoulders so collar rides naturally with arm movement
    v = col["v"]
    sh = 0.35 * sstep(0.12, 0.22, np.abs(v[:, 0]))
    shl = sh * (v[:, 0] > 0)
    shr = sh * (v[:, 0] < 0)
    nk = 0.22 * sstep(1.30, 1.35, v[:, 1])
    ch = np.clip(1.0 - sh - nk, 0.0, 1.0)
    weights(col, chest=ch, neck=nk, shoulderL=shl, shoulderR=shr)

    parts = [col]
    if lod == 0:
        # Tiny gleaming golden jingle bells perched on the 4 front-visible elf collar points!
        for k in (0, 1, 7, 4):
            a = k * 2.0 * np.pi / pts_n
            bx = float(np.sin(a) * 0.224)
            bz = -0.008 + float(np.cos(a) * 0.178)
            by = 1.242 - 0.082 - 0.006
            bell = ball((bx, by, bz), 0.015, 6, 3)
            paint(bell, slot="metal", fam="metal")
            weights(bell, chest=0.85, shoulderL=0.15 if bx > 0.12 else 0.0, shoulderR=0.15 if bx < -0.12 else 0.0)
            parts.append(bell)
    return parts


def make_gold_belt(lod):
    """Gleaming sculpted golden workshop belt with bold decorative center buckle & chest buttons."""
    bseg = Q(16, 10, 6)
    b_hw, b_hd, b_zc = full(0.910)
    b_rings = [
        ((0.0, 0.884, b_zc), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), b_hd + 0.014, b_hw + 0.014, PW),
        ((0.0, 0.910, b_zc), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), b_hd + 0.018, b_hw + 0.017, PW),
        ((0.0, 0.936, b_zc), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), b_hd + 0.014, b_hw + 0.014, PW),
    ] if lod < 2 else [
        ((0.0, 0.886, b_zc), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), b_hd + 0.016, b_hw + 0.016, PW),
        ((0.0, 0.934, b_zc), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), b_hd + 0.016, b_hw + 0.016, PW),
    ]
    belt, _, _ = G.loft(b_rings, bseg, cap0=False, cap1=False)
    paint(belt, slot="metal", fam="metal")
    G.trunk_weights(belt, hem_follows_thighs=0.30)
    parts = [belt]

    if lod < 2:
        bc, bn = front(0.0, 0.910, 0.020)
        buckle, _, _ = G.loft(
            [(bc + A(dx, 0.0, 0.0), bn, A(0.0, 1.0, 0.0), 0.014, 0.034, 4.0) for dx in (-0.032, 0.0, 0.032)],
            4, phase=0.5,
        )
        paint(buckle, slot="metal", fam="metal")
        G.trunk_weights(buckle, hem_follows_thighs=0.30)
        parts.append(buckle)

    if lod == 0:
        # Two gleaming golden workshop tunic buttons above the gold belt
        for by in (1.020, 1.105):
            c_, _ = front(0.0, by, 0.008)
            btn = ball(tuple(c_), (0.018, 0.018, 0.011), 6, 4)
            paint(btn, slot="metal", fam="metal")
            G.trunk_weights(btn, hem_follows_thighs=0.15)
            parts.append(btn)
    return parts


def build(lod):
    seg = Q(16, 10, 6)
    if lod == 0:
        rows = [(0.620, 0.145, 0.120, 0.002)] + FULL
    elif lod == 1:
        rows = [(0.620, 0.145, 0.120, 0.002)] + [FULL[i] for i in (0, 1, 3, 5, 7, 8, 10, 12)]
    else:
        rows = [FULL[i] for i in (0, 3, 5, 8, 12)]

    body = G.trunk(rows, seg, pw=PW)
    v = body["v"]
    # Playful scalloped zig-zag hem flare on the bottom edge of the tunic at LOD0
    if lod == 0:
        az = np.arctan2(v[:, 0], v[:, 2] + 0.002)
        zig = (0.5 + 0.5 * np.cos(az * 8.0)) * 0.022
        is_bot = (v[:, 1] > 0.621) & (v[:, 1] < 0.650)
        v[:, 1] = np.where(is_bot, v[:, 1] - zig, v[:, 1])
        G.recalc_normals(body)

    hem_band = v[:, 1] < 0.678
    paint(body, slot="main", fam="wool")
    paint(body, slot="trim", fam="wool", where=hem_band)
    G.trunk_weights(body, hem_follows_thighs=0.60)

    # Cozy spruce-green sleeves + festive crimson turned cuffs
    if lod < 2:
        arm, _ = G.sleeve(lod, 0.98, cuff=False, quilt=0.0, seg=Q(10, 7, 4))
        paint(arm, slot="main", fam="wool")
        cuff = G.rib_cuff(lod, s0=0.432, s1=0.488, rad=0.080, ribs=Q(10, 6, 4))
        paint(cuff, slot="trim", fam="wool")
        arms = G.both(join(arm, cuff))
    else:
        arm, s = G.sleeve(lod, 0.98, seg=4)
        paint(arm, slot="main", fam="wool")
        paint(arm, slot="trim", fam="wool", where=s > 0.435)
        arms = G.both(arm)

    parts = [body, arms] + make_scalloped_collar(lod) + make_gold_belt(lod)

    p = join(parts)
    keep = p["ao"].copy()
    bake_ao(p, dist=0.16, rays=Q(36, 24, 12), strength=0.42)
    smooth_ao(p, 1)
    p["ao"] = p["ao"] * keep / np.maximum(keep.max(), 1e-9)
    if lod < 2:
        G.line_ao(p, p["v"][:, 1], 0.880, 0.009, 0.28)
        G.line_ao(p, p["v"][:, 1], 0.940, 0.009, 0.24)
    return p


def sockets():
    return {"hood": (0.0, 1.33, -0.11)}
