"""Fur-trimmed winter expedition parka with cinch waist belt, metal buckle, plush faux-fur hood ruff,
lower flap pockets, front storm flap with toggles, and fur-lined cuffs.
Rigged to the kid skeleton (art/kid/_rig.py) so it stretches cleanly across all three grade bands.
Slots: main (parka shell & hood), fluff (fur ruff, hem trim & cuffs), trim (belt & toggles), metal (buckle)."""
import numpy as np
from clay import *
import _rig as G

ASSET = dict(
    id="coat_parka", cls="coat", version=1, title="Winter parka", slot="torso",
    covers=["spine", "chest", "neck", "shoulderL", "shoulderR", "armL", "armR", "foreL", "foreR"],
)

PW = 2.5
# (y, half width, half depth, z centre): longer A-line expedition silhouette with gentle cinch at belt y=0.905
FULL = [
    (0.618, 0.230, 0.178, 0.002),
    (0.652, 0.236, 0.184, 0.003),
    (0.715, 0.228, 0.178, 0.004),
    (0.800, 0.218, 0.170, 0.005),
    (0.875, 0.206, 0.160, 0.005),
    (0.905, 0.194, 0.150, 0.005),   # belt cinch waist
    (0.940, 0.207, 0.160, 0.005),
    (1.035, 0.212, 0.162, 0.004),
    (1.145, 0.200, 0.146, -0.001),
    (1.215, 0.186, 0.132, -0.004),
    (1.268, 0.164, 0.114, -0.006),
    (1.308, 0.122, 0.097, -0.008),
    (1.338, 0.086, 0.084, -0.008),
]


def full(y):
    return [float(np.interp(y, [r[0] for r in FULL], [r[k] for r in FULL])) for k in (1, 2, 3)]


def front(x, y, lift=0.0):
    def z(x_, y_):
        hw, hd, zc = full(y_)
        return zc + (1 - min(abs(x_) / hw, 0.999) ** PW) ** (1 / PW) * hd
    e = 0.004
    n = A(-(z(x + e, y) - z(x - e, y)) / (2 * e), -(z(x, y + e) - z(x, y - e)) / (2 * e), 1.0)
    n /= np.linalg.norm(n)
    return A(x, y, z(x, y)) + n * lift, n


def strip(pts, half_w, thick, lift=0.0, seg=4):
    rings = []
    for i, (x, y) in enumerate(pts):
        a, b = pts[max(i - 1, 0)], pts[min(i + 1, len(pts) - 1)]
        c, n = front(x, y, lift)
        along = front(b[0], b[1])[0] - front(a[0], a[1])[0]
        side = np.cross(along, n)
        side /= np.linalg.norm(side)
        rings.append((c, n, side, thick, half_w, 4.0))
    p, ri, _ = G.loft(rings, seg, phase=0.5 if seg == 4 else 0.0)
    return p, ri


def fur_cuff(lod, s0=0.434, s1=0.488, rad=0.082):
    """Plush turned-back faux-fur cuff around the left wrist."""
    seg = Q(10, 7, 4)
    e1, e2 = -G.Z, np.cross(G.ARM_D, -G.Z)
    S = [(s0, rad * 0.78), (s0 + 0.012, rad * 1.04), (s1 - 0.012, rad * 1.02), (s1, rad * 0.72)] if lod < 2 else [(s0, rad), (s1, rad * 0.92)]
    p, ri, _ = G.loft([(G.R["armL"] + G.ARM_D * s, e1, e2, r_, r_) for s, r_ in S], seg, cap0=False, cap1=True)
    if lod == 0:
        wobble(p, 0.0045, 0.045, 17)
        G.recalc_normals(p)
    paint(p, slot="fluff", fam="wool")
    return rigid(p, "foreL")


