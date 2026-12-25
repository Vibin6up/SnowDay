"""Penguin tuxedo plush animal onesie body: plump cozy tuxedo penguin fleece with a crisp snowy
oval belly, sleek curved penguin flipper sleeves, and a perky pointed penguin nub tail.
Slots: main (tuxedo navy-black coat & flippers), trim (crisp white belly & cuffs), fluff (collar highlight)."""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
import numpy as np
from clay import *
import _rig as G
import _suit as S

ASSET = dict(id="suit_penguin", cls="coat", version=1, title="Penguin onesie", slot="torso", covers=S.COVERS)


def make_flipper(lod):
    """Sleek teardrop-shaped penguin flipper fin tucked neatly along the LEFT arm."""
    e1, e2 = -G.Z, np.cross(G.ARM_D, -G.Z)
    specs = [
        (0.05, 0.024, 0.054, -0.020),
        (0.16, 0.024, 0.088, -0.046),
        (0.29, 0.020, 0.092, -0.050),
        (0.41, 0.015, 0.068, -0.036),
        (0.49, 0.009, 0.028, -0.016),
    ]
    if lod >= 1:
        specs = [specs[0], specs[2], specs[4]]
    rings = []
    for s, thick, chord, offset in specs:
        c = G.R["armL"] + G.ARM_D * s + e1 * (offset * 0.45) + e2 * offset
        rings.append((c, e1, e2, thick, chord, 2.0))
    flip, ri, _ = G.loft(rings, Q(8, 6, 4), cap0=True, cap1=True)
    s_vals = np.array([x[0] for x in specs])[ri]
    wf = sstep(G.UP_ARM - 0.05, G.UP_ARM + 0.05, s_vals)
    weights(flip, armL=1.0 - wf, foreL=wf)
    paint(flip, slot="main", fam="wool")
    return flip


def make_penguin_nub_tail(lod):
    """Perky upturned triangular penguin tail nub at the back of the hips."""
    steps = [
        ((0.0, 0.775, -0.155), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.044, 0.064, 2.0),
        ((0.0, 0.768, -0.235), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.026, 0.044, 2.0),
        ((0.0, 0.785, -0.285), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.010, 0.018, 2.0),
    ]
    if lod == 2:
        steps = [steps[0], steps[2]]
    nub, _, _ = G.loft(steps, Q(8, 6, 4), cap0=True, cap1=True)
    paint(nub, slot="main", fam="wool")
    weights(nub, hips=0.92, spine=0.08)
    return nub


def build(lod):
    parts = S.make_onesie_base(lod, belly=True, plump=1.05, seed=530)
    parts.append(G.both(make_flipper(lod)))
    parts.append(make_penguin_nub_tail(lod))
    return S.finish_onesie(parts, lod)


def sockets():
    return {"hood": (0.0, 1.33, -0.11)}
