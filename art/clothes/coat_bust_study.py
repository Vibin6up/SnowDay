"""Shoulders and collar for the head study: a winter coat cut off at the chest like a sculptor's bust.
Stand-in only (A-14 makes the bodies). Origin: on the floor under the neck; the head pivot sits at y = 0.36 + the band's neck."""
import numpy as np
from clay import *

ASSET = dict(id="coat_bust_study", cls="coat", version=1, title="Bust for the head study", slot="torso", study=True)


def build(lod):
    chest = ell((0, 0.110, -0.030), (0.215, 0.200, 0.135))
    shoulders = cap((-0.185, 0.215, -0.035), (0.185, 0.215, -0.035), 0.078)
    arms = sym(cap((0.205, 0.210, -0.035), (0.262, 0.040, -0.030), 0.074, 0.070))
    f = U(0.070, chest, shoulders, arms)
    f = cut(0.010, handmade(f, 0.004, 0.16, 3), plane((0, 1, 0), 0.0))                       # flat on the floor
    coat = floor_cut(mesh(f, (-0.36, -0.03, -0.24), (0.36, 0.33, 0.20), Q(760, 360, 120), vox=Q(0.007, 0.008, 0.010)))
    paint(coat, slot="main", fam="wool")
    shade(coat, 0.84, 1.0)
    # a thick knitted collar the chin tucks into
    n, m = Q(14, 10, 6), Q(6, 5, 3)
    ring = [(np.sin(a) * 0.112, 0.305 - 0.022 * np.cos(a), -0.040 + np.cos(a) * 0.108) for a in np.linspace(0, 2 * np.pi, n, endpoint=False)]
    collar = wobble(tube(ring, 0.040, m, closed=True), 0.003, 0.08, 5)
    paint(collar, slot="trim", fam="wool")
    p = join(coat, collar)
    bake_ao(p, dist=0.16, rays=Q(32, 24, 16), strength=0.7)
    return p


def sockets():
    return {"hood": (0.0, 0.30, -0.14)}
