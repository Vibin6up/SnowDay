"""_theme.py: what every big house theme shares (art/buildings/theme_*.py). Not an asset.

A theme is ONE building file that takes the place of the body, the porch, the roof and the castle trim. It keeps the
lot: the same deck, ramp and door, and every spot of kitspec.HOUSE_SPOTS, so a child's decorations, string lights and
yard things stay where they were put (decision D96). The fence is still the ladder's (rail, picket or fort walls)."""
import math
import numpy as np
import clay
from clay import *
from _house import *
import home_porch


def lot(wall_slot="main", ramp_runner=None, deck_colour=None):
    """The deck and the ramp every home has, and the front door at its fixed place."""
    parts = home_porch.deck(K.HOUSE_FOOTPRINT["deck_half_x"])
    parts.append(xf(join(flat(door())), (0, DECK_Y, HZ + 0.012)))
    return parts


def theme_sockets(roof_top, lights_y, lights_z, lamps=(), windows=(), chimney=None, lights_half=5.3, land=None):
    """Every fixed spot, and the points a theme chooses itself: roof top, eave lights, lamps, lit windows, smoke."""
    s = {k: v for k, v in SPOT.items()}
    s["roof"] = (0.0, round(roof_top, 3), 0.0)
    s["landRoof"] = tuple(land) if land else (1.2, round(roof_top + 0.1, 3), 0.0)
    for i in range(9):
        x = -lights_half + 2 * lights_half * i / 8
        s[f"lights_{i}"] = (round(x, 3), round(lights_y(x) if callable(lights_y) else lights_y, 3), round(lights_z(x) if callable(lights_z) else lights_z, 3))
    for i, p in enumerate(lamps):
        s[f"lamp_{i}"] = tuple(round(float(v), 3) for v in p)
    for i, p in enumerate(windows):
        s[f"window_{i}"] = tuple(round(float(v), 3) for v in p)
    if chimney:
        s["chimney"] = tuple(chimney)
        s["smoke"] = (chimney[0], round(chimney[1] + 0.15, 3), chimney[2])
    return s


def round_window(c, r, n=(0, 0, 1), seg=None, cool=False, slot="trim", frame=0.16):
    """A round lit window on a wall that faces n: a ring frame and a glowing pane, brightest low in the middle."""
    seg = seg or Q(12, 8, 6)
    n = A(*n) / np.linalg.norm(n)
    out = []
    if clay.LOD < 2:
        ring = lathe([(r + frame, 0.0), (r + frame * 0.8, 0.14), (r, 0.14), (r - 0.02, 0.04)], seg)
        out.append(paint(face_to(ring, n, c), slot=slot))
    else:
        out.append(paint(disc((c[0] + n[0] * 0.03, c[1] + n[1] * 0.03, c[2] + n[2] * 0.03), r + frame, seg, n), slot=slot))
    pane = disc((c[0] + n[0] * 0.06, c[1] + n[1] * 0.06, c[2] + n[2] * 0.06), r, seg, n)
    core, edge = (("ice", "sky_blue") if cool else ("flame", "window_glow"))
    cc, ce = A(*P.ROLE_RGB[core]), A(*P.ROLE_RGB[edge])
    d = np.linalg.norm(pane["v"] - A(*c), axis=1) / r
    out.append(paint(pane, lambda v: lerp(cc, ce, np.clip(d, 0, 1)[:, None]), fam="glow"))
    return out


def face_to(p, n, c):
    """Turn a part built round +Y so that +Y points along n, and move it to c."""
    y = A(0, 1, 0)
    ax = np.cross(y, n)
    q = xf(p)
    if np.linalg.norm(ax) > 1e-8:
        ax /= np.linalg.norm(ax)
        an = math.acos(float(np.clip(n[1], -1, 1)))
        Kx = A([0, -ax[2], ax[1]], [ax[2], 0, -ax[0]], [-ax[1], ax[0], 0])
        R = np.eye(3) + math.sin(an) * Kx + (1 - math.cos(an)) * Kx @ Kx
        q["v"], q["n"] = p["v"] @ R.T, p["n"] @ R.T
    elif n[1] < 0:
        q["v"], q["n"] = p["v"] * A(1, -1, 1), p["n"] * A(1, -1, 1)
        q["t"] = q["t"][:, ::-1]
    q["v"] = q["v"] + A(*c)
    return q


def snow_on(field, top_y, wave, tris, lo, hi, thick=0.16, seed=3, vox=0.09, where=None):
    """A cap of snow on any clay form: the form's field grown by `thick`, kept only above a wandering line
    top_y + wave(x, z), and never below the form itself. One mesh; what sits inside the form is dropped."""
    def f(p):
        d = field(p)
        edge = top_y + wave(p[:, 0], p[:, 2])
        g = smax(d - thick, -(d + 0.25), 0.05)
        g = smax(g, edge - p[:, 1], 0.18)
        if where is not None:
            g = smax(g, where(p), 0.15)
        return g
    s = mesh(handmade(f, 0.03, 0.8, seed), lo, hi, tris, vox=vox)
    s = drop_hidden(s, lambda v: field(v) + 0.04, 0.0)
    return shade(paint(s, "snow_lit", fam="snow"), 0.90, 1.0)


