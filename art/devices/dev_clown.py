"""Glossy bright red clown / Rudolph nose sphere sitting neatly over the nose tip.
Head space: nose tip is at (0, 0.0332, 0.258).
Slots: fixed glossy crimson red (fam="gloss") so it always pops brightly in every outfit."""
from clay import *

ASSET = dict(id="dev_clown", cls="device", version=1, title="Red nose", slot="face_fun")


def build(lod):
    seg = Q(14, 10, 6)
    lat = Q(10, 7, 4)
    nose = ball((0.0, 0.033, 0.249), (0.033, 0.030, 0.031), seg, lat)
    paint(nose, colour="#E53935", fam="gloss")
    shade(nose, 0.88, 1.0, y0=0.002, y1=0.068)
    return nose


def sockets():
    return {}
