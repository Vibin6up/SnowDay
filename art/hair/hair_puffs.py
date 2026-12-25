"""Coily hair in two afro puffs: a sculpted cap of coils with a crisp centre parting, subtle radiating parting ridges,
temple wisps, and two plush cloud-like puffs held by plump scrunchies.
The puffs are never squashed. Open: high on the sides of the crown. Under a headphone band: they sit BEHIND the band
and the band runs over the top between them (the owner's rule). Under a hat: two low puffs under the rim."""
import numpy as np
from clay import *
import _hair as H

ASSET = H.asset("puffs", "Two puffs (coily)", "coily")
WHERE = {"open": (0.208, 0.386, -0.044, 0.106), "perch": (0.208, 0.386, -0.044, 0.106), "band": (0.172, 0.376, -0.194, 0.102), "cap": (0.154, -0.024, -0.186, 0.080)}


def puff(variant):
    x, y, z, r = WHERE[variant]
    c = A(*H.SK["centre"])
    d = A(x, y, z) - c
    dh = d / np.linalg.norm(d)
    root = c + dh * (1.0 / np.linalg.norm(dh / A(*H.SK["radii"])) + 0.020)      # where the tie sits: just off the skull, on the way to the puff
    return (x, y, z, r), tuple(root)


def puff_field(x, y, z, r):
    """Organic multi-lobe cloud-cushion puff (softer and livelier than a plain sphere)."""
    core = ell((x, y, z), (r * 1.02, r * 0.96, r * 0.98))
    lobe1 = ell((x + r * 0.24, y + r * 0.22, z + r * 0.10), (r * 0.72, r * 0.70, r * 0.70))
    lobe2 = ell((x - r * 0.16, y + r * 0.26, z - r * 0.18), (r * 0.68, r * 0.66, r * 0.68))
    lobe3 = ell((x + r * 0.14, y - r * 0.18, z - r * 0.22), (r * 0.66, r * 0.64, r * 0.66))
    return sym(U(0.018, core, lobe1, lobe2, lobe3))


def build(lod, variant):
    (x, y, z, r), root = puff(variant)
    base = H.shell(0.022, face=ell((0.0, 0.042, 0.212), (0.178, 0.212, 0.212)))
    wisps = sym(H.temple_wisp(x=0.170, y0=0.214, y1=0.108, z0=0.132, z1=0.118, r0=0.020, r1=0.011))
    f = U(0.010, base, wisps)
    f = H.part_line(f, z0=0.16, z1=-0.20, w=0.010)
    # Subtle radiating twist/braid partings flowing from the hairline toward the puff roots (0 extra tris)
    sym_pts = [(0.024, 0.340, 0.158), (0.095, 0.365, 0.088), (0.155, 0.345, -0.005)]
    f = H.clump_groove(f, sym_pts, r=0.0075, k=0.005)
    f = H.clump_groove(f, [(-p[0], p[1], p[2]) for p in sym_pts], r=0.0075, k=0.005)
    f = H.clump_groove(f, [(0.058, 0.298, 0.172), (0.128, 0.306, 0.104), (0.182, 0.275, 0.015)], r=0.0075, k=0.005)
    f = H.clump_groove(f, [(-0.058, 0.298, 0.172), (-0.128, 0.306, 0.104), (-0.182, 0.275, 0.015)], r=0.0075, k=0.005)
    f = cut(0.020, cut(0.012, f, H.EARS), H.NAPE)
    # Keep total tris <= baseline so winter + puffs.cap + hat_wool preserves extra headroom!
    g = H.make(f, variant, lod, tris=(530, 238, 46), seed=41, bumpy=0.0042, grain=0.052, light=0.48, ao_strength=0.72)
    # the puffs are made on their own so that no fitting rule ever presses them: they are placed where they are free
    lump = cut(0.004, handmade(puff_field(x, y, z, r), 0.011, 0.048, 43), lambda p: H.sd(p) + 0.012)
    pf = mesh(lump, (-0.36, -0.17, -0.36), (0.36, 0.58, 0.30), Q(680, 320, 54), vox=Q(0.0060, 0.0072, 0.0090))
    pf = fix_winding(compact(drop_hidden(pf, lambda v: H.sd(v) - 0.002, 0.004)))
    paint(pf, slot="hair", fam="hair")
    bake_ao(pf, dist=0.07, rays=Q(32, 24, 16), strength=0.68)
    pf["ao"] = np.maximum(pf["ao"], 0.38)
    up_mix = np.clip(sstep(-0.2, 0.9, pf["n"][:, 1]) * sstep(0.55, 0.95, pf["ao"]), 0, 1) * 0.58
    paint(pf, slot="hair", slot2="hair_light", mix=up_mix, fam="hair")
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
        # Plump cozy scrunchie tie that reads clearly from front and 3/4 views (same seg/ring counts = 0 extra tris!)
        ring = [tuple(A(*root) + (np.cos(a) * t1 + np.sin(a) * t2) * 0.048) for a in np.linspace(0, 2 * np.pi, Q(8, 6), endpoint=False)]
        tie = tube(ring, 0.017, Q(5, 4), closed=True)
        paint(tie, slot="accent", fam="wool")
        shade(tie, 0.78, 1.0)
        H.sway(tie, side=lambda v: 0.25 + 0 * v[:, 0])
        parts += [tie, flipx(tie)]
    return join(parts)
