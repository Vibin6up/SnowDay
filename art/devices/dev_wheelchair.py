"""Always-Free Inclusivity: Sculpted Pixar Storybook Clay winter wheelchair sized snugly to kid_body seated pose!
Round 2 AAA+++ overhaul:
- Smooth beveled rubber winter tires (NO sharp triangular medieval spikes!)
- Crisp metallic spoked wheels + distinct outer circular push hand-rims with radial spacer tabs
- Visible wheel-lock toggle brakes beside both rear tires
- Contoured padded rounded-rectangle backrest & thicker sculpted seat cushion mounted solidly on visible horizontal
  cross-bars & rear mounting brackets (NO floating pancake/saucer!)
- Beefed-up front caster forks & solid tubular footrest hangers joined cleanly to lipped footplates
Class `ride`: grounded at y = 0.000, tris <= (3500, 1500, 500), <= 150 KB, carries all 6 required ride sockets.
Slots: main (painted frame), accent (cozy cushioned seat, backrest & armrest pads), metal (rims, spokes, hand-rims,
       cross-bars, footrests, brakes), fixed coal (smooth rubber tires, casters, grips, brake handles)."""
import math
import numpy as np
from clay import *
import _rig as G

ASSET = dict(id="dev_wheelchair", cls="ride", version=2, title="Winter wheelchair")

WHEEL_X = 0.350
WHEEL_Y = 0.340            # tire major 0.304 + minor 0.036 == 0.340 -> grounded cleanly on y = 0.000!
WHEEL_Z = -0.075
TIRE_R = 0.304
TIRE_T = 0.036


def ring_pts_yz(cx, cy, cz, rad, n):
    """Circle in the YZ plane at x=cx."""
    return [(cx, cy + np.sin(a) * rad, cz + np.cos(a) * rad) for a in np.linspace(0, 2 * np.pi, n, endpoint=False)]


def make_beveled_cushion(cx, cy, cz, hx, hy, hz, nx, ny, bevel=0.38):
    """Watertight rounded pillowy superellipsoid cushion (poles sealed cleanly — zero dark pinhole!)."""
    e = 0.42

    def spow(a, p):
        return np.sign(a) * (np.abs(a) ** p)

    V, N, F = [], [], []
    # Rings strictly inside (-pi/2, +pi/2) plus exact south/north pole cap fans!
    for j in range(1, ny):
        lat = (j / ny - 0.5) * math.pi
        cl = spow(math.cos(lat), e)
        sy = spow(math.sin(lat), e)
        for i in range(nx):
            lon = i * 2.0 * math.pi / nx
            x = cx + hx * cl * spow(math.cos(lon), e)
            y = cy + hy * sy
            z = cz + hz * cl * spow(math.sin(lon), e)
            V.append((float(x), float(y), float(z)))
            N.append((0.0, float(sy), 0.0))
    rings = ny - 1
    for j in range(rings - 1):
        for i in range(nx):
            i2 = (i + 1) % nx
            p00, p01 = j * nx + i, j * nx + i2
            p10, p11 = (j + 1) * nx + i, (j + 1) * nx + i2
            F += [(p00, p01, p11), (p00, p11, p10)]
    # South pole fan
    sp = len(V)
    V.append((float(cx), float(cy - hy), float(cz)))
    N.append((0.0, -1.0, 0.0))
    for i in range(nx):
        i2 = (i + 1) % nx
        F.append((sp, i2, i))
    # North pole fan
    np_ = len(V)
    V.append((float(cx), float(cy + hy), float(cz)))
    N.append((0.0, 1.0, 0.0))
    top = (rings - 1) * nx
    for i in range(nx):
        i2 = (i + 1) % nx
        F.append((np_, top + i, top + i2))

    p = G.recalc_normals(fix_winding(part(V, N, F)))
    return p


