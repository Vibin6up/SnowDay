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
    """Plush LEFT floppy puppy ear tucked smoothly into the hood side seam (zero sharp top fin in side view!)."""
    steps = [
        ((0.232, 0.272, -0.020), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0), 0.024, 0.044, 2.0),
        ((0.264, 0.212, -0.016), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0), 0.036, 0.068, 2.0),
        ((0.278, 0.132, -0.012), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0), 0.034, 0.068, 2.0),
        ((0.266, 0.058, -0.008), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0), 0.025, 0.048, 2.0),
        ((0.244, 0.012, -0.004), (1.0, 0.0, 0.0), (0.0, 0.0, 1.0), 0.013, 0.022, 2.0),
    ]
    if lod == 1:
        steps = [steps[0], steps[2], steps[4]]
    elif lod == 2:
        steps = [steps[0], steps[4]]
    ear, _, _ = G.loft(steps, Q(10, 6, 4), cap0=True, cap1=True)
    paint(ear, slot="accent", fam="wool")
    shade(ear, 0.78, 1.0, y0=0.0, y1=0.29)
    return ear


def build(lod):
    # Slightly lofted dome for fit="band" so hair.band never pokes through
    dome = H.make_hood_shell(lod, base_off=0.082, crown_lift=0.022, seed=201)
    ear_l = make_floppy_ear(lod)
    ear_r = flipx(ear_l)
    return H.finish_hood([dome, ear_l, ear_r], lod)


def sockets():
    return H.crown_socket(0.05)
