"""Snowy Owl plush animal onesie hood: soft cream fleece hood with sculpted feathered ear tufts,
sweet scalloped facial-disc brow rim, and a small hooked golden owl beak above the brow ridge.
Fit `cap`: beak & brow ruff stay strictly above brow_clear_y (0.212) (contract 9).
Slots: hat (owl plumage fleece), hat2 (creamy brow ruff & tuft tips), accent (golden owl beak)."""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
import numpy as np
from clay import *
import _rig as G
import _hood as H

ASSET = dict(id="hood_owl", cls="hat", version=1, title="Snowy Owl hood", slot="head_top", fit="cap", covers=["hair_top"])


def make_tuft(lod):
    """Feathered LEFT owl ear tuft sweeping gently outward and back."""
    steps = [
        ((0.186, 0.412, 0.046), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.032, 0.044, 2.3),
        ((0.224, 0.456, 0.030), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.025, 0.040, 2.2),
        ((0.262, 0.498, 0.010), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.015, 0.022, 2.1),
        ((0.285, 0.524, -0.004), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.006, 0.009, 2.0),
    ]
    if lod == 1:
        steps = [steps[0], steps[1], steps[3]]
    elif lod == 2:
        steps = [steps[0], steps[3]]
    tuft, _, _ = G.loft(steps, Q(8, 6, 4), cap0=False, cap1=True)
    paint(tuft, slot="hat", fam="wool")
    paint(tuft, slot="hat2", fam="wool", where=tuft["v"][:, 1] > 0.45)
    shade(tuft, 0.84, 1.0, y0=0.36, y1=0.52)
    return tuft


def make_beak(lod):
    """Cute tiny hooked golden owl beak perched cleanly at y >= 0.240 (well clear of brows!)."""
    steps = [
        ((0.0, 0.285, 0.246), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.026, 0.034, 2.2),
        ((0.0, 0.274, 0.286), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.018, 0.022, 2.1),
        ((0.0, 0.254, 0.304), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.007, 0.008, 2.0),
    ]
    if lod == 2:
        steps = [steps[0], steps[2]]
    beak, _, _ = G.loft(steps, Q(8, 6, 4), cap0=True, cap1=True)
    paint(beak, slot="accent", fam="gloss")
    return beak


def build(lod):
    dome = H.make_hood_shell(lod, seed=501)
    tuft_l = make_tuft(lod)
    tuft_r = flipx(tuft_l)
    beak = make_beak(lod)
    parts = [dome, tuft_l, tuft_r, beak]
    if lod < 2:
        # Soft heart-shaped scalloped feather brow ridge above y = 0.245
        for sx in (1.0, -1.0):
            arc = tube([
                (0.0, 0.292, 0.258),
                (sx * 0.075, 0.312, 0.245),
                (sx * 0.145, 0.295, 0.200),
            ], [0.016, 0.020, 0.015], Q(5, 4))
            paint(arc, slot="hat2", fam="wool")
            parts.append(arc)
    return H.finish_hood(parts, lod)


def sockets():
    return H.crown_socket(0.03)