def build(lod):
    seg = Q(16, 10, 6)
    if lod == 0:
        # Raised plush fur hem cuff (bulges outward +0.012) with tight crisp transition ring at y=0.658 -> 0.661!
        rows = [
            (0.614, 0.145, 0.120, 0.002),
            (0.618, 0.242, 0.190, 0.002),
            (0.638, 0.248, 0.196, 0.003),
            (0.656, 0.244, 0.192, 0.003),
            (0.660, 0.233, 0.181, 0.003),
        ] + FULL[2:]
    elif lod == 1:
        rows = [
            (0.614, 0.145, 0.120, 0.002),
            (0.620, 0.244, 0.192, 0.002),
            (0.655, 0.244, 0.192, 0.003),
            (0.660, 0.232, 0.180, 0.003),
        ] + [FULL[i] for i in (2, 4, 5, 6, 7, 8, 10, 12)]
    else:
        rows = [
            (0.618, 0.242, 0.190, 0.002),
            (0.656, 0.240, 0.188, 0.003),
        ] + [FULL[i] for i in (3, 5, 8, 12)]

    body = G.trunk(rows, seg, pw=PW)
    v = body["v"]
    hem_fur = v[:, 1] < 0.658
    paint(body, slot="main", fam="shell")
    paint(body, slot="fluff", fam="wool", where=hem_fur)
    if lod == 0:
        # Subtle organic faux-fur puff undulation along the raised hem cuff
        bot_m = hem_fur & (v[:, 1] > 0.617)
        ang = np.arctan2(v[:, 0], v[:, 2] + 0.002)
        puff = 1.0 + 0.016 * np.cos(ang * 8.0)
        v[:, [0, 2]] = np.where(bot_m[:, None], v[:, [0, 2]] * puff[:, None], v[:, [0, 2]])
        G.recalc_normals(body)
    G.trunk_weights(body, hem_follows_thighs=0.62)

    # Smooth matte expedition sleeves + plush fur cuffs
    if lod < 2:
        arm, _ = G.sleeve(lod, 1.02, cuff=False, quilt=0.0)
        paint(arm, slot="main", fam="shell")
        cuff = fur_cuff(lod)
        arms = G.both(join(arm, cuff))
    else:
        arm, s = G.sleeve(lod, 1.02)
        paint(arm, slot="main", fam="shell")
        paint(arm, slot="fluff", fam="wool", where=s > 0.440)
        arms = G.both(arm)

    parts = [body, arms]

    # Cinch waist belt encircling the parka at y=0.905
    bseg = Q(16, 10, 6)
    b_hw, b_hd, b_zc = full(0.905)
    b_rings = [
        ((0, 0.884, b_zc), (0, 0, 1.0), (1.0, 0, 0), b_hd + 0.011, b_hw + 0.011, PW),
        ((0, 0.905, b_zc), (0, 0, 1.0), (1.0, 0, 0), b_hd + 0.014, b_hw + 0.014, PW),
        ((0, 0.926, b_zc), (0, 0, 1.0), (1.0, 0, 0), b_hd + 0.011, b_hw + 0.011, PW),
    ] if lod < 2 else [
        ((0, 0.885, b_zc), (0, 0, 1.0), (1.0, 0, 0), b_hd + 0.013, b_hw + 0.013, PW),
        ((0, 0.925, b_zc), (0, 0, 1.0), (1.0, 0, 0), b_hd + 0.013, b_hw + 0.013, PW),
    ]
    belt, _, _ = G.loft(b_rings, bseg, cap0=False, cap1=False)
    paint(belt, slot="trim", fam="wool")
    G.trunk_weights(belt, hem_follows_thighs=0.30)
    parts.append(belt)

    # Plush fur-trimmed hood ruff around collar + folded hood drape at upper back
    if lod < 2:
        n_rf = Q(14, 9)
        ring = [
            (np.sin(a) * 0.118, 1.342 - 0.024 * np.cos(a), -0.016 + np.cos(a) * 0.106)
            for a in np.linspace(0, 2 * np.pi, n_rf, endpoint=False)
        ]
        ruff = tube(ring, 0.044, Q(6, 4), closed=True)
        cy = np.interp(np.arctan2(ruff["v"][:, 0], ruff["v"][:, 2] + 0.016), [-np.pi, 0, np.pi], [1.366, 1.318, 1.366])
        ruff["v"][:, 1] = cy + (ruff["v"][:, 1] - cy) * 1.32
        if lod == 0:
            wobble(ruff, 0.0055, 0.055, 23)
        G.recalc_normals(ruff)
        paint(ruff, slot="fluff", fam="wool")
        weights(ruff, chest=0.78, neck=0.22)
        parts.append(ruff)

        # Folded expedition hood resting smoothly behind the shoulders
        hood = ball((0.0, 1.285, -0.118), (0.128, 0.072, 0.068), Q(8, 6), Q(5, 4))
        paint(hood, slot="main", fam="shell")
        weights(hood, chest=0.88, neck=0.12)
        parts.append(hood)

        # Front storm flap placket
        py = [0.660, 0.770, 0.905, 1.040, 1.180, 1.300] if lod == 0 else [0.665, 0.905, 1.140, 1.298]
        plk, _ = strip([(0.0, y) for y in py], 0.024, 0.009, lift=0.002, seg=4)
        paint(plk, slot="main", fam="shell")
        G.trunk_weights(plk, hem_follows_thighs=0.55)
        parts.append(plk)

        # Central metal belt buckle
        bc, bn = front(0.0, 0.905, 0.018)
        buckle, _, _ = G.loft(
            [(bc + A(dx, 0, 0), bn, A(0, 1.0, 0), 0.011, 0.028, 4.0) for dx in (-0.026, 0.0, 0.026)],
            4, phase=0.5,
        )
        paint(buckle, slot="metal", fam="metal")
        G.trunk_weights(buckle, hem_follows_thighs=0.30)
        parts.append(buckle)

    if lod == 0:
        # Three sculpted winter toggle clasps above the belt
        for ty in (1.020, 1.125, 1.225):
            tc, tn = front(0.0, ty, 0.013)
            tog = tube([tc + A(-0.022, 0, 0), tc + A(0.022, 0, 0)], [0.007, 0.007], 4)
            paint(tog, slot="trim", fam="wood")
            G.trunk_weights(tog, hem_follows_thighs=0.20)
            parts.append(tog)

        # Two chunky lower expedition flap pockets
        for sx in (1, -1):
            pts = [(sx * 0.118, 0.720), (sx * 0.124, 0.790)]
            pkt, _ = strip(pts, 0.044, 0.012, lift=0.002, seg=4)
            paint(pkt, slot="main", fam="shell")
            G.trunk_weights(pkt, hem_follows_thighs=0.62)
            flap_c, flap_n = front(sx * 0.124, 0.800, 0.009)
            flap, _, _ = G.loft(
                [(flap_c + A(sx * dx, 0, 0), flap_n, A(0, 1.0, 0), 0.010, 0.014, 4.0) for dx in (-0.042, 0.0, 0.042)],
                4, phase=0.5,
            )
            paint(flap, slot="trim", fam="wool")
            G.trunk_weights(flap, hem_follows_thighs=0.60)
            parts += [pkt, flap]

    p = join(parts)
    keep = p["ao"].copy()
    bake_ao(p, dist=0.16, rays=Q(40, 28, 14), strength=0.45)
    smooth_ao(p, 1)
    p["ao"] = p["ao"] * keep / np.maximum(keep.max(), 1e-9)
    if lod < 2:
        # Crisp cinch shadow right above and below the waist belt + crisp tucked shadow right above fur hem cuff
        G.line_ao(p, p["v"][:, 1], 0.880, 0.009, 0.32)
        G.line_ao(p, p["v"][:, 1], 0.930, 0.009, 0.28)
        G.line_ao(p, p["v"][:, 1], 0.660, 0.008, 0.30)
    return p


def sockets():
    return {"hood": (0.0, 1.33, -0.11)}
