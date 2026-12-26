"""Over-ear headphones: plump oval cushioned ear cups with sleek stepped satin housings and metallic bezel rings,
linked by an ergonomic tapered headband with a plush padded crown arch.
Made for the contract's fit skull, band path and ear-cup zones only, never for a hair style: every hair
style ships a `band` variant that leaves exactly this room free. Slots: hat (cups), hat2 (band pad), metal (band & trim)."""
import numpy as np
from clay import *
import kitspec as K

ASSET = dict(id="ear_phones", cls="ear_item", version=3, title="Headphones", slot="ears", fit="band", variants=[None, "cap"])
C, R = A(*K.FIT_SKULL["centre"]), A(*K.FIT_SKULL["radii"])
EAR = A(*K.HEAD_ANCHORS["earL"])
ZB = K.FIT["band_plane_z"]


def skull_point(a, off):
    """A point over the crown in the band's plane: angle a from straight up toward the kid's left, `off` outside the skull."""
    d = A(np.sin(a), np.cos(a), 0.0)
    c = A(C[0], C[1], ZB)
    k = 1.0 / np.sqrt((d[0] / R[0]) ** 2 + (d[1] / R[1]) ** 2) * np.sqrt(max(1 - ((ZB - C[2]) / R[2]) ** 2, 0))
    return c + d * (k + off)


def make_cup(lod):
    """Ergonomic slightly-oval plush ear cup: deep soft donut cushion + satin stepped outer housing + metal bezel."""
    sq = (1.06, 0.94)                                              # lathe X->vertical (slightly taller), Z->front-back (sleeker)
    if lod == 0:
        # 6-pt shell + 5-pt cushion = exact baseline tri count (564 band, 408 cap!)
        shell_prof = [(0.056, -0.011), (0.075, -0.006), (0.076, 0.007), (0.066, 0.021), (0.040, 0.031), (0.0, 0.034)]
        cush_prof = [(0.044, -0.031), (0.065, -0.035), (0.077, -0.026), (0.074, -0.012), (0.056, -0.009)]
    elif lod == 1:
        shell_prof = [(0.056, -0.011), (0.075, -0.004), (0.072, 0.011), (0.056, 0.025), (0.0, 0.034)]
        cush_prof = [(0.048, -0.034), (0.077, -0.025), (0.058, -0.009)]
    else:
        shell_prof = [(0.072, -0.029), (0.071, 0.014), (0.0, 0.032)]
        cush_prof = None
    shell = lathe(shell_prof, Q(12, 8, 5), squash=sq)
    paint(shell, slot="hat", fam="shell")
    if lod < 2:
        # Contrasting brushed metal trim bezel around the cup's outer step (zero extra triangles!)
        ring = shell["v"][:, 1]
        bezel = (ring > 0.004) & (ring < 0.019)
        paint(shell, slot="metal", fam="metal", where=bezel)
        cush = lathe(cush_prof, Q(12, 8, 6), squash=sq)
        paint(cush, "iron", fam="wool")
        cup = join(shell, cush)
    else:
        cup = shell
    # lathe's Y axis becomes +X (outward from the ear)
    return xf(cup, rot=(0, 0, -np.pi / 2))


