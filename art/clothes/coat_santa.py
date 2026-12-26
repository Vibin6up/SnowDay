"""Crimson velvet Santa winter coat: plush flared crimson velvet coat with a wide snowy-white
faux-fur collar ruff, fluffy fur front placket strip, plush fur hem trim, turned-back fur wrist cuffs,
bold dark leather waist belt, and a gleaming sculpted golden rectangular buckle.
Rigged to the kid skeleton (art/kid/_rig.py) across all three grade bands.
Slots: main (crimson velvet coat), fluff (snowy fur collar, placket, cuffs & hem),
trim (dark leather Santa belt), metal (gleaming golden belt buckle)."""
import numpy as np
from clay import *
import _rig as G

ASSET = dict(
    id="coat_santa", cls="coat", version=1, title="Santa winter coat", slot="torso",
    covers=["spine", "chest", "neck", "shoulderL", "shoulderR", "armL", "armR", "foreL", "foreR"],
)

PW = 2.45
# Festive A-line Santa coat profile: flared bottom hem for a cozy storybook holiday silhouette, cinched at belt y=0.905
FULL = [
    (0.618, 0.240, 0.186, 0.002),
    (0.664, 0.244, 0.190, 0.003),   # top of plush snowy fur hem band
    (0.725, 0.232, 0.180, 0.004),
    (0.805, 0.220, 0.172, 0.005),
    (0.875, 0.206, 0.162, 0.005),
    (0.905, 0.194, 0.152, 0.005),   # Santa belt cinch waist
    (0.940, 0.208, 0.162, 0.005),
    (1.035, 0.214, 0.164, 0.004),
    (1.145, 0.202, 0.148, -0.001),
    (1.220, 0.186, 0.132, -0.004),
    (1.272, 0.162, 0.114, -0.006),
    (1.310, 0.122, 0.098, -0.008),
    (1.340, 0.086, 0.084, -0.008),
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


def fur_cuff(lod, s0=0.430, s1=0.488, rad=0.084):
    """Plush snowy faux-fur cuff around the LEFT wrist."""
    seg = Q(10, 7, 4)
    e1, e2 = -G.Z, np.cross(G.ARM_D, -G.Z)
    S = [(s0, rad * 0.78), (s0 + 0.012, rad * 1.06), (s1 - 0.012, rad * 1.04), (s1, rad * 0.72)] if lod < 2 else [(s0, rad), (s1, rad * 0.92)]
    p, _, _ = G.loft([(G.R["armL"] + G.ARM_D * s, e1, e2, r_, r_) for s, r_ in S], seg, cap0=False, cap1=True)
    if lod == 0:
        wobble(p, 0.005, 0.044, 731)
        G.recalc_normals(p)
    paint(p, slot="fluff", fam="wool")
    return rigid(p, "foreL")


def make_santa_buckle(lod):
    """Chunky sculpted gleaming golden rectangular Santa belt buckle centered on the front belt."""
    if lod == 2:
        return []
    bc, bn = front(0.0, 0.905, 0.020)
    if lod == 1:
        blk, _, _ = G.loft(
            [(bc + A(dx, 0.0, 0.0), bn, A(0.0, 1.0, 0.0), 0.013, 0.036, 4.0) for dx in (-0.034, 0.0, 0.034)],
            4, phase=0.5,
        )
        paint(blk, slot="metal", fam="metal")
        G.trunk_weights(blk, hem_follows_thighs=0.30)
        return [blk]

    # LOD0: true framed open rectangular Santa buckle (4 beveled gold bars + center prong!)
    hw, hh, r_bar = 0.036, 0.030, 0.009
    pts = [
        tuple(bc + A(-hw, -hh, 0.0)),
        tuple(bc + A(hw, -hh, 0.0)),
        tuple(bc + A(hw, hh, 0.0)),
        tuple(bc + A(-hw, hh, 0.0)),
    ]
    frame = tube(pts, r_bar, 5, closed=True)
    prong = tube([tuple(bc + A(-hw, 0.0, 0.003)), tuple(bc + A(0.008, 0.0, 0.004))], [0.006, 0.005], 4)
    buckle = join(frame, prong)
    paint(buckle, slot="metal", fam="metal")
    G.trunk_weights(buckle, hem_follows_thighs=0.30)
    return [buckle]


def build(lod):
    seg = Q(16, 10, 6)
    if lod == 0:
        # Raised plush snowy fur hem cuff with razor-crisp transition ring at y=0.665 -> 0.669!
        rows = [
            (0.614, 0.145, 0.120, 0.002),
            (0.618, 0.252, 0.198, 0.002),
            (0.642, 0.258, 0.204, 0.003),
            (0.664, 0.254, 0.200, 0.003),
            (0.669, 0.241, 0.188, 0.003),
        ] + FULL[2:]
    elif lod == 1:
        rows = [
            (0.614, 0.145, 0.120, 0.002),
            (0.620, 0.254, 0.200, 0.002),
            (0.664, 0.254, 0.200, 0.003),
            (0.669, 0.241, 0.188, 0.003),
        ] + [FULL[i] for i in (3, 5, 7, 8, 10, 12)]
    else:
        rows = [
            (0.618, 0.252, 0.198, 0.002),
            (0.664, 0.250, 0.196, 0.003),
        ] + [FULL[i] for i in (3, 5, 8, 12)]

    body = G.trunk(rows, seg, pw=PW)
    v = body["v"]
    hem_fur = v[:, 1] < 0.666
    paint(body, slot="main", fam="wool")
    paint(body, slot="fluff", fam="wool", where=hem_fur)
    if lod == 0:
        # Subtle organic faux-fur puff undulation around the coat's bottom hem
        bot_m = hem_fur & (v[:, 1] > 0.617)
        ang = np.arctan2(v[:, 0], v[:, 2] + 0.002)
        puff = 1.0 + 0.018 * np.cos(ang * 8.0)
        v[:, [0, 2]] = np.where(bot_m[:, None], v[:, [0, 2]] * puff[:, None], v[:, [0, 2]])
        G.recalc_normals(body)
    G.trunk_weights(body, hem_follows_thighs=0.62)

    # Crimson velvet sleeves + plush snowy fur wrist cuffs
    if lod < 2:
        arm, _ = G.sleeve(lod, 1.02, cuff=False, quilt=0.0)
        paint(arm, slot="main", fam="wool")
        cuff = fur_cuff(lod)
        arms = G.both(join(arm, cuff))
    else:
        arm, s = G.sleeve(lod, 1.02)
        paint(arm, slot="main", fam="wool")
        paint(arm, slot="fluff", fam="wool", where=s > 0.435)
        arms = G.both(arm)

    parts = [body, arms]

    # Plush snowy fur vertical front placket strip from collar to hem (pure fluff wool, zero mixed families!)
    if lod < 2:
        py = [0.655, 0.770, 0.905, 1.045, 1.185, 1.300] if lod == 0 else [0.660, 0.905, 1.140, 1.298]
        rings = []
        for i, y_ in enumerate(py):
            c, n = front(0.0, y_, 0.005)
            rings.append((c, n, A(1.0, 0.0, 0.0), 0.015, 0.036, 2.4))
        plk, _, _ = G.loft(rings, Q(6, 4), cap0=True, cap1=True)
        if lod == 0:
            wobble(plk, 0.004, 0.048, 733)
            G.recalc_normals(plk)
        paint(plk, slot="fluff", fam="wool")
        G.trunk_weights(plk, hem_follows_thighs=0.55)
        parts.append(plk)

    # Bold dark leather Santa waist belt encircling the coat at y=0.905
    bseg = Q(16, 10, 6)
    b_hw, b_hd, b_zc = full(0.905)
    b_rings = [
        ((0.0, 0.878, b_zc), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), b_hd + 0.016, b_hw + 0.014, PW),
        ((0.0, 0.905, b_zc), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), b_hd + 0.020, b_hw + 0.017, PW),
        ((0.0, 0.932, b_zc), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), b_hd + 0.016, b_hw + 0.014, PW),
    ] if lod < 2 else [
        ((0.0, 0.878, b_zc), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), b_hd + 0.018, b_hw + 0.016, PW),
        ((0.0, 0.932, b_zc), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), b_hd + 0.018, b_hw + 0.016, PW),
    ]
    belt, _, _ = G.loft(b_rings, bseg, cap0=False, cap1=False)
    paint(belt, slot="trim", fam="shell")
    G.trunk_weights(belt, hem_follows_thighs=0.30)
    parts.append(belt)

    # Gleaming golden Santa belt buckle
    parts += make_santa_buckle(lod)

    # Wide pillowy snowy faux-fur collar ruff framing the neck and shoulders
    if lod < 2:
        n_rf = Q(14, 9)
        ring = [
            (np.sin(a) * 0.126, 1.338 - 0.028 * np.cos(a), -0.014 + np.cos(a) * 0.114)
            for a in np.linspace(0.0, 2.0 * np.pi, n_rf, endpoint=False)
        ]
        ruff = tube(ring, 0.048, Q(6, 4), closed=True)
        cy = np.interp(np.arctan2(ruff["v"][:, 0], ruff["v"][:, 2] + 0.014), [-np.pi, 0.0, np.pi], [1.366, 1.310, 1.366])
        ruff["v"][:, 1] = cy + (ruff["v"][:, 1] - cy) * 1.28
        if lod == 0:
            wobble(ruff, 0.006, 0.052, 735)
        G.recalc_normals(ruff)
        paint(ruff, slot="fluff", fam="wool")
        weights(ruff, chest=0.78, neck=0.22)
        parts.append(ruff)

    p = join(parts)
    keep = p["ao"].copy()
    bake_ao(p, dist=0.16, rays=Q(36, 24, 12), strength=0.44)
    smooth_ao(p, 1)
    p["ao"] = p["ao"] * keep / np.maximum(keep.max(), 1e-9)
    if lod < 2:
        G.line_ao(p, p["v"][:, 1], 0.874, 0.009, 0.30)
        G.line_ao(p, p["v"][:, 1], 0.936, 0.009, 0.26)
        G.line_ao(p, p["v"][:, 1], 0.669, 0.008, 0.32)
    return p


def sockets():
    return {"hood": (0.0, 1.33, -0.11)}
