"""Snowman plush snow-puff onesie body: plump cozy snow-puff onesie with 3 sculpted dark coal
buttons down the front, festive rolled collar trim, and soft cuffed sleeves.
Slots: main (snow-puff fleece), accent (cozy cuffs & collar), boot (charcoal coal buttons)."""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
import numpy as np
from clay import *
import _rig as G
import _suit as S

ASSET = dict(id="suit_snowman", cls="coat", version=1, title="Snowman onesie", slot="torso", covers=S.COVERS)


def build(lod):
    parts = S.make_onesie_base(lod, belly=False, plump=1.08, fam="snow", belly_slot="accent", seed=811)
    if lod < 2:
        # Three chunky sculpted coal buttons down the plump snowman belly
        for by, bz in ((0.865, 0.198), (0.995, 0.194), (1.125, 0.175)):
            btn = ball((0.0, by, bz), (0.028, 0.028, 0.018), Q(8, 6), Q(5, 4))
            paint(btn, colour="coal", fam="clay")
            G.trunk_weights(btn, hem_follows_thighs=0.30)
            parts.append(btn)
    return S.finish_onesie(parts, lod)


def sockets():
    return {"hood": (0.0, 1.33, -0.11)}
