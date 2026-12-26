"""Sculpted Storybook Clay winter rucksack: rounded main pack with overlapping top flap (crisp paired trim!),
leather straps & buckles, chunky outer zip pocket, top carry handle, and ergonomic shoulder straps hugging the
coat shoulders flush with zero gap or stubs.
Origin is the `chest` bone frame (contract 2 & 9: wear_slots.back.frame = 'chest').
Slots: accent (pack body & top flap), trim (outer pouch & flap trim), boot (leather straps & handle), metal (buckles)."""
import os
import sys
import numpy as np
from clay import *
import _rig as G

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import _pack as PK

ASSET = dict(id="pack_rucksack", cls="pack", version=2, title="Winter rucksack", slot="back")


def build(lod):
    # 1. Main pillowy rounded-box compartment tucked flush against coat spine (front face ≈ -0.130)
    seg = Q(12, 9, 6)
    body_rows = [
        (-0.210, 0.125, 0.062, -0.220),
        (-0.180, 0.152, 0.090, -0.224),
        (-0.095, 0.154, 0.096, -0.226),
        ( 0.015, 0.146, 0.092, -0.220),
        ( 0.110, 0.132, 0.082, -0.212),
        ( 0.155, 0.105, 0.058, -0.204),
    ]
    if lod == 1:
        body_rows = [body_rows[i] for i in (0, 1, 3, 5)]
    elif lod == 2:
        body_rows = [body_rows[i] for i in (0, 2, 5)]

    rings = [((0.0, y, zc), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), hd, hw, 3.2) for y, hw, hd, zc in body_rows]
    body, _, _ = G.loft(rings, seg, cap0=True, cap1=True)
    paint(body, slot="accent", fam="shell")
    paint(body, slot="boot", fam="clay", where=body["v"][:, 1] < -0.165)

    parts = [body]

    # 2. Overlapping sculpted top lid flap with razor-crisp paired trim stripe border!
    f_seg = Q(12, 8, 5)
    flap_rows = [
        (0.025, 0.148, 0.098, -0.228),
        (0.044, 0.150, 0.100, -0.228),   # crisp cream trim top
        (0.048, 0.150, 0.100, -0.228),   # crisp accent bottom
        (0.095, 0.148, 0.098, -0.224),
        (0.148, 0.136, 0.088, -0.214),
        (0.175, 0.102, 0.060, -0.202),
    ]
    if lod == 1:
        flap_rows = [flap_rows[0], flap_rows[1], flap_rows[2], flap_rows[4], flap_rows[5]]
    elif lod == 2:
        flap_rows = [flap_rows[0], flap_rows[5]]
    f_rings = [((0.0, y, zc), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), hd, hw, 3.0) for y, hw, hd, zc in flap_rows]
    flap, _, _ = G.loft(f_rings, f_seg, cap0=True, cap1=True)
    paint(flap, slot="accent", fam="wool")
    paint(flap, slot="trim", fam="wool", where=flap["v"][:, 1] <= 0.045)
    parts.append(flap)

    # 3. Chunky lower outer pocket pouch on the back face of the rucksack
    if lod < 2:
        p_rows = [
            (-0.178, 0.098, 0.028, -0.320),
            (-0.148, 0.114, 0.040, -0.324),
            (-0.070, 0.112, 0.038, -0.322),
            (-0.038, 0.092, 0.026, -0.316),
        ]
        if lod == 1:
            p_rows = [p_rows[0], p_rows[1], p_rows[3]]
        p_rings = [((0.0, y, zc), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), hd, hw, 3.0) for y, hw, hd, zc in p_rows]
        pouch, _, _ = G.loft(p_rings, Q(10, 7), cap0=True, cap1=True)
        paint(pouch, slot="trim", fam="shell")
        parts.append(pouch)

    # 4. Twin vertical leather flap straps & metal buckles
    if lod < 2:
        for sx in (1.0, -1.0):
            s_pts = [
                (sx * 0.074, 0.165, -0.232),
                (sx * 0.074, 0.125, -0.308),
                (sx * 0.074, 0.035, -0.326),
                (sx * 0.074, -0.022, -0.322),
            ]
            if lod == 1:
                s_pts = [s_pts[0], s_pts[2], s_pts[3]]
            strap = tube(s_pts, 0.015, Q(5, 4), closed=False)
            paint(strap, slot="boot", fam="clay")
            parts.append(strap)
            if lod == 0:
                bk = ball((sx * 0.074, 0.018, -0.332), (0.019, 0.016, 0.011), 6, 3)
                paint(bk, slot="metal", fam="metal")
                parts.append(bk)

    # 5. Curved top carry handle loop arching from top of pack
    if lod < 2:
        h_pts = [
            (-0.048, 0.162, -0.194),
            (-0.036, 0.212, -0.192),
            (0.000,  0.224, -0.190),
            (0.036,  0.212, -0.192),
            (0.048,  0.162, -0.194),
        ]
        if lod == 1:
            h_pts = [h_pts[0], h_pts[2], h_pts[4]]
        handle = tube(h_pts, 0.012, Q(5, 4), closed=False)
        paint(handle, slot="boot", fam="wool")
        parts.append(handle)

    # 6. Ergonomic padded shoulder straps anchored directly inside the rucksack back
    parts += PK.make_straps(lod, top_anchor=(0.074, 0.105), bot_anchor=(0.088, -0.105), slot="boot", fam="wool")

    p = join(parts)
    keep = p["ao"].copy()
    bake_ao(p, dist=0.14, rays=Q(32, 20, 12), strength=0.45)
    smooth_ao(p, 1)
    p["ao"] = p["ao"] * keep / np.maximum(keep.max(), 1e-9)
    shade(p, 0.80, 1.0, y0=-0.22, y1=0.20)
    return p


def sockets():
    return {"charm": (0.155, -0.080, -0.236)}
