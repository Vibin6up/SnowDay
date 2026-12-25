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
    """Chunky branched LEFT reindeer antler: sweeping main beam + forward brow tine + upper fork tine."""
    seg = Q(7, 5, 4)
    main_pts = [
        (0.118, 0.424, 0.016),
        (0.168, 0.508, 0.020),
        (0.222, 0.592, 0.012),
        (0.254, 0.668, 0.002),
    ]
    main_rads = [0.026, 0.023, 0.019, 0.012]
    if lod == 1:
        main_pts = [main_pts[0], main_pts[2], main_pts[3]]
        main_rads = [main_rads[0], main_rads[2], main_rads[3]]
    elif lod == 2:
        main_pts = [main_pts[0], main_pts[3]]
        main_rads = [main_rads[0], main_rads[3]]
    beam = loft_branch(main_pts, main_rads, seg)
    parts = [beam]

    if lod < 2:
        # Upper inner-forward fork tine
        tine1 = loft_branch(
            [(0.186, 0.538, 0.018), (0.162, 0.600, 0.044), (0.148, 0.646, 0.056)],
            [0.019, 0.015, 0.010],
            Q(6, 4),
        )
        parts.append(tine1)
    if lod == 0:
        # Lower forward brow tine for unmistakable reindeer silhouette
        tine2 = loft_branch(
            [(0.152, 0.484, 0.020), (0.138, 0.520, 0.074), (0.124, 0.548, 0.106)],
            [0.017, 0.013, 0.009],
            5,
        )
        parts.append(tine2)
    antler = join(parts)
    paint(antler, slot="hat2", fam="wood")
    shade(antler, 0.80, 1.0, y0=0.42, y1=0.68)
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
        # Bright festive red Rudolph pom/nose emblem perched cleanly on the forehead crest (y >= 0.270)
        orb = ball((0.0, 0.296, 0.264), 0.026, Q(7, 5), Q(4, 3))
        paint(orb, slot="accent", fam="gloss")
        shade(orb, 0.85, 1.0)
        parts.append(orb)
    return H.finish_hood(parts, lod)


def sockets():
    return {"top": (0.0, 0.675, 0.010)}