def make_rear_band(lod, cx, cy, cz):
    """Sleek solid brushed-metal behind-the-head neckband linking both `.cap` headphone cups cleanly below the hat line."""
    n = Q(17, 9, 5)
    amax = np.pi / 2.0
    ang = np.linspace(-amax, amax, n)
    s_abs = np.abs(np.sin(ang)) ** 0.88
    c_val = np.cos(ang)
    x = np.copysign(cx * s_abs, np.sin(ang))
    z_start = cz - 0.012
    z_back = -0.262
    z = z_start + (z_back - z_start) * (c_val ** 0.90)
    y_end = cy - 0.008
    y_mid = 0.006
    y = y_end + (y_mid - y_end) * (c_val ** 1.05)
    arc = [(float(xi), float(yi), float(zi)) for xi, yi, zi in zip(x, y, z)]
    t_abs = np.abs(ang) / amax
    rads = lerp(0.0115, 0.0088, sstep(0.32, 0.72, t_abs))
    band = tube(arc, rads, Q(6, 4, 3))
    band["v"][:, 2] = np.minimum(band["v"][:, 2], K.FIT["band_plane_z"] + 0.002)
    max_y = K.hat_line_y(band["v"][:, 2]) - K.FIT["cup_cap_top"] - 0.0025
    band["v"][:, 1] = np.minimum(band["v"][:, 1], max_y)
    # Clamp radially into rear-band skull tolerance (0.010 .. 0.130)
    q = band["v"] - C[None, :]
    k0 = np.linalg.norm(q / R[None, :], axis=1)
    k1 = np.maximum(np.linalg.norm(q / (R[None, :] ** 2), axis=1), 1e-9)
    sd = k0 * (k0 - 1.0) / k1
    g = (q / (R[None, :] ** 2)) / k1[:, None]
    over = np.maximum(sd - 0.130, 0.0)
    under = np.maximum(0.010 - sd, 0.0)
    band["v"] = band["v"] + g * (under - over)[:, None]
    # Clean solid single-slot brushed metal wrap-around band (zero gradient bleed!)
    paint(band, slot="metal", fam="metal")
    inner_r = np.hypot(band["v"][:, 0], band["v"][:, 2] - C[2])
    band["ao"] = lerp(0.78, 1.0, sstep(0.220, 0.268, inner_r))
    return band


def build(lod, variant=None):
    """variant None: band over the hair. "cap": worn with a cap hat. A sleek behind-the-head neckband connects the cups
    below the hat's edge (contract 9: cup_cap_top)."""
    cup = make_cup(lod)
    cx = 0.258
    if variant == "cap":
        k = 0.79                                                   # smaller snug oval cups clearing the sloping hat line
        r_y = 0.0765 * 1.06 * k
        cz = EAR[2] + 0.004
        cy = K.hat_line_y(cz) - K.FIT["cup_cap_top"] - 0.005 - r_y * float(np.hypot(1.0, K.HAT_LINE_SLOPE))
        cup = xf(xf(cup, s=k), t=(cx + 0.004, cy, cz), rot=(0, -0.09, 0))
        shade(cup, 0.88, 1.0)
        band = make_rear_band(lod, cx + 0.004, cy, cz)
        p = join(band, cup, flipx(cup))
        bake_ao(p, dist=0.06, rays=Q(24, 16, 12), strength=0.45)
        gap = K.hat_line_y(p["v"][:, 2]) - p["v"][:, 1]
        p["ao"] = p["ao"] * lerp(0.70, 1.0, sstep(0.006, 0.050, gap))          # the hat's edge shades the top of each cup
        return p

    # Ergonomic tapered headband: proud padded crown arc tapering smoothly into sleek metal slider arms
    n = Q(15, 8, 5)
    amax = 1.94
    ang = np.linspace(-amax, amax, n)
    t_abs = np.abs(ang) / amax
    offs = lerp(0.067, 0.060, t_abs ** 1.3)                        # proud arch clearing hair cleanly inside band_inner..band_outer (0.034..0.085)
    rads = lerp(0.0160, 0.0110, sstep(0.32, 0.68, t_abs))          # crisp plush crown pad, sturdy lower slider arms
    arc = [tuple(skull_point(a, o)) for a, o in zip(ang, offs)]
    band = tube(arc, rads, Q(6, 4, 3))
    # Widen the crown pad front-to-back into a plush strap while staying safely inside +/-0.038 slab
    ab = np.abs(np.arctan2(band["v"][:, 0], band["v"][:, 1] - C[1]))
    pad_w = lerp(Q(2.15, 2.05, 1.7), 1.30, sstep(0.55, 1.15, ab))
    band["v"][:, 2] = ZB + np.clip((band["v"][:, 2] - ZB) * pad_w, -0.037, 0.037)
    paint(band, slot="metal", fam="metal")
    inner_r = np.hypot(band["v"][:, 0], band["v"][:, 1] - C[1])
    band["ao"] = lerp(0.78, 1.0, sstep(0.246, 0.285, inner_r))

    cup = xf(cup, t=(cx, EAR[1] - 0.004, EAR[2] + 0.004), rot=(0, -0.09, 0))
    shade(cup, 0.88, 1.0)
    p = join(band, cup, flipx(cup))
    bake_ao(p, dist=0.06, rays=Q(24, 16, 12), strength=0.45)
    return p
