"""Braids: hair drawn back cleanly from a crisp centre part with carved scalp braid ridges into two plump
interlocking plaits peeking gently forward past the neck, finished with bright beads and flared tassel tips,
plus soft sweeping asymmetric curtain wisps across the forehead."""
import numpy as np
from clay import *
import _hair as H

ASSET = H.asset("braids", "Two braids", "braids")
BEAD = (0.208, -0.122, -0.046)


def build(lod, variant):
    base = H.shell(0.023, face=ell((0.0, 0.036, 0.214), (0.174, 0.222, 0.208)), nape=False)
    back = ell((0.0, 0.128, -0.165), (0.184, 0.152, 0.094))
    # Soft asymmetric sweeping curtain bangs framing the forehead smoothly without a sharp V-gap
    fringe_l = path([(0.002, 0.348, 0.172), (0.070, 0.306, 0.194), (0.136, 0.252, 0.168), (0.172, 0.194, 0.130)], [0.044, 0.042, 0.030, 0.016])
    fringe_r = path([(-0.006, 0.346, 0.174), (-0.072, 0.302, 0.196), (-0.136, 0.246, 0.166), (-0.170, 0.186, 0.124)], [0.042, 0.040, 0.028, 0.015])
    f = U(0.028, base, back)
    f = U(0.018, f, fringe_l, fringe_r)
    f = H.part_line(f, x=-0.004, z0=0.14, z1=-0.18, w=0.0095)
    # Crisp swept-back scalp braid parting grooves so the top/front reads braided immediately (0 extra tris)
    f = H.clump_groove(f, [(0.028, 0.354, 0.136), (0.108, 0.324, 0.064), (0.178, 0.232, -0.056)], r=0.0085, k=0.006)
    f = H.clump_groove(f, [(-0.028, 0.354, 0.136), (-0.108, 0.324, 0.064), (-0.178, 0.232, -0.056)], r=0.0085, k=0.006)
    f = H.clump_groove(f, [(0.070, 0.288, 0.158), (0.154, 0.250, 0.088), (0.192, 0.158, -0.045)], r=0.008, k=0.0055)
    f = H.clump_groove(f, [(-0.070, 0.288, 0.158), (-0.154, 0.250, 0.088), (-0.192, 0.158, -0.045)], r=0.008, k=0.0055)
    f = cut(0.020, cut(0.012, f, H.EARS), H.NAPE)
    # Plump interlocking chevron plaits curving slightly forward below ear level (tucked below rear band under cap!)
    plait = None
    n = 6
    y0_p = 0.024 if variant == "cap" else 0.052
    z0_p = -0.092 if variant == "cap" else -0.106
    for i in range(n):
        t = i / (n - 1)
        x = 0.186 + 0.024 * t + (0.012 if i % 2 else -0.011)
        y = y0_p - 0.132 * t
        z = z0_p + 0.058 * t
        rad = (0.036 if variant == "cap" else 0.039) - 0.006 * t
        b = ell((x, y, z), (rad, 0.028, rad * 0.96), rot=(0.25 if i % 2 else -0.25, 0.15, 0.56 if i % 2 else -0.56))
        plait = b if plait is None else U(0.005, plait, b)
    # Rounded collar bead (accent-painted only on the bead, leaving hair-coloured flared tassel below!)
    bead_c = (BEAD[0], BEAD[1] - (0.014 if variant == "cap" else 0.0), BEAD[2] + (0.014 if variant == "cap" else 0.0))
    bead = ell(bead_c, (0.028, 0.022, 0.028))
    tassel = path([(bead_c[0], bead_c[1] - 0.020, bead_c[2]), (bead_c[0] + 0.005, bead_c[1] - 0.048, bead_c[2] + 0.008)], [0.015, 0.025])
    plait = U(0.005, plait, bead, tassel)
    f = U(0.012, f, sym(plait))
    p = H.make(f, variant, lod, tris=(1380, 595, 108), seed=53, bumpy=0.0026, grain=0.05, ties=[((bead_c[0], bead_c[1] + 0.004, bead_c[2]), 0.025)], light=0.58, ao_strength=0.72)
    # each plait hangs from behind the ear and swings on its own sway bone, more toward the bead
    return H.sway(p, side=lambda v: sstep(0.075, -0.075, v[:, 1]) * sstep(0.120, 0.150, np.abs(v[:, 0])) * (v[:, 2] < 0.015) * 0.95)
