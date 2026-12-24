"""What stands round the yard, along the fence line every home shares (kitspec.HOUSE_SPOTS fence_0 .. fence_5):
rail: a plain two-rail fence with snow on its posts (the Cozy Cabin and Porch Lights).
picket: a painted picket fence (slot trim) with gate posts, lamps on them and a stepping-stone path (Big Porch and Yard).
fort: snow-fort walls with corner towers, a gate and small flags (they come with Snow Castle Trim, decision D99).
The yard's decoration spots, the mailbox spot and the landing spot ride on this module: every home has exactly one."""
import math
import numpy as np
import clay
from clay import *
from _house import *

ASSET = dict(id="home_fence", cls="house_part", version=2, title="Yard fence", variants=["rail", "picket", "fort"])
RUNS = [((-1.8, 13.5), (-7.4, 13.5)), ((-7.4, 13.5), (-7.4, 6.1)), ((1.8, 13.5), (7.4, 13.5)), ((7.4, 13.5), (7.4, 6.1))]
SMALL = [((-1.8, 12.7), (-5.9, 12.7)), ((-5.9, 12.7), (-5.9, 6.6)), ((1.8, 12.7), (5.9, 12.7)), ((5.9, 12.7), (5.9, 6.6))]     # the rail fence: a small garden inside the lot (today's five spots are in it)
ARBOR_H = 3.05


def along(a, b, step):
    a, b = A(*a), A(*b)
    L = float(np.linalg.norm(b - a))
    n = max(1, int(round(L / step)))
    return [a + (b - a) * i / n for i in range(n + 1)]


def lamp_head(c, s=1.0):
    """A small lit lamp: an iron foot and cap round a warm block, with snow on top."""
    x, y, z = c
    out = [paint(bbox((x, y + 0.04 * s, z), (0.13 * s, 0.04 * s, 0.13 * s), 0.02), "iron", fam="metal")]
    g = bbox((x, y + 0.24 * s, z), (0.11 * s, 0.17 * s, 0.11 * s), 0.03 if clay.LOD == 0 else 0.0, "y- y+")
    out.append(paint(g, lambda v: lerp(A(*P.ROLE_RGB["flame"]), A(*P.ROLE_RGB["ember"]), np.clip(np.abs(v[:, 1] - (y + 0.22 * s)) / (0.2 * s), 0, 1)[:, None] * 0.7), fam="glow"))
    out.append(paint(cyl((x, y + 0.40 * s, z), 0.20 * s, 0.13 * s, Q(6, 4, 4), 0.04 * s), "iron", fam="metal"))
    if clay.LOD < 2:
        out.append(mound((x + 0.02, y + 0.46 * s, z), (0.17 * s, 0.10 * s, 0.17 * s), Q(6, 5), 2, 9, 0.01))
    return out


def rail(lod):
    parts = []
    for ri, (a, b) in enumerate(SMALL):
        pts = along(a, b, 1.87)
        for i, p in enumerate(pts):
            h = 1.04 + 0.08 * ((i + ri) % 2)
            parts.append(paint(sbox((p[0], h / 2, p[1]), (0.115, h / 2, 0.115), "y-"), "timber", fam="wood"))
            if lod < 2:
                if lod == 0 or (i + ri) % 2 == 0:
                    parts.append(mound((p[0] + 0.025, h - 0.01, p[1]), (0.20, 0.16, 0.20), Q(6, 4), Q(2, 1), i + ri * 7, 0.015))
        for y, sag in ((0.80, 0.03), (0.42, 0.02)):
            if lod == 2 and y < 0.5:
                continue
            for i in range(len(pts) - 1):
                p, q = pts[i], pts[i + 1]
                k = ((i * 3 + ri) % 3 - 1) * sag
                parts.append(paint(span((p[0], y + k, p[1]), (q[0], y - k, q[1]), 0.07, 0.13, 0.0, "z- z+"), "timber_light", fam="wood"))
    return parts


