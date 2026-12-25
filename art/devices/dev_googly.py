"""Comical oversized googly cartoon eyes resting over the eye sockets.
Strictly inside contract.fit.glasses_box: (-0.235, 0.030, 0.020) .. (0.235, 0.165, 0.275).
Slots: fixed white sclera dome + glossy black wobbling pupil."""
from clay import *

ASSET = dict(id="dev_googly", cls="device", version=1, title="Googly eyes", slot="eyes")

EYE_X = 0.095
EYE_Y = 0.091
BASE_Z = 0.202


def build(lod):
    seg = Q(10, 7, 5)
    lat = Q(6, 4, 3)
    parts = []
    # Left & right googly domes with hilariously mismatched pupil offsets!
    configs = [
        (1.0, -0.011, 0.010),   # left pupil looking up-inward
        (-1.0, -0.012, -0.011), # right pupil looking down-outward
    ]
    for sx, pdx, pdy in configs:
        cx = sx * EYE_X
        # Rounded clear-rimmed white googly dome
        dome = ball((cx, EYE_Y, BASE_Z), (0.053, 0.053, 0.025), seg, lat)
        paint(dome, colour="eye_white", fam="gloss")
        parts.append(dome)
        # Chunky black glossy googly pupil disk
        p_seg = Q(8, 5, 4)
        p_lat = Q(4, 3, 2)
        pupil = ball((cx + pdx, EYE_Y + pdy, BASE_Z + 0.022), (0.021, 0.021, 0.008), p_seg, p_lat)
        paint(pupil, colour="ink", fam="gloss")
        parts.append(pupil)
        if lod == 0:
            # Tiny rim collar around dome base
            rim = ball((cx, EYE_Y, BASE_Z - 0.004), (0.057, 0.057, 0.012), 8, 3)
            paint(rim, slot="metal", fam="metal")
            parts.append(rim)

    p = join(parts)
    shade(p, 0.90, 1.0, y0=0.036, y1=0.148)
    return p


def sockets():
    return {}
