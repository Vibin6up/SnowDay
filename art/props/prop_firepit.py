"""Village Square stone-ring firepit (A-42): cozy Storybook Clay gathering hearth with hand-pressed
cobblestone ring dusted with snow puffs, dark charred ash bed, crossed split firewood logs,
glowing hearth ember mound, and layered warm glowing campfire flames.

Grounded cleanly at y = 0.0. Class: prop_small (size <= 2.6, LOD0 <= 800, LOD1 <= 400, LOD2 <= 150)."""
import math
import numpy as np
from clay import *

ASSET = dict(id="prop_firepit", cls="prop_small", version=1, title="Village square stone firepit")


def build(lod):
    parts = []
    R = 0.64  # stone ring centerline radius (outer diameter ~1.68u)

    # 1. Soft snowy outer hearth collar grounded at y = 0.0
    if lod < 2:
        drift_prof = [
            (0.0, 0.0), (R + 0.26, 0.0), (R + 0.22, 0.065), (R + 0.08, 0.090),
            (R - 0.14, 0.065), (0.0, 0.055),
        ]
        drift = wobble(lathe(drift_prof, Q(12, 8)), 0.010, 0.25, 17)
        drift["v"][:, 1] = np.maximum(drift["v"][:, 1], 0.0)
        parts.append(shade(paint(drift, "snow_lit", fam="snow"), 0.88, 1.0))

    # 2. Cozy river-cobble stone ring (10 plump stones at LOD0, 7 at LOD1, hexagonal curb at LOD2)
    if lod < 2:
        n_stones = Q(10, 7)
        s_base = A(*P.ROLE_RGB["stone"])
        s_dark = A(*P.ROLE_RGB["roof_slate"])
        s_warm = A(*P.ROLE_RGB["timber_dark"])
        for i in range(n_stones):
            a = i * 2.0 * math.pi / n_stones + 0.18
            # Subtle organic variation in stone size, height & tilt
            h_var = 0.155 + 0.025 * math.sin(i * 2.3)
            w_var = 0.225 + 0.022 * math.cos(i * 1.9)
            d_var = 0.165 + 0.016 * math.sin(i * 3.1)
            cx, cz = math.sin(a) * R, math.cos(a) * R
            st = ball((0.0, 0.0, 0.0), (w_var, h_var, d_var), Q(5, 4), Q(3, 2))
            st = wobble(st, 0.012, 0.14, 30 + i)
            st = xf(st, (cx, h_var * 0.72, cz), rot=(0.06 * math.sin(i), a, 0.08 * math.cos(i * 1.7)))
            st["v"][:, 1] = np.maximum(st["v"][:, 1], 0.0)
            mix_k = 0.22 + 0.20 * math.sin(i * 1.7)
            col = lerp(s_base, s_warm if i % 3 == 0 else s_dark, max(0.0, mix_k))
            parts.append(shade(paint(st, col, fam="clay"), 0.82, 1.0))
            # Cozy snow puffs perched on three stones at LOD0
            if lod == 0 and i in (1, 4, 8):
                puff = ball((cx * 1.05, h_var * 1.48, cz * 1.05), (0.125, 0.048, 0.105), 4, 2)
                parts.append(paint(puff, "snow_lit", fam="snow"))
    else:
        ring_prof = [
            (R - 0.16, 0.0), (R + 0.18, 0.0), (R + 0.16, 0.23), (R, 0.28), (R - 0.16, 0.22),
        ]
        curb = lathe(ring_prof, 7)
        parts.append(shade(paint(curb, "stone", fam="clay"), 0.80, 1.0))

    # 3. Warm glowing ember hearth mound inside the stone ring
    ember_prof = [
        (0.0, 0.06), (R - 0.10, 0.06), (R - 0.14, 0.15), (0.24, 0.22), (0.0, 0.25),
    ] if lod < 2 else [(R - 0.12, 0.08), (0.22, 0.21), (0.0, 0.24)]
    embers = wobble(lathe(ember_prof, Q(8, 6, 5)), 0.010, 0.15, 41)
    ev = embers["v"]
    r_em = np.hypot(ev[:, 0], ev[:, 2])
    hot = (1.0 - sstep(0.08, R - 0.12, r_em))[:, None]
    e_col = lerp(A(*P.ROLE_RGB["ember"]), A(*P.ROLE_RGB["window_glow"]), hot * 0.72)
    parts.append(paint(embers, e_col, fam="glow"))

    # 4. Crossed split firewood logs stacked in a cozy campfire teepee/crib
    log_specs = [
        ((-0.44, 0.15, -0.20), (0.28, 0.42, 0.16)),
        ((0.44, 0.15, -0.18), (-0.26, 0.40, 0.20)),
        ((-0.14, 0.14, 0.46), (0.16, 0.39, -0.26)),
        ((0.20, 0.14, 0.42), (-0.22, 0.38, -0.24)),
    ] if lod == 0 else [
        ((-0.42, 0.15, -0.18), (0.26, 0.41, 0.16)),
        ((0.42, 0.15, -0.18), (-0.26, 0.40, 0.18)),
        ((0.0, 0.14, 0.44), (0.02, 0.39, -0.24)),
    ] if lod == 1 else [
        ((-0.40, 0.15, -0.16), (0.24, 0.38, 0.16)),
        ((0.40, 0.15, -0.16), (-0.24, 0.38, 0.16)),
    ]
    b_out, b_in = A(*P.ROLE_RGB["bark"]), A(*P.ROLE_RGB["coal"])
    for idx, (p0, p1) in enumerate(log_specs):
        log = tube([p0, p1], [0.068, 0.056], Q(5, 4, 3))
        if lod == 0:
            log = wobble(log, 0.005, 0.12, 50 + idx)
        lv = log["v"]
        char_m = (1.0 - sstep(0.18, 0.44, np.hypot(lv[:, 0], lv[:, 2])))[:, None]
        parts.append(paint(log, lerp(b_out, b_in, char_m * 0.72), fam="wood"))

    # 5. Sculpted stylized Pixar glowing campfire flames (layered warm ember -> amber -> golden core)
    fl_outer = [
        (0.0, 0.22), (0.22, 0.28), (0.25, 0.44), (0.16, 0.62), (0.06, 0.78), (0.0, 0.88),
    ] if lod == 0 else [
        (0.0, 0.22), (0.24, 0.38), (0.13, 0.66), (0.0, 0.86),
    ]
    flame1 = lathe(fl_outer, Q(7, 5, 4), squash=(1.05, 0.92))
    fv = flame1["v"]
    # Playful storybook flame S-curve sway
    ft = np.clip((fv[:, 1] - 0.22) / 0.66, 0.0, 1.0)
    fv[:, 0] += np.sin(ft * math.pi * 1.3) * 0.055 * ft
    fv[:, 2] += np.cos(ft * math.pi * 1.1) * 0.032 * ft
    col_f = lerp(A(*P.ROLE_RGB["ember"]), A(*P.ROLE_RGB["flame"]), np.clip(ft * 1.15, 0.0, 1.0)[:, None])
    parts.append(paint(flame1, col_f, fam="glow"))

    if lod < 2:
        # Two cheerful side flame tongues licking around the logs
        for sx, sz, h_s, yaw in ((-0.15, 0.08, 0.64, 0.4), (0.14, -0.10, 0.58, -0.6)):
            f2 = lathe([(0.0, 0.22), (0.12, 0.34), (0.06, h_s * 0.84), (0.0, h_s)], Q(5, 4), c=(sx, 0.0, sz))
            ft2 = np.clip((f2["v"][:, 1] - 0.22) / max(h_s - 0.22, 0.1), 0.0, 1.0)
            f2["v"][:, 0] += sx * 0.35 * ft2
            c2 = lerp(A(*P.ROLE_RGB["ember"]), A(*P.ROLE_RGB["window_glow"]), ft2[:, None])
            parts.append(paint(f2, c2, fam="glow"))

    p = join(parts)
    lo_y = p["v"][:, 1].min()
    if abs(lo_y) > 1e-4:
        p["v"][:, 1] -= lo_y
    bake_ao(p, ground=0.0, dist=0.36, rays=Q(26, 18, 12), strength=0.66)
    return p


def sockets():
    return {
        "light": (0.0, 0.58, 0.0),
        "top": (0.0, 0.88, 0.0),
    }
