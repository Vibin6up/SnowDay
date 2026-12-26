"""Wavy hair: a bouncy chin-length Pixar bob with soft off-centre curtain bangs opening the forehead, rhythmic
asymmetric S-wave tiers down both sides, carved vertical clump grooves, and lively flipped-out ends."""
import numpy as np
from clay import *
import _hair as H

ASSET = H.asset("waves", "Wavy bob", "wavy")


def build(lod, variant):
    # Slightly opened upper hairline so curtain bangs frame the face smoothly instead of a stiff helmet arch
    base = H.shell(0.028, face=ell((0.0, 0.028, 0.228), (0.156, 0.232, 0.202)), ears=False, nape=False)
    back = ell((0.0, 0.110, -0.132), (0.220, 0.218, 0.132))
    # Under a headband, tuck upper crown/bangs/side curtains neatly inside the band channel so the FULL band shows clearly!
    if variant == "band":
        bang_l = path([(-0.008, 0.354, 0.098), (0.068, 0.320, 0.156), (0.136, 0.258, 0.152), (0.178, 0.184, 0.118)], [0.030, 0.030, 0.026, 0.020])
        bang_r = path([(-0.024, 0.352, 0.096), (-0.094, 0.314, 0.152), (-0.152, 0.248, 0.148), (-0.184, 0.174, 0.114)], [0.030, 0.030, 0.026, 0.020])
        cur_l = path([(0.022, 0.366, -0.020), (0.106, 0.322, -0.020), (0.170, 0.232, -0.020), (0.204, 0.128, -0.020), (0.220, 0.026, 0.018), (0.238, -0.048, 0.036)],
                     [0.030, 0.034, 0.036, 0.038, 0.050, 0.044])
        cur_r = path([(-0.026, 0.364, -0.020), (-0.108, 0.318, -0.020), (-0.170, 0.226, -0.020), (-0.204, 0.120, -0.020), (-0.220, 0.020, 0.014), (-0.240, -0.054, 0.032)],
                     [0.030, 0.034, 0.036, 0.038, 0.050, 0.044])
        wave_l = ell((0.236, -0.046, -0.034), (0.058, 0.042, 0.088), rot=(0, 0, -0.25))
        wave_r = ell((-0.238, -0.052, -0.038), (0.058, 0.042, 0.088), rot=(0, 0, 0.25))
    else:
        # Soft off-centre sweeping curtain bangs melting smoothly into the side waves
        bang_l = path([(-0.008, 0.398, 0.086), (0.068, 0.354, 0.162), (0.142, 0.278, 0.164), (0.190, 0.192, 0.128)], [0.048, 0.050, 0.042, 0.028])
        bang_r = path([(-0.026, 0.396, 0.084), (-0.098, 0.348, 0.158), (-0.160, 0.268, 0.158), (-0.198, 0.180, 0.122)], [0.048, 0.048, 0.040, 0.026])
        # Lush slightly asymmetric S-curve side curtains with grounded tulip ends
        cur_l = path([(0.022, 0.408, 0.040), (0.122, 0.362, 0.106), (0.200, 0.262, 0.106), (0.230, 0.148, 0.072), (0.228, 0.036, 0.050), (0.242, -0.046, 0.040)],
                     [0.052, 0.060, 0.064, 0.060, 0.060, 0.048])
        cur_r = path([(-0.028, 0.406, 0.038), (-0.124, 0.358, 0.104), (-0.198, 0.252, 0.100), (-0.232, 0.138, 0.068), (-0.228, 0.026, 0.046), (-0.244, -0.052, 0.036)],
                     [0.052, 0.060, 0.062, 0.060, 0.060, 0.048])
        # Distinct outer S-wave swell lobes (gentle phase offset L vs R) + plump connected flipped ends
        wave_l = U(0.024, ell((0.242, 0.214, 0.038), (0.044, 0.048, 0.074), rot=(0, 0, -0.22)),
                   ell((0.246, 0.080, -0.008), (0.050, 0.054, 0.088), rot=(0, 0, 0.18)),
                   ell((0.242, -0.046, -0.034), (0.062, 0.044, 0.092), rot=(0, 0, -0.25)))
        wave_r = U(0.024, ell((-0.244, 0.200, 0.034), (0.044, 0.048, 0.074), rot=(0, 0, 0.22)),
                   ell((-0.248, 0.068, -0.012), (0.050, 0.054, 0.088), rot=(0, 0, -0.18)),
                   ell((-0.242, -0.052, -0.038), (0.062, 0.044, 0.092), rot=(0, 0, 0.25)))
    flick = ell((0.0, -0.050, -0.168), (0.194, 0.048, 0.082), rot=(-0.20, 0, 0))
    f = U(0.042, base, back)
    f = U(0.026, f, cur_l, cur_r)
    f = U(0.024, f, bang_l, bang_r)
    f = U(0.024, f, wave_l, wave_r, flick)
    # Soft shallow off-centre part (zero crown dimple/pinhole!) + flowing wave grooves along outer surface
    f = H.part_line(f, x=-0.016, z0=0.14, z1=-0.02, w=0.0038)
    f = H.clump_groove(f, [(0.155, 0.340, 0.098), (0.236, 0.215, 0.056), (0.252, 0.075, 0.024)], r=0.0085, k=0.0055)
    f = H.clump_groove(f, [(-0.155, 0.336, 0.096), (-0.236, 0.205, 0.052), (-0.252, 0.065, 0.020)], r=0.0085, k=0.0055)
    f = H.clump_groove(f, [(0.092, 0.275, -0.198), (0.114, 0.120, -0.246), (0.128, -0.020, -0.230)], r=0.0085, k=0.0055)
    f = H.clump_groove(f, [(-0.092, 0.270, -0.200), (-0.116, 0.115, -0.248), (-0.130, -0.022, -0.232)], r=0.0085, k=0.0055)
    f = cut(0.015, f, plane((0, 1, 0), -0.092))
    p = H.make(f, variant, lod, tris=(1380, 595, 108), seed=23, bumpy=0.0022, grain=0.032, light=0.62, ao_strength=0.64)
    # the ends of the bob move: the two curtains on the side sway bones, the flick at the back on the tail bone
    return H.sway(p, side=lambda v: 0.55 * sstep(0.070, -0.075, v[:, 1]) * sstep(0.110, 0.170, np.abs(v[:, 0])),
                  back=lambda v: 0.55 * sstep(0.050, -0.075, v[:, 1]) * sstep(-0.060, -0.140, v[:, 2]))
