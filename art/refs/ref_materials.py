"""Reference-only form for the direction book: one clay ball per surface family, each on a small plinth.
Not a kit asset (it is built into a temporary folder by art/refs/make_refs.py and never shipped)."""
import numpy as np
from clay import *

ASSET = dict(id="ref_materials", cls="building", version=1, title="Material balls (reference only)")
BALLS = [("clay", "barn_red", None), ("snow", "snow_lit", None), ("wool", None, "hat"), ("wood", "timber", None), ("metal", "iron", None),
         ("metal", "brass", None), ("ice", "ice", None), ("glow", "window_glow", None), ("skin", None, "skin"), ("hair", None, "hair"), ("gloss", "pupil", None), ("shell", "barn_red", None)]


def build(lod):
    parts = []
    for i, (fam, colour, slot) in enumerate(BALLS):
        x = (i - (len(BALLS) - 1) / 2) * 0.46
        b = wobble(ball((x, 0.27, 0), 0.17, Q(20, 14, 8), Q(12, 8, 5)), 0.004, 0.12, i + 1)     # never a perfect sphere
        parts.append(paint(b, colour, slot=slot, fam=fam))
        foot = lathe([(0.0, 0.0), (0.15, 0.0), (0.16, 0.02), (0.14, 0.085), (0.0, 0.10)], Q(12, 8, 6), c=(x, 0, 0))
        parts.append(paint(foot, "snow_shade", fam="clay"))
    p = join(parts)
    bake_ao(p, ground=0.0, dist=0.25, rays=24, strength=0.7)
    return p
