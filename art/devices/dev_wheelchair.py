"""Always-Free Inclusivity: Sculpted Pixar Storybook Clay winter wheelchair sized snugly to kid_body seated pose!
Features chunky knobby winter snow tires, metallic spoked wheels with outer push hand-rims, front winter
casters, cushioned seat & contoured backrest, padded armrests, tubular frame with push handles, and footrests.
Class `ride`: grounded at y = 0.000, tris <= (3500, 1500, 500), <= 150 KB, carries all 6 required ride sockets.
Slots: main (painted frame), accent (cozy cushioned seat & backrest), metal (rims, spokes, hand-rims, footrests),
       boot (knobby snow tires, casters, push grips)."""
import numpy as np
from clay import *
import _rig as G

ASSET = dict(id="dev_wheelchair", cls="ride", version=1, title="Winter wheelchair")

WHEEL_X = 0.345
WHEEL_Y = 0.340            # outer tire radius + tread == 0.340 so lowest point sits cleanly on y = 0.000!
WHEEL_Z = -0.075
TIRE_R = 0.305             # torus major radius
TIRE_T = 0.032             # torus minor radius -> outer radius 0.337 (+ tread lugs -> 0.340)


def ring_pts_yz(cx, cy, cz, rad, n):
    """Circle in the YZ plane at x=cx."""
    return [(cx, cy + np.sin(a) * rad, cz + np.cos(a) * rad) for a in np.linspace(0, 2 * np.pi, n, endpoint=False)]


def make_rear_wheel(lod):
    """LEFT winter snow wheel with knobby snow tire, metallic rim, spokes, hub, and outer push hand-rim."""
    parts = []
    # 1. Chunky dark winter snow tire
    seg_ring = Q(16, 10, 6)
    seg_tube = Q(6, 4, 3)
    tire = tube(ring_pts_yz(WHEEL_X, WHEEL_Y, WHEEL_Z, TIRE_R, seg_ring), TIRE_T, seg_tube, closed=True)
    paint(tire, colour="coal", fam="clay")
    parts.append(tire)

    # 2. Knobby winter snow tread lugs around the outer tire circumference (lod0 & lod1)
    if lod < 2:
        n_lugs = Q(12, 8)
        lug_r = TIRE_R + TIRE_T - 0.004
        for i in range(n_lugs):
            a = i * 2 * np.pi / n_lugs
            ly = WHEEL_Y + np.sin(a) * lug_r
            lz = WHEEL_Z + np.cos(a) * lug_r
            lug = ball((WHEEL_X, ly, lz), (0.024, 0.011, 0.011), 4, 2)
            paint(lug, colour="coal", fam="clay")
            parts.append(lug)

    # 3. Metallic inner rim & central hub axle
    if lod < 2:
        rim = tube(ring_pts_yz(WHEEL_X, WHEEL_Y, WHEEL_Z, TIRE_R - 0.032, Q(14, 8)), 0.014, 4, closed=True)
        paint(rim, slot="metal", fam="metal")
        parts.append(rim)
    hub = ball((WHEEL_X, WHEEL_Y, WHEEL_Z), (0.034, 0.044, 0.044), Q(6, 5, 4), Q(4, 3, 2))
    paint(hub, slot="metal", fam="metal")
    parts.append(hub)

    # 4. Radial spokes spanning hub to inner rim
    n_spokes = Q(8, 6, 4)
    sp_r = TIRE_R - 0.034
    for i in range(n_spokes):
        a = i * 2 * np.pi / n_spokes
        p1 = (WHEEL_X, WHEEL_Y + np.sin(a) * sp_r, WHEEL_Z + np.cos(a) * sp_r)
        sp = tube([(WHEEL_X, WHEEL_Y, WHEEL_Z), p1], Q(0.008, 0.009, 0.010), 3, closed=False)
        paint(sp, slot="metal", fam="metal")
        parts.append(sp)

    # 5. Distinct outer metallic push hand-rim (the signature wheelchair silhouette!)
    hand_x = WHEEL_X + 0.042
    hand_r = 0.250
    hand_rim = tube(ring_pts_yz(hand_x, WHEEL_Y, WHEEL_Z, hand_r, Q(14, 8, 6)), 0.011, Q(4, 3, 3), closed=True)
    paint(hand_rim, slot="metal", fam="metal")
    parts.append(hand_rim)

    if lod == 0:
        # 4 short standoffs linking hand-rim cleanly to the wheel rim
        for i in range(4):
            a = i * np.pi / 2 + np.pi / 4
            py, pz = WHEEL_Y + np.sin(a) * hand_r, WHEEL_Z + np.cos(a) * hand_r
            tab = tube([(WHEEL_X, py, pz), (hand_x, py, pz)], 0.008, 4, closed=False)
            paint(tab, slot="metal", fam="metal")
            parts.append(tab)

    return join(parts)


def make_front_caster(lod):
    """LEFT sturdy front winter caster wheel & metallic fork."""
    cx, cy, cz = 0.245, 0.088, 0.315
    wheel = tube(ring_pts_yz(cx, cy, cz, 0.068, Q(10, 6, 5)), 0.020, Q(5, 4, 3), closed=True)
    paint(wheel, colour="coal", fam="clay")
    parts = [wheel]
    if lod < 2:
        hub = ball((cx, cy, cz), (0.022, 0.036, 0.036), Q(6, 4), Q(3, 2))
        paint(hub, slot="metal", fam="metal")
        parts.append(hub)
    fork = tube([(cx, cy, cz), (cx, 0.235, 0.295), (cx, 0.455, 0.235)], 0.017, Q(5, 4, 3), closed=False)
    paint(fork, slot="main", fam="metal")
    parts.append(fork)
    return join(parts)