def picket(lod):
    parts = []
    for ri, (a, b) in enumerate(RUNS):
        pts = along(a, b, 1.87)
        d = (A(*b) - A(*a)) / np.linalg.norm(A(*b) - A(*a))
        for i, p in enumerate(pts):
            gate = False
            if ri in (0, 2) and i == 0:                           # the gate posts are the arbor's
                continue
            h = 1.12
            parts.append(paint(box((p[0], h / 2, p[1]), (0.15 if gate else 0.11, h / 2, 0.15 if gate else 0.11), 0.04, "y-", big=gate), slot="trim"))
            if gate:
                parts.append(lamp_head((p[0], h, p[1]), 1.15))
            elif lod == 0:
                parts.append(mound((p[0], h - 0.01, p[1]), (0.18, 0.13, 0.18), 6, 2, i + ri * 5, 0.012))
        for y in ((0.74, 0.30) if lod < 2 else (0.55,)):
            parts.append(paint(span((a[0], y, a[1]), (b[0], y, b[1]), 0.05, 0.11 if lod < 2 else 0.6, 0.0, "z- z+"), slot="trim"))
        if lod < 2:
            L = float(np.linalg.norm(A(*b) - A(*a)))
            step = Q(0.66, 1.25)
            n = int(L / step)
            for i in range(n):
                t = (i + 0.5) * L / n
                if abs(t % 1.87) < 0.16 or abs(t % 1.87 - 1.87) < 0.16:
                    continue
                c = A(*a) + d * t
                bay = (t % 1.87) / 1.87
                scallop = 0.14 * (2.0 * abs(bay - 0.5)) ** 1.6      # charming storybook scalloped picket wave rising toward each post
                h = 0.86 + scallop + 0.03 * math.sin(i * 1.7 + ri)
                w = Q(0.130, 0.30)
                pk = sbox((0, h / 2 + 0.06, 0), (w, h / 2, 0.038), "y-")
                pk["v"][pk["v"][:, 1] > h, 0] *= 0.30               # crisp storybook peaked picket top
                pk["v"][pk["v"][:, 1] > h, 1] += 0.14
                parts.append(paint(turn(pk, math.atan2(d[0], d[1]) + math.pi / 2, (c[0], 0, c[1])), slot="trim"))
    parts += arbor(lod)
    if lod < 2:                                                  # stepping stones from the ramp to the gate
        for i, (x, z, r) in enumerate(((0.10, 8.7, 0.50), (-0.14, 9.75, 0.46), (0.12, 10.8, 0.52), (-0.08, 11.85, 0.47), (0.10, 12.9, 0.5), (0.0, 13.95, 0.55))):
            st = lathe([(r * 0.96, 0.0), (r, 0.035), (r * 0.82, 0.07), (0.0, 0.075)] if lod == 0 else [(r, 0.0), (r * 0.85, 0.07), (0.0, 0.075)], Q(8, 5), (x, 0.0, z), (1.0, 0.78))
            parts.append(paint(wobble(st, 0.012, 0.3, i), mixrole("stone", "snow_shade", 0.35)))
    return parts


