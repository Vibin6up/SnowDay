"""Penguin / Snowy Owl / Cardinal winged animal onesie body: sleek cozy fleece onesie with oval
tuxedo/feathered tummy patch, sculpted plush flipper/feather wings along both arms, and a cute
feathered tail fan on the back.
Slots: main (coat/wings), trim (tuxedo/feathered belly), fluff (wing edge highlight)."""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
import numpy as np
from clay import *
import _rig as G
import _suit as S

ASSET = dict(id="suit_bird", cls="coat", version=1, title="Winged bird onesie", slot="torso", covers=S.COVERS)


def make_wing(lod):
    """Sculpted plush feather/flipper wing fin sweeping along the underside/back of the LEFT arm."""
    e1, e2 = -G.Z, np.cross(G.ARM_D, -G.Z)
    # Wing flare sits slightly behind and below the arm centerline, tapering toward the wrist
    specs = [
        (0.04, 0.032, 0.055, -0.025),
        (0.14, 0.034, 0.095, -0.055),
        (0.25, 0.030, 0.105, -0.062),
        (0.36, 0.024, 0.088, -0.048),
        (0.45, 0.014, 0.042, -0.022),
    ]
    if lod == 1:
        specs = [specs[0], specs[2], specs[4]]
    elif lod == 2:
        specs = [specs[0], specs[2], specs[4]]
    rings = []
    for s, thick, chord, offset in specs:
        c = G.R["armL"] + G.ARM_D * s + e1 * (offset * 0.55) + e2 * offset
        rings.append((c, e1, e2, thick, chord, 2.2))
    wing, ri, _ = G.loft(rings, Q(8, 6, 4), cap0=True, cap1=True)
    s_vals = np.array([x[0] for x in specs])[ri]
    wf = sstep(G.UP_ARM - 0.05, G.UP_ARM + 0.05, s_vals)
    weights(wing, armL=1.0 - wf, foreL=wf)
    paint(wing, slot="main", fam="wool")
    paint(wing, slot="fluff", fam="wool", where=s_vals > 0.34)
    return wing


def make_tail_fan(lod):
    """Cute short feathered bird tail tuft at the lower back."""
    steps = [
        ((0.0, 0.775, -0.155), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.036, 0.072, 2.2),
        ((0.0, 0.750, -0.245), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.024, 0.092, 2.2),
        ((0.0, 0.735, -0.305), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.010, 0.062, 2.0),
    ]
    if lod == 2:
        steps = [steps[0], steps[2]]
    fan, _, _ = G.loft(steps, Q(8, 6, 4), cap0=True, cap1=True)
    paint(fan, slot="main", fam="wool")
    weights(fan, hips=0.90, spine=0.10)
    return fan


def build(lod):
    parts = S.make_onesie_base(lod, belly=True, seed=311)
    wing_l = make_wing(lod)
    parts.append(G.both(wing_l))
    parts.append(make_tail_fan(lod))
    return S.finish_onesie(parts, lod)


def sockets():
    return {"hood": (0.0, 1.33, -0.11)}
