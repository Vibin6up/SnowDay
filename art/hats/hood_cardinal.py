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
    """Bold sweeping cardinal head crest rising proudly from the crown toward the upper back."""
    import kitspec as K
    steps = [
        ((0.0, 0.448, 0.036), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.098, 0.052, 2.3),
        ((0.0, 0.506, -0.008), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.086, 0.044, 2.2),
        ((0.0, 0.574, -0.054), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.058, 0.032, 2.1),
        ((0.0, 0.634, -0.098), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), 0.022, 0.015, 2.0),
    ]
    if lod == 1:
        steps = [steps[0], steps[1], steps[3]]
    elif lod == 2:
        steps = [steps[0], steps[3]]
    crest, _, _ = G.loft(steps, Q(10, 6, 4), cap0=False, cap1=True)
    # Keep every crest vertex safely outside cap_outer_min (0.040)
    rel = crest["v"] - H.C
    d_dir = rel / np.maximum(np.linalg.norm(rel, axis=1, keepdims=True), 1e-9)
    sd_val = np.array([K.fit_skull_sd(tuple(q)) for q in crest["v"]])
    need = np.maximum(0.0, (K.FIT["cap_outer_min"] + 0.006) - sd_val)
    if (need > 0).any():
        crest["v"] = crest["v"] + d_dir * need[:, None]
        G.recalc_normals(crest)
    paint(crest, slot="hat", fam="wool")
    paint(crest, slot="hat2", fam="wool", where=crest["v"][:, 1] > 0.545)
    shade(crest, 0.82, 1.0, y0=0.41, y1=0.64)
    parts = [crest]
    if lod == 0:
        # Smaller secondary side feather tufts tucked at the crest base for layered plumage silhouette
        tuft = ball((0.048, 0.486, -0.022), (0.026, 0.054, 0.044), 6, 4)
        tuft = xf(tuft, rot=(-0.45, 0.0, -0.22))
        paint(tuft, slot="hat", fam="wool")
        parts += [tuft, flipx(tuft)]
    return join(parts)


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
    """Chunky conical golden-orange cardinal beak perched cleanly at y >= 0.245 (well clear of brows!)."""
    steps = [
        ((0.0, 0.284, 0.252), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.030, 0.038, 2.2),
        ((0.0, 0.278, 0.290), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.021, 0.025, 2.1),
        ((0.0, 0.268, 0.318), (0.0, 1.0, 0.0), (1.0, 0.0, 0.0), 0.007, 0.008, 2.0),
    ]
    if lod == 2:
        steps = [steps[0], steps[2]]
    beak, _, _ = G.loft(steps, Q(8, 6, 4), cap0=True, cap1=True)
    _clear_cap(beak)
    paint(beak, slot="accent", fam="gloss")
    shade(beak, 0.86, 1.0, y0=0.24, y1=0.32)
    return beak


def make_mask(lod):
    """Iconic dark charcoal cardinal facial mask band arching cleanly above y = 0.242."""
    pts = [
        (-0.112, 0.278, 0.232),
        (-0.058, 0.292, 0.262),
        (0.000,  0.295, 0.268),
        (0.058,  0.292, 0.262),
        (0.112,  0.278, 0.232),
    ] if lod == 0 else [
        (-0.105, 0.278, 0.234),
        (0.000,  0.295, 0.268),
        (0.105,  0.278, 0.234),
    ]
    rads = [0.013, 0.020, 0.022, 0.020, 0.013] if lod == 0 else [0.014, 0.022, 0.014]
    band = tube(pts, rads, Q(6, 4))
    _clear_cap(band)
    paint(band, colour="coal", fam="wool")
    return band


def build(lod):
    dome = H.make_hood_shell(lod, seed=1001)
    crest = make_crest(lod)
    beak = make_beak(lod)
    parts = [dome, crest, beak]
    if lod < 2:
        parts.append(make_mask(lod))
    return H.finish_hood(parts, lod)


def sockets():
    return {"top": (0.0, 0.635, -0.095)}
