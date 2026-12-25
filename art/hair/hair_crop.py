"""Short hair: a lively textured close crop with a slightly asymmetrical swept fringe, fuller sculpted crown,
tapered temple sideburns, and subtle clump grooves that break up the silhouette at every distance."""
from clay import *
import _hair as H

ASSET = H.asset("crop", "Close crop (short)", "short")


def build(lod, variant):
    base = H.shell(0.020, face=ell((0.0, 0.044, 0.214), (0.178, 0.214, 0.214)))
    # Fuller sculpted crown tilted slightly forward-left for playful boyish/unisex appeal
    top = I(0.028, lambda p: H.sd(p) - 0.040, ell((0.010, 0.340, 0.018), (0.194, 0.152, 0.236), rot=(0.08, 0.0, -0.05)))
    # Three softly layered tapered forehead locks sweeping gently across above the brows
    bang_l = path([(-0.072, 0.345, 0.140), (-0.010, 0.312, 0.198), (0.068, 0.268, 0.200), (0.122, 0.242, 0.170)], [0.046, 0.044, 0.032, 0.016])
    bang_m = path([(-0.092, 0.335, 0.130), (-0.048, 0.295, 0.194), (0.008, 0.258, 0.212)], [0.038, 0.034, 0.017])
    bang_r = path([(-0.098, 0.332, 0.106), (-0.140, 0.280, 0.156), (-0.168, 0.238, 0.138)], [0.036, 0.028, 0.015])
    # Clean tapered sideburn framing points in front of the ears
    wisps = sym(H.temple_wisp(x=0.172, y0=0.222, y1=0.076, z0=0.118, z1=0.092, r0=0.026, r1=0.012))
    f = U(0.028, base, top)
    f = U(0.014, f, bang_l, bang_m, bang_r)
    f = U(0.014, f, wisps)
    # Crisp subtle cowlick tuft leaning gently sideways-back (reads as tousled hair, not a horn)
    if variant in ("open", "band"):
        f = U(0.016, f, path([(0.005, 0.386, 0.082), (0.042, 0.418, 0.088), (0.088, 0.414, 0.068)], [0.036, 0.028, 0.012]))
    # Soft sculpted clump grooves across the crown and sides so light catches distinct locks cleanly
    f = H.clump_groove(f, [(-0.085, 0.376, 0.092), (-0.010, 0.394, 0.020), (0.092, 0.360, -0.052)], r=0.010, k=0.007)
    f = H.clump_groove(f, [(-0.042, 0.360, 0.158), (0.038, 0.370, 0.075), (0.140, 0.320, 0.014)], r=0.009, k=0.007)
    f = H.clump_groove(f, [(0.125, 0.278, 0.138), (0.172, 0.296, 0.055), (0.194, 0.256, -0.052)], r=0.0085, k=0.006)
    f = H.clump_groove(f, [(-0.125, 0.276, 0.134), (-0.172, 0.298, 0.050), (-0.194, 0.258, -0.052)], r=0.0085, k=0.006)
    f = cut(0.020, cut(0.012, f, H.EARS), H.NAPE)
    return H.make(f, variant, lod, tris=(930, 445, 96), seed=5, bumpy=0.0034, grain=0.062, light=0.52, ao_strength=0.68)
