"""Peppermint candy-stripe winter coat: cheerful red-and-white peppermint-striped A-line holiday coat
with crisp alternating candy bands across the coat body and sleeves, lush snowy faux-fur collar ruff,
plush snowy fur bottom hem trim, fluffy fur front placket strip, turned-back fur wrist cuffs, and
three gleaming glossy peppermint swirl buttons down the chest.
Rigged to the kid skeleton (art/kid/_rig.py) across all three grade bands.
Slots: main (peppermint crimson stripe), trim (peppermint cream stripe), fluff (plush white fur
collar, placket, cuffs & hem trim); glossy buttons use fixed berry/cream colours."""
import numpy as np
from clay import *
import _rig as G
import palette as P

ASSET = dict(
    id="coat_candy", cls="coat", version=1, title="Candy stripe winter coat", slot="torso",
    covers=["spine", "chest", "neck", "shoulderL", "shoulderR", "armL", "armR", "foreL", "foreR"],
)

PW = 2.45
# Festive A-line peppermint coat with sharp ring-paired stripe transitions
FULL = [
    (0.620, 0.238, 0.184, 0.002),
    (0.668, 0.240, 0.186, 0.003),   # top of plush white fur hem
    (0.750, 0.228, 0.178, 0.004),
    (0.840, 0.220, 0.172, 0.005),
    (0.935, 0.216, 0.166, 0.005),
    (1.030, 0.212, 0.162, 0.004),
    (1.130, 0.202, 0.148, 0.000),
    (1.215, 0.186, 0.132, -0.004),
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


def fur_cuff(lod, s0=0.428, s1=0.488, rad=0.083):
    """Plush snowy white faux-fur cuff around the LEFT wrist."""
    seg = Q(10, 7, 4)
    e1, e2 = -G.Z, np.cross(G.ARM_D, -G.Z)
    S = [(s0, rad * 0.78), (s0 + 0.012, rad * 1.06), (s1 - 0.012, rad * 1.04), (s1, rad * 0.72)] if lod < 2 else [(s0, rad), (s1, rad * 0.92)]
    p, _, _ = G.loft([(G.R["armL"] + G.ARM_D * s, e1, e2, r_, r_) for s, r_ in S], seg, cap0=False, cap1=True)
    if lod == 0:
        wobble(p, 0.005, 0.045, 619)
        G.recalc_normals(p)
    paint(p, slot="fluff", fam="wool")
    return rigid(p, "foreL")


def candy_sleeve(lod, seg):
    """Crisply banded peppermint candy sleeve with tight paired rings at every stripe border."""
    e1, e2 = -G.Z, np.cross(G.ARM_D, -G.Z)
    S = [
        (-0.064, 0.030), (-0.044, 0.060), (-0.018, 0.075),
        (0.042, 0.080), (0.049, 0.080),
        (0.136, 0.077), (0.143, 0.077),
        (0.232, 0.072), (0.239, 0.072),
        (0.326, 0.071), (0.333, 0.071),
        (0.415, 0.069), (0.422, 0.068),
        (0.434, 0.068),
    ] if lod == 0 else [
        (-0.058, 0.040), (0.0, 0.079), (0.138, 0.077), (0.260, 0.072), (0.380, 0.071), (0.435, 0.068),
    ]
    rings = [(G.R["armL"] + G.ARM_D * s, e1, e2, r_, r_) for s, r_ in S]
    p, ri, ca = G.loft(rings, seg, cap0=True, cap1=True)
    s_arr = np.array([x[0] for x in S])[ri]
    up = 1.0 - G.hinge(s_arr, ca, G.UP_ARM, 0.034, 0.052)
    weights(p, armL=up, foreL=1.0 - up)
    return p, s_arr


def build(lod):
    seg = Q(16, 10, 6)
    # Build crisp horizontal candy-cane stripe bands on the coat body!
    if lod == 0:
        # Pair tight rings at every stripe border so red/white peppermint transitions are razor crisp
        ys = [0.620, 0.668, 0.674, 0.768, 0.774, 0.868, 0.874, 0.968, 0.974, 1.068, 1.074, 1.168, 1.174, 1.258, 1.308, 1.340]
        rows = [(0.616, 0.145, 0.120, 0.002)] + [(y, *full(y)) for y in ys]
        rows[1] = (0.620, 0.250, 0.196, 0.002)
        rows[2] = (0.668, 0.252, 0.198, 0.003)
    elif lod == 1:
        ys = [0.620, 0.668, 0.674, 0.772, 0.872, 0.972, 1.072, 1.172, 1.265, 1.340]
        rows = [(0.616, 0.145, 0.120, 0.002)] + [(y, *full(y)) for y in ys]
        rows[1] = (0.620, 0.250, 0.196, 0.002)
        rows[2] = (0.668, 0.252, 0.198, 0.003)
    else:
        rows = [FULL[i] for i in (0, 3, 5, 8, 10)]

    body = G.trunk(rows, seg, pw=PW)
    v = body["v"]
    y = v[:, 1]
    # Crisp alternating peppermint candy stripes above the plush white fur hem (y >= 0.671)
    band_idx = np.floor((y - 0.671) / 0.100).astype(int)
    is_white_stripe = (y >= 0.671) & ((band_idx % 2) == 1)
    hem_fur = y < 0.671

    paint(body, slot="main", slot2="trim", mix=is_white_stripe.astype(float), fam="wool")
    paint(body, slot="fluff", fam="wool", where=hem_fur)
    if lod == 0:
        bot_m = hem_fur & (y > 0.618)
        ang = np.arctan2(v[:, 0], v[:, 2] + 0.002)
        puff = 1.0 + 0.014 * np.cos(ang * 8.0)
        v[:, [0, 2]] = np.where(bot_m[:, None], v[:, [0, 2]] * puff[:, None], v[:, [0, 2]])
        G.recalc_normals(body)
    G.trunk_weights(body, hem_follows_thighs=0.60)

    # Peppermint-striped sleeves + plush snowy fur wrist cuffs
    if lod < 2:
        arm, s = candy_sleeve(lod, Q(10, 7))
        s_white = ((np.floor((s + 0.05) / 0.095).astype(int) % 2) == 1).astype(float)
        paint(arm, slot="main", slot2="trim", mix=s_white, fam="wool")
        cuff = fur_cuff(lod)
        arms = G.both(join(arm, cuff))
    else:
        arm, s = G.sleeve(lod, 1.00, seg=4)
        paint(arm, slot="main", fam="wool")
        paint(arm, slot="fluff", fam="wool", where=s > 0.435)
        arms = G.both(arm)

    parts = [body, arms]

    # Plush snowy fur front placket strip + wide fur collar ruff
    if lod < 2:
        py = [0.658, 0.775, 0.905, 1.040, 1.180, 1.298] if lod == 0 else [0.662, 0.920, 1.150, 1.296]
        rings = [(front(0.0, y_, 0.005)[0], front(0.0, y_, 0.005)[1], A(1.0, 0.0, 0.0), 0.014, 0.032, 2.4) for y_ in py]
        plk, _, _ = G.loft(rings, Q(6, 4), cap0=True, cap1=True)
        if lod == 0:
            wobble(plk, 0.004, 0.048, 623)
            G.recalc_normals(plk)
        paint(plk, slot="fluff", fam="wool")
        G.trunk_weights(plk, hem_follows_thighs=0.55)
        parts.append(plk)

        n_rf = Q(14, 9)
        ring = [
            (np.sin(a) * 0.124, 1.338 - 0.026 * np.cos(a), -0.014 + np.cos(a) * 0.114)
            for a in np.linspace(0.0, 2.0 * np.pi, n_rf, endpoint=False)
        ]
        ruff = tube(ring, 0.046, Q(6, 4), closed=True)
        cy = np.interp(np.arctan2(ruff["v"][:, 0], ruff["v"][:, 2] + 0.014), [-np.pi, 0.0, np.pi], [1.364, 1.312, 1.364])
        ruff["v"][:, 1] = cy + (ruff["v"][:, 1] - cy) * 1.28
        if lod == 0:
            wobble(ruff, 0.0055, 0.050, 627)
        G.recalc_normals(ruff)
        paint(ruff, slot="fluff", fam="wool")
        weights(ruff, chest=0.78, neck=0.22)
        parts.append(ruff)

        # Three glossy peppermint candy buttons down the snowy fur placket!
        for by in (1.175, 1.025, 0.875):
            bc, _ = front(0.0, by, 0.021)
            btn = ball(tuple(bc), (0.025, 0.025, 0.012), Q(8, 5), Q(4, 3))
            if lod == 0:
                az = np.arctan2(btn["v"][:, 0] - bc[0], btn["v"][:, 1] - bc[1])
                swirl = (np.sin(az * 3.0) > 0).astype(float)
                paint(btn, colour=lambda vv, sw=swirl: lerp(A(*P.ROLE_RGB["berry"]), A(*P.ROLE_RGB["cream"]), sw[:, None]), fam="gloss")
            else:
                paint(btn, colour="berry", fam="gloss")
            G.trunk_weights(btn, hem_follows_thighs=0.25)
            parts.append(btn)

    p = join(parts)
    keep = p["ao"].copy()
    bake_ao(p, dist=0.16, rays=Q(36, 24, 12), strength=0.42)
    smooth_ao(p, 1)
    p["ao"] = p["ao"] * keep / np.maximum(keep.max(), 1e-9)
    return p


def sockets():
    return {"hood": (0.0, 1.33, -0.11)}
