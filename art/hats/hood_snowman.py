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
        (0.000, 0.000),
        (0.145, 0.000),
        (0.148, 0.020),
        (0.098, 0.024),
        (0.095, 0.068),   # ribbon zone
        (0.104, 0.165),   # gently flared top-hat crown
        (0.100, 0.190),
        (0.000, 0.196),
    ]
    if lod == 2:
        prof = [prof[1], prof[3], prof[5], prof[7]]
    top = lathe(prof, seg=seg)
    paint(top, colour="coal", fam="wool")
    # Festive ribbon band around the base of the crown
    is_band = (top["v"][:, 1] >= 0.022) & (top["v"][:, 1] <= 0.072) & (np.hypot(top["v"][:, 0], top["v"][:, 2]) < 0.110)
    paint(top, slot="accent", fam="wool", where=is_band)
    shade(top, 0.82, 1.0, y0=0.0, y1=0.20)
    parts = [top]
    if lod < 2:
        # Cute bright holly berry & leaf perched on the ribbon band
        berry = ball((0.088, 0.048, 0.068), 0.020, Q(7, 5), Q(4, 3))
        paint(berry, slot="accent", fam="gloss")
        leaf = ball((0.066, 0.056, 0.084), (0.026, 0.012, 0.014), Q(6, 4), Q(4, 3))
        paint(leaf, colour="pine_light", fam="wool")
        parts += [berry, leaf]
    hat = join(parts)
    # Tilt jaunty to the side and perch cleanly on the snowy hood crown
    hat = xf(hat, t=(0.042, 0.432, 0.010), rot=(0.08, 0.0, -0.18))
    return hat


def build(lod):
    dome = H.make_hood_shell(lod, base_off=H.BASE_OFF + 0.004, slot="hat", trim_slot="fluff", fam="snow", seed=801)
    tophat = make_mini_tophat(lod)
    return H.finish_hood([dome, tophat], lod)


def sockets():
    return {"top": (0.075, 0.630, 0.025)}
