"""Glossy alpine ski goggles: silky-smooth panoramic curved ski-goggle frame arching snugly over the nose bridge,
sleek reflective icy-cyan wraparound visor lens, metallic side strap buckles, and elastic temple straps curving
smoothly all the way back to the ear zone (no dead blunt mid-air cutoff!).
Strictly inside contract.fit.glasses_box: (-0.235, 0.030, 0.020) .. (0.235, 0.165, 0.275), clear of the fit skull.
Slots: accent (smooth ski-goggle frame & elastic strap), metal (side strap buckles); lens uses fixed `ice_deep`."""
import numpy as np
from clay import *
import _rig as G

ASSET = dict(id="dev_goggles", cls="device", version=2, title="Alpine ski goggles", slot="eyes")

GOG_W = 0.158
GOG_Y = 0.098
GOG_Z = 0.235


def goggle_z(x, y):
    """Smooth panoramic wraparound curve hugging temples & clearing eyeballs/noseBridge (z=0.218)."""
    xn = x / GOG_W
    yn = (y - GOG_Y) / 0.050
    return GOG_Z - 0.044 * (xn ** 2) - 0.005 * (yn ** 2)


def goggle_contour(n_top=9, n_bot=9):
    """Smooth rounded panoramic alpine ski-goggle perimeter (no lumpy corners!)."""
    pts = []
    # Top brow edge: right (-X) to left (+X)
    for i in range(n_top):
        t = i / (n_top - 1)
        x = lerp(-GOG_W + 0.008, GOG_W - 0.008, t)
        xn = x / GOG_W
        y = GOG_Y + 0.046 - 0.008 * (xn ** 2)
        pts.append((float(x), float(y), float(goggle_z(x, y))))
    # Rounded left (+X) outer cheek curve
    for ang in (0.45, 0.0, -0.45):
        x = (GOG_W - 0.004) + 0.011 * np.cos(ang)
        y = GOG_Y + 0.004 + 0.028 * np.sin(ang)
        pts.append((float(x), float(y), float(goggle_z(min(x, GOG_W), y) - 0.005)))
    # Bottom cheek-and-nose edge: left (+X) back to right (-X) with smooth nose notch
    for i in range(n_bot):
        t = i / (n_bot - 1)
        x = lerp(GOG_W - 0.008, -GOG_W + 0.008, t)
        xn = x / GOG_W
        nose_notch = 0.027 * np.exp(-((x / 0.042) ** 2))
        y = GOG_Y - 0.044 + 0.010 * (xn ** 2) + nose_notch
        pts.append((float(x), float(y), float(goggle_z(x, y))))
    # Rounded right (-X) outer cheek curve
    for ang in (-0.45, 0.0, 0.45):
        x = -(GOG_W - 0.004) - 0.011 * np.cos(ang)
        y = GOG_Y + 0.004 + 0.028 * np.sin(ang)
        pts.append((float(x), float(y), float(goggle_z(max(x, -GOG_W), y) - 0.005)))
    return pts


def make_visor(lod):
    """Curved panoramic glossy reflective ski-goggle lens filling the mask cleanly."""
    nx = Q(10, 6, 4)
    ny = Q(2, 1, 1)

    def fn(u, v):
        s = u * 2.0 - 1.0
        x = s * (GOG_W - 0.002)
        xn = x / GOG_W
        y_top = GOG_Y + 0.044 - 0.008 * (xn ** 2)
        nose_notch = 0.027 * np.exp(-((x / 0.042) ** 2))
        y_bot = GOG_Y - 0.042 + 0.010 * (xn ** 2) + nose_notch
        y = lerp(y_bot, y_top, v)
        z = goggle_z(x, y) + 0.0065
        return np.stack([x, y, z], 1)

    front_v = surf(nx, ny, fn, wrap_u=False)
    front_v = G.recalc_normals(front_v)
    if front_v["n"][:, 2].mean() < 0:
        front_v["t"] = front_v["t"][:, ::-1]
        front_v = G.recalc_normals(front_v)

    if lod < 2:
        back_v = surf(nx, ny, lambda u, v: fn(u, v) - A(0.0, 0.0, 0.007), wrap_u=False)
        back_v = G.recalc_normals(back_v)
        if back_v["n"][:, 2].mean() > 0:
            back_v["t"] = back_v["t"][:, ::-1]
            back_v = G.recalc_normals(back_v)
        visor = join(front_v, back_v)
    else:
        visor = front_v

    paint(visor, colour="ice_deep", fam="ice")
    shade(visor, 0.88, 1.0, y0=0.05, y1=0.15)
    return visor