def arbor(lod):
    """The gate of the big yard: two tall posts and a little shingled roof over the gate, snow on it, a lamp under it.
    With the wider fence it is how the bigger lot shows from across the green."""
    parts = []
    z, hx, h = 13.5, 1.8, ARBOR_H
    for sx in (-1, 1):
        parts.append(paint(box((sx * hx, h / 2, z), (0.145, h / 2, 0.145), 0.04, "y- y+"), slot="trim"))
        if clay.LOD == 0:                                    # welcoming knee braces under the gate arbor beam
            parts.append(paint(span((sx * (hx - 0.06), h - 0.55, z), (sx * (hx - 0.52), h - 0.06, z), 0.08, 0.09, 0.0, "z- z+"), slot="trim"))
            parts.append(paint(box((sx * hx, 0.22, z), (0.20, 0.22, 0.20), 0.04, "y-"), slot="trim"))
        nrm = A(sx * 0.75, hx + 0.5, 0)
        nrm /= np.linalg.norm(nrm)
        q = quadpart([(0, h + 0.88, z - 0.65), (0, h + 0.88, z + 0.65), (sx * (hx + 0.54), h + 0.08, z + 0.65), (sx * (hx + 0.54), h + 0.08, z - 0.65)], tuple(nrm))
        parts.append(paint(q, slot="legs", slot2="fluff", mix=0.12))
        if lod < 2:
            u = quadpart([(0, h + 0.74, z - 0.62), (sx * (hx + 0.50), h - 0.04, z - 0.62), (sx * (hx + 0.50), h - 0.04, z + 0.62), (0, h + 0.74, z + 0.62)], tuple(-nrm))
            u["ao"] *= 0.7
            parts.append(paint(u, slot="trim"))
            for zz in (z - 0.65, z + 0.65):
                parts.append(paint(span((0, h + 0.80, zz), (sx * (hx + 0.54), h + 0.01, zz), 0.075, 0.165, 0.0), slot="trim"))
            parts.append(mound((sx * (hx * 0.52), h + 0.56, z), (hx * 0.55, 0.28, 0.60), Q(7, 5), 2, 40 + sx, 0.032))
        else:
            parts.append(paint(quadpart([(0, h + 1.0, z - 0.5), (0, h + 1.0, z + 0.5), (sx * hx * 0.8, h + 0.55, z + 0.5), (sx * hx * 0.8, h + 0.55, z - 0.5)], tuple(nrm)), "snow_lit", fam="snow"))
    parts.append(paint(box((0, h - 0.05, z), (hx + 0.2, 0.09, 0.10), 0.03), slot="trim"))
    g = bbox((0, h - 0.42, z), (0.16, 0.20, 0.16), 0.03 if lod == 0 else 0.0, "y-")
    g["ao"][:] = 1.0
    parts.append(paint(g, lambda v: lerp(A(*P.ROLE_RGB["flame"]), A(*P.ROLE_RGB["ember"]), np.clip(np.abs(v[:, 1] - (h - 0.42)) / 0.2, 0, 1)[:, None] * 0.6), fam="glow"))
    return parts


