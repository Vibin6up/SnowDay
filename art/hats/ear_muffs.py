"""Plush fluffy winter earmuffs on a cozy braided knit headband (unmistakably soft & wintery,
visually distinct from sleek tech `ear_phones`!):
oversized pillowy cloud-puff fleece ear cushions with soft knitted outer backing caps and cozy
knitted buttons, joined by a chunky cable-knit wool winter headband arcing snugly over the crown.
Built strictly against the contract's fit skull, band slab, and ear-cup zones, with both default
(over-hair band) and `.cap` (tucked below cap hat line for `beanie_muffs`) variants.
Slots: fluff (plush fluffy fleece ear puffs), hat (knitted outer muff caps), hat2 (braided knit headband)."""
import numpy as np
from clay import *
import kitspec as K

ASSET = dict(id="ear_muffs", cls="ear_item", version=1, title="Plush winter earmuffs", slot="ears", fit="band", variants=[None, "cap"])
C, R = A(*K.FIT_SKULL["centre"]), A(*K.FIT_SKULL["radii"])
EAR = A(*K.HEAD_ANCHORS["earL"])
ZB = K.FIT["band_plane_z"]


def skull_point(a, off):
    """Point over the crown in the band's plane: angle a from straight up toward kid's left, `off` outside fit skull."""
    d = A(np.sin(a), np.cos(a), 0.0)
    c = A(C[0], C[1], ZB)
    k = 1.0 / np.sqrt((d[0] / R[0]) ** 2 + (d[1] / R[1]) ** 2) * np.sqrt(max(1.0 - ((ZB - C[2]) / R[2]) ** 2, 0.0))
    return c + d * (k + off)


def make_fluff_muff(lod):
    """Oversized pillowy cloud-puff fleece earmuff cushion + cozy knitted outer cap (all wool, zero metal!)."""
    # Lathe axis Y -> becomes +X (outward from ear) after rot=(0, 0, -pi/2)
    # Kept strictly inside ear_cup_radius=0.105 around EAR=(0.222, 0.085, -0.020)!
    if lod == 0:
        # Plump bulbous cloud-like fleece puff (radius up to 0.084, thick cozy depth)
        puff_prof = [
            (0.036, -0.034), (0.068, -0.036), (0.084, -0.018),
            (0.085,  0.008), (0.074,  0.028), (0.050,  0.038), (0.0, 0.042),
        ]
        # Cozy knitted center dome cap perched on the outside of the fluffy puff
        cap_prof = [(0.052, 0.030), (0.042, 0.044), (0.018, 0.052), (0.0, 0.054)]
    elif lod == 1:
        puff_prof = [
            (0.042, -0.034), (0.082, -0.016), (0.083, 0.010),
            (0.068,  0.030), (0.0, 0.042),
        ]
        cap_prof = [(0.048, 0.032), (0.034, 0.048), (0.0, 0.052)]
    else:
        puff_prof = [(0.068, -0.028), (0.080, 0.004), (0.054, 0.034), (0.0, 0.044)]
        cap_prof = None

    puff = lathe(puff_prof, Q(14, 9, 5))
    if lod == 0:
        # Organic fluffy cloud-puff lobes & cozy hand-pressed wool dimples!
        az = np.arctan2(puff["v"][:, 0], puff["v"][:, 2])
        fluff_wave = 1.0 + 0.040 * np.cos(az * 6.0)
        puff["v"][:, 0] *= fluff_wave
        puff["v"][:, 2] *= fluff_wave
        wobble(puff, 0.0032, 0.042, 913)
    paint(puff, slot="fluff", fam="wool")

    if cap_prof is not None:
        cap = lathe(cap_prof, Q(12, 7))
        paint(cap, slot="hat", fam="wool")
        muff = join(puff, cap)
    else:
        muff = puff

    # Rotate lathe +Y outward along +X
    return xf(muff, rot=(0.0, 0.0, -np.pi / 2.0))


def clamp_to_ear_zone(p, ear_center, max_r=0.102):
    """Ensure every vertex of the left ear puff sits strictly inside ear_cup_radius=0.105."""
    d = p["v"] - ear_center[None, :]
    r = np.linalg.norm(d, axis=1, keepdims=True)
    scale = np.minimum(1.0, max_r / np.maximum(r, 1e-6))
    p["v"] = ear_center[None, :] + d * scale
    return p


