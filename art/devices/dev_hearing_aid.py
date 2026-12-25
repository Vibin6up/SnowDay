"""Always-Free Inclusivity: Sculpted Pixar Storybook Clay bilateral behind-the-ear (BTE) hearing aids.
Fits cleanly in contract.fit.device_zone behind earL (0.222, 0.085, -0.020) and earR (-0.222, 0.085, -0.020),
staying completely clear of the fit skull and working alongside every hairstyle, glasses, and hat!
Budget: device class tris <= (400, 200, 60), <= 16 KB, size <= 0.50.
Slots: accent (cheerful sculpted BTE shell), metal (curved over-ear hook), fluff (soft rounded ear-mold tip)."""
import numpy as np
from clay import *
import kitspec as K

ASSET = dict(id="dev_hearing_aid", cls="device", version=1, title="Behind-the-ear hearing aids", slot="ear_device", fit="both")


def make_one_aid(lod):
    """Build LEFT behind-the-ear hearing aid (mirrored via flipx for bilateral pair)."""
    if lod == 2:
        # Ultra-lean far LOD: 14 tris per side = 28 tris total (strict device lod2 budget <= 60 tris!)
        shell = tube([
            (0.224, 0.124, -0.044),
            (0.228, 0.096, -0.056),
            (0.225, 0.068, -0.046),
        ], [0.011, 0.014, 0.010], 4, closed=False)
        paint(shell, slot="accent", fam="gloss")
        return shell

    # 1. Sculpted ergonomic kidney-shaped BTE processor body tucked behind the ear
    # Stays safely outside fit_skull (at y~0.095, z~-0.050, skull surface x is ~0.198 -> x=0.224 is >2.6cm clear!)
    body_pts = [
        (0.223, 0.128, -0.038),
        (0.229, 0.112, -0.054),
        (0.231, 0.092, -0.058),
        (0.228, 0.072, -0.052),
        (0.223, 0.062, -0.042),
    ] if lod == 0 else [
        (0.223, 0.128, -0.038),
        (0.230, 0.096, -0.057),
        (0.223, 0.062, -0.042),
    ]
    body_rads = [0.0085, 0.0125, 0.0135, 0.0120, 0.0085] if lod == 0 else [0.009, 0.0135, 0.009]
    body = tube(body_pts, body_rads, Q(7, 5), closed=False)
    paint(body, slot="accent", fam="gloss")

    # 2. Sleek curved over-ear hook arching cleanly above earL (0.222, 0.085, -0.020) toward the ear canal
    hook_pts = [
        (0.223, 0.126, -0.036),
        (0.226, 0.136, -0.022),
        (0.229, 0.126, -0.006),
        (0.229, 0.104, -0.006),
        (0.225, 0.082, -0.014),
    ] if lod == 0 else [
        (0.223, 0.126, -0.036),
        (0.228, 0.132, -0.014),
        (0.225, 0.082, -0.014),
    ]
    hook = tube(hook_pts, 0.0046, Q(5, 4), closed=False)
    paint(hook, slot="metal", fam="metal")

    parts = [body, hook]
    # 3. Soft rounded ear-mold bud nestled cleanly at the ear anchor
    mold = ball((0.224, 0.078, -0.015), (0.008, 0.010, 0.009), Q(6, 5), Q(4, 3))
    paint(mold, slot="fluff", fam="clay")
    parts.append(mold)

    if lod == 0:
        # Subtle cheerful tactile mic accent button on outer shell
        mic = ball((0.242, 0.102, -0.055), (0.0035, 0.0055, 0.0055), 5, 3)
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
