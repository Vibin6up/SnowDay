"""Cozy Yeti plush animal onesie body: extra-fluffy sky-blue yeti fleece onesie with a snowy
belly patch, shaggy layered yeti shoulder tufts, plush furry ruff, and a chunky fluffy yeti tail.
Slots: main (sky-blue yeti coat), trim (snowy belly & cuffs), fluff (shaggy shoulder tufts & tail)."""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
import numpy as np
from clay import *
import _rig as G
import _suit as S

ASSET = dict(id="suit_yeti", cls="coat", version=1, title="Cozy Yeti onesie", slot="torso", covers=S.COVERS)


def make_shoulder_tufts(lod):
    """Shaggy fluffy yeti shoulder fur tufts framing both shoulders with cozy monster silhouette."""
    if lod == 2:
        tuft = ball((0.175, 1.275, -0.005), (0.088, 0.068, 0.095), 5, 3)
        paint(tuft, slot="fluff", fam="wool")
        weights(tuft, chest=0.65, shoulderL=0.35)
        return [G.both(tuft)]

    parts = []
    # Layered shaggy fur puffs along the LEFT shoulder cap (mirrored to right via G.both)
    specs = [
        ((0.158, 1.288,  0.012), (0.084, 0.056, 0.086), (0.0, 0.0, -0.22)),
        ((0.198, 1.258, -0.012), (0.072, 0.052, 0.078), (0.0, 0.0, -0.45)),
        ((0.125, 1.298, -0.055), (0.074, 0.050, 0.070), (0.15, 0.0, -0.12)),
    ] if lod == 0 else [
        ((0.172, 1.275, 0.000), (0.092, 0.062, 0.092), (0.0, 0.0, -0.28)),
    ]
    for idx, (pos, rad, rot) in enumerate(specs):
        p = xf(ball((0.0, 0.0, 0.0), rad, Q(7, 5), Q(4, 3)), t=pos, rot=rot)
        if lod == 0:
            wobble(p, 0.007, 0.040, 551 + idx)
            G.recalc_normals(p)
        paint(p, slot="fluff", fam="wool")
        weights(p, chest=0.58, shoulderL=0.32, armL=0.10)
        parts.append(p)
    return [G.both(join(parts))]


def make_yeti_tail(lod):
    """Chunky shaggy snowy-blue yeti tail puff at the lower back."""
    tail = ball((0.0, 0.798, -0.222), (0.088, 0.080, 0.086), Q(9, 6, 4), Q(6, 4, 3))
    if lod == 0:
        wobble(tail, 0.009, 0.038, 558)
        G.recalc_normals(tail)
    paint(tail, slot="fluff", fam="wool")
    weights(tail, hips=0.90, spine=0.10)
    return tail


def build(lod):
    parts = S.make_onesie_base(lod, belly=True, plump=1.08, seed=550)
    parts += make_shoulder_tufts(lod)
    parts.append(make_yeti_tail(lod))
    return S.finish_onesie(parts, lod)


def sockets():
    return {"hood": (0.0, 1.33, -0.11)}
