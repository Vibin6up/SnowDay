"""Snowy Owl plush animal onesie body: plump feathered snowy-owl fleece onesie with cozy cream
belly plumage, fluffy rounded wing puffs sweeping along both arms, and a broad scalloped fan tail.
Slots: main (snowy owl plumage), trim (cream belly & cuffs), fluff (fluffy feather tips & ruff)."""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
import numpy as np
from clay import *
import _rig as G
import _suit as S

ASSET = dict(id="suit_owl", cls="coat", version=1, title="Snowy Owl onesie", slot="torso", covers=S.COVERS)


def make_owl_wing(lod):
    """Plush rounded snowy-owl feathered wing puff sweeping along the back/underside of the LEFT arm."""
    e1, e2 = -G.Z, np.cross(G.ARM_D, -G.Z)
    specs = [
        (0.03, 0.038, 0.072, -0.028),
        (0.14, 0.042, 0.118, -0.064),
        (0.26, 0.038, 0.126, -0.070),
        (0.37, 0.028, 0.098, -0.052),
        (0.45, 0.016, 0.048, -0.024),
    ]
    if lod >= 1:
        specs = [specs[0], specs[2], specs[4]]
    rings = []
    for s, thick, chord, offset in specs:
        c = G.R["armL"] + G.ARM_D * s + e1 * (offset * 0.58) + e2 * offset
        rings.append((c, e1, e2, thick, chord, 2.2))
    wing, ri, _ = G.loft(rings, Q(8, 6, 4), cap0=True, cap1=True)
    if lod == 0:
        wobble(wing, 0.004, 0.050, 521)
        G.recalc_normals(wing)
    s_vals = np.array([x[0] for x in specs])[ri]
    wf = sstep(G.UP_ARM - 0.05, G.UP_ARM + 0.05, s_vals)
    weights(wing, armL=1.0 - wf, foreL=wf)
    paint(wing, slot="main", fam="wool")
    paint(wing, slot="fluff", fam="wool", where=s_vals > 0.30)
    return wing


def make_owl_tail_fan(lod):
    """Broad layered snowy-owl feathered fan tail at the lower back."""
    steps = [
        ((0.0, 0.785, -0.155), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.040, 0.088, 2.2),
        ((0.0, 0.752, -0.258), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.028, 0.128, 2.3),
        ((0.0, 0.730, -0.330), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.012, 0.092, 2.0),
    ]
    if lod == 2:
        steps = [steps[0], steps[2]]
    fan, _, _ = G.loft(steps, Q(8, 6, 4), cap0=True, cap1=True)
    paint(fan, slot="main", fam="wool")
    paint(fan, slot="fluff", fam="wool", where=fan["v"][:, 2] < -0.275)
    weights(fan, hips=0.90, spine=0.10)
    return fan


def build(lod):
    parts = S.make_onesie_base(lod, belly=True, plump=1.04, seed=520)
    parts.append(G.both(make_owl_wing(lod)))
    parts.append(make_owl_tail_fan(lod))
    return S.finish_onesie(parts, lod)


def sockets():
    return {"hood": (0.0, 1.33, -0.11)}
