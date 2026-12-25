"""South-West Park octagonal sculpted winter gazebo: cobblestone octagonal plinth with north
welcome steps, 8 cream turned columns & balustrade railings, evergreen holly garlands with
crimson bows & glowing eave fairy bulbs, steep snowy octagonal spruce roof topped with a
glowing snowy cupola, and a gleaming sculpted hanging brass town bell inside."""
import math
import numpy as np
from clay import *
from _house import *

ASSET = dict(id="prop_gazebo", cls="building", version=1, title="South-West Park winter gazebo")

R_BASE = 2.86
R_POST = 2.48
R_EAVE = 3.48
H_DECK = 0.40
H_EAVE = 3.26
H_ROOF = 1.75


def build(lod):
    parts = []
    roof_col = mixrole("pine_light", "teal", 0.32)

    # 1. Octagonal cobblestone base plinth (grounded at y = 0.0) + warm timber floor cap + north steps (-Z)
    plinth = lathe([(R_BASE + 0.08, 0.0), (R_BASE, H_DECK - 0.04), (R_BASE - 0.06, H_DECK), (0.0, H_DECK)], 8)
    parts.append(paint(plinth, "stone", fam="clay"))
    if lod < 2:
        floor_cap = disc((0, H_DECK + 0.015, 0), R_POST + 0.10, 8, (0, 1, 0))
        parts.append(paint(floor_cap, "timber_light", fam="wood"))
    # Open north welcome steps (-Z, matching park path & interactive bell side)
    parts.append(paint(sbox((0, 0.20, -(R_BASE + 0.14)), (0.95, 0.20, 0.34), "y-"), "stone"))
    if lod < 2:
        parts.append(paint(sbox((0, 0.09, -(R_BASE + 0.56)), (0.88, 0.09, 0.22), "y-"), mixrole("stone", "timber_dark", 0.20)))

    # 2. Eight cream octagonal columns + balustrade railings on the 6 enclosed sides (north -Z open!)
    for i in range(8):
        a = i * math.pi / 4.0 + math.pi / 8.0
        px, pz = math.sin(a) * R_POST, math.cos(a) * R_POST
        parts.append(paint(sbox((px, H_DECK + (H_EAVE - H_DECK) * 0.5, pz), (0.115, (H_EAVE - H_DECK) * 0.5, 0.115), "y-"),
                           "cream", fam="wood"))
        if lod < 2:
            # Carved column base plinth & capital
            parts.append(paint(sbox((px, H_DECK + 0.10, pz), (0.17, 0.10, 0.17), "y-"), "stone", fam="clay"))
            parts.append(paint(sbox((px, H_EAVE - 0.10, pz), (0.16, 0.08, 0.16)), "cream", fam="wood"))

        # Balustrades on enclosed sides (leave i=3,4 open on north -Z side so visitors walk right in)
        if i not in (3, 4):
            a_next = (i + 1) * math.pi / 4.0 + math.pi / 8.0
            mx = (math.sin(a) + math.sin(a_next)) * 0.5 * R_POST
            mz = (math.cos(a) + math.cos(a_next)) * 0.5 * R_POST
            mid_ang = a + math.pi / 8.0
            rail_w = R_POST * 2.0 * math.sin(math.pi / 8.0) - 0.14
            parts.append(paint(xf(sbox((0, 0, 0), (rail_w * 0.5, 0.065, 0.065)), (mx, H_DECK + 0.78, mz), rot=(0, mid_ang, 0)),
                               "cream", fam="wood"))
            parts.append(paint(xf(sbox((0, 0, 0), (rail_w * 0.5, 0.24, 0.036)), (mx, H_DECK + 0.42, mz), rot=(0, mid_ang, 0)),
                               "plaster", fam="wood"))

    # 3. Octagonal eave fascia ring, holiday holly garlands, crimson bows & warm fairy bulbs
    frieze = lathe([(R_EAVE, H_EAVE - 0.08), (R_EAVE + 0.05, H_EAVE + 0.12), (R_POST - 0.12, H_EAVE + 0.12), (R_POST - 0.12, H_EAVE - 0.08)], 8)
    parts.append(paint(frieze, "cream", fam="wood"))

    if lod < 2:
        n_gar = Q(16, 8)
        for i in range(n_gar):
            a = (i / n_gar) * math.pi * 2.0
            sag = abs(math.sin(a * 4.0)) * 0.11
            parts.append(paint(ball((math.sin(a) * (R_POST + 0.16), H_EAVE - 0.14 - sag, math.cos(a) * (R_POST + 0.16)),
                                    (0.18, 0.13, 0.15), Q(6, 4), 3), "pine", fam="wool"))
        # Festive crimson bows + gold centers on alternating posts
        for i in range(0, 8, Q(1, 2)):
            a = i * math.pi / 4.0 + math.pi / 8.0
            parts.append(paint(ball((math.sin(a) * (R_POST + 0.18), H_EAVE - 0.18, math.cos(a) * (R_POST + 0.18)),
                                    (0.14, 0.10, 0.10), Q(6, 4), 3), "barn_red", fam="wool"))
            if lod == 0:
                parts.append(paint(ball((math.sin(a) * (R_POST + 0.24), H_EAVE - 0.18, math.cos(a) * (R_POST + 0.24)),
                                        0.06, 5, 3), "gold", fam="metal"))

    # Warm glowing fairy bulbs tucked along the octagonal eaves
    n_bulbs = Q(12, 8, 4)
    for i in range(n_bulbs):
        a = (i / n_bulbs) * math.pi * 2.0 + math.pi / 8.0
        parts.append(bulb((math.sin(a) * (R_EAVE - 0.08), H_EAVE - 0.14, math.cos(a) * (R_EAVE - 0.08)), i, r=0.095))

    # 4. Steep octagonal evergreen roof + plush snow blanket & scalloped eave snow pillows
    r_top_y = H_EAVE + H_ROOF
    roof = lathe([(R_EAVE + 0.12, H_EAVE + 0.08), (R_EAVE * 0.62, H_EAVE + H_ROOF * 0.56), (0.86, r_top_y), (0.0, r_top_y + 0.05)], 8)
    parts.append(paint(roof, roof_col, fam="clay"))
    # Plush snow layer blanketing the upper slope
    snow_cap = lathe([(R_EAVE * 0.96, H_EAVE + 0.22), (R_EAVE * 0.60, H_EAVE + H_ROOF * 0.60), (0.88, r_top_y + 0.08), (0.0, r_top_y + 0.14)], 8)
    parts.append(paint(wobble(snow_cap, 0.035, 0.5, 19), "snow_lit", fam="snow"))
    if lod < 2:
        for i in range(8):
            a = i * math.pi / 4.0 + math.pi / 8.0
            parts.append(mound((math.sin(a) * (R_EAVE - 0.10), H_EAVE + 0.12, math.cos(a) * (R_EAVE - 0.10)),
                               (0.70, 0.22, 0.58), Q(6, 4), Q(2, 1), 10 + i, 0.03))

    # 5. Sculpted octagonal snowy cupola with glowing lantern windows & golden finial
    cup_y0 = r_top_y - 0.04
    cup_y1 = cup_y0 + 0.72
    parts.append(paint(cyl((0, cup_y0, 0), 0.74, 0.72, 8, r1=0.78), "cream", fam="wood"))
    parts.append(paint(cyl((0, cup_y0 + 0.12, 0), 0.68, 0.44, 8), "window_glow", fam="glow"))
    # Cupola snowy spire cap + brass finial
    cup_roof = lathe([(0.98, cup_y1 - 0.02), (0.58, cup_y1 + 0.42), (0.0, cup_y1 + 0.82)], 8)
    parts.append(paint(cup_roof, "snow_lit", fam="snow"))
    parts.append(paint(ball((0, cup_y1 + 0.88, 0), 0.16, Q(8, 6, 4), Q(5, 4, 3)), "brass", fam="metal"))

    # 6. Hanging sculpted BRASS TOWN BELL inside the central pavilion ceiling!
    parts.append(paint(sbox((0, H_EAVE - 0.04, 0), (0.52, 0.07, 0.09)), "iron", fam="metal"))
    parts.append(paint(cyl((0, H_EAVE - 0.48, 0), 0.045, 0.44, Q(6, 5, 4)), "iron", fam="metal"))
    bell_prof = [
        (0.0, H_EAVE - 0.44),
        (0.18, H_EAVE - 0.48),
        (0.24, H_EAVE - 0.72),
        (0.40, H_EAVE - 0.96),
        (0.44, H_EAVE - 1.02),
        (0.32, H_EAVE - 1.03),
    ] if lod < 2 else [
        (0.0, H_EAVE - 0.46),
        (0.22, H_EAVE - 0.70),
        (0.42, H_EAVE - 1.00),
    ]
    parts.append(paint(lathe(bell_prof, Q(12, 8, 6)), "brass", fam="metal"))
    parts.append(paint(ball((0, H_EAVE - 1.04, 0), 0.10, Q(7, 5, 4), Q(4, 3, 3)), "gold", fam="metal"))
    # Warm overhead ceiling lantern glow right beside the bell beam so interior feels magical at night
    parts.append(paint(ball((0, H_EAVE - 0.28, 0), 0.17, Q(7, 5, 4), Q(4, 3, 3)), "flame", fam="glow"))

    return finish(parts, ao_dist=1.2, ao_rays=Q(20, 14, 10), strength=0.58, ground=0.0, lean_amount=0.018, seed=71)


def sockets():
    return {
        "door": (0.0, H_DECK, -(R_POST + 0.10)),
        "mat": (0.0, 0.0, -(R_BASE + 0.75)),
        "wreath": (0.0, H_EAVE - 0.18, -(R_POST + 0.24)),
        "lanternL": (-1.15, H_EAVE - 0.14, -(R_EAVE - 0.15)),
        "lanternR": (1.15, H_EAVE - 0.14, -(R_EAVE - 0.15)),
        "roof": (0.0, H_EAVE + H_ROOF + 1.56, 0.0),
        "ramp": (0.0, 0.0, -(R_BASE + 0.80)),
        "landRoof": (0.0, H_EAVE + H_ROOF + 0.40, 1.4),
        "landYard": (0.0, 0.0, -(R_BASE + 1.80)),
        "lamp": (0.0, H_EAVE - 0.28, 0.0),
    }
