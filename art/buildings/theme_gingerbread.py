"""The gingerbread house: a storybook iced-cookie chalet with warm baked cookie walls, royal-icing piped eaves and
corner beads, colourful glossy gumdrop roof shingles, peppermint candy-cane porch columns holding a frosted awning,
a sugar-cookie rose gable window, a wafer chimney with whipped-snow swirl, and a spinning peppermint wheel on top.
Cookie walls are slot main, piped frosting slot trim, roof base slot legs, door and shutters slot accent."""
import math
import numpy as np
import clay
from clay import *
from _house import *
from _theme import *

ASSET = dict(
    id="theme_gingerbread",
    cls="building",
    version=1,
    title="Gingerbread house",
    theme=dict(
        palette=dict(main="#B9733F", trim="#FFF5EA", legs="#C94A58", accent="#2E8B6E", fluff="#FFF8F2"),
        recolour=["main", "trim", "legs", "accent"],
    ),
)

H = 3.85                                     # wall height under the steep cookie roof
RIDGE_Y = 7.45                               # main roof ridge height
ROOF_Z = 3.30                                # half roof depth
ROOF_X = 5.65                                # half roof width
GUMDROPS = ("berry", "gold", "leaf", "rose", "sky_blue", "plum")
WHEEL = (0.0, 6.25, 3.38)                    # spinning peppermint wheel on the front gable
CHIM = (3.35, -0.65, 8.25)                   # wafer chimney x, z, top


def _roof_y(z):
    t = np.clip(np.abs(z) / ROOF_Z, 0.0, 1.0)
    return H - 0.38 + (RIDGE_Y - (H - 0.38)) * (1.0 - t) ** 1.18


def _candy_column(cx, cz, y0, y1, r=0.22):
    """A peppermint candy-cane column with diagonal red-and-cream glossy stripes."""
    lod = clay.LOD
    seg = Q(12, 8, 6)
    rings = Q(10, 6, 3)
    ys = np.linspace(y0, y1, rings + 1)
    prof = [(r * 1.18, y0)] + [(r, float(y)) for y in ys] + [(r * 1.16, y1)]
    c = lathe(prof, seg, (cx, 0.0, cz))
    red, cream = A(*P.ROLE_RGB["barn_red"]), A(*P.ROLE_RGB["cream"])
    ang = np.arctan2(c["v"][:, 0] - cx, c["v"][:, 2] - cz)
    stripe = (np.sin(ang * 2.0 + (c["v"][:, 1] - y0) * 3.6) > 0.0)[:, None]
    out = [paint(c, lambda v: np.where(stripe, red, cream), fam="gloss")]
    if lod < 2:
        # Frosting base collar & top capital ring
        out.append(paint(ball((cx, y0 + 0.08, cz), (r * 1.55, 0.14, r * 1.55), Q(8, 6), Q(4, 3)), slot="trim", fam="snow"))
        out.append(paint(ball((cx, y1 - 0.04, cz), (r * 1.48, 0.14, r * 1.48), Q(8, 6), Q(4, 3)), slot="trim", fam="snow"))
    return out


def _peppermint_disc(c, r, depth=0.14, face_z=1):
    """A glossy swirled peppermint candy disc with crisp red-and-cream wedges facing +Z."""
    lod = clay.LOD
    slices = Q(12, 8, 6)
    red, cream = A(*P.ROLE_RGB["barn_red"]), A(*P.ROLE_RGB["cream"])
    out = []
    for sz in (1, -1):
        z = c[2] + sz * depth * 0.5
        for i in range(slices):
            a0 = i * 2.0 * math.pi / slices
            a1 = (i + 1) * 2.0 * math.pi / slices
            am = 0.5 * (a0 + a1)
            p0 = (c[0], c[1], z)
            p1 = (c[0] + math.cos(a0) * r, c[1] + math.sin(a0) * r, z)
            p2 = (c[0] + math.cos(a1) * r, c[1] + math.sin(a1) * r, z)
            w = fix_winding(part(np.array([p0, p1, p2], float), np.tile(A(0, 0, sz), (3, 1)), [(0, 1, 2)]))
            out.append(paint(w, red if i % 2 == 0 else cream, fam="gloss"))
    rim = lathe([(r, -depth * 0.5), (r * 1.05, 0.0), (r, depth * 0.5)] if lod < 2 else [(r, -depth * 0.5), (r, depth * 0.5)], slices)
    out.append(paint(xf(rim, c, rot=(math.pi / 2, 0, 0)), "barn_red", fam="gloss"))
    return out


