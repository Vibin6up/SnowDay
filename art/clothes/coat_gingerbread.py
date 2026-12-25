"""Gingerbread winter fleece coat: warm cookie-brown A-line fleece coat piped with sculpted
3D wavy royal-icing rickrack along the bottom hem, collar, cuffs, and front placket, crowned with
three plump glossy candy gumdrop buttons down the chest and a sweet frosted icing bow at the throat.
Rigged to the kid skeleton (art/kid/_rig.py) across all three grade bands.
Slots: main (cookie-brown fleece coat), trim (vanilla icing cuffs & hem base), fluff (sculpted
3D royal-icing piping); gumdrop buttons use glossy fixed candy colours (berry, leaf, gold)."""
import numpy as np
from clay import *
import _rig as G

ASSET = dict(
    id="coat_gingerbread", cls="coat", version=1, title="Gingerbread winter coat", slot="torso",
    covers=["spine", "chest", "neck", "shoulderL", "shoulderR", "armL", "armR", "foreL", "foreR"],
)

PW = 2.45
# Cozy A-line storybook cookie-coat silhouette
FULL = [
    (0.628, 0.236, 0.184, 0.002),
    (0.674, 0.232, 0.180, 0.003),
    (0.745, 0.224, 0.174, 0.004),
    (0.835, 0.218, 0.168, 0.005),
    (0.935, 0.214, 0.164, 0.005),
    (1.045, 0.210, 0.160, 0.004),
    (1.150, 0.200, 0.146, -0.001),
    (1.225, 0.184, 0.130, -0.004),
    (1.275, 0.160, 0.112, -0.006),
    (1.312, 0.122, 0.096, -0.008),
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


def surf_pt(angle, y, lift=0.0):
    """Point around the coat trunk at azimuth angle (0 = +Z front) and height y."""
    hw, hd, zc = full(y)
    sa, ca = np.sin(angle), np.cos(angle)
    x = np.sign(sa) * (abs(sa) ** (2.0 / PW)) * (hw + lift)
    z = zc + np.sign(ca) * (abs(ca) ** (2.0 / PW)) * (hd + lift)
    return (float(x), float(y), float(z))


def icing_cuff(lod, s0=0.428, s1=0.488, rad=0.080):
    """Scalloped wavy royal-icing frosting cuff wrapping around the LEFT wrist."""
    seg = Q(12, 8, 4)
    e1, e2 = -G.Z, np.cross(G.ARM_D, -G.Z)
    S = [(s0, rad * 0.80), (s0 + 0.014, rad * 1.06), (s1 - 0.014, rad * 1.04), (s1, rad * 0.72)] if lod < 2 else [(s0, rad), (s1, rad * 0.92)]
    p, ri, _ = G.loft([(G.R["armL"] + G.ARM_D * s, e1, e2, r_, r_) for s, r_ in S], seg, cap0=False, cap1=True)
    if lod == 0:
        # Scalloped wavy icing edge at the upper wrist border
        k = np.arange(len(ri)) % seg
        wave = np.cos(k * 2.0 * np.pi / seg * 6.0) * 0.014
        top_edge = (ri == 1) & (np.arange(len(ri)) < len(S) * seg)
        p["v"] = np.where(top_edge[:, None], p["v"] - G.ARM_D[None, :] * wave[:, None], p["v"])
        G.recalc_normals(p)
    paint(p, slot="fluff", fam="wool")
    return rigid(p, "foreL")


def make_icing_details(lod):
    """3D piped royal-icing wavy hem rickrack, vertical icing placket, collar frosting, gumdrops & bow."""
    parts = []
    # 1. Wavy royal-icing collar frosting wrapping around the neck
    n_col = Q(16, 10, 6)
    col_pts = []
    for i in range(n_col):
        a = i * 2.0 * np.pi / n_col
        wave = 0.012 * np.cos(a * 8.0) if lod == 0 else 0.0
        col_pts.append((float(np.sin(a) * 0.120), float(1.326 - 0.024 * np.cos(a) + wave), float(-0.014 + np.cos(a) * 0.110)))
    collar = tube(col_pts, Q(0.036, 0.034, 0.032), Q(5, 4, 3), closed=True)
    paint(collar, slot="fluff", fam="wool")
    weights(collar, chest=0.78, neck=0.22)
    parts.append(collar)

    if lod < 2:
        # 2. Wavy royal-icing rickrack piping encircling the coat skirt hem!
        n_hem = Q(24, 14)
        hem_pts = []
        for i in range(n_hem):
            a = i * 2.0 * np.pi / n_hem
            y_w = 0.688 + 0.024 * np.cos(a * (12.0 if lod == 0 else 7.0))
            hem_pts.append(surf_pt(a, y_w, lift=0.010))
        hem_pipe = tube(hem_pts, Q(0.014, 0.015), Q(4, 3), closed=True)
        paint(hem_pipe, slot="fluff", fam="wool")
        G.trunk_weights(hem_pipe, hem_follows_thighs=0.60)
        parts.append(hem_pipe)

        # 3. Twin royal-icing vertical frosting piping strips framing the front placket
        for sx in (1.0, -1.0):
            py = [0.695, 0.815, 0.940, 1.065, 1.190, 1.285] if lod == 0 else [0.695, 0.960, 1.280]
            pts = [tuple(front(sx * 0.044 + sx * 0.008 * np.sin(y * 34.0), y, 0.008)[0]) for y in py]
            pipe = tube(pts, 0.011, Q(4, 3))
            paint(pipe, slot="fluff", fam="wool")
            G.trunk_weights(pipe, hem_follows_thighs=0.50)
            parts.append(pipe)

        # 4. Three plump glossy candy gumdrop buttons down the front chest!
        gumdrops = [(1.145, "berry"), (1.010, "leaf"), (0.875, "gold")]
        for gy, col_name in gumdrops:
            gc, gn = front(0.0, gy, 0.014)
            gd = ball(tuple(gc), (0.028, 0.028, 0.020), Q(7, 5), Q(4, 3))
            paint(gd, colour=col_name, fam="gloss")
            G.trunk_weights(gd, hem_follows_thighs=0.25)
            parts.append(gd)

    if lod == 0:
        # 5. Cute candy-berry bowtie right beneath the frosted collar!
        bc, _ = front(0.0, 1.268, 0.014)
        for sx in (1.0, -1.0):
            wing = ball(tuple(bc + A(sx * 0.032, 0.0, 0.002)), (0.028, 0.020, 0.014), 6, 3)
            paint(wing, colour="berry", fam="gloss")
            weights(wing, chest=0.90, neck=0.10)
            parts.append(wing)
        knot = ball(tuple(bc + A(0.0, 0.0, 0.008)), (0.016, 0.016, 0.014), 6, 3)
        paint(knot, slot="fluff", fam="wool")
        weights(knot, chest=0.90, neck=0.10)
        parts.append(knot)

    return parts


def build(lod):
    seg = Q(16, 10, 6)
    if lod == 0:
        rows = [(0.622, 0.145, 0.120, 0.002)] + FULL
    elif lod == 1:
        rows = [(0.622, 0.145, 0.120, 0.002)] + [FULL[i] for i in (0, 2, 4, 6, 8, 10)]
    else:
        rows = [FULL[i] for i in (0, 3, 6, 8, 10)]

    body = G.trunk(rows, seg, pw=PW)
    v = body["v"]
    hem_icing = v[:, 1] < 0.676
    paint(body, slot="main", fam="wool")
    paint(body, slot="trim", fam="wool", where=hem_icing)
    G.trunk_weights(body, hem_follows_thighs=0.60)

    # Cookie-brown sleeves + scalloped frosted icing cuffs
    if lod < 2:
        arm, _ = G.sleeve(lod, 1.00, cuff=False, quilt=0.0, seg=Q(10, 7, 4))
        paint(arm, slot="main", fam="wool")
        cuff = icing_cuff(lod)
        arms = G.both(join(arm, cuff))
    else:
        arm, s = G.sleeve(lod, 1.00, seg=4)
        paint(arm, slot="main", fam="wool")
        paint(arm, slot="fluff", fam="wool", where=s > 0.435)
        arms = G.both(arm)

    parts = [body, arms] + make_icing_details(lod)

    p = join(parts)
    keep = p["ao"].copy()
    bake_ao(p, dist=0.16, rays=Q(36, 24, 12), strength=0.42)
    smooth_ao(p, 1)
    p["ao"] = p["ao"] * keep / np.maximum(keep.max(), 1e-9)
    return p


def sockets():
    return {"hood": (0.0, 1.33, -0.11)}
