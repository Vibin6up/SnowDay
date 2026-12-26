"""Curly winter handlebar mustache resting softly below the tucked button nose and above the upper lip.
Round 2 AAA+++ polish: soft matte wool finish (no shiny clay worm!) with graceful sculpted lip-curve taper.
Slots: hair (soft matte mustache curls)."""
from clay import *

ASSET = dict(id="dev_mustache", cls="device", version=2, title="Handlebar mustache", slot="lower_face")


def curl_pts(lod):
    if lod == 0:
        pts = [
            (0.000, -0.005, 0.217),
            (0.020, -0.002, 0.217),
            (0.042, -0.008, 0.210),
            (0.062, -0.014, 0.198),
            (0.078, -0.009, 0.188),
            (0.086,  0.005, 0.183),
            (0.078,  0.014, 0.183),
        ]
        rads = [0.013, 0.0155, 0.014, 0.011, 0.009, 0.007, 0.0045]
    elif lod == 1:
        pts = [
            (0.000, -0.005, 0.217),
            (0.030, -0.005, 0.214),
            (0.062, -0.013, 0.198),
            (0.083,  0.003, 0.184),
        ]
        rads = [0.013, 0.015, 0.011, 0.0055]
    else:
        pts = [
            (0.000, -0.005, 0.217),
            (0.044, -0.010, 0.207),
            (0.082,  0.003, 0.185),
        ]
        rads = [0.013, 0.012, 0.0055]
    return pts, rads


def build(lod):
    pts, rads = curl_pts(lod)
    seg = Q(7, 5, 3)
    left = tube(pts, rads, seg, closed=False)
    paint(left, slot="hair", fam="wool")
    right = flipx(left)
    p = join(left, right)
    shade(p, 0.84, 1.0, y0=-0.025, y1=0.018)
    return p


def sockets():
    return {}
