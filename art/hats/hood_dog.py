"""Cozy Puppy plush animal onesie hood: rounded fleece hood dome with adorable floppy drooping
puppy ears framing the sides of the head, plus soft inner ear contrast.
Fit `band`: floppy ears warmly cover the ear zone (contract 9, same fit class as hat_trapper).
Slots: hat (fleece hood), accent (floppy outer ears), hat2 (cozy hood rim & inner ear pad)."""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
import numpy as np
from clay import *
import _rig as G
import _hood as H

ASSET = dict(id="hood_dog", cls="hat", version=1, title="Cozy Puppy hood", slot="head_top", fit="band", covers=["hair_top"])


def make_floppy_ear(lod):
    """Sculpted LEFT floppy puppy ear drooping warmly over the side (outside 55-deg front cone!)."""
    # Positioned around z = -0.02..-0.01, x = 0.23..0.30 (z/hypot(x,z) <= 0.10 << cos(55)=0.573)
    steps = [
        ((0.200, 0.345, -0.015), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0), 0.030, 0.056, 2.2),
        ((0.268, 0.275, -0.012), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0), 0.032, 0.072, 2.3),
        ((0.292, 0.175, -0.008), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0), 0.034, 0.082, 2.4),
        ((0.286, 0.078, -0.005), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0), 0.030, 0.074, 2.4),
        ((0.268, 0.010, -0.002), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0), 0.020, 0.044, 2.2),
    ]
    if lod == 1:
        steps = [steps[0], steps[2], steps[4]]
    elif lod == 2:
        steps = [steps[0], steps[4]]
    ear, _, _ = G.loft(steps, Q(10, 6, 4), cap0=True, cap1=True)
    if lod == 0:
        wobble(ear, 0.003, 0.06, 202)
        G.recalc_normals(ear)
    paint(ear, slot="accent", fam="wool")
    # Warm lighter inner ear plush facing the cheek
    paint(ear, slot="hat2", fam="wool", where=ear["v"][:, 0] < 0.268)
    shade(ear, 0.78, 1.0, y0=0.0, y1=0.35)
    return ear


def build(lod):
    # Slightly lofted dome for fit="band" so hair.band never pokes through
    dome = H.make_hood_shell(lod, base_off=0.082, crown_lift=0.022, seed=201)
    ear_l = make_floppy_ear(lod)
    ear_r = flipx(ear_l)
    return H.finish_hood([dome, ear_l, ear_r], lod)


def sockets():
    return H.crown_socket(0.05)
