"""Over-ear headphones: two round cups with soft cushions and a padded band over the crown.
They are made for the contract's fit skull, band path and ear-cup zones only, never for a hair style: every hair
style ships a `band` variant that leaves exactly this room free. Slots: hat (cups), hat2 (band pad), metal (band)."""
import numpy as np
from clay import *
import kitspec as K

ASSET = dict(id="ear_phones", cls="ear_item", version=2, title="Headphones", slot="ears", fit="band", variants=[None, "cap"])
C, R = A(*K.FIT_SKULL["centre"]), A(*K.FIT_SKULL["radii"])
EAR = A(*K.HEAD_ANCHORS["earL"])
ZB = K.FIT["band_plane_z"]


def skull_point(a, off):
    """A point over the crown in the band's plane: angle a from straight up toward the kid's left, `off` outside the skull."""
    d = A(np.sin(a), np.cos(a), 0.0)
    c = A(C[0], C[1], ZB)
    k = 1.0 / np.sqrt((d[0] / R[0]) ** 2 + (d[1] / R[1]) ** 2) * np.sqrt(max(1 - ((ZB - C[2]) / R[2]) ** 2, 0))
    return c + d * (k + off)


def build(lod, variant=None):
    """variant None: band over the hair. "cap": worn with a cap hat. The band is under the hat and cannot be seen, so it
    is not drawn; the cups sit a little lower, just under the hat's edge (contract 9: cup_cap_top)."""
    n = Q(13, 8, 5)
    amax = 1.92                                                     # the band runs from just above one cup to the other
    arc = [tuple(skull_point(a, 0.052)) for a in np.linspace(-amax, amax, n)]
    band = tube(arc, 0.013, Q(6, 4, 3))
    band["v"][:, 2] = ZB + (band["v"][:, 2] - ZB) * Q(1.9, 1.9, 1.7)               # a flat strap, wider than thick
    paint(band, slot="metal", fam="clay")
    top = np.abs(np.arctan2(band["v"][:, 0], band["v"][:, 1] - C[1])) < 0.62      # the pad on top
    paint(band, slot="hat2", fam="wool", where=top)
    cx = 0.252
    shell = lathe([(0.060, -0.012), (0.076, -0.006), (0.076, 0.008), (0.066, 0.022), (0.042, 0.031), (0.0, 0.033)] if lod < 2 else [(0.074, -0.030), (0.072, 0.016), (0.0, 0.033)], Q(12, 8, 5))
    cush = lathe([(0.046, -0.034), (0.068, -0.037), (0.080, -0.026), (0.077, -0.013), (0.060, -0.010)] if lod == 0 else [(0.050, -0.036), (0.080, -0.026), (0.060, -0.010)], Q(12, 8, 6)) if lod < 2 else None
    cup = join(paint(shell, slot="hat", fam="clay"), paint(cush, "iron", fam="wool")) if cush is not None else paint(shell, slot="hat", fam="clay")
    cup = xf(cup, rot=(0, 0, -np.pi / 2))                          # the lathe's axis (y) becomes +x: out of the ear
    if variant == "cap":
        k = 0.80                                                   # smaller cups, so that they still sit on the ears
        r = 0.0805 * k
        cz = EAR[2] + 0.004
        cy = K.hat_line_y(cz) - K.FIT["cup_cap_top"] - 0.003 - r * float(np.hypot(1.0, K.HAT_LINE_SLOPE))       # the whole round cup clears the sloping hat line
        cup = xf(xf(cup, s=k), t=(cx + 0.006, cy, cz), rot=(0, -0.10, 0))
        shade(cup, 0.9, 1.0)
        p = join(cup, flipx(cup))
        bake_ao(p, dist=0.06, rays=Q(24, 16, 12), strength=0.4)
        gap = K.hat_line_y(p["v"][:, 2]) - p["v"][:, 1]
        p["ao"] = p["ao"] * lerp(0.74, 1.0, sstep(0.006, 0.050, gap))          # the hat's edge shades the top of each cup
        return p
    cup = xf(cup, t=(cx, EAR[1] - 0.004, EAR[2] + 0.004), rot=(0, -0.10, 0))
    shade(cup, 0.9, 1.0)
    p = join(band, cup, flipx(cup))
    bake_ao(p, dist=0.06, rays=Q(24, 16, 12), strength=0.4)
    return p