def fort(lod):
    """Snow-fort walls: a thick lumpy wall of packed snow with blocks standing on it, round corner towers, and two
    gate towers with ice lamps. The blocks are real blocks, so the crenellations read from across the street."""
    parts = []
    shade_c = mixrole("snow_lit", "snow_shade", 0.55)
    fs = []
    for (a, b) in RUNS:
        fs.append(box_field(a, b, 0.92, 0.36))
    wall = handmade(U(0.10, *fs), 0.03, 0.8, 21)
    lo, hi = (-8.2, -0.05, 5.4), (8.2, 1.2, 14.4)
    w = floor_cut(mesh(cut(0.02, wall, plane((0, 1, 0), 0.0)), lo, hi, Q(200, 90, 60), vox=Q(0.09, 0.11, 0.16)))
    parts.append(shade(paint(w, "snow_lit", fam="snow"), 0.80, 1.0))
    for ri, (a, b) in enumerate(RUNS):                           # the blocks on top
        d = (A(*b) - A(*a)) / np.linalg.norm(A(*b) - A(*a))
        L = float(np.linalg.norm(A(*b) - A(*a)))
        n = int(L / Q(1.25, 2.5, 2.5))
        for i in range(n):
            if lod == 2 and i % 2:
                continue
            t = (i + 0.5) * L / n
            if t < 0.75 or t > L - 0.75:
                continue
            c = A(*a) + d * t
            hh = 0.20 + 0.03 * ((i + ri) % 3)
            bl = sbox((0, 0.90 + hh, 0), (Q(0.33, 0.66, 0.66), hh, 0.30), "y-")
            parts.append(paint(turn(bl, math.atan2(d[0], d[1]) + math.pi / 2, (c[0], 0, c[1])), mixrole("snow_lit", "ice", 0.25 * ((i + ri) % 2)), fam="snow"))
    for i, (x, z, r, h, gate) in enumerate(((-7.4, 13.5, 0.82, 1.75, 0), (7.4, 13.5, 0.82, 1.75, 0), (-1.8, 13.5, 0.58, 1.95, 1), (1.8, 13.5, 0.58, 1.95, 1), (-7.4, 6.1, 0.62, 1.4, 0), (7.4, 6.1, 0.62, 1.4, 0))):
        seg = Q(9, 7, 5)
        tw = lathe([(r * 1.10, 0.0), (r * 1.02, 0.25), (r * 0.94, h - 0.22), (r * 1.10, h - 0.12), (r * 1.10, h), (r * 0.80, h + 0.02), (0.0, h - 0.06)] if lod == 0 else
                   [(r * 1.10, 0.0), (r * 0.94, h - 0.22), (r * 1.10, h - 0.08), (r * 1.06, h), (0.0, h - 0.04)] if lod == 1 else
                   [(r * 1.08, 0.0), (r * 0.95, h - 0.2), (r * 1.10, h), (0.0, h)], seg, (x, 0, z))
        parts.append(shade(paint(wobble(tw, 0.02, 0.5, 30 + i), "snow_lit", fam="snow"), 0.80, 1.0))
        if lod == 0 or (lod == 1 and z > 10):
            for k in range(Q(5, 3)):                             # blocks round the tower top
                a = k / Q(5, 3) * 2 * math.pi + 0.3
                parts.append(paint(turn(sbox((0, h + 0.14, r * 0.92), (r * 0.30, 0.16, 0.14), "y-"), a, (x, 0, z)), "snow_lit", fam="snow"))
        if gate:
            parts.append(paint(bbox((x, h + 0.30, z), (0.17, 0.24, 0.17), 0.05 if lod == 0 else 0.0, "y-"), lambda v: lerp(A(*P.ROLE_RGB["flame"]), A(*P.ROLE_RGB["window_glow"]), np.clip((v[:, 1] - h - 0.2) / 0.3, 0, 1)[:, None]), fam="glow"))
            if lod < 2:
                parts.append(mound((x, h + 0.52, z), (0.24, 0.13, 0.24), Q(6, 5), 2, 40 + i, 0.012))
        elif z > 10:                                             # a small flag on each front corner tower
            parts.append(paint(cyl((x, h - 0.1, z), 0.035, 1.15, Q(5, 4, 3)), "timber", fam="wood"))
            sgn = 1 if x < 0 else -1
            fl = quadpart([(x, h + 1.0, z), (x + sgn * 0.62, h + 0.80, z + 0.02), (x + sgn * 0.62, h + 0.78, z + 0.02), (x, h + 0.58, z)])
            fl2 = quadpart([(x, h + 0.58, z - 0.004), (x + sgn * 0.62, h + 0.78, z + 0.016), (x + sgn * 0.62, h + 0.80, z + 0.016), (x, h + 1.0, z - 0.004)])
            parts += [paint(fl, slot="accent", fam="wool"), paint(fl2, slot="accent", fam="wool")]
    if lod < 2:                                                  # stepping stones of ice to the gate
        for i, (x, z, r) in enumerate(((0.10, 8.7, 0.50), (-0.14, 9.75, 0.46), (0.12, 10.8, 0.52), (-0.08, 11.85, 0.47), (0.10, 12.9, 0.5), (0.0, 13.95, 0.55))):
            st = lathe([(r * 0.96, 0.0), (r, 0.035), (r * 0.82, 0.07), (0.0, 0.075)] if lod == 0 else [(r, 0.0), (r * 0.85, 0.07), (0.0, 0.075)], Q(7, 5), (x, 0.0, z), (1.0, 0.78))
            parts.append(paint(wobble(st, 0.012, 0.3, i), "ice", fam="ice"))
    return parts


