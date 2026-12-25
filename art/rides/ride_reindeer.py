"""Sculpted Pixar clay Flying Reindeer Ride: majestic chestnut holiday reindeer in a poised
prancing stance with creamy chest ruff, glowing ruby nose, expressive Pixar eyes, plush crimson
velvet saddle with golden trim & brass U-stirrups, gleaming brass harness & curved reins aligned
to rider IK, festive jingle-bell collar, and majestic branching snow-tipped antlers."""
import math
import numpy as np
from clay import *

ASSET = dict(id="ride_reindeer", cls="ride", version=1, title="Pixar clay flying reindeer ride")


def _eye_unit(sx, lod):
    parts = []
    cx, cy, cz = sx * 0.135, 1.575, 0.865
    rot = (0.0, sx * 0.32, 0.0)
    scl = xf(ball((0, 0, 0), (0.044, 0.048, 0.026), Q(7, 5, 4), Q(4, 3, 2)), (cx, cy, cz), rot=rot)
    parts.append(paint(scl, "eye_white", fam="eye"))
    pup = xf(ball((0, 0.002, 0.018), (0.028, 0.032, 0.016), Q(6, 4, 3), Q(3, 2, 2)), (cx, cy, cz), rot=rot)
    parts.append(paint(pup, "pupil", fam="eye"))
    if lod == 0:
        c1 = xf(ball((0.010, 0.014, 0.028), (0.010, 0.011, 0.007), 5, 3), (cx, cy, cz), rot=rot)
        parts.append(paint(c1, "eye_white", fam="eye"))
    return parts


def _quad_pts(p0, p1, p2, n=5):
    """Quadratic Bezier polyline passing cleanly through p1 at t=0.5."""
    a, m, b = A(*p0), A(*p1), A(*p2)
    ctrl = m * 2.0 - (a + b) * 0.5
    pts = []
    for t in np.linspace(0.0, 1.0, n):
        u = 1.0 - t
        p = u * u * a + 2.0 * u * t * ctrl + t * t * b
        pts.append((float(p[0]), float(p[1]), float(p[2])))
    return pts