def make_bar_lod2(a, b, half_h, thick):
    a, b = A(*a), A(*b)
    ab = b - a
    up = A(0.0, half_h, 0.0)
    nrm = np.cross(ab, up)
    nrm /= max(np.linalg.norm(nrm), 1e-6)
    V, N, F = [], [], []
    for sgn in (1.0, -1.0):
        base = len(V)
        off = nrm * (sgn * thick)
        V += [a - up + off, b - up + off, b + up + off, a + up + off]
        N += [nrm * sgn] * 4
        if sgn > 0:
            F += [(base, base + 1, base + 2), (base, base + 2, base + 3)]
        else:
            F += [(base, base + 2, base + 1), (base, base + 3, base + 2)]
    return fix_winding(part(V, N, F))


def build(lod):
    if lod == 2:
        visor = make_visor(lod)
        top_bar = paint(make_bar_lod2((-0.158, 0.140, 0.212), (0.158, 0.140, 0.212), 0.011, 0.008), slot="accent", fam="shell")
        bot_bar = paint(make_bar_lod2((-0.154, 0.062, 0.210), (0.154, 0.062, 0.210), 0.009, 0.008), slot="accent", fam="shell")
        arm_l = paint(make_bar_lod2((0.160, 0.100, 0.186), (0.216, 0.098, 0.026), 0.016, 0.005), slot="accent", fam="shell")
        arm_r = flipx(arm_l)
        return join(visor, top_bar, bot_bar, arm_l, arm_r)

    # 1. Silky-smooth panoramic ski-goggle frame rim
    contour = goggle_contour(n_top=Q(9, 5), n_bot=Q(9, 5))
    frame = tube(contour, 0.0118, 4, closed=True)
    frame["v"][:, 2] = np.minimum(frame["v"][:, 2], 0.268)
    frame["v"][:, 1] = np.clip(frame["v"][:, 1], 0.036, 0.160)
    G.recalc_normals(frame)
    paint(frame, slot="accent", fam="shell")

    # 2. Reflective icy panoramic alpine lens
    visor = make_visor(lod)

    # 3. Thick wraparound elastic ski-goggle straps curving smoothly along temples behind the ear edge!
    strap_pts = [
        (0.162, 0.100, 0.186),
        (0.184, 0.102, 0.154),
        (0.200, 0.102, 0.114),
        (0.211, 0.100, 0.068),
        (0.218, 0.094, 0.026),
    ] if lod == 0 else [
        (0.162, 0.100, 0.186),
        (0.198, 0.102, 0.118),
        (0.218, 0.094, 0.026),
    ]
    strap_rads = [0.0125, 0.0125, 0.0120, 0.0115, 0.0105] if lod == 0 else [0.0125, 0.0120, 0.0105]
    strap_l = tube(strap_pts, strap_rads, Q(4, 3), closed=False)
    strap_l["v"][:, 1] = np.clip(0.100 + (strap_l["v"][:, 1] - 0.100) * 1.45, 0.038, 0.158)
    strap_l["v"][:, 0] = np.minimum(strap_l["v"][:, 0], 0.230)
    strap_l["v"][:, 2] = np.clip(strap_l["v"][:, 2], 0.023, 0.268)
    G.recalc_normals(strap_l)
    paint(strap_l, slot="accent", fam="shell")
    strap_r = flipx(strap_l)

    parts = [frame, visor, strap_l, strap_r]

    if lod == 0:
        buck_l = ball((0.184, 0.101, 0.156), (0.011, 0.021, 0.015), 6, 3)
        paint(buck_l, slot="metal", fam="metal")
        parts += [buck_l, flipx(buck_l)]

    p = join(parts)
    shade(p, 0.85, 1.0, y0=0.04, y1=0.16)
    return p


def sockets():
    return {}
