"""Shared maker for hair (file names that start with _ are helpers, not assets).

A style is a clay field in head space, made of a thin base layer with a designed hairline and a FEW LARGE forms on
it (locks, curls, puffs, braids): the grooves between large forms are what reads as hair at every size.
`make()` then fits it for one of the contract's four variants and turns it into triangles:
    open    the full style
    band    pressed flat where a headphone band and its ear cups go (big volumes are MOVED behind the band by the
            style itself: puffs sit behind the band, never squashed under it)
    cap     pressed flat above the hat line: what shows under a hat is the hair below the line
    perch   a flat spot on the crown for a small hat
"""
import numpy as np
from clay import *
import kitspec as K

SK, F = K.FIT_SKULL, K.FIT
EARS = sym(ell((0.232, 0.080, -0.018), (0.050, 0.064, 0.050)))
FACE = ell((0.0, 0.035, 0.205), (0.182, 0.225, 0.215))            # the default face opening: a clean hairline high on the forehead
NAPE = plane((0, 1, -0.25), -0.012)


def sd(p):
    """Distance from points to the contract's fit skull (the same first-order formula the checker uses)."""
    q = p - A(*SK["centre"])
    r = A(*SK["radii"])
    k0 = np.linalg.norm(q / r, axis=1)
    k1 = np.maximum(np.linalg.norm(q / (r * r), axis=1), 1e-9)
    return k0 * (k0 - 1.0) / k1


def hat_gap(p):
    return p[:, 1] - (K.HAT_LINE_Y0 + K.HAT_LINE_SLOPE * p[:, 2])


def shell(th, face=FACE, ears=True, nape=True):
    """The base layer: hair of thickness th all over the skull, cut away for the face (and the ears, and the nape)."""
    f = cut(0.018, lambda p: sd(p) - th, face)                   # a rounded lip along the hairline: it keeps a clean edge at few triangles
    if ears:
        f = cut(0.012, f, EARS)
    return cut(0.020, f, NAPE) if nape else f


def part_line(f, x=0.0, z0=0.16, z1=-0.10, w=0.010):
    """A parting: a narrow groove over the top."""
    return cut(0.008, f, cap((x, 0.415, z0), (x, 0.435, z1), w))


def clump_groove(f, pts, r=0.012, k=0.008):
    """Carve a soft rounded clump separation groove along pts (zero extra triangles)."""
    return cut(k, f, path(pts, r))


def temple_wisp(x=0.168, y0=0.228, y1=0.072, z0=0.128, z1=0.098, r0=0.028, r1=0.013):
    """A soft tapered sideburn/temple lock framing the cheek in front of the ear."""
    xm = x + 0.014
    ym = 0.52 * y0 + 0.48 * y1
    zm = 0.55 * z0 + 0.45 * z1 + 0.008
    return path([(x, y0, z0), (xm, ym, zm), (x + 0.006, y1, z1)], [r0, 0.55 * r0 + 0.45 * r1, r1])


def zone(variant):
    """> 0 where this variant must be pressed flat; -> (zone function, thickness left) or None."""
    e = K.HEAD_ANCHORS["earL"]
    # the cups: nothing thick anywhere in front of, behind or outside a cup, so the cup always sits ON the hair
    cups = lambda p: np.minimum(F["ear_cup_radius"] + 0.010 - np.hypot(p[:, 1] - e[1], p[:, 2] - e[2]), np.abs(p[:, 0]) - 0.11)
    # and nothing stands in front of a cup's outer half, so headphones read from the front even under a bob
    front = lambda p: np.minimum(np.minimum(np.abs(p[:, 0]) - 0.205, 0.120 - np.abs(p[:, 1] - e[1])), p[:, 2] - (e[2] - 0.010))
    if variant == "cap":                                           # pressed above the hat line, AND room for ear cups below it:
        hat = lambda p: hat_gap(p) + 0.014                         # a hat and headphones are worn together (contract 9)
        return (lambda p: np.maximum(np.maximum(hat(p), cups(p)), front(p))), F["cap_hair_max"] - 0.009
    if variant == "band":
        slab = lambda p: np.minimum(F["band_half_width"] + 0.011 - np.abs(p[:, 2] - F["band_plane_z"]), p[:, 1] - (e[1] - 0.015))
        return (lambda p: np.maximum(np.maximum(slab(p), cups(p)), front(p))), F["band_hair_max"] - 0.008
    if variant == "perch":
        return (lambda p: np.minimum(0.090 - np.hypot(p[:, 0], p[:, 2] + 0.015), p[:, 1] - 0.30)), 0.024
    return None


