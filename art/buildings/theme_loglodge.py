"""The alpine log lodge: a cozy winter cabin built of notched round timber logs with saddle-notched corners, a tall
river-stone hearth chimney, a steeply pitched snow-draped roof and porch gable with heavy timber trusses, warm glowing
hearth windows, and a gently swaying porch lantern under the gable apex.
Logs are slot main, chinking and trim slot trim, slate roof slot legs, evergreen door and shutters slot accent."""
import math
import numpy as np
import clay
from clay import *
from _house import *
from _theme import *

ASSET = dict(
    id="theme_loglodge",
    cls="building",
    version=1,
    title="Alpine log lodge",
    theme=dict(
        palette=dict(main="#9A6038", trim="#F7E9D2", legs="#44586E", accent="#25634D", fluff="#FFF3E4"),
        recolour=["main", "trim", "legs", "accent"],
    ),
)

H = 3.95                                     # top of the log walls
RIDGE_Y = 7.45                               # main slate roof peak
ROOF_Z = 3.32                                # half main roof depth
ROOF_X = 5.75                                # half main roof width
CHIM = (5.05, -0.15, 8.70)                   # grand stone hearth chimney x, z, top
LANTERN = (0.0, 3.60, 5.38)                  # gently swaying hanging porch lantern under tie-beam


def _roof_y(z):
    t = np.clip(np.abs(z) / ROOF_Z, 0.0, 1.0)
    return H - 0.36 + (RIDGE_Y - (H - 0.36)) * (1.0 - t) ** 1.24


def _h_log(x0, x1, y, z, r=0.23, seg=None, mix_k=0.05):
    """A horizontal round timber log running along X from x0 to x1 at (y, z)."""
    seg = seg or Q(8, 6, 4)
    L = x1 - x0
    c = lathe([(0.0, 0.0), (r * 0.96, 0.02), (r, 0.08), (r, L - 0.08), (r * 0.96, L - 0.02), (0.0, L)], seg)
    c = xf(c, (x1, y, z), rot=(0, 0, math.pi / 2))
    return paint(c, slot="main", slot2="fluff", mix=mix_k, fam="wood")


def _z_log(x, y, z0, z1, r=0.23, seg=None, mix_k=0.08):
    """A horizontal round timber log running along Z from z0 to z1 at (x, y)."""
    seg = seg or Q(8, 6, 4)
    L = z1 - z0
    c = lathe([(0.0, 0.0), (r * 0.96, 0.02), (r, 0.08), (r, L - 0.08), (r * 0.96, L - 0.02), (0.0, L)], seg)
    c = xf(c, (x, y, z0), rot=(math.pi / 2, 0, 0))
    return paint(c, slot="main", slot2="fluff", mix=mix_k, fam="wood")


def _lodge_window(cx, cy, cz, w=1.50, h=1.42, side_ry=0.0):
    """A warm glowing alpine cabin window with sturdy timber casing, snow sill, and shutters."""
    lod = clay.LOD
    out = []
    if lod == 0:
        out.append(paint(ring_frame(w, h, 0.15, 0.20), "timber_dark", fam="wood"))
        out.append(glow_pane(w, h, 0.095))
        t, zz = 0.052, 0.18
        out.append(paint(quadpart([(-t, -h / 2, zz), (t, -h / 2, zz), (t, h / 2, zz), (-t, h / 2, zz)], (0, 0, 1)), "timber_dark", fam="wood"))
        out.append(paint(quadpart([(-w / 2, -t, zz), (w / 2, -t, zz), (w / 2, t, zz), (-w / 2, t, zz)], (0, 0, 1)), "timber_dark", fam="wood"))
        out.append(paint(sbox((0, -h / 2 - 0.18, 0.18), (w / 2 + 0.24, 0.08, 0.18), "z-"), "timber_dark", fam="wood"))
        out.append(mound((0.02, -h / 2 - 0.09, 0.21), (w / 2 + 0.18, 0.15, 0.16), 7, 2, 12, 0.02))
        for sx in (-1, 1):
            sh = sbox((sx * (w / 2 + 0.34), 0.0, 0.06), (0.18, h / 2 + 0.08, 0.05), "z-")
            out.append(paint(sh, slot="accent", slot2="fluff", mix=0.08))
    else:
        out.append(paint(sbox((0, 0, 0.055), (w / 2 + 0.15, h / 2 + 0.15, 0.055), "z-"), "timber_dark", fam="wood"))
        out.append(glow_pane(w, h, 0.115))
    return [turn(p, side_ry, (cx, cy, cz)) for p in out]


