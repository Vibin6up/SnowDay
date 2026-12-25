"""Wrought-iron winter village streetlamp (A-42): Storybook Clay cast-iron lamp post (~2.50u tall)
with snowy stepped pedestal base, fluted tapered iron column, decorative cross-arm with brass finials,
plush festive ribbon bow (`accent` slot) & pine sprig, warm glowing glass lantern dome, sweeping
pagoda iron roof cap, and drooping asymmetric snow pillow.

Grounded cleanly at y = 0.0. Class: prop_small (size <= 2.6, LOD0 <= 800, LOD1 <= 400, LOD2 <= 150)."""
import math
import numpy as np
from clay import *

ASSET = dict(id="prop_lamp_post", cls="prop_small", version=1, title="Wrought-iron winter streetlamp")


def build(lod):
    parts = []

    # 1. Soft snowy drift collar grounded around the lamp base at y = 0.0
    if lod < 2:
        drift = wobble(lathe([(0.0, 0.0), (0.36, 0.0), (0.31, 0.075), (0.18, 0.105), (0.0, 0.090)], Q(9, 6)), 0.008, 0.18, 19)
        drift["v"][:, 1] = np.maximum(drift["v"][:, 1], 0.0)
        parts.append(shade(paint(drift, "snow_lit", fam="snow"), 0.88, 1.0))

    # 2. Fluted wrought-iron pedestal & tapered streetlamp post (y = 0.0 .. 1.92)
    if lod == 0:
        post_prof = [
            (0.0, 0.0), (0.245, 0.0), (0.250, 0.055), (0.200, 0.125),
            (0.145, 0.255), (0.165, 0.305), (0.105, 0.440),
            (0.078, 0.560), (0.062, 1.380), (0.088, 1.620),
            (0.062, 1.680), (0.060, 1.840), (0.148, 1.915), (0.125, 1.945),
        ]
    elif lod == 1:
        post_prof = [
            (0.0, 0.0), (0.245, 0.025), (0.160, 0.285), (0.075, 0.540),
            (0.060, 1.620), (0.060, 1.850), (0.145, 1.930),
        ]
    else:
        post_prof = [
            (0.0, 0.0), (0.240, 0.040), (0.080, 0.520), (0.062, 1.860), (0.140, 1.930),
        ]
    post = lathe(post_prof, Q(8, 6, 4))
    parts.append(shade(paint(post, "iron", fam="metal"), 0.85, 1.0))

    # Classic lamplighter cross-bar at y = 1.64 with gleaming brass end finials
    if lod < 2:
        bar = tube([(-0.24, 1.64, 0.0), (0.24, 1.64, 0.0)], 0.022, Q(4, 3))
        parts.append(paint(bar, "iron", fam="metal"))
        if lod == 0:
            for sx in (-1, 1):
                fin = ball((sx * 0.255, 1.64, 0.0), 0.036, 5, 3)
                parts.append(paint(fin, "brass", fam="metal"))

    # 3. Festive storybook ribbon bow (`accent` slot) & pine tuck beneath the cross-bar (y = 1.61)
    knot = ball((0.0, 1.62, 0.095), (0.055, 0.050, 0.046), Q(5, 4, 3), Q(3, 2, 2))
    parts.append(paint(knot, slot="accent", fam="wool"))
    for sx in (-1, 1):
        loop = xf(ball((0.0, 0.0, 0.0), (0.115, 0.072, 0.048), Q(5, 4, 3), Q(3, 2, 2)), (sx * 0.110, 1.645, 0.092), rot=(0.0, -sx * 0.18, sx * 0.22))
        parts.append(paint(loop, slot="accent", fam="wool"))
        if lod < 2:
            rtail = tube([(sx * 0.030, 1.595, 0.096), (sx * 0.088, 1.445, 0.105), (sx * 0.118, 1.320, 0.095)], [0.038, 0.042, 0.030], Q(4, 3))
            rtail["v"][:, 2] = 0.098 + (rtail["v"][:, 2] - 0.098) * 0.45
            parts.append(paint(rtail, slot="accent", fam="wool"))
    if lod == 0:
        for sx in (-1, 1):
            sprig = xf(ball((0.0, 0.0, 0.0), (0.135, 0.048, 0.042), 4, 2), (sx * 0.105, 1.685, 0.072), rot=(0.15, 0.0, -sx * 0.25))
            parts.append(paint(sprig, "pine_light", fam="wool"))

    # 4. Warm glowing lantern dome (y = 1.93 .. 2.28)
    y0, y1 = 1.925, 2.275
    g_prof = [
        (0.110, y0), (0.155, 2.040), (0.182, 2.155), (0.172, 2.245), (0.140, y1),
    ] if lod == 0 else [
        (0.110, y0), (0.180, 2.135), (0.142, y1),
    ]
    glass = lathe(g_prof, Q(8, 6, 4))
    flame_c, glow_c, ember_c = A(*P.ROLE_RGB["flame"]), A(*P.ROLE_RGB["window_glow"]), A(*P.ROLE_RGB["ember"])
    gv = glass["v"]
    h_core = gauss(gv[:, 1], 2.10, 0.10)[:, None]
    edge_t = sstep(2.18, y1, gv[:, 1])[:, None]
    g_col = lerp(lerp(glow_c, ember_c, edge_t * 0.65), flame_c, h_core * 0.80)
    parts.append(paint(glass, g_col, fam="glow"))

    # Four slender wrought-iron lantern ribs framing the glowing glass dome (lod 0/1)
    if lod < 2:
        for k in range(4):
            a = k * math.pi * 0.5 + math.pi * 0.25
            sa, ca = math.sin(a), math.cos(a)
            rib = tube([
                (sa * 0.130, 1.920, ca * 0.130),
                (sa * 0.194, 2.145, ca * 0.194),
                (sa * 0.185, 2.275, ca * 0.185),
            ], 0.014, Q(4, 3))
            parts.append(paint(rib, "iron", fam="metal"))

    # 5. Sweeping domed iron roof cap & brass finial spire (y = 2.26 .. 2.50)
    cap_prof = [
        (0.145, 2.260), (0.245, 2.268), (0.235, 2.295), (0.165, 2.345),
        (0.088, 2.405), (0.032, 2.455), (0.045, 2.478), (0.0, 2.505),
    ] if lod == 0 else [
        (0.145, 2.260), (0.242, 2.278), (0.125, 2.385), (0.0, 2.500),
    ]
    cap = lathe(cap_prof, Q(8, 6, 4))
    parts.append(paint(cap, "iron", fam="metal"))

    # 6. Cozy asymmetric snow pillow resting on the lantern hood & drooping over one eave
    sn_cap = wobble(ball((-0.025, 2.355, 0.028), (0.215, 0.068, 0.205), Q(6, 5, 4), Q(3, 2, 2)), 0.008, 0.12, 29)
    # Gently hug the dome curve
    sv = sn_cap["v"]
    r_s = np.hypot(sv[:, 0], sv[:, 2])
    sv[:, 1] -= r_s * 0.24
    parts.append(shade(paint(sn_cap, "snow_lit", fam="snow"), 0.88, 1.0))

    if lod == 0:
        # Cozy snow puff on top of the ribbon bow
        b_sn = ball((0.0, 1.695, 0.088), (0.095, 0.036, 0.062), 4, 2)
        parts.append(paint(b_sn, "snow_lit", fam="snow"))

    p = join(parts)
    lo_y = p["v"][:, 1].min()
    if abs(lo_y) > 1e-4:
        p["v"][:, 1] -= lo_y
    bake_ao(p, ground=0.0, dist=0.35, rays=Q(26, 18, 12), strength=0.66)
    return p


def sockets():
    return {
        "light": (0.0, 2.12, 0.0),
        "top": (0.0, 2.51, 0.0),
    }
