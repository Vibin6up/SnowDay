"""Snowman plush snow-puff onesie hood: soft snowy fleece dome crowned with a jaunty miniature
charcoal snowman top hat, festive crimson ribbon band, and holly berry accent.
Fit `cap`: obeys all head-space clearance rules (contract 9).
Slots: hat (snow-puff hood), boot (charcoal mini top hat), accent (ribbon band & holly berry)."""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
import numpy as np
from clay import *
import _hood as H

ASSET = dict(id="hood_snowman", cls="hat", version=1, title="Snowman hood", slot="head_top", fit="cap", covers=["hair_top"])


def make_mini_tophat(lod):
    """Jaunty sculpted miniature charcoal top hat tilted playfully on the crown."""
    seg = Q(14, 10, 6)
    prof = [
        (0.000, 0.025),
        (0.145, 0.010),
        (0.148, 0.024),
        (0.098, 0.028),
        (0.095, 0.070),   # ribbon zone
        (0.104, 0.165),   # gently flared top-hat crown
        (0.100, 0.190),
        (0.000, 0.196),
    ]
    if lod == 2:
        prof = [prof[1], prof[3], prof[5], prof[7]]
    top = lathe(prof, seg=seg)
    # Pure solid charcoal top hat cylinder (zero shared vertices with the red ribbon band -> zero gradient bleed!)
    paint(top, colour="coal", fam="wool")
    shade(top, 0.82, 1.0, y0=0.0, y1=0.20)
    parts = [top]
    # Separate solid-color ribbon band ring wrapping cleanly around the crown base
    band_prof = [
        (0.095, 0.028),
        (0.103, 0.031),
        (0.102, 0.065),
        (0.094, 0.068),
    ]
    if lod == 2:
        band_prof = [(0.103, 0.030), (0.102, 0.066)]
    band = lathe(band_prof, seg=seg)
    paint(band, slot="accent", fam="wool")
    shade(band, 0.88, 1.0, y0=0.028, y1=0.068)
    parts.append(band)
    if lod < 2:
        # Crisp 3D holly berry pair & twin leaves seated cleanly on the outer face of the ribbon band
        b1 = ball((0.089, 0.048, 0.073), 0.018, Q(7, 5), Q(4, 3))
        b2 = ball((0.071, 0.040, 0.083), 0.015, Q(6, 4), Q(4, 3))
        paint(b1, colour="barn_red", fam="gloss")
        paint(b2, colour="barn_red", fam="gloss")
        l1 = ball((0.056, 0.058, 0.087), (0.028, 0.013, 0.014), Q(6, 4), Q(4, 3))
        l2 = ball((0.099, 0.062, 0.063), (0.024, 0.012, 0.013), Q(6, 4), Q(4, 3))
        paint(l1, colour="pine_light", fam="wool")
        paint(l2, colour="pine_light", fam="wool")
        parts += [b1, b2, l1, l2]
    hat = join(parts)
    # Seat mini top hat deeply and flush into the snowy hood crown (bottom rim clears cap_outer_min!)
    hat = xf(hat, t=(0.036, 0.426, 0.008), rot=(0.06, 0.0, -0.15))
    return hat


def build(lod):
    dome = H.make_hood_shell(lod, base_off=H.BASE_OFF + 0.004, slot="hat", trim_slot="fluff", fam="snow", seed=801)
    tophat = make_mini_tophat(lod)
    return H.finish_hood([dome, tophat], lod)


def sockets():
    return {"top": (0.075, 0.630, 0.025)}