def make_rear_wheel(lod):
    """LEFT smooth beveled rubber winter wheel with metallic rim, spokes, hub, and outer push hand-rim."""
    parts = []
    # 1. Silky-smooth plump beveled rubber winter tire (seg_ring=34 on lod0 — zero flat chords!)
    seg_ring = Q(34, 12, 6)
    seg_tube = Q(7, 5, 4)
    tire = tube(ring_pts_yz(WHEEL_X, WHEEL_Y, WHEEL_Z, TIRE_R, seg_ring), TIRE_T, seg_tube, closed=True)
    # Subtle wider flat tread shoulder for authentic rubber wheelchair tire profile
    tire["v"][:, 0] = WHEEL_X + (tire["v"][:, 0] - WHEEL_X) * 1.08
    G.recalc_normals(tire)
    paint(tire, colour="coal", fam="clay")
    parts.append(tire)

    # 2. Inner bright metallic rim ring
    if lod < 2:
        rim = tube(ring_pts_yz(WHEEL_X, WHEEL_Y, WHEEL_Z, TIRE_R - 0.036, Q(14, 8)), 0.015, 4, closed=True)
        paint(rim, slot="metal", fam="metal")
        parts.append(rim)

    # 3. Sculpted central wheel hub axle cap
    hub = ball((WHEEL_X + 0.004, WHEEL_Y, WHEEL_Z), (0.038, 0.044, 0.044), Q(6, 5, 4), Q(4, 3, 2))
    paint(hub, slot="metal", fam="metal")
    parts.append(hub)

    # 4. Crisp radial spokes spanning hub to inner rim
    n_spokes = Q(8, 5, 4)
    sp_r = TIRE_R - 0.038
    for i in range(n_spokes):
        a = i * 2 * np.pi / n_spokes
        p1 = (WHEEL_X, WHEEL_Y + np.sin(a) * sp_r, WHEEL_Z + np.cos(a) * sp_r)
        sp = tube([(WHEEL_X, WHEEL_Y, WHEEL_Z), p1], Q(0.0085, 0.0095, 0.011), 3, closed=False)
        paint(sp, slot="metal", fam="metal")
        parts.append(sp)

    # 5. Distinct outer circular metallic push hand-rim with clean radial spacer tabs!
    hand_x = WHEEL_X + 0.050
    hand_r = 0.258
    hand_rim = tube(ring_pts_yz(hand_x, WHEEL_Y, WHEEL_Z, hand_r, Q(16, 10, 6)), 0.012, Q(4, 3, 3), closed=True)
    paint(hand_rim, slot="metal", fam="metal")
    parts.append(hand_rim)

    if lod < 2:
        n_tabs = Q(4, 4)
        for i in range(n_tabs):
            a = i * (2 * np.pi / n_tabs) + np.pi / 4
            py, pz = WHEEL_Y + np.sin(a) * hand_r, WHEEL_Z + np.cos(a) * hand_r
            tab = tube([(WHEEL_X + 0.002, py, pz), (hand_x, py, pz)], 0.009, 3, closed=False)
            paint(tab, slot="metal", fam="metal")
            parts.append(tab)

    return join(parts)


def make_front_caster(lod):
    """LEFT sturdy front winter caster wheel & beefed-up dual-sided metallic fork."""
    cx, cy, cz = 0.245, 0.088, 0.315
    wheel = tube(ring_pts_yz(cx, cy, cz, 0.068, Q(12, 7, 4)), 0.021, Q(5, 3, 3), closed=True)
    paint(wheel, colour="coal", fam="clay")
    parts = [wheel]
    if lod < 2:
        hub = ball((cx, cy, cz), (0.026, 0.036, 0.036), Q(5, 4), Q(3, 2))
        paint(hub, slot="metal", fam="metal")
        parts.append(hub)
        # Dual-strut sturdy fork arms cradling both sides of the caster axle
        for sx_off in (-0.026, 0.026):
            arm = tube([(cx + sx_off, cy, cz), (cx + sx_off * 0.6, 0.205, 0.295), (cx, 0.245, 0.275)], 0.013, 3, closed=False)
            paint(arm, slot="metal", fam="metal")
            parts.append(arm)
        axle = tube([(cx - 0.030, cy, cz), (cx + 0.030, cy, cz)], 0.011, 3, closed=False)
        paint(axle, slot="metal", fam="metal")
        parts.append(axle)
    stem = tube([(cx, 0.235, 0.275), (cx, 0.458, 0.235)], 0.022, Q(5, 3, 3), closed=False)
    paint(stem, slot="main", fam="metal")
    parts.append(stem)
    return join(parts)


