"""Smoke from the chimney: four soft puffs that climb and turn slowly. Somebody is home (M-09 shows it while the
owner is playing). Built in roof space at the chimney every chimney roof shares; one small moving piece."""
import math
import numpy as np
import clay
from clay import *
from _house import *

ASSET = dict(id="home_smoke", cls="house_part", version=1, title="Chimney smoke")
CX, CY, CZ = 2.9, ROOF_RISE + ROOF_EAVE + 1.62, -0.55
PUFFS = ((0.10, 0.45, 0.05, 0.30), (-0.16, 1.15, -0.10, 0.40), (0.24, 2.0, 0.12, 0.52), (0.62, 2.95, -0.05, 0.62))


def build(lod):
    parts = []
    a, b = A(*P.ROLE_RGB["snow_warm"]), A(*P.ROLE_RGB["snow_shade"])
    for i, (x, y, z, r) in enumerate(PUFFS if lod < 2 else PUFFS[1:]):
        p = ball((CX + x, CY + y, CZ + z), (r, r * 0.86, r), Q(7, 5, 4), Q(4, 3, 2))
        if lod == 0:
            wobble(p, 0.05, 0.35, 9 + i)
        cy = CY + y
        parts.append(mover(paint(p, lambda v: lerp(b, a, np.clip((v[:, 1] - cy) / r * 0.5 + 0.6, 0, 1)[:, None]), fam="wool"), 1))
    return finish(parts, ao=False, lean_amount=0.0, ground=None, rigged=True)


def motion():
    return {"move1": dict(kind="spin", pivot=[CX, round(CY, 3), CZ], axis=[0, 1, 0], period=9.0, phase=0.0)}


def sockets():
    return {}
