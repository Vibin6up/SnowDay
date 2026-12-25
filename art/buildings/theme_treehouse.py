"""The winter pine treehouse: a cozy timber treehouse cabin nestled right inside a sculpted giant snow-pine, with
gnarled buttress roots flanking the front hollow door, lush scalloped evergreen bough skirts draped in snow pillows,
an elevated wooden balcony with crooked branch railings and a side rope ladder, and a warm glowing lantern hanging
from an outstretched pine bough that sways gently (`move1`).
Cabin planks are slot main, wood trim slot trim, pine boughs slot legs, door and bunting slot accent."""
import math
import numpy as np
import clay
from clay import *
from _house import *
from _theme import *

ASSET = dict(
    id="theme_treehouse",
    cls="building",
    version=1,
    title="Pine treehouse",
    theme=dict(
        palette=dict(main="#9A633C", trim="#F5E4C8", legs="#23614B", accent="#D45542", fluff="#FFF4E6"),
        recolour=["main", "trim", "legs", "accent"],
    ),
)

BALC_Y = 3.65                                # elevated wooden balcony floor height
CAB_TOP = 6.35                               # upper treehouse cabin wall top
TREE_TOP = 11.75                             # majestic giant snow-pine crown peak (keeps total size <= 12.6 <= 14.0)
LANTERN_PIVOT = (3.65, 5.65, 3.92)           # bough tip off the right balcony corner where the glowing lantern hangs


def _pine_skirt(cx, cz, r, y, h, lobes, phase, seg, lod, droop=0.22, squash_z=0.68):
    """A plump scalloped giant pine bough skirt, painted with slot legs + pine_frost highlights."""
    if lod == 0:
        prof = [(r * 0.45, y - 0.08), (r * 0.96, y + 0.08), (r * 0.90, y + 0.48), (r * 0.46, y + h * 0.68), (0.0, y + h)]
    elif lod == 1:
        prof = [(r * 0.50, y - 0.04), (r * 0.98, y + 0.12), (r * 0.72, y + h * 0.46), (0.0, y + h)]
    else:
        prof = [(r * 0.96, y + 0.08), (r * 0.58, y + h * 0.52), (0.0, y + h)]
    sk = lathe(prof, seg, (cx, 0.0, cz))
    dx, dz = sk["v"][:, 0] - cx, sk["v"][:, 2] - cz
    ang = np.arctan2(dx, dz)
    rr = np.hypot(dx, dz)
    outer = sstep(r * 0.30, r * 0.94, rr)
    lobe = np.cos(ang * lobes + phase)
    lobe_soft = 0.72 * lobe + 0.28 * np.cos(ang * (lobes * 2) + phase * 1.8)
    scale_k = 1.0 + (0.14 if lod < 2 else 0.10) * lobe_soft * outer
    sk["v"][:, 0] = cx + dx * scale_k
    sk["v"][:, 2] = cz + dz * scale_k * squash_z
    sk["v"][:, 1] -= droop * (0.5 + 0.5 * lobe) * outer * sstep(y + h * 0.70, y + 0.14, sk["v"][:, 1])
    k = 0.04 + 0.16 * outer * np.clip(0.5 + 0.5 * lobe_soft, 0.0, 1.0)
    return shade(paint(sk, slot="legs", slot2="fluff", mix=k, fam="clay"), 0.84, 1.0)


def _pine_snow_drape(cx, cz, r, y, h, lobes, phase, seg, lod, squash_z=0.68):
    """Plush snow pillow draped over the upper scalloped rim of a pine tier."""
    if lod == 0:
        prof = [(r * 0.92, y + 0.32), (r * 0.94, y + 0.55), (r * 0.72, y + h * 0.54), (0.18, y + h * 0.84)]
    else:
        prof = [(r * 0.94, y + 0.36), (r * 0.80, y + h * 0.56), (0.28, y + h * 0.78)]
    sn = lathe(prof, seg, (cx, 0.0, cz))
    dx, dz = sn["v"][:, 0] - cx, sn["v"][:, 2] - cz
    ang = np.arctan2(dx, dz)
    rr = np.hypot(dx, dz)
    outer = sstep(r * 0.28, r * 0.92, rr)
    lobe = np.cos(ang * lobes + phase)
    scale_k = 1.0 + 0.13 * lobe * outer
    sn["v"][:, 0] = cx + dx * scale_k
    sn["v"][:, 2] = cz + dz * scale_k * squash_z
    sn["v"][:, 1] -= 0.16 * (0.5 + 0.5 * lobe) * outer * sstep(y + h * 0.75, y + 0.30, sn["v"][:, 1])
    wobble(sn, 0.04, 0.9, int(y * 13))
    return shade(paint(sn, "snow_lit", fam="snow"), 0.90, 1.0)


