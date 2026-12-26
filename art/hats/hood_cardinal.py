"""Northern Cardinal plush animal onesie hood: vibrant crimson fleece dome with a tall sweeping
cardinal feather head crest, sculpted dark charcoal mask brow band, and a chunky golden conical beak.
Fit `cap`: beak & brow mask stay strictly above brow_clear_y (0.212) (contract 9).
Slots: hat (crimson plumage fleece), hat2 (rosy hood cuff & crest highlight), accent (golden cardinal beak)."""
import os, sys
sys.path.insert(0, os.path.dirname(__file__))
import numpy as np
from clay import *
import _rig as G
import _hood as H

ASSET = dict(id="hood_cardinal", cls="hat", version=1, title="Cardinal hood", slot="head_top", fit="cap", covers=["hair_top"])


def make_crest(lod):
    """Soft rounded plush cardinal head crest sweeping smoothly backward (no harsh shark-fin gradient!)."""
    import kitspec as K
    steps = [
        ((0.0, 0.432, 0.068), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.122, 0.072, 2.0),
        ((0.0, 0.478, 0.032), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.112, 0.066, 2.0),
        ((0.0, 0.528, -0.010), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.096, 0.056, 2.0),
        ((0.0, 0.576, -0.050), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.072, 0.044, 2.0),
        ((0.0, 0.610, -0.084), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.046, 0.030, 2.0),
        ((0.0, 0.626, -0.104), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.024, 0.018, 2.0),
    ]
    if lod == 1:
        steps = [steps[0], steps[2], steps[4], steps[5]]
    elif lod == 2:
        steps = [steps[0], steps[3], steps[5]]
    crest, _, _ = G.loft(steps, Q(12, 8, 5), cap0=False, cap1=True)
    rel = crest["v"] - H.C
    d_dir = rel / np.maximum(np.linalg.norm(rel, axis=1, keepdims=True), 1e-9)
    sd_val = np.array([K.fit_skull_sd(tuple(q)) for q in crest["v"]])
    need = np.maximum(0.0, (K.FIT["cap_outer_min"] + 0.006) - sd_val)
    if (need > 0).any():
        crest["v"] = crest["v"] + d_dir * need[:, None]
        G.recalc_normals(crest)
    paint(crest, slot="hat", fam="wool")
    shade(crest, 0.78, 1.0, y0=0.41, y1=0.63)
    return crest


def _clear_cap(part):
    import kitspec as K
    rel = part["v"] - H.C
    d_dir = rel / np.maximum(np.linalg.norm(rel, axis=1, keepdims=True), 1e-9)
    sd_val = np.array([K.fit_skull_sd(tuple(q)) for q in part["v"]])
    need = np.maximum(0.0, (K.FIT["cap_outer_min"] + 0.006) - sd_val)
    if (need > 0).any():
        part["v"] = part["v"] + d_dir * need[:, None]
        G.recalc_normals(part)
    return part


def make_beak(lod):
    """Bold proud conical cardinal beak blending smoothly into the front brim (y >= 0.218)."""
    steps = [
        ((0.0, 0.296, 0.236), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.040, 0.054, 2.0),
        ((0.0, 0.284, 0.290), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.032, 0.042, 2.0),
        ((0.0, 0.264, 0.336), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.020, 0.025, 2.0),
        ((0.0, 0.244, 0.368), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.009, 0.011, 2.0),
    ]
    if lod == 1:
        steps = [steps[0], steps[2], steps[3]]
    elif lod == 2:
        steps = [steps[0], steps[3]]
    beak, _, _ = G.loft(steps, Q(10, 7, 4), cap0=False, cap1=True)
    _clear_cap(beak)
    beak["v"][:, 1] = np.maximum(beak["v"][:, 1], 0.218)
    paint(beak, colour="carrot", fam="wool")
    shade(beak, 0.84, 1.0, y0=0.22, y1=0.33)
    return beak


def build(lod):
    dome = H.make_hood_shell(lod, seed=1001)
    crest = make_crest(lod)
    beak = make_beak(lod)
    return H.finish_hood([dome, crest, beak], lod)


def sockets():
    return {"top": (0.0, 0.635, -0.095)}