def lift(parts, dy=0.0, dx=0.0, dz=0.0):
    """Move a list of parts (in place) and give it back flat."""
    out = flat(parts)
    for p in out:
        p["v"] = p["v"] + A(dx, dy, dz)
    return out


def faceted(p):
    """Flat facets: every triangle gets its own corners and its own normal. For ice and cut crystal."""
    v, t = p["v"], p["t"]
    idx = t.ravel()
    fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    fn = fn / np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-12)
    q = part(v[idx], np.repeat(fn, 3, axis=0), np.arange(len(idx)).reshape(-1, 3))
    for k in ("rgb", "ao", "sd"):
        q[k] = p[k][idx]
    if "w" in p:
        q["w"] = p["w"][idx]
    return q


def footing(colour="stone"):
    return paint(box((0, 0.27, 0), (HX + 0.17, 0.27, HZ + 0.17), 0.09, "y-"), colour)


def boarded_body(H, seed=1, back=True):
    """Stone footing, boarded walls (slot main) and corner boards (slot trim) up to height H: the ladder's own wall."""
    lod = clay.LOD
    parts = [footing()]
    core = bbox((0, (0.5 + H) / 2, 0), (HX, (H - 0.5) / 2, HZ), 0.0, "y- y+")
    core["ao"] *= 0.84
    parts.append(wall_paint(core, 3))
    n = int(round((H - 0.52) / 0.44))
    if lod < 2:
        nb = Q(n, max(3, n // 2))
        parts.append(wall_paint(xf(siding(2 * HX, 0.52, H, nb, segs=Q(4, 2), seed=seed), (0, 0, HZ + 0.012)), seed))
        for s in (-1, 1):
            parts.append(wall_paint(turn(siding(2 * HZ, 0.52, H, nb, segs=Q(2, 1), seed=seed + 2 + s), s * math.pi / 2, (s * (HX + 0.012), 0, 0)), 3 + s))
    for sx in (-1, 1):
        parts.append(paint(box((sx * HX, (0.5 + H) / 2, HZ), (0.17, (H - 0.5) / 2, 0.17), 0.05, "y- y+"), slot="trim"))
    return parts


def drifts(n=4, seed=50):
    """Snow against the foot of the walls."""
    if clay.LOD == 2:
        return []
    dr = ((-4.3, HZ + 0.15, 1.5, 0.55, 0.75), (4.5, HZ + 0.1, 1.2, 0.45, 0.7), (HX + 0.1, 1.2, 0.7, 0.5, 1.4), (-HX - 0.1, -0.9, 0.75, 0.6, 1.6))
    return [mound((x, -0.02, z), (rx, ry, rz), Q(8, 5), Q(2, 1), seed + i, 0.05) for i, (x, z, rx, ry, rz) in enumerate(dr[:n])]


def gable_z(half, eave_y, peak_y, z0, z1, courses=5, slot="legs", thick=0.2, lip=0.07, paint_fn=None):
    """A roof whose ridge runs front to back (the gable faces the street): two slopes with shingle courses, an
    underside, and the two faces at the front and back edges."""
    lod = clay.LOD
    parts = []
    lip = lip if lod < 2 else 0.0
    for sx in (-1, 1):
        nrm = A(sx * (peak_y - eave_y), half, 0)
        nrm /= np.linalg.norm(nrm)
        for i in range(courses):
            xa, xb = sx * half * i / courses, sx * half * (i + 1) / courses
            ya, yb = peak_y - (peak_y - eave_y) * i / courses, peak_y - (peak_y - eave_y) * (i + 1) / courses
            V = [(xa, ya, z0), (xa, ya, z1), (xb + nrm[0] * lip, yb + nrm[1] * lip, z1), (xb + nrm[0] * lip, yb + nrm[1] * lip, z0)]
            q = quadpart(V, tuple(nrm))
            q["ao"] = np.array([0.68 if i else 1.0, 0.68 if i else 1.0, 1.0, 1.0])
            parts.append(paint_fn(q, i) if paint_fn else paint(q, slot=slot, slot2="fluff", mix=0.06 + 0.10 * (i % 2)))
            if lod < 2:                                          # the course's own front and back edge faces
                for z, nz in ((z1, 1), (z0, -1)):
                    e = quadpart([(xa, ya, z), (xb + nrm[0] * lip, yb + nrm[1] * lip, z), (xb, yb - thick, z), (xa, ya - thick, z)], (0, 0, nz))
                    parts.append(paint_fn(e, i) if paint_fn else paint(e, slot=slot, slot2="fluff", mix=0.2))
        und = quadpart([(0, peak_y - thick, z0), (sx * half, eave_y - thick, z0), (sx * half, eave_y - thick, z1), (0, peak_y - thick, z1)], tuple(-nrm))
        und["ao"] *= 0.7
        parts.append(paint(und, slot="trim"))
        edge = quadpart([(sx * half, eave_y, z0), (sx * half, eave_y, z1), (sx * half, eave_y - thick, z1), (sx * half, eave_y - thick, z0)], (sx, 0, 0))
        parts.append(paint(edge, slot="trim"))
    return parts


def pennant(c, L, h, slot="accent", nseg=None, sgn=1):
    """A two-sided pennant that flies toward +X (sgn = -1: toward -X) from the pole point c, with a wave built in."""
    nseg = nseg or Q(4, 3, 2)
    out = []
    for sz in (1, -1):
        V, N, T = [], [], []
        for j in range(nseg + 1):
            t = j / nseg
            x = c[0] + sgn * L * t
            z = c[2] + 0.10 * math.sin(t * 4.2) * t + sz * 0.006
            hh = h * (1 - t * 0.95) / 2
            V += [(x, c[1] + hh - 0.07 * t, z), (x, c[1] - hh - 0.07 * t, z)]
            N += [(0, 0, sz)] * 2
        for j in range(nseg):
            q = j * 2
            T += [(q, q + 1, q + 2), (q + 1, q + 3, q + 2)]
        out.append(paint(fix_winding(part(np.array(V), np.array(N, float), T)), slot=slot, fam="wool"))
    return join(out)


def fish(c, L=0.5, colour="carrot", belly="cream", heading=0.0, seg=None):
    """A small fat fish at c, nose toward +X turned by `heading` round Y: an egg of a body, a tail fin, an eye."""
    seg = seg or Q(7, 5, 4)
    b = ball((0, 0, 0), (L * 0.5, L * 0.30, L * 0.17), seg, Q(5, 4, 3))
    yy = b["v"][:, 1] / (L * 0.30)
    ca, cb = A(*P.ROLE_RGB[colour]), A(*P.ROLE_RGB[belly])
    paint(b, lambda v: lerp(ca, cb, np.clip(-yy * 0.9, 0, 1)[:, None]), fam="gloss")
    out = [b]
    for sz in (1, -1):
        tl = part([(-L * 0.42, 0, 0), (-L * 0.85, L * 0.30, 0), (-L * 0.85, -L * 0.30, 0)], [(0, 0, sz)] * 3, [(0, 1, 2)])
        out.append(paint(fix_winding(tl), colour, fam="gloss"))
        if clay.LOD == 0:
            out.append(paint(disc((L * 0.27, L * 0.07, sz * L * 0.135), L * 0.07, 5, (0.3, 0, sz)), "ink", fam="gloss"))
    f = join(out)
    return turn(f, heading, c)


def gear(c, r, teeth=10, depth=0.16, colour="brass", hub="timber_dark"):
    """A flat gear facing +Z, centre c: a toothed plate, its rim, a hub. For a spin about Z."""
    V, N, T = [(0, 0, depth)], [(0, 0, 1)], []
    n = teeth * 4
    for i in range(n):
        a = (i + 0.5) / n * 2 * math.pi
        rr = r if (i % 4) < 2 else r * 0.80
        V.append((math.cos(a) * rr, math.sin(a) * rr, depth)); N.append((0, 0, 1))
    for i in range(n):
        T.append((0, 1 + i, 1 + (i + 1) % n))
    if clay.LOD < 2:                                             # the rim: one face a step, so teeth have sides
        for i in range(n):
            a, b = 1 + i, 1 + (i + 1) % n
            pa, pb = A(*V[a]), A(*V[b])
            nn = A(pa[0] + pb[0], pa[1] + pb[1], 0.0)
            nn = nn / max(np.linalg.norm(nn), 1e-9)
            k = len(V)
            V += [tuple(pa), tuple(pb), (pb[0], pb[1], 0.0), (pa[0], pa[1], 0.0)]
            N += [tuple(nn)] * 4
            T += [(k, k + 1, k + 2), (k, k + 2, k + 3)]
    g = fix_winding(part(np.array(V, float), np.array(N, float), T))
    g["ao"] = np.where(np.hypot(g["v"][:, 0], g["v"][:, 1]) < r * 0.5, 0.8, 1.0)
    out = [paint(xf(g, c), colour, fam="metal")]
    hb = lathe([(r * 0.30, 0.0), (r * 0.26, depth + 0.07), (0.0, depth + 0.09)], Q(8, 6, 5))
    out.append(paint(xf(hb, (c[0], c[1], c[2]), rot=(math.pi / 2, 0, 0)), hub, fam="metal"))
    if clay.LOD == 0:                                            # four round holes, painted as dark dots
        for k in range(4):
            a = k * math.pi / 2 + 0.4
            out.append(paint(disc((c[0] + math.cos(a) * r * 0.55, c[1] + math.sin(a) * r * 0.55, c[2] + depth + 0.004), r * 0.14, 6), hub))
    return out