def build(lod):
    parts = lot()

    # 1. Giant sculpted winter-pine trunk & cozy hollow lower hall (HX=5.0, HZ=2.5 flush with front door!)
    # Warm timber-bark lower tree-hollow hall so the door, wreath & lanterns sit cleanly on the front face
    hall = box((0.0, BALC_Y * 0.5, -0.05), (4.25, BALC_Y * 0.5, HZ), 0.35 if lod < 2 else 0.0, "y- y+")
    kh = 0.04 + 0.12 * noise(hall["v"] * A(1.4, 0.35, 1.4), 1.0, 11)
    parts.append(paint(hall, "bark", fam="wood"))

    # Grand central vertical tree trunk rising from the ground right through the treehouse up into the crown
    t_seg = Q(14, 10, 6)
    trunk = lathe([(3.45, 0.0), (2.75, 1.4), (2.35, BALC_Y), (2.15, CAB_TOP), (1.45, 8.8), (0.45, 10.6), (0.0, 11.2)], t_seg, (0.0, 0.0, -0.65), (1.05, 0.88))
    wobble(trunk, 0.07, 1.4, 17)
    parts.append(shade(paint(trunk, "bark", fam="wood"), 0.82, 1.0))

    # Gnarled sweeping buttress roots flaring out on left, right, and back (keeping front porch deck completely clear!)
    roots = [
        [(-2.8, 2.2, 0.5), (-4.1, 1.1, 1.2), (-5.25, 0.18, 1.85)],
        [(2.8, 2.2, 0.5), (4.1, 1.1, 1.2), (5.25, 0.18, 1.85)],
        [(-2.5, 2.0, -1.6), (-4.0, 0.9, -2.2), (-5.0, 0.18, -2.6)],
        [(2.5, 2.0, -1.6), (4.0, 0.9, -2.2), (5.0, 0.18, -2.6)],
    ]
    for ri, rpts in enumerate(roots if lod < 2 else roots[:2]):
        parts.append(paint(tube(rpts, [0.85, 0.58, 0.34], Q(7, 5, 4)), "bark", fam="wood"))

    # Cozy warm hollow-trunk ground windows flanking the front door
    for sx in (-1, 1):
        parts += round_window((sx * 2.65, 2.05, HZ - 0.02), 0.64, seg=Q(12, 8, 6), slot="trim", frame=0.14)

    # 2. Elevated wooden balcony platform & timber knee-braces (y = BALC_Y = 3.65, well above porch deck & door!)
    balc_hw, balc_z0, balc_z1 = 4.55, -1.65, 3.85
    parts.append(paint(box((0.0, BALC_Y - 0.14, (balc_z0 + balc_z1) * 0.5), (balc_hw, 0.16, (balc_z1 - balc_z0) * 0.5), 0.06), "timber", fam="wood"))

    # Sturdy timber knee-braces supporting the overhanging balcony (anchored to the lower trunk walls, clear of yard_0/yard_1!)
    for sx in (-1, 1):
        parts.append(paint(span((sx * 3.65, 2.15, HZ - 0.10), (sx * 3.85, BALC_Y - 0.18, balc_z1 - 0.20), 0.24, 0.24, 0.03), "timber_dark", fam="wood"))
        parts.append(paint(span((sx * 1.95, 2.85, HZ - 0.05), (sx * 2.15, BALC_Y - 0.18, balc_z1 - 0.20), 0.20, 0.20, 0.03), "timber_dark", fam="wood"))

    # Wooden balcony corner posts & rustic railing around the front and sides
    rail_y = BALC_Y + 0.88
    posts_x = (-balc_hw + 0.15, -2.10, 0.0, 2.10, balc_hw - 0.15) if lod < 2 else (-balc_hw + 0.15, balc_hw - 0.15)
    for px in posts_x:
        parts.append(paint(cyl((px, BALC_Y, balc_z1 - 0.14), 0.11, 0.96, Q(6, 5, 4)), "timber_dark", fam="wood"))
    parts.append(paint(span((-balc_hw + 0.12, rail_y, balc_z1 - 0.14), (balc_hw - 0.12, rail_y, balc_z1 - 0.14), 0.16, 0.14, 0.03), "timber_light", fam="wood"))
    if lod < 2:
        parts.append(paint(span((-balc_hw + 0.12, BALC_Y + 0.45, balc_z1 - 0.14), (balc_hw - 0.12, BALC_Y + 0.45, balc_z1 - 0.14), 0.11, 0.10, 0.02), "timber", fam="wood"))
        for sx in (-1, 1):
            parts.append(paint(span((sx * (balc_hw - 0.14), rail_y, balc_z1 - 0.14), (sx * (balc_hw - 0.14), rail_y, balc_z0 + 0.20), 0.14, 0.14, 0.03), "timber_light", fam="wood"))
            # Snow puffs perched on the front balcony corner posts
            parts.append(mound((sx * (balc_hw - 0.15), rail_y + 0.08, balc_z1 - 0.14), (0.22, 0.13, 0.22), 6, 2, 15 + sx, 0.015))

    # Playful rope-and-plank side ladder climbing up to the left balcony edge (at x = -4.25, z = 2.65, well clear of yard_0!)
    if lod < 2:
        lx = -4.25
        for dx in (-0.30, 0.30):
            parts.append(paint(span((lx + dx, 0.12, 3.05), (lx + dx, BALC_Y + 0.15, 3.62), 0.055, 0.055, 0.0), "cream", fam="wool"))
        n_rungs = Q(6, 4)
        for i in range(n_rungs):
            t = (i + 0.5) / n_rungs
            ry = 0.25 + (BALC_Y - 0.20) * t
            rz = 3.07 + 0.52 * t
            parts.append(paint(sbox((lx, ry, rz), (0.36, 0.055, 0.08)), "timber_light", fam="wood"))

    # 3. Cozy elevated timber treehouse cabin nestled around the trunk (y = BALC_Y .. CAB_TOP)
    cab_hw, cab_hz = 3.45, 2.35
    cab = box((0.0, (BALC_Y + CAB_TOP) * 0.5, 0.15), (cab_hw, (CAB_TOP - BALC_Y) * 0.5, cab_hz), 0.10 if lod < 2 else 0.0, "y- y+")
    kc = 0.04 + 0.12 * noise(cab["v"] * A(0.4, 2.2, 0.4), 1.0, 23)
    parts.append(paint(cab, slot="main", slot2="fluff", mix=kc, fam="wood"))
    for sx in (-1, 1):
        parts.append(paint(box((sx * cab_hw, (BALC_Y + CAB_TOP) * 0.5, 0.15 + cab_hz), (0.16, (CAB_TOP - BALC_Y) * 0.5, 0.16), 0.04, "y- y+"), slot="trim", fam="wood"))

    # Warm glowing treehouse cabin windows (center arched/square window + flanking cozy portholes)
    cab_wy = BALC_Y + 1.38
    cab_wz = 0.15 + cab_hz + 0.03
    if lod == 0:
        parts.append(paint(ring_frame(1.42, 1.18, 0.13, 0.16), slot="trim", fam="wood"))
        parts.append(xf(paint(ring_frame(1.42, 1.18, 0.13, 0.16), slot="trim", fam="wood"), (0.0, cab_wy, cab_wz)))
        parts.pop(-2)                                            # clean: keep only translated frame
        parts.append(xf(glow_pane(1.42, 1.18, 0.08), (0.0, cab_wy, cab_wz)))
        # Window crossbars
        parts.append(paint(sbox((0.0, cab_wy, cab_wz + 0.13), (0.05, 0.59, 0.03), "z-"), slot="trim", fam="wood"))
        parts.append(paint(sbox((0.0, cab_wy + 0.08, cab_wz + 0.13), (0.71, 0.05, 0.03), "z-"), slot="trim", fam="wood"))
    else:
        parts.append(paint(sbox((0.0, cab_wy, cab_wz + 0.04), (0.82, 0.70, 0.04), "z-"), slot="trim", fam="wood"))
        parts.append(xf(glow_pane(1.42, 1.18, 0.09), (0.0, cab_wy, cab_wz)))
    for sx in (-1, 1):
        parts += round_window((sx * 2.18, cab_wy, cab_wz), 0.44, seg=Q(10, 7, 5), slot="trim", frame=0.11)

    # Cozy small pitched cabin roof peeking out from under the upper pine boughs (slot accent / warm shingle)
    parts += gable_z(cab_hw + 0.45, CAB_TOP - 0.10, CAB_TOP + 1.45, 0.15 - cab_hz - 0.35, 0.15 + cab_hz + 0.55,
                     courses=Q(3, 2, 1), slot="accent", thick=0.18, lip=0.05)
    # Front cabin gable triangle
    cped = part([(-cab_hw, CAB_TOP - 0.08, 0.15 + cab_hz + 0.02), (cab_hw, CAB_TOP - 0.08, 0.15 + cab_hz + 0.02), (0.0, CAB_TOP + 1.32, 0.15 + cab_hz + 0.02)],
                [(0, 0, 1)] * 3, [(0, 1, 2)])
    parts.append(paint(fix_winding(cped), slot="main", slot2="fluff", mix=0.08, fam="wood"))
    if lod < 2:
        parts.append(mound((0.0, CAB_TOP + 1.40, 1.35), (1.25, 0.30, 1.65), Q(8, 6), Q(2, 1), 37, 0.03))

    # 4. Sculpted giant snow-pine bough tiers framing and crowning the treehouse!
    # Two lush side/back lower boughs embracing the treehouse, plus three grand sweeping upper crown tiers
    tiers = [
        # (cx, cz, r, y, h, lobes, phase)
        (0.0, -0.25, 5.25, 6.25, 2.95, 9, 0.2),
        (0.0, -0.25, 4.05, 8.05, 2.55, 8, 1.1),
        (0.0, -0.25, 2.50, 9.65, 2.15, 7, 2.0),
    ]
    for ti, (tx, tz, tr, ty, th, tl, tp) in enumerate(tiers):
        seg_t = Q(20, 12, 8) if ti == 0 else Q(16, 10, 7)
        parts.append(_pine_skirt(tx, tz, tr, ty, th, tl, tp, seg_t, lod, squash_z=0.66))
        if lod < 2:
            parts.append(_pine_snow_drape(tx, tz, tr, ty, th, tl, tp, seg_t, lod, squash_z=0.66))
    # Fluffy snow cap right on the giant pine treetop tip
    parts.append(mound((0.0, TREE_TOP - 0.20, -0.25), (0.65, 0.42, 0.65), Q(8, 6, 4), Q(3, 2, 1), 43, 0.02))

    # Flanking lower pine bough clusters hugging the sides of the lower trunk
    if lod < 2:
        for sx in (-1, 1):
            parts.append(_pine_skirt(sx * 3.70, -0.85, 2.10, 3.15, 2.05, 6, 0.6 * sx, Q(12, 8), lod, droop=0.14, squash_z=0.75))
            parts.append(_pine_snow_drape(sx * 3.70, -0.85, 2.05, 3.15, 2.05, 6, 0.6 * sx, Q(12, 8), lod, squash_z=0.75))

    # 5. Outstretched crooked pine bough crane arm + gently swaying glowing lantern (move1)!
    px, py, pz = LANTERN_PIVOT
    bough_pts = [(3.15, 5.15, 2.35), (3.42, 5.50, 3.20), (px, py, pz)]
    parts.append(paint(tube(bough_pts, [0.22, 0.16, 0.11], Q(7, 5, 4)), "bark", fam="wood"))
    lan = [
        paint(cyl((px, py - 0.56, pz), 0.032, 0.58, Q(5, 4, 3)), "iron", fam="metal"),
        paint(ball((px, py - 0.84, pz), (0.25, 0.30, 0.25), Q(9, 6, 4), Q(5, 4, 3)), "window_glow", fam="glow"),
        paint(lathe([(0.36, 0.0), (0.20, 0.18), (0.0, 0.24)], Q(8, 5, 4), (px, py - 0.58, pz)), "brass", fam="metal"),
        paint(sbox((px, py - 1.15, pz), (0.22, 0.05, 0.22)), "brass", fam="metal"),
    ]
    if lod < 2:
        lan.append(mound((px, py - 0.36, pz), (0.24, 0.11, 0.24), 6, 1, 51, 0.015))
    parts.append(mover(join(lan), 1))

    # 6. Ground snow drifts tucking the buttress roots into the snowy lot
    parts += drifts(4, 64)
    return finish(parts, ao_dist=1.2, lean_amount=0.02, seed=83, strength=0.52)


def motion():
    return {"move1": dict(kind="sway", pivot=list(LANTERN_PIVOT), axis=[0, 0, 1], deg=8, period=3.4, phase=0.0)}


def sockets():
    return theme_sockets(
        TREE_TOP,
        BALC_Y - 0.06,
        3.92,
        lamps=[(LANTERN_PIVOT[0], LANTERN_PIVOT[1] - 0.84, LANTERN_PIVOT[2]), (-4.40, BALC_Y + 0.96, 3.71)],
        windows=[(-2.65, 2.05, HZ), (2.65, 2.05, HZ), (0.0, BALC_Y + 1.38, 2.55)],
        chimney=None,
        land=(2.1, CAB_TOP + 1.15, 2.3),
        lights_half=4.45,
    )