def make(f, variant, lod, tris=(1380, 600, 108), seed=11, bumpy=0.0025, grain=0.12, ties=(), light=0.58, ao_strength=0.68, lo=(-0.36, -0.17, -0.36), hi=(0.36, 0.58, 0.30)):
    z = zone(variant)
    if z:
        f0, zf, th = f, z[0], z[1]
        f = lambda p: np.maximum(f0(p), np.minimum(sd(p) - th, zf(p)))
    f = handmade(f, bumpy, grain, seed)
    p = mesh(f, lo, hi, Q(*tris), vox=Q(0.0060, 0.0072, 0.0090))
    p = fix_winding(compact(drop_hidden(p, lambda v: sd(v) - 0.002, 0.004)))
    g = grad(sd, p["v"], 0.002)
    d = sd(p["v"])                                                 # nothing may sink into the head (contract: hair_min outside the skull)
    p["v"] = p["v"] + g * np.maximum(F["hair_min"] + 0.001 - d, 0.0)[:, None]
    if z:                                                          # and nothing in the pressed zone may stand proud
        d = sd(p["v"])
        lim = (F["cap_hair_max"] if variant == "cap" else F["band_hair_max"]) - 0.002
        over = np.maximum(d - lim, 0.0) * (zf(p["v"]) > 0.010)
        p["v"] = p["v"] - g * over[:, None]
    v = p["v"]
    paint(p, slot="hair", fam="hair")
    bake_ao(p, dist=0.075, rays=Q(32, 24, 16), strength=ao_strength)
    smooth_ao(p, 1)
    p["ao"] = np.maximum(p["ao"], 0.36)                            # rich warm-dark sculpted grooves, never muddy black
    # Pixar hair value hierarchy: crown sheen + upward-facing ridges + open AO crests shift toward hair_light
    crown = sstep(0.06, 0.41, v[:, 1])
    up = np.clip(p["n"][:, 1] * 0.68 + 0.48, 0, 1)
    ridge = sstep(0.56, 0.96, p["ao"])
    rim_front = sstep(-0.08, 0.22, v[:, 2]) * 0.16 * up            # subtle lively sheen on forehead/temple fringe tips
    lightness = np.clip((crown * up * (0.45 + 0.55 * ridge) + rim_front * ridge), 0, 1)
    paint(p, slot="hair", slot2="hair_light", mix=lightness * light, fam="hair")
    for c, r in ties:                                              # hair ties and beads: the scarf colour
        for s in (1, -1):
            near = np.linalg.norm(v - A(c[0] * s, c[1], c[2]), axis=1) < r
            paint(p, slot="accent", fam="wool", where=near)
    return fix_winding(p)


def sway(p, side=None, back=None):
    """Let part of a style swing: side(v) and back(v) give 0..1 per vertex, how much it follows the side sway bone
    (hairL where x > 0, hairR where x < 0) and the `tail` bone at the back. The rest stays on the head.
    A style that is never given sway carries no bone weights at all (the assembler puts it on the head bone)."""
    v = p["v"]
    s = np.clip(side(v), 0, 1) if side else np.zeros(len(v))
    b = np.clip(back(v), 0, 1) * (1 - s) if back else np.zeros(len(v))
    return weights(p, head=1 - s - b, hairL=s * (v[:, 0] > 0), hairR=s * (v[:, 0] <= 0), tail=b)


def asset(style, title, family):
    return dict(id="hair_" + style, cls="hair", version=1, title=title, slot="hair", variants=list(K.HAIR_VARIANTS), family=family)