def make_rear_band(lod, cx, cy, cz):
    """Cozy solid-colour cable-knit behind-the-head wrap-around band linking both `.cap` muffs cleanly below the hat line."""
    n = Q(17, 9, 5)
    amax = np.pi / 2.0
    ang = np.linspace(-amax, amax, n)
    s_abs = np.abs(np.sin(ang)) ** 0.88
    c_val = np.cos(ang)
    x = np.copysign(cx * s_abs, np.sin(ang))
    z_start = cz - 0.006
    z_back = -0.238
    z = z_start + (z_back - z_start) * (c_val ** 0.96)
    y_end = cy - 0.006
    y_mid = 0.008
    y = y_end + (y_mid - y_end) * (c_val ** 1.05)
    arc = [(float(xi), float(yi), float(zi)) for xi, yi, zi in zip(x, y, z)]
    t_abs = np.abs(ang) / amax
    rads = lerp(0.0145, 0.0115, sstep(0.35, 0.88, t_abs))
    if lod == 0:
        rads = rads * (1.0 + 0.10 * np.cos(ang * 12.0))
    band = tube(arc, rads, Q(6, 4, 3))
    # Hard clamp top strictly below hat line - cup_cap_top - 0.0025 and z behind band plane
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
    # Clean solid single-slot knit band (zero vertex-color gradient bleed!)
    paint(band, slot="hat2", fam="wool")
    inner_r = np.hypot(band["v"][:, 0], band["v"][:, 2] - C[2])
    band["ao"] = lerp(0.78, 1.0, sstep(0.220, 0.268, inner_r))
    return band


def build(lod, variant=None):
    muff = make_fluff_muff(lod)
    cx = 0.256
    if variant == "cap":
        # Plush ear puffs seated cleanly over the ear, tucked snugly below the sloping cap hat line (for beanie_muffs!)
        # Connected by a cozy behind-the-head knit wrap-around band curving smoothly around the nape.
        k = 0.79
        cz = EAR[2] + 0.002
        # Guarantee every vertex <= hat_line_y(z) - cup_cap_top(0.008) while covering the ear cleanly
        cy = K.hat_line_y(cz) - K.FIT["cup_cap_top"] - 0.003 - 0.088 * k * float(np.hypot(1.0, K.HAT_LINE_SLOPE))
        muff = xf(xf(muff, s=k), t=(cx + 0.002, cy, cz), rot=(0.0, -0.06, 0.0))
        clamp_to_ear_zone(muff, EAR, max_r=0.101)
        # Hard safety clamp under the cap hat line
        max_y = K.hat_line_y(muff["v"][:, 2]) - K.FIT["cup_cap_top"] - 0.002
        muff["v"][:, 1] = np.minimum(muff["v"][:, 1], max_y)
        shade(muff, 0.86, 1.0)
        band = make_rear_band(lod, cx + 0.002, cy, cz)
        p = join(band, muff, flipx(muff))
        bake_ao(p, dist=0.06, rays=Q(24, 16, 10), strength=0.45)
        gap = K.hat_line_y(p["v"][:, 2]) - p["v"][:, 1]
        p["ao"] = p["ao"] * lerp(0.70, 1.0, sstep(0.006, 0.048, gap))
        return p

    # Cozy chunky knitted winter headband arcing proudly over the crown (pure solid knit wool, zero clipping!)
    n = Q(16, 9, 5)
    amax = 1.90
    ang = np.linspace(-amax, amax, n)
    t_abs = np.abs(ang) / amax
    # High proud arch strictly inside band_inner..band_outer (0.034..0.085) so full band shows over all 6 hairstyles
    offs = lerp(0.068, 0.060, t_abs ** 1.3)
    # Chunky cozy knit thickness with gentle cable-knit ripples at LOD0
    rads = lerp(0.0170, 0.0135, sstep(0.35, 0.80, t_abs))
    if lod == 0:
        rads = rads * (1.0 + 0.10 * np.cos(ang * 10.0))
    arc = [tuple(skull_point(a, o)) for a, o in zip(ang, offs)]
    band = tube(arc, rads, Q(6, 4, 3))
    # Widen softly front-to-back into a flat knit winter strap strictly inside +/-0.036 slab (< 0.040!)
    band["v"][:, 2] = ZB + np.clip((band["v"][:, 2] - ZB) * Q(1.90, 1.78, 1.50), -0.036, 0.036)
    paint(band, slot="hat2", fam="wool")
    inner_r = np.hypot(band["v"][:, 0], band["v"][:, 1] - C[1])
    band["ao"] = lerp(0.78, 1.0, sstep(0.246, 0.285, inner_r))

    muff = xf(muff, t=(cx, EAR[1] - 0.002, EAR[2] + 0.002), rot=(0.0, -0.06, 0.0))
    clamp_to_ear_zone(muff, EAR, max_r=0.102)
    shade(muff, 0.86, 1.0)
    p = join(band, muff, flipx(muff))
    bake_ao(p, dist=0.06, rays=Q(24, 16, 10), strength=0.45)
    return p
