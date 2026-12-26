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
    """Soft plush feathered LEFT owl ear tuft (rounded cozy volume, zero toothpick points!)."""
    steps = [
        ((0.194, 0.418, 0.038), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.048, 0.058, 2.0),
        ((0.218, 0.448, 0.024), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.045, 0.054, 2.0),
        ((0.252, 0.484, 0.008), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.034, 0.040, 2.0),
        ((0.270, 0.504, -0.002), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.019, 0.022, 2.0),
    ]
    if lod == 1:
        steps = [steps[0], steps[1], steps[3]]
    elif lod == 2:
        steps = [steps[0], steps[3]]
    tuft, _, _ = G.loft(steps, Q(10, 6, 4), cap0=False, cap1=True)
    paint(tuft, slot="hat", fam="wool")
    paint(tuft, slot="hat2", fam="wool", where=tuft["v"][:, 1] > 0.455)
    shade(tuft, 0.82, 1.0, y0=0.36, y1=0.52)
    return tuft


def make_beak(lod):
    """Bold sculpted 3D matte owl beak projecting proudly forward & hooked downward past the brim."""
    steps = [
        ((0.0, 0.296, 0.248), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.034, 0.040, 2.0),
        ((0.0, 0.280, 0.296), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.026, 0.030, 2.0),
        ((0.0, 0.248, 0.326), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.014, 0.016, 2.0),
        ((0.0, 0.232, 0.334), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.006, 0.007, 2.0),
    ]
    if lod == 1:
        steps = [steps[0], steps[2], steps[3]]
    elif lod == 2:
        steps = [steps[0], steps[3]]
    beak, _, _ = G.loft(steps, Q(10, 7, 4), cap0=False, cap1=True)
    beak["v"][:, 1] = np.maximum(beak["v"][:, 1], 0.218)
    paint(beak, colour="gold", fam="wool")
    shade(beak, 0.84, 1.0, y0=0.22, y1=0.33)
    return beak


def build(lod):
    dome = H.make_hood_shell(lod, seed=501)
    tuft_l = make_tuft(lod)
    tuft_r = flipx(tuft_l)
    beak = make_beak(lod)
    return H.finish_hood([dome, tuft_l, tuft_r, beak], lod)


def sockets():
    return H.crown_socket(0.03)
