"""Glossy alpine ski goggles: chunky curved panoramic ski-goggle frame arching smoothly over the nose bridge,
reflective icy-cyan wraparound ski lens visor, side strap buckles, and thick elastic temple strap arms.
Strictly inside contract.fit.glasses_box: (-0.235, 0.030, 0.020) .. (0.235, 0.165, 0.275), clear of the fit skull.
Slots: accent (sculpted ski-goggle frame & strap), metal (side strap buckles); lens uses fixed `ice_deep` (fam `ice`)."""
import numpy as np
from clay import *
import _rig as G
import kitspec as K

ASSET = dict(id="dev_goggles", cls="device", version=1, title="Alpine ski goggles", slot="eyes")

# Anchors in head space: noseBridge=(0, 0.092, 0.217), eyeL=(0.096, 0.088, 0.182)
# Strictly inside glasses_box: x in [-0.235, 0.235], y in [0.030, 0.165], z in [0.020, 0.275]
GOG_W = 0.158
GOG_Y = 0.098
GOG_Z = 0.252


def goggle_z(x, y):
    """Smooth panoramic wraparound curve clearing eyeballs (z=0.182+0.060) & noseBridge (z=0.217)."""
    xn = x / GOG_W
    yn = (y - GOG_Y) / 0.050
    return GOG_Z - 0.036 * (xn ** 2) - 0.005 * (yn ** 2)


def goggle_contour(n_top=7, n_bot=7):
    """Closed panoramic alpine ski-goggle perimeter (smooth arched brow + ergonomic nose-bridge notch)."""
    pts = []
    # Top brow edge: right (-X) to left (+X)
    for i in range(n_top):
        t = i / (n_top - 1)
        x = lerp(-GOG_W, GOG_W, t)
        xn = x / GOG_W
        y = GOG_Y + 0.048 - 0.008 * (xn ** 2)
        pts.append((float(x), float(y), float(goggle_z(x, y))))
    # Right-side outer curve (+X)
    pts.append((float(GOG_W + 0.008), float(GOG_Y + 0.004), float(goggle_z(GOG_W, GOG_Y) - 0.006)))
    # Bottom cheek-and-nose edge: left (+X) back to right (-X) with ergonomic central nose notch!
    for i in range(n_bot):
        t = i / (n_bot - 1)
        x = lerp(GOG_W, -GOG_W, t)
        xn = x / GOG_W
        nose_notch = 0.024 * np.exp(-((x / 0.042) ** 2))
        y = GOG_Y - 0.046 + 0.010 * (xn ** 2) + nose_notch
        pts.append((float(x), float(y), float(goggle_z(x, y))))
    # Left-side outer curve (-X)
    pts.append((float(-GOG_W - 0.008), float(GOG_Y + 0.004), float(goggle_z(-GOG_W, GOG_Y) - 0.006)))
    return pts


def make_visor(lod):
    """Curved panoramic glossy reflective ski-goggle lens filling the mask cleanly."""
    nx = Q(8, 6, 4)
    ny = Q(2, 1, 1)

    def fn(u, v):
        s = u * 2.0 - 1.0                                          # -1..+1 across width
        x = s * (GOG_W - 0.002)
        xn = x / GOG_W
        y_top = GOG_Y + 0.046 - 0.008 * (xn ** 2)
        nose_notch = 0.024 * np.exp(-((x / 0.042) ** 2))
        y_bot = GOG_Y - 0.044 + 0.010 * (xn ** 2) + nose_notch
        y = lerp(y_bot, y_top, v)
        z = goggle_z(x, y) + 0.006                                 # sits flush inside the sculpted goggle bezel
        return np.stack([x, y, z], 1)

    front_v = surf(nx, ny, fn, wrap_u=False)
    front_v = G.recalc_normals(front_v)
    if front_v["n"][:, 2].mean() < 0:
        front_v["t"] = front_v["t"][:, ::-1]
        front_v = G.recalc_normals(front_v)

    if lod < 2:
        # Thin back face so lens looks solid even if viewed steeply from the side
        back_v = surf(nx, ny, lambda u, v: fn(u, v) - A(0.0, 0.0, 0.007), wrap_u=False)
        back_v = G.recalc_normals(back_v)
        if back_v["n"][:, 2].mean() > 0:
            back_v["t"] = back_v["t"][:, ::-1]
            back_v = G.recalc_normals(back_v)
        visor = join(front_v, back_v)
    else:
        visor = front_v

    paint(visor, colour="ice_deep", fam="ice")
    shade(visor, 0.86, 1.0, y0=0.05, y1=0.15)
    return visor


