"""Penguin plush animal onesie hood: sleek tuxedo fleece hood with cute glossy sculpted orange bill
perched proudly above the brow ridge, snowy side cheek panels, and a playful crown tuft.
Fit `cap`: bill stays strictly above brow_clear_y (0.212) in front (contract 9).
Slots: hat (tuxedo navy hood), hat2 (snowy cheek crescents), accent (glossy orange bill)."""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
import numpy as np
from clay import *
import _rig as G
import _hood as H

ASSET = dict(id="hood_penguin", cls="hat", version=1, title="Penguin hood", slot="head_top", fit="cap", covers=["hair_top"])


def make_bill(lod):
    """Cute rounded Pixar penguin bill perched cleanly on the upper forehead visor (y >= 0.235)."""
    steps = [
        ((0.0, 0.278, 0.242), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.036, 0.072, 2.3),
        ((0.0, 0.272, 0.298), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.030, 0.062, 2.2),
        ((0.0, 0.262, 0.348), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.018, 0.036, 2.1),
        ((0.0, 0.256, 0.376), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.008, 0.015, 2.0),
    ]
    if lod == 1:
        steps = [steps[0], steps[2], steps[3]]
    elif lod == 2:
        steps = [steps[0], steps[3]]
    bill, _, _ = G.loft(steps, Q(10, 6, 4), cap0=True, cap1=True)
    paint(bill, slot="accent", fam="gloss")
    shade(bill, 0.85, 1.0, y0=0.24, y1=0.32)
    return bill


def build(lod):
    dome = H.make_hood_shell(lod, seed=301)
    # Paint snowy tuxedo forehead arch along the front face of the hood
    v = dome["v"]
    tux_face = (v[:, 2] > 0.12) & (v[:, 1] < 0.325) & (np.abs(v[:, 0]) < 0.18)
    paint(dome, slot="hat2", fam="wool", where=tux_face)

    bill = make_bill(lod)
    parts = [dome, bill]
    # Playful crown feather tuft
    if lod < 2:
        t1 = tube([(0.0, 0.445, 0.020), (0.010, 0.495, 0.042), (0.018, 0.525, 0.068)], [0.022, 0.016, 0.009], Q(6, 4))
        t2 = tube([(0.0, 0.445, 0.002), (-0.012, 0.490, 0.012), (-0.020, 0.515, 0.028)], [0.019, 0.014, 0.008], Q(6, 4))
        paint(t1, slot="hat", fam="wool")
        paint(t2, slot="hat", fam="wool")
        parts += [t1, t2]
    return H.finish_hood(parts, lod)


def sockets():
    return H.crown_socket(0.06)
