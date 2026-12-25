"""Chunky sculpted royal crown perched jauntily on the crown of the head: thick rolled metallic circlet,
five bold arched crown points with pearl finials, beveled winter gems around the band, and a cozy inner cushion.
Fit `perch`: sits cleanly atop the fit skull crown (hair shows its `perch` variant underneath).
Slots: hat (royal gold/ice metallic body), hat2 (pearl finials & inner velvet cushion), accent (beveled gemstones)."""
import numpy as np
from clay import *
import kitspec as K

ASSET = dict(id="hat_crown", cls="hat", version=1, title="Royal crown", slot="head_top", fit="perch")
CROWN = A(*K.HEAD_ANCHORS["crown"])                                # (0.0, 0.395, -0.015)
BASE_Y = float(CROWN[1]) + 0.022                                   # 0.417: clears fit skull & perch hair flat spot
BASE_Z = float(CROWN[2]) + 0.004
POINTS = 5


def build(lod):
    # Thick sculpted 5-point royal crown shell (outer + top rim + inner wall as one watertight closed surface)
    seg = Q(30, 20, 10)                                            # multiples of 5 so crown peaks align crisply on vertices!
    r_bot = 0.124
    r_top = 0.148
    thick = 0.019

    # Profile around the crown cross-section (v from 0..1): inner base -> bottom lip -> outer base -> mid band -> peak outer -> peak top -> peak inner -> inner base
    # h_k = how much the 5-point wave raises this ring; r_off = radial offset from base radius; y_off = base height
    if lod == 0:
        prof = [
            (0.00, r_bot - thick, 0.002, 0.0),
            (0.00, r_bot - 0.004, -0.006, 0.0),
            (0.00, r_bot + 0.011, 0.004, 0.0),                     # rolled bottom circlet bead
            (0.00, r_bot + 0.006, 0.032, 0.0),
            (0.45, lerp(r_bot, r_top, 0.55), 0.054, 0.45),
            (1.00, r_top, 0.074, 1.00),                            # outer crest peak
            (1.00, r_top - thick, 0.072, 1.00),                    # inner crest
            (0.00, r_bot - thick, 0.002, 0.0),
        ]
    elif lod == 1:
        prof = [
            (0.00, r_bot - thick, 0.000, 0.0),
            (0.00, r_bot + 0.010, 0.004, 0.0),
            (0.00, r_bot + 0.008, 0.032, 0.0),
            (1.00, r_top, 0.072, 1.00),
            (1.00, r_top - thick, 0.072, 1.00),
            (0.00, r_bot - thick, 0.000, 0.0),
        ]
    else:
        prof = [
            (0.00, r_bot - thick, 0.004, 0.0),
            (0.00, r_bot, -0.004, 0.0),
            (0.00, r_bot + 0.012, 0.008, 0.0),
            (1.00, r_top, 0.072, 1.00),
            (1.00, r_top - thick * 0.5, 0.078, 1.00),
            (1.00, r_top - thick, 0.070, 1.00),
            (0.00, r_bot - thick, 0.004, 0.0),
        ]

    peak_amp = 0.076                                               # bold royal point height above the scalloped valley

    def fn(u, v):
        # a = 0 points straight forward (+Z) so one royal crown point sits dead center on the forehead!
        a = u * 2.0 * np.pi
        j = np.clip(np.round(v * (len(prof) - 1)).astype(int), 0, len(prof) - 1)
        rad = np.array([p[1] for p in prof])[j]
        y0 = np.array([p[2] for p in prof])[j]
        wk = np.array([p[3] for p in prof])[j]
        # Sharp-ish stylized storybook triangular/arched peaks (5 around)
        wave = (0.5 + 0.5 * np.cos(a * POINTS)) ** 1.45
        y = BASE_Y + y0 + wk * peak_amp * wave
        x = np.sin(a) * rad
        z = BASE_Z + np.cos(a) * rad
        return np.stack([x, y, z], 1)

    band = surf(seg, len(prof) - 1, fn, wrap_u=True)
    import _rig as G
    band = fix_winding(G.recalc_normals(fix_winding(band)))
    paint(band, slot="hat", fam="metal")
    # Cozy ambient occlusion in the inner bowl and underside of the circlet bead
    rad_v = np.hypot(band["v"][:, 0], band["v"][:, 2] - BASE_Z)
    inner_m = rad_v < (r_bot - thick * 0.45)
    band["ao"] = np.where(inner_m, 0.68, 1.0)
    shade(band, 0.84, 1.0, y0=BASE_Y - 0.01, y1=BASE_Y + 0.16)

    parts = [band]

    # Cozy velvet inner crown cushion closing the bowl (bottom safely clear of fit skull crown at y=0.395)
    if lod < 2:
        cush = ball((0.0, BASE_Y + 0.036, BASE_Z), (r_bot - 0.012, 0.026, r_bot - 0.012), Q(12, 8), Q(5, 3))
        paint(cush, slot="hat2", fam="wool")
        shade(cush, 0.72, 0.96, y0=BASE_Y + 0.01, y1=BASE_Y + 0.07)
        parts.append(cush)

    # Five plump pearl finials perched on the crown's 5 royal points (lod0 & lod1)
    if lod < 2:
        p_seg, p_ring = Q(7, 5), Q(4, 3)
        for k in range(POINTS):
            a = k * 2.0 * np.pi / POINTS
            pr = r_top - thick * 0.45
            px = float(np.sin(a) * pr)
            pz = BASE_Z + float(np.cos(a) * pr)
            py = BASE_Y + 0.078 + peak_amp + 0.014
            orb = ball((px, py, pz), 0.019 if k == 0 else 0.016, p_seg, p_ring)
            paint(orb, slot="hat2", fam="gloss")
            shade(orb, 0.80, 1.0)
            parts.append(orb)

    # Chunky beveled royal gems embedded around the circlet band (lod0: 5 gems; lod1: front gem)
    gem_ks = range(POINTS) if lod == 0 else ([0] if lod == 1 else [])
    for k in gem_ks:
        a = k * 2.0 * np.pi / POINTS
        gr = r_bot + 0.014
        gx = float(np.sin(a) * gr)
        gz = BASE_Z + float(np.cos(a) * gr)
        gy = BASE_Y + 0.025
        gem_r = (0.019, 0.022, 0.014) if k == 0 else (0.014, 0.016, 0.012)
        gem = xf(ball((0.0, 0.0, 0.0), gem_r, 6, 3), t=(gx, gy, gz), rot=(0.0, a, 0.0))
        paint(gem, slot="accent", fam="gloss")
        parts.append(gem)

    p = join(parts)
    # Slight royal tilt back (-0.08 rad around X) centered on crown pivot so front crest proudly faces camera
    p = xf(p, t=(0.0, -BASE_Y, -BASE_Z))
    p = xf(p, t=(0.0, BASE_Y, BASE_Z), rot=(-0.06, 0.0, 0.0))
    return p


def sockets():
    return {"top": (0.0, round(BASE_Y + 0.078 + peak_amp_val() + 0.034, 4), round(BASE_Z, 4))}


def peak_amp_val():
    return 0.076
