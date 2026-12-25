"""Straight hair: a lively Pixar side-parted cut. A crisp offset part launches a sweeping S-curve crest across
the forehead, tapered layered bangs and temple wisps frame the face above the brows, and a cheeky crown flick
gives a memorable town-distance silhouette (tucked cleanly under a hat)."""
from clay import *
import _hair as H

ASSET = H.asset("sweep", "Side-swept (straight)", "straight")


def build(lod, variant):
    base = H.shell(0.025, face=ell((0.0, 0.042, 0.214), (0.178, 0.218, 0.212)), ears=False, nape=False)
    top = ell((-0.008, 0.356, -0.028), (0.174, 0.088, 0.190), rot=(0.04, 0.0, 0.07))
    back = ell((0.0, 0.088, -0.182), (0.176, 0.128, 0.092))
    # Playful hero S-wave sweeping boldly from the left-offset part across the forehead
    lockA = path([(-0.076, 0.392, 0.052), (0.005, 0.376, 0.158), (0.095, 0.314, 0.192), (0.162, 0.242, 0.140), (0.182, 0.205, 0.105)], [0.060, 0.060, 0.046, 0.026, 0.013])
    # Secondary layered forehead fringe tucking cleanly above the brows with crisp tapering
    lockB = path([(-0.086, 0.378, 0.082), (-0.036, 0.332, 0.192), (0.022, 0.280, 0.214), (0.074, 0.244, 0.204)], [0.046, 0.044, 0.030, 0.015])
    # Framing temple lock descending gracefully on the parted side
    lockC = path([(-0.096, 0.374, 0.052), (-0.136, 0.312, 0.132), (-0.172, 0.240, 0.118), (-0.188, 0.150, 0.088)], [0.048, 0.042, 0.028, 0.013])
    # Subtle side wisp opposite the part, tucking forward of the ear
    lockD = H.temple_wisp(x=0.170, y0=0.285, y1=0.112, z0=0.095, z1=0.078, r0=0.038, r1=0.014)
    f = U(0.032, base, top, back)
    f = U(0.015, f, lockA)
    f = U(0.014, f, lockB)
    f = U(0.013, f, lockC, lockD)
    if variant in ("open", "band"):
        # Playful signature swept-up tuft behind the band plane so it never pokes through headphones
        f = U(0.015, f, cap((-0.026, 0.408, -0.088), (0.026, 0.470, -0.140), 0.038, 0.011))
    if variant == "open":
        f = U(0.014, f, path([(0.018, 0.398, 0.072), (0.074, 0.426, 0.118), (0.122, 0.406, 0.110)], [0.030, 0.022, 0.011]))
    # Clean readable side part + silky sweep grooves (zero extra triangles)
    f = H.clump_groove(f, [(-0.084, 0.386, 0.150), (-0.072, 0.426, 0.032), (-0.048, 0.422, -0.110)], r=0.010, k=0.006)
    f = H.clump_groove(f, [(-0.042, 0.370, 0.168), (0.050, 0.348, 0.198), (0.145, 0.284, 0.148)], r=0.0085, k=0.005)
    f = H.clump_groove(f, [(0.052, 0.386, -0.018), (0.140, 0.348, -0.068), (0.200, 0.274, -0.088)], r=0.009, k=0.006)
    f = cut(0.020, cut(0.012, f, H.EARS), H.NAPE)
    return H.make(f, variant, lod, tris=(1320, 575, 108), seed=11, bumpy=0.0024, grain=0.05, light=0.62, ao_strength=0.68)
