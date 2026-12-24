"""Coily hair in two afro puffs: a close cap of coils with a centre parting, and two big round puffs held by ties.
The puffs are never squashed. Open: high on the sides of the crown. Under a headphone band: they sit BEHIND the band
and the band runs over the top between them (the owner's rule). Under a hat: two low puffs under the rim."""
import numpy as np
from clay import *
import _hair as H

ASSET = H.asset("puffs", "Two puffs (coily)", "coily")
WHERE = {"open": (0.205, 0.385, -0.045, 0.108), "perch": (0.205, 0.385, -0.045, 0.108), "band": (0.170, 0.375, -0.190, 0.104), "cap": (0.150, -0.022, -0.186, 0.080)}


def puff(variant):
    x, y, z, r = WHERE[variant]
    c = A(*H.SK["centre"])
    d = A(x, y, z) - c
    dh = d / np.linalg.norm(d)
    root = c + dh * (1.0 / np.linalg.norm(dh / A(*H.SK["radii"])) + 0.020)      # where the tie sits: just off the skull, on the way to the puff
    return (x, y, z, r), tuple(root)


def build(lod, variant):
    (x, y, z, r), root = puff(variant)
    base = H.shell(0.021, face=ell((0.0, 0.040, 0.210), (0.178, 0.212, 0.212)))
    f = H.part_line(base, z0=0.15, z1=-0.20, w=0.008)
    f = cut(0.020, cut(0.012, f, H.EARS), H.NAPE)
    g = H.make(f, variant, lod, tris=(560, 250, 48), seed=41, bumpy=0.004, grain=0.05, light=0.35)
    # the puffs are made on their own so that no fitting rule ever presses them: they are placed where they are free
    lump = cut(0.004, handmade(sym(ell((x, y, z), (r, r * 0.96, r))), 0.010, 0.055, 43), lambda p: H.sd(p) + 0.012)
    pf = mesh(lump, (-0.36, -0.17, -0.36), (0.36, 0.58, 0.30), Q(700, 330, 56), vox=Q(0.0060, 0.0072, 0.0090))
    pf = fix_winding(compact(drop_hidden(pf, lambda v: H.sd(v) - 0.002, 0.004)))
    paint(pf, slot="hair", slot2="hair_light", mix=sstep(0.0, 1.0, pf["n"][:, 1] * 0.5 + 0.5) * 0.45, fam="hair")
    bake_ao(pf, dist=0.07, rays=Q(32, 24, 16), strength=0.55)
    # the puffs bounce on their ties (sway bones hairL / hairR); the close cap of coils stays on the head
    rt = A(*root)
    along = lambda v: (np.where(v[:, 0:1] > 0, v - rt, v * A(-1, 1, 1) - rt)) @ ((A(x, y, z) - rt) / np.linalg.norm(A(x, y, z) - rt))
    H.sway(pf, side=lambda v: 0.25 + 0.65 * sstep(-0.02, r * 0.9, along(v)))
    H.sway(g)
    parts = [g, pf]
    if lod < 2:
        d = A(x, y, z) - A(*root)
        ax = d / np.linalg.norm(d)
        t1 = np.cross(ax, A(0, 0, 1.0)); t1 /= np.linalg.norm(t1)
        t2 = np.cross(ax, t1)
        ring = [tuple(A(*root) + (np.cos(a) * t1 + np.sin(a) * t2) * 0.046) for a in np.linspace(0, 2 * np.pi, Q(8, 6), endpoint=False)]
        tie = tube(ring, 0.013, Q(5, 4), closed=True)
        paint(tie, slot="accent", fam="wool")
        H.sway(tie, side=lambda v: 0.25 + 0 * v[:, 0])
        parts += [tie, flipx(tie)]
    return join(parts)
