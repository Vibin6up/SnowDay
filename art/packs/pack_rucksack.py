"""Sculpted Storybook Clay winter rucksack: rounded main pack with overlapping top flap, leather straps & buckles,
chunky outer zip pocket, top carry handle, and contoured shoulder straps hugging the coat shoulders.
Origin is the `chest` bone frame (contract 2 & 9: wear_slots.back.frame = 'chest', sitting snugly on the back socket
at (0, +0.04, -0.150) in chest-local space so it fits coat_puffer, coat_parka, and coat_varsity cleanly).
Slots: accent (pack body & top flap), trim (outer pouch & flap trim), boot (leather straps & handle), metal (buckles)."""
import numpy as np
from clay import *
import _rig as G

ASSET = dict(id="pack_rucksack", cls="pack", version=1, title="Winter rucksack", slot="back")


def build(lod):
    # Chest bone sits at (0, 1.10, 0) in g23 root space; coat back sits around z = -0.155.
    # 1. Main pillowy rounded-box compartment (slightly wider at base, gently tapered toward top)
    seg = Q(14, 10, 6)
    body_rows = [
        (-0.220, 0.125, 0.060, -0.238),
        (-0.190, 0.152, 0.088, -0.242),
        (-0.100, 0.154, 0.094, -0.245),
        (0.015,  0.146, 0.090, -0.242),
        (0.110,  0.132, 0.080, -0.236),
        (0.155,  0.105, 0.056, -0.228),
    ]
    if lod == 1:
        body_rows = [body_rows[i] for i in (0, 1, 3, 5)]
    elif lod == 2:
        body_rows = [body_rows[i] for i in (0, 2, 5)]

    rings = [((0.0, y, zc), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), hd, hw, 3.2) for y, hw, hd, zc in body_rows]
    body, _, _ = G.loft(rings, seg, cap0=True, cap1=True)
    paint(body, slot="accent", fam="shell")
    # Leather-reinforced bottom scuff base (boot slot)
    paint(body, slot="boot", fam="clay", where=body["v"][:, 1] < -0.165)

    parts = [body]

    # 2. Overlapping sculpted top lid flap draping over upper back of the pack
    f_seg = Q(12, 8, 5)
    flap_rows = [
        (0.025, 0.148, 0.096, -0.248),
        (0.085, 0.150, 0.098, -0.246),
        (0.148, 0.136, 0.086, -0.236),
        (0.175, 0.102, 0.058, -0.224),
    ]
    if lod == 1:
        flap_rows = [flap_rows[0], flap_rows[2], flap_rows[3]]
    elif lod == 2:
        flap_rows = [flap_rows[0], flap_rows[3]]
    f_rings = [((0.0, y, zc), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), hd, hw, 3.0) for y, hw, hd, zc in flap_rows]
    flap, _, _ = G.loft(f_rings, f_seg, cap0=True, cap1=True)
    paint(flap, slot="accent", fam="wool")
    paint(flap, slot="trim", fam="wool", where=flap["v"][:, 1] < 0.042)
    parts.append(flap)

    # 3. Chunky lower outer pocket pouch on the back face of the rucksack
    if lod < 2:
        p_rows = [
            (-0.185, 0.098, 0.028, -0.340),
            (-0.155, 0.114, 0.040, -0.344),
            (-0.075, 0.112, 0.038, -0.342),
            (-0.042, 0.092, 0.026, -0.336),
        ]
        if lod == 1:
            p_rows = [p_rows[0], p_rows[1], p_rows[3]]
        p_rings = [((0.0, y, zc), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), hd, hw, 3.0) for y, hw, hd, zc in p_rows]
        pouch, _, _ = G.loft(p_rings, Q(10, 7), cap0=True, cap1=True)
        paint(pouch, slot="trim", fam="shell")
        parts.append(pouch)

    # 4. Twin vertical leather flap straps & metal buckles (lod0 & lod1 straps, lod0 buckles)
    if lod < 2:
        for sx in (1.0, -1.0):
            s_pts = [
                (sx * 0.074, 0.165, -0.255),
                (sx * 0.074, 0.125, -0.330),
                (sx * 0.074, 0.035, -0.346),
                (sx * 0.074, -0.025, -0.342),
            ]
            if lod == 1:
                s_pts = [s_pts[0], s_pts[2], s_pts[3]]
            strap = tube(s_pts, 0.015, Q(5, 4), closed=False)
            # Flatten strap gently against the back face
            paint(strap, slot="boot", fam="clay")
            parts.append(strap)
            if lod == 0:
                bk = ball((sx * 0.074, 0.015, -0.352), (0.019, 0.016, 0.011), 6, 3)
                paint(bk, slot="metal", fam="metal")
                parts.append(bk)

    # 5. Curved top carry handle loop arching from top of pack
    if lod < 2:
        h_pts = [
            (-0.048, 0.162, -0.215),
            (-0.036, 0.212, -0.212),
            (0.000,  0.224, -0.210),
            (0.036,  0.212, -0.212),
            (0.048,  0.162, -0.215),
        ]
        if lod == 1:
            h_pts = [h_pts[0], h_pts[2], h_pts[4]]
        handle = tube(h_pts, 0.012, Q(5, 4), closed=False)
        paint(handle, slot="boot", fam="wool")
        parts.append(handle)

    # 6. Contoured padded shoulder straps arcing over the coat shoulders (visible from front Closet view too!)
    # Coat puffer/parka/varsity shoulder at y_chest=+0.17 is at x=0.125, z_front=+0.085; chest front at y_chest=+0.05 is z=+0.125
    st_pts = [
        (0.098,  0.130, -0.165),
        (0.118,  0.184, -0.065),
        (0.128,  0.168,  0.055),
        (0.136,  0.088,  0.138),
        (0.146, -0.015,  0.155),
        (0.172, -0.115,  0.045),
        (0.152, -0.155, -0.165),
    ]
    if lod == 1:
        st_pts = [st_pts[i] for i in (0, 1, 3, 5, 6)]
    elif lod == 2:
        st_pts = [st_pts[i] for i in (0, 2, 4, 6)]
    s_l = tube(st_pts, Q(0.018, 0.017, 0.016), Q(6, 4, 3), closed=False)
    paint(s_l, slot="boot", fam="wool")
    parts += [s_l, flipx(s_l)]

    p = join(parts)
    keep = p["ao"].copy()
    bake_ao(p, dist=0.14, rays=Q(32, 20, 12), strength=0.45)
    smooth_ao(p, 1)
    p["ao"] = p["ao"] * keep / np.maximum(keep.max(), 1e-9)
    shade(p, 0.80, 1.0, y0=-0.23, y1=0.20)
    return p


def sockets():
    return {"charm": (0.155, -0.080, -0.255)}
