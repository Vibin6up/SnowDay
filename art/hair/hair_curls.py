"""Curly hair: snug tapered sides below a lush cohesive asymmetric crown cloud of plump springy curls,
with soft temple curls and wisps framing the face (brows stay completely clear)."""
import numpy as np
from clay import *
import _hair as H

ASSET = H.asset("curls", "Curly top", "curly")
# (x, y, z, r, squash_y, tilt_z) — bigger overlapping curl masses forming a lush connected cloud (not marbles)
CURLS = [
    (0.016, 0.412, 0.048, 0.072, 0.92, -0.15),     # playful off-centre hero crest
    (-0.092, 0.392, 0.082, 0.068, 0.94, 0.20),
    (0.102, 0.386, 0.088, 0.066, 0.92, -0.22),
    (0.162, 0.330, 0.056, 0.064, 0.92, -0.30),
    (-0.160, 0.338, 0.048, 0.062, 0.92, 0.28),
    (0.004, 0.348, 0.172, 0.064, 0.90, 0.08),      # soft bouncy front fringe curls
    (0.086, 0.318, 0.172, 0.054, 0.92, -0.25),
    (-0.080, 0.324, 0.170, 0.056, 0.90, 0.24),
    (0.132, 0.286, 0.144, 0.046, 0.92, -0.26),     # delicate baby-curl temple framing
    (-0.132, 0.292, 0.140, 0.046, 0.92, 0.26),
    (0.168, 0.362, -0.052, 0.070, 0.92, -0.18),
    (-0.170, 0.354, -0.058, 0.068, 0.94, 0.16),
    (-0.010, 0.430, -0.064, 0.074, 0.94, 0.12),
    (0.104, 0.370, -0.148, 0.072, 0.94, -0.20),
    (-0.102, 0.364, -0.154, 0.070, 0.92, 0.18),
    (0.002, 0.312, -0.208, 0.074, 0.92, 0.0),
    (0.172, 0.256, -0.114, 0.064, 0.94, -0.24),
    (-0.170, 0.262, -0.118, 0.062, 0.94, 0.22),
    (0.088, 0.242, -0.198, 0.060, 0.92, -0.16),
    (-0.090, 0.248, -0.198, 0.058, 0.92, 0.18),
]


def build(lod, variant):
    base = H.shell(0.019, face=ell((0.0, 0.040, 0.212), (0.180, 0.218, 0.214)))
    wisps = sym(H.temple_wisp(x=0.174, y0=0.224, y1=0.092, z0=0.118, z1=0.095, r0=0.023, r1=0.012))
    f = U(0.016, base, wisps)
    for i, (x, y, z, r, sq, tilt) in enumerate(CURLS):
        k = 0.94 + 0.12 * ((i * 7) % 5) / 4
        if variant == "band" and abs(z + 0.020) < 0.075:
            continue                                               # leave a clean sculpted channel for the over-head band
        if variant == "band" and abs(z + 0.020) < 0.120:
            k *= 0.80
        b = ell((x, y, z), (r * k, r * k * sq, r * k * 0.98), rot=(0.10 * (i % 3 - 1), 0.22 * (i % 2 * 2 - 1), tilt))
        f = U(0.016, f, b)                                         # soft plush meld so curls read as one rich cloud
    f = cut(0.020, cut(0.012, f, H.EARS), H.NAPE)
    return H.make(f, variant, lod, tris=(1360, 595, 108), seed=31, bumpy=0.0046, grain=0.068, light=0.60, ao_strength=0.70)
