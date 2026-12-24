"""The kid's body under the clothes, for the middle band (the other two bands are the band table's stretch of it).
In full winter dress none of it shows: every worn item lists the bones it `covers` and the assembler drops those
triangles. What is left when something is taken off is a plain base layer (cream top and leggings, socks) and bare
hands: a thumb and one finger block with three pressed grooves, the same hand the mittens are made round.
It carries the skeleton's sockets: where a pack, a pet, a held thing and a seat attach."""
import numpy as np
from clay import *
import kitspec as K
import _rig as G

ASSET = dict(id="kid_body", cls="kid_body", version=1, title="Kid body (base layer)", skeleton="kid")


def build(lod):
    seg = Q(12, 8, 6)
    rows = [(0.668, 0.045, 0.055), (0.700, 0.120, 0.100), (0.780, 0.150, 0.118), (0.880, 0.158, 0.124), (0.980, 0.158, 0.122), (1.080, 0.160, 0.116),
            (1.180, 0.168, 0.106), (1.250, 0.160, 0.094), (1.300, 0.110, 0.080), (1.335, 0.070, 0.068)]
    if lod:
        rows = [rows[i] for i in ((0, 2, 4, 6, 7, 9) if lod == 1 else (1, 4, 7, 9))]
    body = G.trunk_weights(G.trunk(rows, seg, pw=2.4))
    arm, _ = G.sleeve(lod, 0.80, cuff=False)
    lg, _ = G.leg(lod, 0.82)
    base = join(body, G.both(arm), G.both(lg))
    paint(base, "cream", fam="wool")
    W = G.R["handL"]
    hand = mesh(G.hand_field(1.0, False), W - 0.14, W + 0.14, Q(150, 70, 24), vox=Q(0.0045, 0.0055, 0.007))
    if lod == 0:                                                   # three pressed grooves: four fingers, cheaply
        d, n, t = G.hand_frame()
        q = hand["v"] - W
        g = np.maximum(0, np.cos((q @ t + 0.004) / 0.0125 * np.pi)) ** 6 * sstep(0.070, 0.095, q @ d) * (q @ t < 0.03)
        hand["ao"] = hand["ao"] * (1 - 0.35 * g)
    paint(hand, slot="skin", fam="skin")
    rigid(hand, "handL")
    add_morph(hand, "h_gripL", G.w_grip)
    x = float(G.R["footL"][0])
    foot = mesh(G.foot_field(False), (x - 0.11, -0.03, -0.15), (x + 0.11, 0.20, 0.22), Q(110, 56, 22), vox=Q(0.007, 0.008, 0.010))
    rigid(paint(foot, "snow_shade", fam="wool"), "footL")
    p = join(base, G.both(hand), G.both(foot))
    bake_ao(p, dist=0.12, rays=Q(24, 16, 12), strength=0.5)
    return p


def sockets():
    hp, hq = G.hand_socket()
    rp, rq = G.mirror_socket(hp, hq)
    r3 = lambda v: tuple(round(float(a), 4) for a in v)
    x = float(G.R["footL"][0])
    return {"collar": (0.0, 1.30, 0.0), "back": (0.0, 1.14, -0.150), "seat": (0.0, 0.69, -0.02), "lap": (0.0, 0.83, 0.16),
            "handL": (r3(hp), hq), "handR": (r3(rp), rq), "footL": (x, 0.0, 0.02), "footR": (-x, 0.0, 0.02),
            "petShoulder": (0.140, 1.335, -0.01), "hipL": (0.205, 0.80, 0.0), "hipR": (-0.205, 0.80, 0.0)}
