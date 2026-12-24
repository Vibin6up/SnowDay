"""Porch Lights, the strings: fat coloured bulbs on sagging wires. They are lit by day and by night: this is the step
a child sees from across the green. Three files, so that the game can change the style of the lights without
touching the house (today's game sells styles of string lights):
eave  along the front eave of the roof and up both front barge boards. Built in roof space (the origin goes on the
      wall top, like a roof).
lit   on the Porch Lights porch: up the porch gable, and two long swags from its peak out to the light masts.
big   the same on the Big Porch, and along the whole eave of the wrap-around roof."""
import math
import numpy as np
import clay
from clay import *
from _house import *
import home_porch as HP

ASSET = dict(id="home_lights", cls="house_part", version=2, title="Porch Lights: the strings", variants=["eave", "lit", "big"])
EY, EZ = float(roof_y(ROOF_RUN)) - 0.16, ROOF_RUN + 0.13


def eave():
    parts = light_run([(-5.55 + 11.1 * i / 5, EY, EZ) for i in range(6)], 3, 0.30, 0)
    for sx in (-1, 1):                                           # up the barge board of each gable end, on its street side
        x = sx * (ROOF_OVER_X + 0.10)
        parts += light_run([(x, float(roof_y(z)) - 0.30, z) for z in (3.1, 1.6, 0.1)], 2, 0.10, 2 + sx, (sx, 0, 0))
    return parts


def porch(big):
    parts = HP.gable_strings() + HP.mast_strings(HP.WRAP_X - 0.10 if big else HP.MAST_LIT)
    if big:
        zf, yb, xo = HP.G_FRONT + 0.03, 2.80, HP.WRAP_X + 0.45
        for sx in (-1, 1):
            parts += light_run([(sx * (HP.G_HALF + 0.3), yb, zf), (sx * 5.4, yb, zf), (sx * (xo - 0.09), yb, zf)], 2, 0.22, 2 + sx)
            parts += light_run([(sx * xo, yb, HP.G_FRONT - 0.3), (sx * xo, yb, 3.4), (sx * xo, yb, 0.9), (sx * xo, yb, HP.WRAP_BACK)], 2, 0.22, 1 + sx, (sx, 0, 0))
    return parts


def build(lod, variant):
    parts = eave() if variant == "eave" else porch(variant == "big")
    return finish(parts, ao=False, lean_amount=0.0, ground=None)


def sockets(variant):
    return {}