def build(lod):
    parts = []

    # 1. Organic Pixar Storybook Clay Reindeer body + poised prancing legs grounded at y = 0.0
    torso = ell((0.0, 0.88, -0.05), (0.31, 0.27, 0.64), rot=(-0.03, 0.0, 0.0))
    chest = ell((0.0, 0.92, 0.44), (0.28, 0.26, 0.29))
    rump = ell((0.0, 0.89, -0.46), (0.30, 0.26, 0.28))
    neck = cap((0.0, 0.98, 0.48), (0.0, 1.46, 0.68), 0.20, 0.15)
    head = ell((0.0, 1.55, 0.72), (0.205, 0.188, 0.235))
    muzzle = ell((0.0, 1.485, 0.94), (0.122, 0.095, 0.168), rot=(0.12, 0.0, 0.0))

    # Poised flying-ready stance: front-right planted cleanly at y=0, front-left gracefully lifted prancing,
    # both hind legs swept dynamically and grounded cleanly at y=0!
    legs = [
        # Front-right (planted)
        cap((0.20, 0.76, 0.44), (0.21, 0.40, 0.49), 0.105, 0.062),
        cap((0.21, 0.40, 0.49), (0.21, 0.05, 0.46), 0.056, 0.048),
        ell((0.21, 0.04, 0.48), (0.058, 0.046, 0.072)),
        # Front-left (graceful prancing tuck)
        cap((-0.20, 0.76, 0.44), (-0.21, 0.46, 0.64), 0.105, 0.062),
        cap((-0.21, 0.46, 0.64), (-0.21, 0.18, 0.48), 0.056, 0.048),
        ell((-0.21, 0.15, 0.46), (0.058, 0.046, 0.070)),
        # Back-right (planted)
        cap((0.21, 0.76, -0.45), (0.21, 0.39, -0.56), 0.125, 0.066),
        cap((0.21, 0.39, -0.56), (0.21, 0.05, -0.48), 0.058, 0.048),
        ell((0.21, 0.04, -0.46), (0.058, 0.046, 0.072)),
        # Back-left (planted slightly forward for dynamic stride)
        cap((-0.21, 0.76, -0.45), (-0.21, 0.39, -0.48), 0.125, 0.066),
        cap((-0.21, 0.39, -0.48), (-0.21, 0.05, -0.36), 0.058, 0.048),
        ell((-0.21, 0.04, -0.34), (0.058, 0.046, 0.072)),
    ]

    f_body = U(0.085, torso, chest, rump, neck)
    f_body = U(0.065, f_body, head, muzzle)
    f_body = U(0.055, f_body, *legs)
    f_body = cut(0.012, handmade(f_body, 0.008, 0.35, 131), plane((0, 1, 0), 0.0))

    body = floor_cut(mesh(f_body, (-0.42, -0.02, -0.85), (0.42, 1.82, 1.18), Q(980, 420, 140), vox=Q(0.028, 0.038, 0.052)))

    v = body["v"]
    coat_lo = A(*P.ROLE_RGB["timber"])
    coat_hi = A(*P.ROLE_RGB["timber_light"])
    cream_c = A(*P.ROLE_RGB["cream"])
    hoof_c = A(*P.ROLE_RGB["coal"])

    # Warm chestnut gradient + creamy chest ruff, belly & muzzle + dark hooves
    m_belly = (1.0 - sstep(0.64, 0.84, v[:, 1])) * (1.0 - sstep(0.18, 0.30, np.abs(v[:, 0]))) * sstep(-0.35, 0.18, v[:, 2]) * sstep(0.55, 0.65, v[:, 1])
    m_chest = sstep(0.36, 0.62, v[:, 2]) * sstep(0.70, 0.86, v[:, 1]) * (1.0 - sstep(1.26, 1.44, v[:, 1]))
    m_muz = sstep(0.84, 0.96, v[:, 2]) * sstep(1.36, 1.45, v[:, 1]) * (1.0 - sstep(1.52, 1.59, v[:, 1]))
    m_cream = np.clip(np.maximum.reduce([m_belly, m_chest, m_muz]), 0.0, 1.0)[:, None]
    up_grad = np.clip((v[:, 1] - 0.55) / 1.10, 0.0, 1.0)[:, None]
    col = lerp(lerp(coat_lo, coat_hi, up_grad * 0.72), cream_c, m_cream * 0.86)
    paint(body, col, fam="hair")
    # Dark hooves at bottom of planted & lifted legs
    is_hoof = (v[:, 1] < 0.115) | ((v[:, 0] < -0.08) & (v[:, 2] > 0.30) & (v[:, 1] < 0.215))
    paint(body, hoof_c, fam="clay", where=is_hoof)
    shade(body, 0.86, 1.0)
    parts.append(body)

    # 2. Expressive swept ears & fluffy upturned white tail
    for sx in (1, -1):
        e_prof = [(0.068, 0.0), (0.062, 0.075), (0.036, 0.15), (0.0, 0.20)] if lod < 2 else [(0.064, 0.0), (0.036, 0.12), (0.0, 0.19)]
        ear = lathe(e_prof, Q(7, 5, 4), squash=(1.0, 0.52))
        paint(ear, "timber_light", fam="hair")
        parts.append(xf(ear, (sx * 0.19, 1.64, 0.66), rot=(-0.12, sx * 0.18, -sx * 0.78)))

    t_pts = [(0.0, 0.98, -0.70), (0.0, 1.07, -0.80), (0.0, 1.16, -0.78)]
    tail = tube(t_pts, [0.065, 0.078, 0.036], Q(7, 5, 4))
    paint(tail, "cream", fam="wool")
    parts.append(tail)

    # 3. Expressive Pixar eyes, rosy cheeks & BRIGHT GLOWING RUBY NOSE!
    for sx in (1, -1):
        parts.extend(_eye_unit(sx, lod))
        if lod == 0:
            parts.append(paint(ball((sx * 0.145, 1.50, 0.85), (0.036, 0.024, 0.020), 6, 4), "rose", fam="wool"))
    parts.append(paint(ball((0.0, 1.505, 1.105), 0.062, Q(10, 7, 5), Q(6, 4, 3)), "berry", fam="glow"))
    if lod < 2:
        parts.append(paint(ball((0.018, 1.528, 1.152), (0.016, 0.014, 0.010), 5, 3), "eye_white", fam="glow"))

    # 4. Plush Velvet Red Saddle (`main` slot) with Golden Trim (`trim` slot), pommel, cantle & brass U-stirrups!
    # Gold-edged saddle blanket hugging torso
    blanket = ball((0.0, 1.09, -0.14), (0.345, 0.11, 0.47), Q(10, 7, 5), Q(5, 3, 2))
    parts.append(paint(blanket, slot="trim", fam="wool"))
    velvet = ball((0.0, 1.125, -0.14), (0.33, 0.105, 0.445), Q(10, 7, 5), Q(5, 3, 2))
    parts.append(paint(velvet, slot="main", fam="wool"))
    # Deep crimson cushioned seat right at REIN_SEAT_Y = 1.165
    if lod < 2:
        seat = ball((0.0, 1.165, -0.15), (0.235, 0.058, 0.32), Q(8, 6), Q(4, 3))
        seat_col = tuple(lerp(A(*P.ROLE_RGB["barn_red"]), A(*P.ROLE_RGB["ink"]), 0.25))
        parts.append(paint(seat, seat_col, fam="wool"))
    # Pommel & cantle bolsters
    parts.append(paint(ball((0.0, 1.215, 0.04), (0.17, 0.068, 0.075), Q(7, 5, 4), Q(4, 3, 2)), slot="main", fam="wool"))
    parts.append(paint(ball((0.0, 1.235, -0.34), (0.21, 0.078, 0.075), Q(7, 5, 4), Q(4, 3, 2)), slot="main", fam="wool"))

    # Saddle flaps, stirrup leathers & gleaming BRASS U-stirrups at [±0.29, 0.90, 0.19]
    for sx in (-1, 1):
        if lod == 0:
            flap = xf(ball((0, 0, 0), (0.055, 0.15, 0.18), 6, 4), (sx * 0.265, 1.06, -0.04), rot=(0, 0, sx * 0.16))
            parts.append(paint(flap, slot="main", fam="wool"))
        if lod < 2:
            strap = tube([(sx * 0.25, 1.12, -0.02), (sx * 0.29, 0.96, 0.19)], 0.024, Q(5, 4))
            parts.append(paint(strap, "timber_dark", fam="clay"))
            # Brass stirrup loop right at rider boot IK target [±0.29, 0.90, 0.19]
            st_pts = [
                (sx * 0.29, 0.955, 0.19),
                (sx * 0.29, 0.910, 0.245),
                (sx * 0.29, 0.845, 0.240),
                (sx * 0.29, 0.845, 0.140),
                (sx * 0.29, 0.910, 0.135),
                (sx * 0.29, 0.955, 0.19),
            ]
            parts.append(paint(tube(st_pts, 0.018, Q(4, 3)), "brass", fam="metal"))

    # 5. Festive Velvet Collar, 3 Golden Sleigh Bells, Brass Bridle Harness & Curved Reins!
    cn = Q(10, 7, 5)
    c_ring = [(math.sin(a) * 0.225, 1.18 - math.cos(a) * 0.072, 0.57 + math.cos(a) * 0.215) for a in np.linspace(0, 2 * math.pi, cn, endpoint=False)]
    parts.append(paint(tube(c_ring, 0.045, Q(5, 4, 3), closed=True), slot="main", fam="wool"))
    # Three gleaming golden sleigh bells on front chest
    parts.append(paint(ball((0.0, 1.06, 0.79), 0.068, Q(7, 5, 4), Q(4, 3, 2)), "gold", fam="metal"))
    if lod < 2:
        for sx in (-1, 1):
            parts.append(paint(ball((sx * 0.12, 1.10, 0.74), 0.050, Q(6, 4), Q(3, 2)), "gold", fam="metal"))

    # Bridle noseband, browband, cheek straps, brass bit rings & taut curved reins to [±0.22, 1.44, 0.24]
    if lod < 2:
        nb_n = Q(8, 6)
        nb_ring = [(math.sin(a) * 0.146, 1.485 + math.cos(a) * 0.118, 0.90 + math.cos(a) * 0.025) for a in np.linspace(0, 2 * math.pi, nb_n, endpoint=False)]
        parts.append(paint(tube(nb_ring, 0.022, Q(4, 3), closed=True), slot="main", fam="clay"))
        brow = tube(_quad_pts((-0.195, 1.60, 0.66), (0.0, 1.665, 0.91), (0.195, 1.60, 0.66), Q(4, 3)), 0.017, Q(4, 3))
        parts.append(paint(brow, "brass", fam="metal"))
    for sx in (-1, 1):
        if lod == 0:
            cheek = tube([(sx * 0.146, 1.48, 0.90), (sx * 0.195, 1.545, 0.78), (sx * 0.195, 1.60, 0.66)], 0.018, 4)
            parts.append(paint(cheek, slot="main", fam="clay"))
        # Brass bit ring on each side of muzzle
        if lod < 2:
            parts.append(paint(ball((sx * 0.152, 1.475, 0.90), 0.034, Q(5, 4), Q(3, 2)), "brass", fam="metal"))
        # Curved reins meeting rider's hands at [±0.22, 1.44, 0.24]
        rein_pts = _quad_pts((sx * 0.152, 1.475, 0.90), (sx * 0.255, 1.435, 0.56), (sx * 0.22, 1.44, 0.24), Q(5, 4, 3))
        parts.append(paint(tube(rein_pts, 0.024, Q(4, 3, 3)), slot="main", fam="clay"))
        if lod == 0:
            gold_trim = _quad_pts((sx * 0.152, 1.498, 0.90), (sx * 0.255, 1.458, 0.56), (sx * 0.22, 1.463, 0.24), 4)
            parts.append(paint(tube(gold_trim, 0.010, 3), "gold", fam="metal"))

    # 6. Majestic Branching Snow-Tipped Antlers!
    for sx in (-1, 1):
        beam = [
            (sx * 0.09, 1.68, 0.68),
            (sx * 0.21, 1.96, 0.58),
            (sx * 0.30, 2.24, 0.65),
            (sx * 0.40, 2.40, 0.60),
        ] if lod < 2 else [(sx * 0.09, 1.68, 0.68), (sx * 0.24, 2.04, 0.60), (sx * 0.39, 2.38, 0.61)]
        rs = [0.028, 0.023, 0.018, 0.012] if lod < 2 else [0.028, 0.020, 0.013]
        parts.append(paint(tube(beam, rs, Q(5, 4, 3)), "timber_light", fam="clay"))

        # Brow tine (sweeping forward) & mid/crown fork tines
        t_brow = [(sx * 0.13, 1.78, 0.65), (sx * 0.17, 1.89, 0.87)]
        parts.append(paint(tube(t_brow, [0.018, 0.011], Q(4, 3, 3)), "timber_light", fam="clay"))
        if lod < 2:
            t_mid = [(sx * 0.22, 1.98, 0.59), (sx * 0.34, 2.14, 0.75)]
            parts.append(paint(tube(t_mid, [0.018, 0.011], Q(4, 3)), "timber_light", fam="clay"))
            t_top = [(sx * 0.29, 2.21, 0.65), (sx * 0.26, 2.40, 0.76)]
            parts.append(paint(tube(t_top, [0.016, 0.010], Q(4, 3)), "timber_light", fam="clay"))

        # Plush frosted SNOW-TIPPED antler caps!
        tip_pts = [
            (sx * 0.17, 1.90, 0.88),
            (sx * 0.34, 2.15, 0.76),
            (sx * 0.40, 2.41, 0.60),
            (sx * 0.26, 2.41, 0.77),
        ] if lod == 0 else [(sx * 0.17, 1.90, 0.88), (sx * 0.40, 2.41, 0.60)]
        for tp in tip_pts:
            parts.append(paint(ball(tp, (0.036, 0.032, 0.036), Q(5, 4, 3), Q(3, 2, 2)), "snow_lit", fam="snow"))

    p = join(parts)
    lo_y = p["v"][:, 1].min()
    if abs(lo_y) > 1e-4:
        p["v"][:, 1] -= lo_y
    bake_ao(p, ground=0.0, dist=0.50, rays=Q(22, 14, 10), strength=0.58)
    return p


def sockets():
    return {
        "seat": (0.0, 1.165, -0.15),
        "gripL": (0.22, 1.44, 0.24),
        "gripR": (-0.22, 1.44, 0.24),
        "footL": (0.29, 0.90, 0.19),
        "footR": (-0.29, 0.90, 0.19),
        "petSeat": (0.0, 1.18, -0.52),
        "lamp": (0.0, 1.505, 1.12),
    }
