"""Soft velvety red clown / Rudolph foam nose cupping the tucked button nose tip.
Round 2 AAA+++ polish: higher-segment silky smooth sphere with soft matte clay foam finish (zero plastic glare!).
Head space: kid_head.glb lod0 nose tip is at (0, 0.036, 0.2428)."""
from clay import *

ASSET = dict(id="dev_clown", cls="device", version=2, title="Red nose", slot="face_fun")


def build(lod):
    seg = Q(16, 10, 6)
    lat = Q(12, 7, 4)
    nose = ball((0.0, 0.035, 0.235), (0.0275, 0.0250, 0.0255), seg, lat)
    paint(nose, colour="#DF3B36", fam="clay")
    shade(nose, 0.88, 1.0, y0=0.006, y1=0.064)
    return nose


def sockets():
    return {}