def build(lod):
    parts = lot()

    # 1. River-stone plinth foundation + proud cobbles on lod0
    parts.append(paint(box((0, 0.30, 0), (HX + 0.22, 0.30, HZ + 0.22), 0.08, "y-"), "stone"))
    if lod == 0:
        for i in range(-4, 5):
            if abs(i) <= 1:
                continue
            parts.append(paint(sbox((i * 1.12, 0.24 + (i % 2) * 0.10, HZ + 0.24), (0.44, 0.14, 0.06), "z- y-"),
                               mixrole("stone", "snow_shade", 0.15 + 0.20 * (abs(i) % 3) / 2)))

    # 2. Inner chinked wall core + notched round timber logs!
    core = bbox((0, 0.55 + (H - 0.55) * 0.5, 0), (HX - 0.06, (H - 0.55) * 0.5, HZ - 0.06), 0.0, "y- y+")
    core["ao"] *= 0.82
    parts.append(paint(core, slot="trim", slot2="fluff", mix=0.12, fam="clay"))

    # Stacked round horizontal logs on front, back, and sides with saddle-notched overhangs
    n_logs = Q(8, 5, 2)
    log_r = (H - 0.55) / (n_logs * 2.0) * 1.06
    over = 0.44 if lod < 2 else 0.30
    for i in range(n_logs):
        ly = 0.55 + (i + 0.5) * (H - 0.55) / n_logs
        mk = 0.02 + 0.12 * ((i * 5 + 1) % 4) / 3.0
        # Front logs: split cleanly around the front door opening (x = -0.85..0.85, y < 2.95)
        if ly < 2.95:
            parts.append(_h_log(-HX - over, -0.78, ly, HZ - 0.02, r=log_r, mix_k=mk))
            parts.append(_h_log(0.78, HX + over, ly, HZ - 0.02, r=log_r, mix_k=mk))
        else:
            parts.append(_h_log(-HX - over, HX + over, ly, HZ - 0.02, r=log_r, mix_k=mk))
        # Back wall logs (skip alternate logs at lod2 to stay lean)
        if lod < 2 or i % 2 == 0:
            parts.append(_h_log(-HX - over, HX + over, ly, -HZ + 0.02, r=log_r, mix_k=mk + 0.04))
        # Side logs offset vertically by half a log for authentic saddle-notched corners!
        sy = ly + (H - 0.55) / (n_logs * 2.0) * 0.5
        if sy < H - 0.06:
            for sx in (-1, 1):
                parts.append(_z_log(sx * (HX - 0.02), sy, -HZ - over, HZ + over, r=log_r, mix_k=mk + 0.03))

    # Cut log-end grain caps at the four front saddle-notched corners on lod0
    if lod == 0:
        for i in range(n_logs):
            ly = 0.55 + (i + 0.5) * (H - 0.55) / n_logs
            for sx in (-1, 1):
                parts.append(paint(disc((sx * (HX + over + 0.008), ly, HZ - 0.02), log_r * 0.78, 7, (sx, 0, 0)), "timber_light", fam="wood"))
            sy = ly + (H - 0.55) / (n_logs * 2.0) * 0.5
            if sy < H - 0.06:
                for sx in (-1, 1):
                    parts.append(paint(disc((sx * (HX - 0.02), sy, HZ + over + 0.008), log_r * 0.78, 7, (0, 0, 1)), "timber_light", fam="wood"))

    # 3. Warm glowing hearth windows (front pair + left side window; right side has the grand hearth chimney)
    for sx in (-1, 1):
        parts += _lodge_window(sx * 3.10, 2.15, HZ + 0.14, 1.48, 1.42)
    if lod < 2:
        parts += _lodge_window(-HX - 0.14, 2.15, 0.0, 1.38, 1.36, side_ry=-math.pi / 2)

    # 4. Side gable walls + protruding timber purlins
    for sx in (-1, 1):
        ys = np.linspace(H - 0.08, RIDGE_Y - 0.25, 4)
        V = []
        for y in ys:
            t = np.clip((y - (H - 0.36)) / (RIDGE_Y - (H - 0.36)), 0.0, 1.0)
            hz = min(ROOF_Z * (1.0 - t ** (1.0 / 1.24)), HZ)
            V += [(sx * HX, float(y), -float(hz)), (sx * HX, float(y), float(hz))]
        T = []
        for i in range(len(ys) - 1):
            q = i * 2
            T += [(q, q + 1, q + 2), (q + 1, q + 3, q + 2)]
        gw = fix_winding(part(np.array(V), np.tile(A(sx, 0, 0), (len(V), 1)), T))
        parts.append(paint(gw, slot="main", slot2="fluff", mix=0.08, fam="wood"))
        if lod < 2 and sx < 0:
            parts += round_window((sx * (HX + 0.04), H + 1.25, 0.0), 0.50, n=(sx, 0, 0), seg=Q(10, 7), slot="trim", frame=0.12)

    # 5. Steep alpine slate roof + plush snow blanket + ridge timber log
    for side in (1, -1):
        rs = roof_slope(courses=Q(5, 3, 1), x0=-ROOF_X, x1=ROOF_X, nx=Q(3, 2, 1),
                        lip=Q(0.06, 0.04, 0.0), thick=0.22, side=side, yfn=_roof_y, run=ROOF_Z, under=(lod < 2))
        parts.append(paint(rs, slot="legs", slot2="fluff", mix=0.06 + 0.10 * noise(rs["v"], 0.8, 5), fam="clay"))
    # Exposed heavy timber ridge beam
    parts.append(_h_log(-ROOF_X - 0.25, ROOF_X + 0.25, RIDGE_Y - 0.05, 0.0, r=0.20, seg=Q(8, 6, 4), mix_k=0.0))

    # Plush asymmetric alpine snow pillows draped over the main roof
    if lod < 2:
        parts.append(mound((0.0, RIDGE_Y + 0.02, 0.0), (ROOF_X * 0.96, 0.44, 1.15), Q(12, 7), Q(3, 2), 19, 0.05))
        for mx, mz, rx, ry, rz in ((-3.9, 1.95, 1.55, 0.34, 1.15), (2.4, 2.15, 1.45, 0.32, 1.05), (-4.1, -1.95, 1.50, 0.32, 1.10), (2.8, -1.95, 1.45, 0.32, 1.05)):
            my = float(_roof_y(abs(mz))) + 0.02
            parts.append(mound((mx, my, mz), (rx, ry, rz), Q(8, 5), Q(2, 1), int(abs(mx * 11 + mz * 5)), 0.04))
        if lod == 0:
            eave_y = float(_roof_y(ROOF_Z))
            parts += icicles([(x, eave_y - 0.16, ROOF_Z - 0.04) for x in (-5.1, -4.3, -3.5, 3.5, 4.3, 5.1)], seed=17, lo=0.22, hi=0.52, r=0.065)
    else:
        parts.append(mound((0.0, RIDGE_Y + 0.04, 0.0), (ROOF_X * 0.92, 0.36, 1.05), 6, 2, 19, 0.03))

    # 6. Cozy snow-draped timber porch gable!
    # Sturdy round timber porch posts on stone bases at x = ±2.95, z = 5.32 (keeping yard_0 / yard_1 completely clear!)
    px, pz, ptop = 2.95, 5.32, 3.62
    for sx in (-1, 1):
        parts.append(paint(box((sx * px, DECK_Y + 0.34, pz), (0.34, 0.34, 0.34), 0.06, "y-"), "stone"))
        parts.append(paint(cyl((sx * px, DECK_Y + 0.65, pz), 0.19, ptop - DECK_Y - 0.65, Q(8, 6, 4)), "timber_dark", fam="wood"))
        if lod < 2:
            # Diagonal timber knee braces up to the porch header
            parts.append(paint(span((sx * px, ptop - 0.72, pz), (sx * (px - 0.68), ptop - 0.05, pz), 0.13, 0.13, 0.02), "timber_dark", fam="wood"))
    # Front porch timber tie-beam & gable roof (z = 2.45 .. 5.65)
    g_half, g_eave, g_peak, g_z0, g_z1 = 3.42, 3.60, 5.32, 2.42, 5.66
    parts.append(_h_log(-g_half + 0.15, g_half - 0.15, g_eave - 0.08, pz, r=0.16, seg=Q(8, 6, 4), mix_k=0.0))
    parts += gable_z(g_half, g_eave, g_peak, g_z0, g_z1, courses=Q(4, 2, 1), slot="legs", thick=0.22, lip=0.05)

    # Recessed alpine gable pediment with warm glowing triangular/arched loft window & crossed timber king-post truss
    ped = part([(-g_half + 0.30, g_eave - 0.02, g_z1 - 0.24), (g_half - 0.30, g_eave - 0.02, g_z1 - 0.24), (0.0, g_peak - 0.20, g_z1 - 0.24)],
               [(0, 0, 1)] * 3, [(0, 1, 2)])
    parts.append(paint(fix_winding(ped), slot="main", slot2="fluff", mix=0.10, fam="wood"))
    parts.append(xf(glow_pane(1.38, 0.86, 0.06), (0.0, g_eave + 0.56, g_z1 - 0.22)))
    if lod < 2:
        parts.append(xf(paint(ring_frame(1.38, 0.86, 0.11, 0.12), "timber_dark", fam="wood"), (0.0, g_eave + 0.56, g_z1 - 0.23)))
        # Heavy timber gable fascia & king-post truss
        for sx in (-1, 1):
            parts.append(paint(span((0.0, g_peak - 0.10, g_z1 + 0.02), (sx * (g_half + 0.06), g_eave - 0.10, g_z1 + 0.02), 0.14, 0.24, 0.03), "timber_dark", fam="wood"))
        # Plush snow pillow draped over the porch gable
        parts.append(mound((0.0, g_peak + 0.04, (g_z0 + g_z1) * 0.5 + 0.10), (1.15, 0.30, (g_z1 - g_z0) * 0.52), Q(9, 6), Q(3, 2), 27, 0.035))
        for sx in (-1, 1):
            parts.append(mound((sx * 1.95, (g_eave + g_peak) * 0.5 - 0.12, 4.35), (1.15, 0.24, 1.15), Q(7, 5), Q(2, 1), 33 + sx, 0.03))

    # 7. Grand tapered river-stone hearth chimney on the right wall!
    cx, cz, ctop = CHIM
    # Wide lower stone hearth firebox (y = 0 .. 3.4) tapering into upper flue stack (y = 3.4 .. ctop)
    parts.append(paint(box((cx, 1.65, cz), (0.98, 1.65, 1.18), 0.10, "y-"), "stone"))
    parts.append(paint(box((cx, 3.30 + (ctop - 3.30) * 0.5, cz), (0.72, (ctop - 3.30) * 0.5, 0.80), 0.08, "y-"), "stone"))
    parts.append(paint(box((cx, ctop + 0.12, cz), (0.88, 0.13, 0.96), 0.05), mixrole("stone", "timber_dark", 0.30)))
    if lod < 2:
        # Warm clay chimney pot & snowy cap on the hearth chimney
        parts.append(paint(lathe([(0.30, 0.0), (0.25, 0.28), (0.31, 0.34), (0.24, 0.38)], Q(8, 6), (cx, ctop + 0.24, cz)), mixrole("carrot", "timber", 0.52)))
        parts.append(mound((cx - 0.12, ctop + 0.24, cz + 0.08), (0.82, 0.28, 0.88), Q(8, 5), Q(3, 2), 41, 0.03))
    if lod == 0:
        # Proud river-stone cobbles along the front & side of the stone hearth
        for k, (dy, dx, dz) in enumerate(((0.95, 0.22, 1.20), (1.85, -0.20, 1.20), (2.70, 0.15, 1.20), (4.40, 0.10, 0.82), (5.80, -0.14, 0.82), (7.10, 0.12, 0.82))):
            col = mixrole("stone", "snow_shade", 0.14 + 0.22 * (k % 3) / 2.0)
            parts.append(paint(sbox((cx + dx, dy, cz + dz), (0.36, 0.18, 0.06), "z-"), col))
        # Stacked firewood logs tucked beside the hearth on the right wall!
        for k in range(3):
            parts.append(paint(cyl((cx + 0.05, 0.28 + k * 0.22, cz + 1.48), 0.12, 0.65, 6), "bark", fam="wood"))

    # 8. Gently swaying hanging porch lantern suspended neatly under the porch tie-beam (move1)
    lx, ly, lz = LANTERN
    lan = [
        paint(cyl((lx, ly - 0.22, lz), 0.03, 0.26, Q(5, 4, 3)), "iron", fam="metal"),
        paint(ball((lx, ly - 0.44, lz), (0.18, 0.22, 0.18), Q(8, 6, 4), Q(5, 4, 3)), "window_glow", fam="glow"),
        paint(lathe([(0.26, 0.0), (0.15, 0.13), (0.0, 0.16)], Q(7, 5, 4), (lx, ly - 0.24, lz)), "iron", fam="metal"),
        paint(sbox((lx, ly - 0.66, lz), (0.17, 0.04, 0.17)), "iron", fam="metal"),
    ]
    parts.append(mover(join(lan), 1))

    # 9. Ground snow drifts
    parts += drifts(4, 52)
    return finish(parts, ao_dist=1.2, lean_amount=0.025, seed=71, strength=0.55)


def motion():
    return {"move1": dict(kind="sway", pivot=[LANTERN[0], LANTERN[1], LANTERN[2]], axis=[0, 0, 1], deg=6, period=3.6, phase=0.0)}


def sockets():
    eave_y = float(_roof_y(ROOF_Z))
    return theme_sockets(
        RIDGE_Y + 0.42,
        lambda x: 3.55 if abs(x) < 3.3 else eave_y - 0.06,
        lambda x: 5.68 if abs(x) < 3.3 else ROOF_Z + 0.12,
        lamps=[(-2.95, 3.35, 5.56), (2.95, 3.35, 5.56), (LANTERN[0], LANTERN[1] - 0.42, LANTERN[2])],
        windows=[(-3.10, 2.15, HZ + 0.15), (3.10, 2.15, HZ + 0.15), (0.0, 4.16, 5.45)],
        chimney=(CHIM[0], CHIM[2] + 0.55, CHIM[1]),
        land=(-2.6, RIDGE_Y - 0.45, -0.5),
        lights_half=5.20,
    )
