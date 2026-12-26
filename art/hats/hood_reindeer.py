"""Reindeer plush animal onesie hood: warm cocoa fleece dome with perked reindeer ears,
sculpted branched storybook antlers, and a festive glossy red Rudolph-accent ornament on the brow crest.
Fit `cap`: obeys all head-space clearance rules (contract 9).
Slots: hat (cocoa reindeer fleece), hat2 (antlers, inner ear plush & rim), accent (festive red brow nose/berry)."""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
import numpy as np
from clay import *
import _rig as G
import _hood as H

ASSET = dict(id="hood_reindeer", cls="hat", version=1, title="Reindeer hood", slot="head_top", fit="cap", covers=["hair_top"])


def loft_branch(pts, rads, seg):
    """Smooth rounded branch tube along 3D polyline with closed tip."""
    Pt = np.array(pts, float)
    T = np.gradient(Pt, axis=0)
    T /= np.linalg.norm(T, axis=1, keepdims=True)
    rings = []
    for i in range(len(Pt)):
        t_v = T[i]
        ref = A(0.0, 0.0, 1.0) if abs(t_v[2]) < 0.85 else A(1.0, 0.0, 0.0)
        e1 = np.cross(ref, t_v)
        e1 /= np.linalg.norm(e1)
        e2 = np.cross(t_v, e1)
        rings.append((Pt[i], e1, e2, rads[i], rads[i], 2.0))
    p, _, _ = G.loft(rings, seg, cap0=False, cap1=True)
    return p


def make_reindeer_antler(lod):
    """Chunky warm-tan curved plush LEFT reindeer antler (never pale grey plastic forks!)."""
    seg = Q(8, 6, 4)
    main_pts = [
        (0.118, 0.420, 0.014),
        (0.168, 0.502, 0.018),
        (0.220, 0.584, 0.010),
        (0.248, 0.654, 0.000),
    ]
    main_rads = [0.032, 0.028, 0.024, 0.016]
    if lod == 1:
        main_pts = [main_pts[0], main_pts[2], main_pts[3]]
        main_rads = [main_rads[0], main_rads[2], main_rads[3]]
    elif lod == 2:
        main_pts = [main_pts[0], main_pts[3]]
        main_rads = [main_rads[0], main_rads[3]]
    beam = loft_branch(main_pts, main_rads, seg)
    parts = [beam]

    if lod < 2:
        tine1 = loft_branch(
            [(0.184, 0.530, 0.016), (0.162, 0.588, 0.042), (0.150, 0.630, 0.052)],
            [0.024, 0.019, 0.013],
            Q(7, 5),
        )
        parts.append(tine1)
    if lod == 0:
        tine2 = loft_branch(
            [(0.152, 0.480, 0.018), (0.138, 0.514, 0.070), (0.126, 0.540, 0.098)],
            [0.021, 0.016, 0.012],
            6,
        )
        parts.append(tine2)
    antler = join(parts)
    paint(antler, colour="timber_light", fam="wool")
    shade(antler, 0.78, 1.0, y0=0.42, y1=0.66)
    return antler


def make_reindeer_ear(lod):
    """Perked outward-pointing LEFT reindeer ear sitting snugly just outside the antler base."""
    steps = [
        ((0.200, 0.394, 0.006), (0.0, 0.0, 1.0), (0.0, 1.0, 0.0), 0.028, 0.036, 2.2),
        ((0.268, 0.418, 0.012), (0.0, 0.0, 1.0), (0.0, 1.0, 0.0), 0.024, 0.034, 2.2),
        ((0.324, 0.424, 0.016), (0.0, 0.0, 1.0), (0.0, 1.0, 0.0), 0.012, 0.014, 2.0),
    ]
    if lod == 2:
        steps = [steps[0], steps[2]]
    ear, _, _ = G.loft(steps, Q(7, 5, 4), cap0=False, cap1=True)
    paint(ear, slot="hat", fam="wool")
    paint(ear, slot="hat2", fam="wool", where=ear["v"][:, 2] > 0.020)
    shade(ear, 0.82, 1.0, y0=0.36, y1=0.46)
    return ear


def build(lod):
    dome = H.make_hood_shell(lod, seed=1201)
    ant_l = make_reindeer_antler(lod)
    ant_r = flipx(ant_l)
    ear_l = make_reindeer_ear(lod)
    ear_r = flipx(ear_l)
    parts = [dome, ant_l, ant_r, ear_l, ear_r]
    if lod < 2:
        # Consistent festive red Rudolph pom/nose emblem perched cleanly on the forehead crest
        orb = ball((0.0, 0.296, 0.270), 0.026, Q(8, 6), Q(5, 3))
        paint(orb, colour="barn_red", fam="wool")
        shade(orb, 0.85, 1.0)
        parts.append(orb)
    return H.finish_hood(parts, lod)


def sockets():
    return {"top": (0.0, 0.675, 0.010)}
