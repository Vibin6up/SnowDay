"""Curly winter handlebar mustache resting neatly below the nose tip and above the upper lip.
Head space: philtrum surface at y ≈ -0.008 is z ≈ 0.216..0.221.
Slots: hair (mustache curls)."""
import math
from clay import *

ASSET = dict(id="dev_mustache", cls="device", version=1, title="Handlebar mustache", slot="lower_face")


def curl_pts(lod):
    if lod == 0:
        pts = [
            (0.000, -0.004, 0.225),
            (0.022, -0.002, 0.226),
            (0.044, -0.009, 0.218),
            (0.064, -0.015, 0.205),
            (0.080, -0.010, 0.193),
            (0.088,  0.004, 0.187),
            (0.080,  0.014, 0.187),
        ]
        rads = [0.015, 0.017, 0.015, 0.012, 0.010, 0.008, 0.005]
    elif lod == 1:
        pts = [
            (0.000, -0.004, 0.225),
            (0.032, -0.006, 0.222),
            (0.064, -0.014, 0.205),
            (0.085,  0.002, 0.188),
        ]
        rads = [0.015, 0.016, 0.012, 0.006]
    else:
        pts = [
            (0.000, -0.004, 0.225),
            (0.046, -0.011, 0.214),
            (0.084,  0.002, 0.189),
        ]
        rads = [0.015, 0.013, 0.006]
    return pts, rads


def build(lod):
    pts, rads = curl_pts(lod)
    seg = Q(7, 5, 3)
    left = tube(pts, rads, seg, closed=False)
    paint(left, slot="hair", fam="hair")
    right = flipx(left)
    p = join(left, right)
    shade(p, 0.84, 1.0, y0=-0.025, y1=0.018)
    return p


def sockets():
    return {}