def box_field(a, b, h, half_t):
    """A wall from a to b on the ground: a rounded slab, thicker at the foot."""
    a3, b3 = A(a[0], 0, a[1]), A(b[0], 0, b[1])
    ab = b3 - a3
    L = ab @ ab

    def f(p):
        t = np.clip((p - a3) @ ab / L, 0, 1)
        q = p - a3 - t[:, None] * ab
        dx = np.hypot(q[:, 0], q[:, 2]) - half_t * (1.25 - 0.3 * np.clip(p[:, 1] / h, 0, 1))
        dy = p[:, 1] - h
        return np.minimum(np.maximum(dx, dy), 0) + np.hypot(np.maximum(dx, 0), np.maximum(dy, 0)) - 0.06
    return f


def far(variant):
    """Beyond the mid distance a fence is a line: one board a run (both faces), the corner and gate posts, the fort's towers."""
    parts = []
    for ri, (a, b) in enumerate(SMALL if variant == "rail" else RUNS):
        if variant == "fort":
            parts.append(paint(span((a[0], 0.55, a[1]), (b[0], 0.55, b[1]), 0.72, 1.1, 0.0, "y- z- z+"), "snow_lit", fam="snow"))
            d = (A(*b) - A(*a)) / np.linalg.norm(A(*b) - A(*a))
            L = float(np.linalg.norm(A(*b) - A(*a)))
            for t in np.arange(1.6, L - 0.8, 3.3):
                c = A(*a) + d * t
                parts.append(paint(turn(sbox((0, 1.28, 0), (0.5, 0.2, 0.3), "y-"), math.atan2(d[0], d[1]) + math.pi / 2, (c[0], 0, c[1])), "snow_lit", fam="snow"))
        else:
            for y, hh in ((0.80, 0.14), (0.42, 0.12)) if variant == "rail" else ((0.58, 0.72),):
                q = span((a[0], y, a[1]), (b[0], y, b[1]), 0.06, hh, 0.0, "z- z+ y- y+")
                parts.append(paint(q, "timber_light", fam="wood") if variant == "rail" else paint(q, slot="trim", slot2="fluff", mix=0.2))
    if variant == "picket":
        parts += arbor(2)
    cs = ((-5.9, 12.7, 0), (5.9, 12.7, 0), (-1.8, 12.7, 1), (1.8, 12.7, 1), (-5.9, 6.6, 0), (5.9, 6.6, 0)) if variant == "rail" else ((-7.4, 13.5, 0), (7.4, 13.5, 0), (-1.8, 13.5, 1), (1.8, 13.5, 1), (-7.4, 6.1, 0), (7.4, 6.1, 0))
    for i, (x, z, gate) in enumerate(cs):
        if gate and variant == "picket":
            continue
        if variant == "fort":
            r, h = (0.6, 1.95) if gate else (0.8, 1.7) if z > 10 else (0.62, 1.4)
            parts.append(paint(lathe([(r * 1.08, 0.0), (r * 1.02, h), (0.0, h)], 5, (x, 0, z)), "snow_lit", fam="snow"))
        else:
            h = 1.55 if gate and variant == "picket" else 1.1
            parts.append(paint(sbox((x, h / 2, z), (0.13, h / 2, 0.13), "y-"), "timber", fam="wood") if variant == "rail" else paint(sbox((x, h / 2, z), (0.13, h / 2, 0.13), "y-"), slot="trim"))
        if gate and variant != "rail":
            parts.append(paint(sbox((x, h + 0.3, z), (0.16, 0.2, 0.16), "y-"), "flame", fam="glow"))
    return parts


def build(lod, variant):
    parts = far(variant) if lod == 2 else {"rail": rail, "picket": picket, "fort": fort}[variant](lod)
    return finish(parts, ao_dist=0.7, lean_amount=0.02, seed=17, strength=0.55)


def sockets(variant):
    s = {k: SPOT[k] for k in SPOT if k.startswith("fence_") or k in ("yard_2", "yard_3", "yard_4", "yard_5", "yard_6", "yard_7", "mailbox", "landYard")}
    if variant == "picket":
        s.update(lamp_10=(0.0, ARBOR_H - 0.42, 13.5))
    if variant == "fort":
        s.update(lamp_10=(-1.8, 2.25, 13.5), lamp_11=(1.8, 2.25, 13.5))
    return s
