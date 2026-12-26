"""Always-Free Inclusivity: Sculpted Pixar Storybook Clay bilateral behind-the-ear (BTE) hearing aids.
Round 2 AAA+++ overhaul:
- Smooth high-segment ergonomic over-ear hook curving gracefully into the ear canal opening (zero zigzag!)
- BTE processor tucked cleanly behind pinna (clear of hair_crop & glasses temples)
- Soft rounded ear-mold bud nestled cleanly inside the ear concha
Budget: device class tris <= (400, 200, 60), <= 16 KB, size <= 0.50.
Slots: accent (cheerful sculpted BTE shell), metal (smooth curved over-ear hook & mic accent), fluff (soft ear-mold tip)."""
import numpy as np
from clay import *

ASSET = dict(id="dev_hearing_aid", cls="device", version=2, title="Behind-the-ear hearing aids", slot="ear_device", fit="both")


def make_one_aid(lod):
    """Build LEFT behind-the-ear hearing aid (mirrored via flipx for bilateral pair)."""
    if lod == 2:
        shell = tube([
            (0.228, 0.122, -0.044),
            (0.233, 0.094, -0.056),
            (0.228, 0.068, -0.046),
        ], [0.010, 0.0125, 0.009], 4, closed=False)
        paint(shell, slot="accent", fam="gloss")
        return shell

    # 1. Ergonomic kidney-shaped BTE processor tucked cleanly behind pinna (clear of hair_crop & skull!)
    body_pts = [
        (0.226, 0.126, -0.040),
        (0.232, 0.110, -0.055),
        (0.235, 0.092, -0.059),
        (0.232, 0.074, -0.054),
        (0.226, 0.062, -0.044),
    ] if lod == 0 else [
        (0.226, 0.126, -0.040),
        (0.234, 0.096, -0.058),
        (0.226, 0.062, -0.044),
    ]
    body_rads = [0.0080, 0.0115, 0.0125, 0.0110, 0.0080] if lod == 0 else [0.0085, 0.0125, 0.0085]
    body = tube(body_pts, body_rads, Q(6, 5), closed=False)
    paint(body, slot="accent", fam="gloss")

    # 2. Smooth high-segment ergonomic over-ear hook curving cleanly into the ear canal opening
    hook_pts = [
        (0.226, 0.125, -0.038),
        (0.229, 0.136, -0.028),
        (0.231, 0.137, -0.016),
        (0.231, 0.124, -0.006),
        (0.229, 0.104, -0.006),
        (0.225, 0.088, -0.010),
        (0.221, 0.078, -0.016),
    ] if lod == 0 else [
        (0.226, 0.125, -0.038),
        (0.230, 0.137, -0.018),
        (0.229, 0.112, -0.006),
        (0.221, 0.078, -0.016),
    ]
    hook = tube(hook_pts, 0.0042, Q(5, 4), closed=False)
    paint(hook, slot="metal", fam="metal")

    parts = [body, hook]
    # 3. Soft rounded ear-mold bud nestled cleanly inside the ear concha
    mold = ball((0.220, 0.076, -0.016), (0.008, 0.0095, 0.009), Q(6, 5), Q(4, 3))
    paint(mold, slot="fluff", fam="clay")
    parts.append(mold)

    if lod == 0:
        mic = ball((0.244, 0.102, -0.056), (0.0032, 0.0052, 0.0052), 5, 3)
        paint(mic, slot="metal", fam="metal")
        parts.append(mic)

    return join(parts)


def build(lod):
    aid_l = make_one_aid(lod)
    aid_r = flipx(aid_l)
    p = join(aid_l, aid_r)
    shade(p, 0.85, 1.0, y0=0.055, y1=0.145)
    return p


def sockets():
    return {}