def make_frame_side(lod):
    """LEFT tubular painted frame side rail, armrest, backrest upright, push handle, and footrest."""
    parts = []
    # Main side frame loop from axle up to front corner and back upright to ergonomic push handle
    rail_pts = [
        (0.245, 0.455, 0.235),
        (0.245, 0.455, -0.220),
        (0.245, 0.720, -0.232),
        (0.245, 1.035, -0.252),
        (0.245, 1.068, -0.355),
    ]
    if lod == 2:
        rail_pts = [rail_pts[0], rail_pts[1], rail_pts[3], rail_pts[4]]
    rail = tube(rail_pts, 0.020, Q(6, 4, 3), closed=False)
    paint(rail, slot="main", fam="metal")
    parts.append(rail)

    # Lower side brace from axle hub to front frame down-tube
    if lod < 2:
        brace = tube([(0.245, 0.340, -0.075), (0.245, 0.340, 0.245), (0.245, 0.455, 0.235)], 0.017, Q(5, 4), closed=False)
        paint(brace, slot="main", fam="metal")
        parts.append(brace)

    # Axle shaft connecting side frame into rear wheel hub
    if lod < 2:
        axle = tube([(0.230, WHEEL_Y, WHEEL_Z), (WHEEL_X, WHEEL_Y, WHEEL_Z)], 0.018, Q(5, 4), closed=False)
        paint(axle, slot="metal", fam="metal")
        parts.append(axle)

    # Padded push handle grip on rear upright
    if lod < 2:
        grip = tube([(0.245, 1.055, -0.290), (0.245, 1.068, -0.390)], 0.026, Q(6, 4), closed=False)
        paint(grip, colour="coal", fam="clay")
        parts.append(grip)

    # Cozy armrest rail & cushion pad
    if lod < 2:
        arm_pts = [
            (0.255, 0.455, 0.165),
            (0.268, 0.705, 0.165),
            (0.268, 0.715, -0.225),
        ]
        arm = tube(arm_pts, 0.016, Q(5, 4), closed=False)
        paint(arm, slot="main", fam="metal")
        parts.append(arm)
        pad = ball((0.268, 0.728, -0.025), (0.032, 0.022, 0.175), Q(8, 5), Q(4, 3))
        paint(pad, slot="accent", fam="wool")
        parts.append(pad)

    # Flip-down footrest support tube & textured footplate at y = 0.095, z = 0.365
    if lod < 2:
        ft_tube = tube([(0.245, 0.455, 0.235), (0.215, 0.220, 0.325), (0.180, 0.098, 0.355)], 0.015, Q(5, 4), closed=False)
        paint(ft_tube, slot="metal", fam="metal")
        parts.append(ft_tube)
    plate = ball((0.118, 0.092, 0.370), (0.078, 0.016, 0.072), Q(6, 5, 4), Q(3, 2, 2))
    paint(plate, slot="metal", fam="metal")
    parts.append(plate)

    return join(parts)


def make_cushions_and_braces(lod):
    """Plush winter cushioned seat, contoured backrest, and under-seat cross-braces."""
    parts = []
    # Plush quilted seat cushion (top at y = 0.515, snug beneath seated kid hips at y = 0.64)
    seat = ball((0.0, 0.482, -0.005), (0.245, 0.044, 0.230), Q(12, 8, 5), Q(6, 4, 3))
    paint(seat, slot="accent", fam="wool")
    shade(seat, 0.82, 1.0, y0=0.43, y1=0.53)
    parts.append(seat)

    # Contoured backrest cushion spanning the uprights (z = -0.225, y = 0.56..0.97)
    back = ball((0.0, 0.765, -0.225), (0.238, 0.205, 0.042), Q(12, 8, 5), Q(6, 4, 3))
    paint(back, slot="accent", fam="wool")
    shade(back, 0.80, 1.0, y0=0.55, y1=0.98)
    parts.append(back)

    # Under-seat X cross-brace connecting left & right frame sides
    if lod < 2:
        x1 = tube([(-0.240, 0.340, -0.040), (0.240, 0.445, 0.080)], 0.015, Q(5, 4), closed=False)
        x2 = tube([(0.240, 0.340, -0.040), (-0.240, 0.445, 0.080)], 0.015, Q(5, 4), closed=False)
        paint(x1, slot="metal", fam="metal")
        paint(x2, slot="metal", fam="metal")
        parts += [x1, x2]

    return join(parts)


def build(lod):
    wl = make_rear_wheel(lod)
    wr = flipx(wl)
    cl = make_front_caster(lod)
    cr = flipx(cl)
    fl = make_frame_side(lod)
    fr = flipx(fl)
    mid = make_cushions_and_braces(lod)
    p = join(wl, wr, cl, cr, fl, fr, mid)
    # Seat lowest tire point cleanly on y = 0.000
    ymin = float(p["v"][:, 1].min())
    p["v"][:, 1] -= ymin
    keep = p["ao"].copy()
    bake_ao(p, dist=0.22, rays=Q(28, 18, 10), strength=0.42)
    p["ao"] = p["ao"] * keep / np.maximum(keep.max(), 1e-9)
    return p


def sockets():
    return {
        "seat": (0.0, 0.520, -0.020),
        "gripL": (0.388, 0.560, 0.045),
        "gripR": (-0.388, 0.560, 0.045),
        "footL": (0.118, 0.110, 0.370),
        "footR": (-0.118, 0.110, 0.370),
        "petSeat": (0.0, 0.620, 0.145),
    }
