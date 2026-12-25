"""Storybook carved winter yard mailbox (A-42): cozy hand-hewn wooden post anchored in a pressed
snow drift with curved corbel brace & shelf, rounded-arch painted mailbox housing (`main` / `trim`
slots) with recessed front door & gleaming brass pull knob, cheerful upright red postal flag,
plush drooping asymmetric snow pillow cap, and tiny sparkling icicles.

Grounded cleanly at y = 0.0. Class: prop_small (size <= 2.6, LOD0 <= 800, LOD1 <= 400, LOD2 <= 150)."""
import math
import numpy as np
from clay import *

ASSET = dict(id="prop_mailbox_yard", cls="prop_small", version=1, title="Storybook winter yard mailbox")


def _soft_box(c, h, rot=None):
    """Lightweight 12-triangle soft-normal box."""
    hx, hy, hz = h
    V, N = [], []
    inv = 1.0 / math.sqrt(3.0)
    for sx in (-1, 1):
        for sy in (-1, 1):
            for sz in (-1, 1):
                V.append([sx * hx, sy * hy, sz * hz])
                N.append([sx * inv, sy * inv, sz * inv])
    T = [
        (4, 6, 7), (4, 7, 5),
        (0, 1, 3), (0, 3, 2),
        (2, 3, 7), (2, 7, 6),
        (0, 4, 5), (0, 5, 1),
        (1, 5, 7), (1, 7, 3),
        (0, 2, 6), (0, 6, 4),
    ]
    p = fix_winding(part(np.array(V, float), np.array(N, float), np.array(T, np.int64)))
    return xf(p, c, rot=rot)


def build(lod):
    parts = []

    # 1. Grounded snow drift collar around the base of the wooden post at y = 0.0
    if lod < 2:
        drift = wobble(lathe([(0.0, 0.0), (0.30, 0.0), (0.26, 0.068), (0.14, 0.105), (0.0, 0.092)], Q(9, 6)), 0.008, 0.18, 31)
        drift["v"][:, 1] = np.maximum(drift["v"][:, 1], 0.0)
        parts.append(shade(paint(drift, "snow_lit", fam="snow"), 0.88, 1.0))

    # 2. Carved hand-hewn timber post, top mounting shelf & curved corbel support brace (y = 0.0 .. 1.04)
    post_prof = [
        (0.0, 0.0), (0.108, 0.0), (0.098, 0.16), (0.088, 0.56),
        (0.096, 0.86), (0.086, 1.00), (0.0, 1.01),
    ] if lod < 2 else [
        (0.0, 0.0), (0.105, 0.02), (0.088, 1.00), (0.0, 1.00),
    ]
    post = wobble(lathe(post_prof, Q(6, 5, 4), c=(0.0, 0.0, -0.02)), 0.004, 0.25, 33)
    t_h = sstep(0.0, 0.90, post["v"][:, 1])[:, None]
    parts.append(paint(post, lerp(A(*P.ROLE_RGB["timber_dark"]), A(*P.ROLE_RGB["timber"]), t_h), fam="wood"))

    # Horizontal timber cradle shelf under the mailbox body
    shelf = _soft_box((0.0, 1.01, 0.02), (0.20, 0.032, 0.30))
    parts.append(paint(shelf, "timber_light", fam="wood"))

    # Angled storybook corbel support brace (lod 0/1)
    if lod < 2:
        brace = tube([(0.0, 0.66, 0.04), (0.0, 0.84, 0.13), (0.0, 0.99, 0.24)], 0.032, Q(5, 4))
        parts.append(paint(brace, "timber", fam="wood"))

    # 3. Classic rounded-arch storybook mailbox housing (slot `main` + `trim` accent lip)
    seg = Q(10, 7, 5)
    # Lathe cylinder along Y, rotate onto Z axis, and flatten bottom cleanly at y = 1.03
    box_prof = [
        (0.0, -0.32), (0.205, -0.32), (0.212, -0.26), (0.205, 0.26), (0.215, 0.31), (0.195, 0.32), (0.0, 0.32),
    ] if lod == 0 else [
        (0.0, -0.32), (0.208, -0.32), (0.208, 0.32), (0.0, 0.32),
    ]
    body = lathe(box_prof, seg)
    body = xf(body, rot=(math.pi * 0.5, 0.0, 0.0))
    body["v"][:, 1] = np.maximum(body["v"][:, 1], -0.145)
    body = xf(body, (0.0, 1.185, 0.02))
    if lod == 0:
        body = wobble(body, 0.004, 0.14, 37)
    bv = body["v"]
    r_front = np.hypot(bv[:, 0], bv[:, 1] - 1.185)
    trim_m = sstep(0.27, 0.31, bv[:, 2]) * sstep(0.155, 0.198, r_front) * 0.90
    paint(body, slot="main", slot2="trim", mix=trim_m, fam="clay")
    shade(body, 0.84, 1.0)
    parts.append(body)

    # Gleaming brass front pull knob & decorative back cap rivet
    knob = ball((0.0, 1.245, 0.362), (0.036, 0.036, 0.028), Q(5, 4, 3), Q(3, 2, 2))
    parts.append(paint(knob, "brass", fam="metal"))
    if lod == 0:
        # Little letter slot lip right under the knob
        slot_lip = _soft_box((0.0, 1.165, 0.348), (0.105, 0.016, 0.012))
        parts.append(paint(slot_lip, "brass", fam="metal"))

    # 4. Cheerful raised red postal flag on +X side (bright `berry`, unmistakable silhouette!)
    flag_arm = _soft_box((0.232, 1.280, 0.075), (0.014, 0.160, 0.020), rot=(-0.10, 0.0, 0.0))
    parts.append(paint(flag_arm, "berry", fam="gloss"))
    flag_tip = _soft_box((0.232, 1.400, -0.005), (0.016, 0.058, 0.095), rot=(-0.10, 0.0, 0.0))
    parts.append(paint(flag_tip, "berry", fam="gloss"))
    if lod < 2:
        rivet = ball((0.232, 1.155, 0.090), (0.024, 0.024, 0.024), Q(4, 3), 2)
        parts.append(paint(rivet, "brass", fam="metal"))

    # 5. Plush asymmetric drooping snow pillow cap on top of the arched mailbox roof
    sn = wobble(
        ball((-0.024, 1.415, 0.010), (0.245, 0.088, 0.365), Q(7, 5, 4), Q(4, 3, 2)),
        0.010, 0.16, 43,
    )
    sv = sn["v"]
    # Hug the curved arch downward on the left and right eaves
    sv[:, 1] -= (sv[:, 0] ** 2) * 1.15
    parts.append(shade(paint(sn, "snow_lit", fam="snow"), 0.88, 1.0))

    # Tiny sparkling icicles hanging off the snowy left eave at LOD0
    if lod == 0:
        for (ix, iz, ih) in ((-0.215, 0.16, 0.090), (-0.220, -0.02, 0.068), (-0.210, -0.18, 0.055)):
            ice = tube([(ix, 1.355, iz), (ix, 1.355 - ih * 0.5, iz), (ix, 1.355 - ih, iz)], [0.014, 0.009, 0.002], 3)
            parts.append(paint(ice, "ice", fam="ice"))

    p = join(parts)
    lo_y = p["v"][:, 1].min()
    if abs(lo_y) > 1e-4:
        p["v"][:, 1] -= lo_y
    bake_ao(p, ground=0.0, dist=0.35, rays=Q(26, 18, 12), strength=0.66)
    return p


def sockets():
    return {
        "top": (0.0, 1.50, 0.0),
        "hold": (0.232, 1.40, -0.005),
    }