def _cookie_window(cx, cy, cz, w=1.48, h=1.48, side_ry=0.0):
    """A cozy glowing gingerbread window with piped frosting trim and a gumdrop sill."""
    lod = clay.LOD
    parts = []
    # Recessed frosted frame & glowing amber pane
    if lod == 0:
        parts.append(paint(ring_frame(w, h, 0.16, 0.19), slot="trim", fam="clay"))
        parts.append(glow_pane(w, h, 0.09))
        # Icing criss-cross mullions
        t, zz = 0.055, 0.175
        parts.append(paint(quadpart([(-t, -h / 2, zz), (t, -h / 2, zz), (t, h / 2, zz), (-t, h / 2, zz)], (0, 0, 1)), slot="trim"))
        parts.append(paint(quadpart([(-w / 2, -t, zz), (w / 2, -t, zz), (w / 2, t, zz), (-w / 2, t, zz)], (0, 0, 1)), slot="trim"))
        # Frosted windowsill + colorful mini gumdrops
        parts.append(paint(sbox((0, -h / 2 - 0.19, 0.17), (w / 2 + 0.24, 0.08, 0.18), "z-"), slot="trim", fam="snow"))
        for k, gx in enumerate((-0.55, 0.0, 0.55)):
            parts.append(paint(ball((gx, -h / 2 - 0.08, 0.24), (0.12, 0.14, 0.11), 6, 4), GUMDROPS[k % len(GUMDROPS)], fam="gloss"))
        # Mint-wafer shutters
        for sx in (-1, 1):
            sh = sbox((sx * (w / 2 + 0.34), 0.0, 0.055), (0.18, h / 2 + 0.10, 0.05), "z-")
            parts.append(paint(sh, slot="accent", slot2="fluff", mix=0.10))
    else:
        parts.append(paint(sbox((0, 0, 0.05), (w / 2 + 0.16, h / 2 + 0.16, 0.05), "z-"), slot="trim"))
        parts.append(glow_pane(w, h, 0.108))
    return [turn(p, side_ry, (cx, cy, cz)) for p in parts]


def _frosting_beads(p0, p1, count, r=0.14):
    """A neat row of piped royal-icing pearls between two 3D points."""
    a, b = A(*p0), A(*p1)
    seg, ring = Q(5, 4, 4), Q(3, 2, 2)
    out = []
    for i in range(count):
        t = i / max(count - 1, 1)
        pos = tuple(a + (b - a) * t)
        out.append(paint(ball(pos, (r, r * 0.92, r), seg, ring), slot="trim", fam="snow"))
    return out