def make_bar_lod2(a, b, half_h, thick):
    """Minimal 4-triangle double-sided strap bar for lod2 (keeps lod2 strictly <= 60 tris!)."""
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
        # Strict device lod2 budget = 60 tris! Visor (16) + top/bot rim bars (16) + 2 wide straps (8) = 40 tris!
        visor = make_visor(lod)
        top_bar = paint(make_bar_lod2((-0.160, 0.140, 0.236), (0.160, 0.140, 0.236), 0.011, 0.008), slot="accent", fam="shell")
        bot_bar = paint(make_bar_lod2((-0.156, 0.062, 0.234), (0.156, 0.062, 0.234), 0.009, 0.008), slot="accent", fam="shell")
        arm_l = paint(make_bar_lod2((0.162, 0.100, 0.214), (0.218, 0.098, 0.028), 0.016, 0.005), slot="accent", fam="shell")
        arm_r = flipx(arm_l)
        return join(visor, top_bar, bot_bar, arm_l, arm_r)

    # 1. Chunky sculpted panoramic ski-goggle frame rim
    contour = goggle_contour(n_top=Q(7, 5), n_bot=Q(7, 5))
    frame = tube(contour, 0.0125, Q(5, 4), closed=True)
    # Give the goggle bezel extra cozy front-to-back depth while staying <= z=0.272!
    frame["v"][:, 2] = np.minimum(frame["v"][:, 2], 0.270)
    frame["v"][:, 1] = np.clip(frame["v"][:, 1], 0.036, 0.160)
    G.recalc_normals(frame)
    paint(frame, slot="accent", fam="shell")

    # 2. Reflective icy panoramic alpine lens
    visor = make_visor(lod)

    # 3. Thick wraparound elastic ski-goggle temple straps (stay strictly inside glasses_box z >= 0.025, |x| <= 0.230!)
    strap_pts = [
        (0.162, 0.100, 0.214),
        (0.198, 0.102, 0.164),
        (0.216, 0.100, 0.098),
        (0.218, 0.096, 0.036),
    ] if lod == 0 else [
        (0.162, 0.100, 0.214),
        (0.206, 0.101, 0.122),
        (0.216, 0.096, 0.036),
    ]
    strap_l = tube(strap_pts, [0.013] * len(strap_pts), Q(4, 3), closed=False)
    # Flatten strap into a wide ski band vertically, slim horizontally, clamped strictly inside glasses_box
    strap_l["v"][:, 1] = np.clip(0.100 + (strap_l["v"][:, 1] - 0.100) * 1.40, 0.038, 0.158)
    strap_l["v"][:, 0] = np.minimum(strap_l["v"][:, 0], 0.230)
    strap_l["v"][:, 2] = np.clip(strap_l["v"][:, 2], 0.025, 0.270)
    G.recalc_normals(strap_l)
    paint(strap_l, slot="accent", fam="shell")
    strap_r = flipx(strap_l)

    parts = [frame, visor, strap_l, strap_r]

    if lod == 0:
        # Sleek metallic side strap buckle hinges on both temples
        buck_l = ball((0.184, 0.101, 0.188), (0.011, 0.020, 0.016), 6, 3)
        paint(buck_l, slot="metal", fam="metal")
        parts += [buck_l, flipx(buck_l)]

    p = join(parts)
    shade(p, 0.84, 1.0, y0=0.04, y1=0.16)
    return p


def sockets():
    return {}