def make_frame_side(lod):
    """LEFT tubular painted frame side rail, armrest, backrest upright, push handle, wheel-lock brake, and footrest."""
    parts = []
    # Main side frame loop from front corner back upright to ergonomic push handle
    rail_pts = [
        (0.245, 0.458, 0.235),
        (0.245, 0.458, -0.228),
        (0.245, 0.720, -0.238),
        (0.245, 1.035, -0.254),
        (0.245, 1.068, -0.358),
    ]
    if lod == 2:
        rail_pts = [rail_pts[0], rail_pts[1], rail_pts[3], rail_pts[4]]
    rail = tube(rail_pts, 0.022, Q(6, 4, 3), closed=False)
    paint(rail, slot="main", fam="metal")
    parts.append(rail)

    if lod < 2:
        # Lower side brace from axle hub forward to front frame down-tube
        brace = tube([(0.245, 0.340, -0.075), (0.245, 0.340, 0.242), (0.245, 0.458, 0.235)], 0.019, Q(4, 3), closed=False)
        paint(brace, slot="main", fam="metal")
        parts.append(brace)
        # Rear upright vertical strut to axle hub
        rear_leg = tube([(0.245, 0.340, -0.075), (0.245, 0.458, -0.228)], 0.019, 3, closed=False)
        paint(rear_leg, slot="main", fam="metal")
        parts.append(rear_leg)
        # Axle shaft connecting side frame solidly into rear wheel hub
        axle = tube([(0.230, WHEEL_Y, WHEEL_Z), (WHEEL_X + 0.008, WHEEL_Y, WHEEL_Z)], 0.020, Q(4, 3), closed=False)
        paint(axle, slot="metal", fam="metal")
        parts.append(axle)

        # Toggle wheel-lock brake mounted slightly outward & forward so lever reads clearly in 3/4 & side!
        brk_mount = tube([(0.245, 0.458, 0.185), (0.324, 0.458, 0.185)], 0.014, 3, closed=False)
        paint(brk_mount, slot="metal", fam="metal")
        parts.append(brk_mount)
        brk_shoe = tube([(0.328, 0.460, 0.185), (0.348, 0.460, 0.252)], 0.016, 3, closed=False)
        paint(brk_shoe, slot="metal", fam="metal")
        parts.append(brk_shoe)
        brk_lever = tube([(0.324, 0.458, 0.185), (0.332, 0.592, 0.242)], 0.014, 3, closed=False)
        paint(brk_lever, colour="barn_red", fam="gloss")
        parts.append(brk_lever)

        # Ergonomic padded push handle grip
        grip = tube([(0.245, 1.055, -0.292), (0.245, 1.068, -0.394)], 0.027, Q(5, 3), closed=False)
        paint(grip, colour="coal", fam="clay")
        parts.append(grip)

        # Cozy armrest rail & sculpted rounded pad
        arm_pts = [
            (0.254, 0.458, 0.165),
            (0.266, 0.708, 0.165),
            (0.266, 0.716, -0.232),
        ]
        arm = tube(arm_pts, 0.018, Q(4, 3), closed=False)
        paint(arm, slot="main", fam="metal")
        parts.append(arm)
        pad = ball((0.266, 0.732, -0.025), (0.036, 0.024, 0.185), Q(6, 4), Q(4, 3))
        paint(pad, slot="accent", fam="wool")
        parts.append(pad)

        # Beefed-up tubular footrest hanger cleanly linking front frame down-tube to footplate
        ft_tube = tube([(0.245, 0.458, 0.235), (0.220, 0.228, 0.328), (0.182, 0.102, 0.365)], 0.019, Q(4, 3), closed=False)
        paint(ft_tube, slot="metal", fam="metal")
        parts.append(ft_tube)

    # Solid flat rounded-rectangle footplate with subtle lip
    plate = make_beveled_cushion(0.118, 0.094, 0.372, 0.082, 0.018, 0.076, Q(6, 4, 4), Q(3, 2, 2))
    paint(plate, slot="metal", fam="metal")
    parts.append(plate)

    return join(parts)


def make_cushions_and_braces(lod):
    """Contoured padded backrest & thick rounded seat cushion mounted solidly on horizontal cross-bars."""
    parts = []
    # Thicker sculpted rectangular-rounded seat cushion (top at y = 0.526, snug beneath seated kid hips at y = 0.64)
    seat = make_beveled_cushion(0.0, 0.484, -0.005, 0.236, 0.044, 0.226, Q(10, 6, 4), Q(4, 3, 2))
    paint(seat, slot="accent", fam="wool")
    shade(seat, 0.84, 1.0, y0=0.43, y1=0.54)
    parts.append(seat)

    # Contoured padded backrest cushion spanning cleanly between blue uprights (top y=0.97, bot y=0.57)
    back = make_beveled_cushion(0.0, 0.775, -0.222, 0.236, 0.195, 0.044, Q(10, 6, 4), Q(4, 3, 2))
    paint(back, slot="accent", fam="wool")
    shade(back, 0.82, 1.0, y0=0.56, y1=0.99)
    parts.append(back)

    # Visible horizontal cross-bars & rear mounting brackets joining cushions solidly to frame uprights!
    for y_bar in (0.640, 0.910):
        zb = -0.236 - (y_bar - 0.640) * 0.055
        hbar = tube([(-0.246, y_bar, zb), (0.246, y_bar, zb)], 0.017, Q(4, 3, 3), closed=False)
        paint(hbar, slot="metal", fam="metal")
        parts.append(hbar)
    if lod < 2:
        # Seat front & rear cross-rails right under the seat cushion
        for z_rail in (-0.195, 0.175):
            sbar = tube([(-0.245, 0.456, z_rail), (0.245, 0.456, z_rail)], 0.017, 4, closed=False)
            paint(sbar, slot="metal", fam="metal")
            parts.append(sbar)
        # Under-seat X folding cross-brace (kept strictly >= 0.030m below seat cushion bottom y=0.440!)
        x1 = tube([(-0.240, 0.315, -0.045), (0.240, 0.405, 0.075)], 0.015, Q(5, 4), closed=False)
        x2 = tube([(0.240, 0.315, -0.045), (-0.240, 0.405, 0.075)], 0.015, Q(5, 4), closed=False)
        paint(x1, slot="metal", fam="metal")
        paint(x2, slot="metal", fam="metal")
        parts += [x1, x2]
        # Rear stabilizer bar connecting lower frame rails behind backrest
        rbar = tube([(-0.245, 0.990, -0.254), (0.245, 0.990, -0.254)], 0.016, 4, closed=False)
        paint(rbar, slot="metal", fam="metal")
        parts.append(rbar)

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
        "gripL": (0.398, 0.560, 0.045),
        "gripR": (-0.398, 0.560, 0.045),
        "footL": (0.118, 0.112, 0.372),
        "footR": (-0.118, 0.112, 0.372),
        "petSeat": (0.0, 0.620, 0.145),
    }
