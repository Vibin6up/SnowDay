"""Penguin plush animal onesie hood: sleek tuxedo fleece hood with cute glossy sculpted orange bill
perched proudly above the brow ridge, snowy side cheek panels, and a playful crown tuft.
Fit `cap`: bill stays strictly above brow_clear_y (0.212) in front (contract 9).
Slots: hat (tuxedo navy hood), hat2 (snowy cheek crescents), accent (glossy orange bill)."""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
import numpy as np
from clay import *
import _rig as G
import _hood as H

ASSET = dict(id="hood_penguin", cls="hat", version=1, title="Penguin hood", slot="head_top", fit="cap", covers=["hair_top"])


def make_bill(lod):
    """Bold cute sculpted 3D penguin beak projecting proudly forward & downward past the brim (y >= 0.218)."""
    steps = [
        ((0.0, 0.296, 0.242), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.038, 0.056, 2.0),
        ((0.0, 0.282, 0.294), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.032, 0.048, 2.0),
        ((0.0, 0.262, 0.340), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.021, 0.030, 2.0),
        ((0.0, 0.244, 0.368), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.010, 0.014, 2.0),
    ]
    if lod == 1:
        steps = [steps[0], steps[2], steps[3]]
    elif lod == 2:
        steps = [steps[0], steps[3]]
    bill, _, _ = G.loft(steps, Q(10, 7, 4), cap0=False, cap1=True)
    bill["v"][:, 1] = np.maximum(bill["v"][:, 1], 0.218)
    paint(bill, colour="gold", fam="wool")
    shade(bill, 0.84, 1.0, y0=0.22, y1=0.33)
    return bill


def build(lod):
    dome = H.make_hood_shell(lod, seed=301)
    bill = make_bill(lod)
    parts = [dome, bill]
    # Unmistakable snowy rounded penguin brow/cheek face arches hugging cleanly over the brim corners!
    if lod < 2:
        import kitspec as K
        for sx in (1.0, -1.0):
            arch = tube([
                (sx * 0.018, 0.312, 0.258),
                (sx * 0.072, 0.326, 0.248),
                (sx * 0.128, 0.298, 0.222),
                (sx * 0.162, 0.254, 0.186),
            ], [0.024, 0.030, 0.028, 0.020], Q(6, 4))
            rel = arch["v"] - H.C
            d_dir = rel / np.maximum(np.linalg.norm(rel, axis=1, keepdims=True), 1e-9)
            sd_val = np.array([K.fit_skull_sd(tuple(q)) for q in arch["v"]])
            need = np.maximum(0.0, (K.FIT["cap_outer_min"] + 0.006) - sd_val)
            if (need > 0).any():
                arch["v"] = arch["v"] + d_dir * need[:, None]
                G.recalc_normals(arch)
            arch["v"][:, 1] = np.maximum(arch["v"][:, 1], 0.218)
            paint(arch, slot="hat2", fam="wool")
            parts.append(arch)
        # Soft rounded plush crown feather crest
        t1 = tube([(0.0, 0.456, 0.020), (0.006, 0.494, 0.032), (0.012, 0.518, 0.048)], [0.024, 0.020, 0.012], Q(8, 5))
        paint(t1, slot="hat", fam="wool")
        parts.append(t1)
    return H.finish_hood(parts, lod)


def sockets():
    return H.crown_socket(0.06)