def build(lod):
    parts = lot()

    # 1. Baked wafer foundation & warm gingerbread walls
    parts.append(paint(box((0, 0.26, 0), (HX + 0.18, 0.26, HZ + 0.18), 0.08, "y-"), "timber_dark", fam="clay"))
    wall_h = H - 0.50
    body = box((0, 0.50 + wall_h * 0.5, 0), (HX, wall_h * 0.5, HZ), 0.14 if lod < 2 else 0.0, "y- y+")
    k = 0.04 + 0.10 * noise(body["v"] * A(0.5, 0.9, 0.5), 1.1, 7)
    parts.append(paint(body, slot="main", slot2="fluff", mix=k, fam="clay"))

    # Warm cookie arch & royal-icing frosting trim framing the front door (leaves wreath & lantern sockets clear!)
    parts.append(paint(box((0, DECK_Y + 2.74, HZ + 0.08), (1.05, 0.16, 0.12), 0.05, "z-"), slot="trim", fam="snow"))
    if lod < 2:
        # Scalloped frosting arch beads above the door lintel (above y=3.05, clear of wreath y=1.85 and lanterns y=2.5)
        n_arc = Q(7, 5)
        for i in range(n_arc):
            a = math.pi * (i + 0.5) / n_arc
            bx = math.cos(a) * 1.10
            by = DECK_Y + 2.82 + math.sin(a) * 0.55
            parts.append(paint(ball((bx, by, HZ + 0.10), (0.14, 0.13, 0.12), Q(6, 5), Q(4, 3)), slot="trim", fam="snow"))
        # Corner icing piping columns
        for sx in (-1, 1):
            for sz in (-1, 1):
                if lod == 1 and sz < 0:
                    continue
                parts += _frosting_beads((sx * (HX + 0.04), 0.65, sz * (HZ + 0.04)), (sx * (HX + 0.04), H - 0.22, sz * (HZ + 0.04)), Q(7, 4), r=0.18)

    # 2. Front & side cozy frosted windows
    for sx in (-1, 1):
        parts += _cookie_window(sx * 3.15, 2.15, HZ + 0.02, 1.42, 1.42)
        if lod < 2:
            parts += _cookie_window(sx * (HX + 0.02), 2.15, 0.0, 1.32, 1.32, side_ry=sx * math.pi / 2)

    # 3. Gable end walls (left & right under the pitched roof)
    for sx in (-1, 1):
        ys = np.linspace(H - 0.10, RIDGE_Y - 0.28, 4)
        V = []
        for y in ys:
            t = np.clip((y - (H - 0.38)) / (RIDGE_Y - (H - 0.38)), 0.0, 1.0)
            hz = min(ROOF_Z * (1.0 - t ** (1.0 / 1.18)), HZ)
            V += [(sx * HX, float(y), -float(hz)), (sx * HX, float(y), float(hz))]
        T = []
        for i in range(len(ys) - 1):
            q = i * 2
            T += [(q, q + 1, q + 2), (q + 1, q + 3, q + 2)]
        gw = fix_winding(part(np.array(V), np.tile(A(sx, 0, 0), (len(V), 1)), T))
        parts.append(paint(gw, slot="main", slot2="fluff", mix=0.07, fam="clay"))
        if lod < 2:
            parts += round_window((sx * (HX + 0.03), H + 1.25, 0.0), 0.52, n=(sx, 0, 0), seg=Q(10, 7), slot="trim", frame=0.14)

    # 4. Steep pitched cookie roof (berry-glazed base + gumdrop shingles + piped snow-frosting eaves)
    for side in (1, -1):
        rs = roof_slope(courses=Q(5, 3, 1), x0=-ROOF_X, x1=ROOF_X, nx=Q(3, 2, 1),
                        lip=Q(0.06, 0.04, 0.0), thick=0.22, side=side, yfn=_roof_y, run=ROOF_Z, under=(lod < 2))
        parts.append(paint(rs, slot="legs", slot2="fluff", mix=0.06 + 0.08 * noise(rs["v"], 0.8, 3), fam="clay"))

    # Thick royal-icing ridge roll & plush snowy roof blanket on upper ridge
    parts.append(paint(span((-ROOF_X - 0.08, RIDGE_Y + 0.05, 0.0), (ROOF_X + 0.08, RIDGE_Y + 0.05, 0.0), 0.48, 0.30, 0.10), "snow_lit", fam="snow"))
    if lod < 2:
        parts.append(mound((0.0, RIDGE_Y - 0.05, 0.0), (ROOF_X * 0.96, 0.42, 0.82), Q(10, 6), Q(3, 2), 14, 0.04))

    # Colourful glossy gumdrop shingles across the front roof slope!
    if lod < 2:
        rows = (1.15, 2.05, 2.85) if lod == 0 else (1.45, 2.65)
        n_cols = 9 if lod == 0 else 5
        for ri, zz in enumerate(rows):
            yy = float(_roof_y(zz)) + 0.04
            xs = np.linspace(-ROOF_X + 0.65, ROOF_X - 0.65, n_cols)
            for ci, gx in enumerate(xs):
                if abs(gx) < 2.25 and zz > 1.7:                  # keep front gable peak clean
                    continue
                col = GUMDROPS[(ri * 3 + ci) % len(GUMDROPS)]
                gd = ball((float(gx) + (0.28 if ri % 2 else 0.0), yy + 0.14, zz), (0.36, 0.31, 0.31), Q(6, 5), Q(3, 2))
                parts.append(paint(gd, col, fam="gloss"))
    else:
        # Far LOD: colourful horizontal candy roof ribbons
        for ri, (zz, col) in enumerate(((1.2, "gold"), (2.3, "leaf"))):
            yy = float(_roof_y(zz)) + 0.08
            parts.append(paint(sbox((0, yy, zz), (ROOF_X - 0.3, 0.12, 0.28)), col, fam="gloss"))

    # Frosting-piped snowy eaves along front fascia & wavy icing drips
    eave_y = float(_roof_y(ROOF_Z))
    if lod < 2:
        n_scallop = Q(12, 7)
        for i in range(n_scallop):
            ex = -ROOF_X + 0.25 + (2 * ROOF_X - 0.50) * i / (n_scallop - 1)
            r_b = 0.27 + 0.05 * math.sin(i * 1.7)
            parts.append(paint(ball((ex, eave_y - 0.04, ROOF_Z + 0.06), (r_b, r_b * 1.05, r_b * 0.90), Q(5, 4), Q(3, 2)), "snow_lit", fam="snow"))
        if lod == 0:
            # Hanging frosting drips / icicles along the front eave
            drip_xs = np.linspace(-ROOF_X + 0.5, ROOF_X - 0.5, 11)
            for i, dx in enumerate(drip_xs):
                if abs(dx) < 2.4:
                    continue
                dl = 0.24 + 0.22 * ((i * 3) % 3) / 2.0
                parts.append(paint(spike((float(dx), eave_y - 0.12, ROOF_Z + 0.06), (float(dx), eave_y - 0.12 - dl, ROOF_Z + 0.06), 0.11, 5), "snow_lit", fam="snow"))
    else:
        parts.append(paint(sbox((0, eave_y - 0.04, ROOF_Z + 0.04), (ROOF_X, 0.18, 0.18)), "snow_lit", fam="snow"))

    # 5. Peppermint candy-cane porch columns + cozy frosted porch gable awning!
    # Columns stand at x = ±2.95, z = 5.30 so yard_0 (-1.95, 4.05) and yard_1 (1.95, 4.05) stay completely open!
    col_x, col_z, col_top = 2.95, 5.30, 3.65
    for sx in (-1, 1):
        parts += _candy_column(sx * col_x, col_z, DECK_Y, col_top, r=0.22)

    # Frosted porch gable roof spanning over the deck (z = 2.50 .. 5.55)
    g_half, g_eave, g_peak, g_z0, g_z1 = 3.35, 3.62, 5.15, 2.45, 5.58
    parts += gable_z(g_half, g_eave, g_peak, g_z0, g_z1, courses=Q(4, 2, 1), slot="legs", thick=0.20, lip=0.05)
    # Warm cookie pediment triangle on the porch gable front + glowing sugar-cookie round attic window
    ped = part([(-g_half + 0.25, g_eave - 0.06, g_z1 - 0.16), (g_half - 0.25, g_eave - 0.06, g_z1 - 0.16), (0.0, g_peak - 0.18, g_z1 - 0.16)],
               [(0, 0, 1)] * 3, [(0, 1, 2)])
    parts.append(paint(fix_winding(ped), slot="main", slot2="fluff", mix=0.06, fam="clay"))
    parts += round_window((0.0, g_eave + 0.62, g_z1 - 0.12), 0.44, seg=Q(10, 7, 5), slot="trim", frame=0.12)

    # Snow & frosting piping along the porch gable peak and eaves
    if lod < 2:
        parts.append(mound((0.0, g_peak + 0.05, (g_z0 + g_z1) * 0.5 + 0.1), (0.95, 0.28, (g_z1 - g_z0) * 0.50), Q(8, 6), Q(3, 2), 21, 0.03))
        for sx in (-1, 1):
            parts += _frosting_beads((0.0, g_peak + 0.02, g_z1 + 0.06), (sx * g_half, g_eave - 0.04, g_z1 + 0.06), Q(6, 4), r=0.15)
        # Giant peppermint medallions flanking the porch beam
        for sx in (-1, 1):
            parts += _peppermint_disc((sx * col_x, col_top + 0.05, col_z + 0.26), 0.34, depth=0.10)

    # 6. Wafer & chocolate chimney with whipped-frosting snow cap
    cx, cz, ctop = CHIM
    cy0 = float(_roof_y(abs(cz) + 0.55)) - 0.35
    parts.append(paint(box((cx, (cy0 + ctop) * 0.5, cz), (0.52, (ctop - cy0) * 0.5, 0.52), 0.07, "y-"), "timber_dark", fam="clay"))
    parts.append(paint(box((cx, ctop + 0.10, cz), (0.68, 0.12, 0.68), 0.05), slot="trim", fam="snow"))
    if lod < 2:
        parts.append(mound((cx - 0.06, ctop + 0.20, cz + 0.05), (0.64, 0.28, 0.64), Q(8, 5), Q(3, 2), 31, 0.03))

    # 7. Spinning giant peppermint wheel mounted on the front roof peak (move1)
    wx, wy, wz = WHEEL
    parts.append(paint(cyl((wx, wy - 0.95, wz - 0.25), 0.09, 1.05, Q(6, 5, 4)), "cream", fam="gloss"))
    parts.append(mover(join(_peppermint_disc((wx, wy, wz), 0.86, depth=0.16)), 1))

    # 8. Ground snow drifts tucking the cookie house into the snow
    parts += drifts(4, 90)
    return finish(parts, ao_dist=1.2, lean_amount=0.02, seed=67, strength=0.52)


def motion():
    return {"move1": dict(kind="spin", pivot=list(WHEEL), axis=[0, 0, 1], period=12.0, phase=0.0)}


def sockets():
    eave_y = float(_roof_y(ROOF_Z))
    return theme_sockets(
        RIDGE_Y + 0.35,
        lambda x: 3.60 if abs(x) < 3.2 else eave_y - 0.05,
        lambda x: 5.62 if abs(x) < 3.2 else ROOF_Z + 0.14,
        lamps=[(-2.95, 3.85, 5.55), (2.95, 3.85, 5.55)],
        windows=[(-3.15, 2.15, HZ + 0.05), (3.15, 2.15, HZ + 0.05), (0.0, 4.24, 5.45)],
        chimney=(CHIM[0], CHIM[2] + 0.38, CHIM[1]),
        land=(-2.8, RIDGE_Y - 0.45, -0.5),
        lights_half=5.15,
    )
