"""The starry northern-lights observatory: a twilight-indigo astronomical dome house banded with burnished brass trim,
warm and aurora-lit brass porthole windows, a snow-dusted observation gallery, and a subtly rotating (`move1`)
northern-lights dome with a brass telescope peeking skyward and a crescent-star weather vane on its crown.
Walls are slot main, brass trim slot trim, dome shell slot legs, aurora accent & door slot accent."""
import math
import numpy as np
import clay
from clay import *
from _house import *
from _theme import *

ASSET = dict(
    id="theme_observatory",
    cls="building",
    version=1,
    title="Starry observatory",
    theme=dict(
        palette=dict(main="#2D4074", trim="#E3B44B", legs="#3A6E8C", accent="#5DF2B4", fluff="#EBF4FF"),
        recolour=["main", "trim", "legs", "accent"],
    ),
)

WING_H = 4.15                                # side observatory study wings height
DRUM_Y0 = 3.75                               # central drum rises cleanly above the front door & wings!
DRUM_TOP = 5.15                              # gallery cornice height where the dome sits
DRUM_R = 3.10                                # central drum radius
DRUM_Z = -0.25                               # central drum z offset (keeps front door at z=2.5 completely clear)
DOME_R = 3.08                                # dome radius
DOME_PEAK = DRUM_TOP + DOME_R                # ~8.23


def _star_finial(c, r=0.42):
    """A glowing brass-and-gold celestial star atop the observatory vane."""
    import home_roof
    st = home_roof.star_part(c, r, depth=0.09, points=5, inner=0.45)
    cc, ce = A(*P.ROLE_RGB["flame"]), A(*P.ROLE_RGB["gold"])
    d = np.linalg.norm(st["v"][:, :2] - A(c[0], c[1]), axis=1) / r
    return paint(st, lambda v: lerp(cc, ce, np.clip(d, 0, 1)[:, None] * 0.7), fam="glow")


def _dome_assembly(lod):
    """The rotating northern-lights observatory dome, brass rib bands, telescope barrel, and celestial vane (move1)."""
    out = []
    seg = Q(20, 12, 8)
    rings = Q(8, 5, 3)
    # 1. Hemispherical dome shell with glowing northern-lights ribbon bands & twilight indigo-teal gradient
    prof = [(DOME_R * 1.03, DRUM_TOP - 0.04), (DOME_R * 1.03, DRUM_TOP + 0.14)]
    for j in range(1, rings + 1):
        th = (math.pi * 0.5) * j / rings
        prof.append((DOME_R * math.cos(th), DRUM_TOP + 0.12 + (DOME_R - 0.12) * math.sin(th)))
    prof[-1] = (0.0, DOME_PEAK)
    dm = lathe(prof, seg, (0.0, 0.0, DRUM_Z))
    v = dm["v"]
    t = np.clip((v[:, 1] - DRUM_TOP) / DOME_R, 0.0, 1.0)
    sw = 0.08 + 0.30 * t ** 1.2 + 0.10 * np.sin(np.arctan2(v[:, 0], v[:, 2] - DRUM_Z) * 3.0 + t * 4.0)
    paint(dm, slot="legs", slot2="fluff", mix=np.clip(sw, 0.0, 0.72), fam="clay")
    out.append(dm)

    # 2. Glowing northern-lights ribbon band wrapping cleanly proud around the dome mid-section (own glow mesh)
    if lod < 2:
        ang_s = Q(20, 12)
        th0, th1 = 0.34, 0.56
        rb_prof = [
            ((DOME_R + 0.07) * math.cos(th0), DRUM_TOP + 0.12 + (DOME_R - 0.05) * math.sin(th0)),
            ((DOME_R + 0.07) * math.cos(th1), DRUM_TOP + 0.12 + (DOME_R - 0.05) * math.sin(th1)),
        ]
        rb = lathe(rb_prof, ang_s, (0.0, 0.0, DRUM_Z))
        rv = rb["v"]
        a_rb = np.arctan2(rv[:, 0], rv[:, 2] - DRUM_Z)
        c_g, c_v = A(*P.ROLE_RGB["aurora_green"]), A(*P.ROLE_RGB["aurora_violet"])
        mix_a = (0.5 + 0.5 * np.sin(a_rb * 2.0 - 0.5))[:, None]
        rb["ao"][:] = 1.0
        out.append(paint(rb, lambda vv: lerp(c_g, c_v, mix_a), fam="glow"))

    # 3. Brass dome base gear-ring & arched shutter-slit rails
    ring_b = lathe([(DOME_R * 1.08, DRUM_TOP - 0.06), (DOME_R * 1.11, DRUM_TOP + 0.08), (DOME_R * 1.04, DRUM_TOP + 0.22)], seg, (0.0, 0.0, DRUM_Z))
    out.append(paint(ring_b, slot="trim", fam="metal"))

    # Twin brass arch ribs framing the shutter opening facing +Z (rotating with the dome!)
    if lod < 2:
        n_rib = Q(9, 5)
        for sx in (-1, 1):
            pts = []
            for j in range(n_rib):
                th = 0.08 + (math.pi * 0.48) * j / (n_rib - 1)
                rr = DOME_R + 0.06
                pts.append((sx * 0.54, DRUM_TOP + 0.14 + rr * math.sin(th), DRUM_Z + math.sqrt(max(rr * rr - 0.54 * 0.54, 0.1)) * math.cos(th)))
            out.append(paint(tube(pts, 0.11, Q(6, 4)), slot="trim", fam="metal"))
        # Recessed dark slit panel between the ribs
        slit = sbox((0.0, DRUM_TOP + 1.75, DRUM_Z + DOME_R * 0.72), (0.44, 1.35, 0.22), "z-", rot=(-0.55, 0, 0))
        out.append(paint(slit, "night_blue", fam="clay"))

    # 4. Brass telescope barrel extending skyward out of the shutter slit!
    # Tilted up 34 degrees toward +Z/+Y from inside the dome
    tp0 = (0.0, DRUM_TOP + 1.55, DRUM_Z + 1.45)
    tp1 = (0.0, DRUM_TOP + 3.05, DRUM_Z + 3.65)
    t_dir = A(*tp1) - A(*tp0)
    t_len = float(np.linalg.norm(t_dir))
    t_prof = [(0.34, 0.0), (0.36, t_len * 0.62), (0.44, t_len * 0.66), (0.46, t_len * 0.96), (0.40, t_len)]
    scope = lathe(t_prof, Q(10, 7, 5))
    scope = face_to(scope, t_dir / t_len, tp0)
    out.append(paint(scope, slot="trim", fam="metal"))
    # Glowing sky-blue glass objective lens at the tip of the telescope
    out.append(paint(disc(tp1, 0.37, Q(10, 7, 5), tuple(t_dir / t_len)), "ice", fam="glow"))
    if lod == 0:
        # Brass collar ring around the barrel
        collar = face_to(lathe([(0.49, t_len * 0.62), (0.50, t_len * 0.74), (0.45, t_len * 0.76)], 10), t_dir / t_len, tp0)
        out.append(paint(collar, "brass", fam="metal"))

    # 5. Celestial brass spire & weather vane + glowing star finial on the dome crown
    vy0 = DOME_PEAK - 0.10
    out.append(paint(cyl((0.0, vy0, DRUM_Z), 0.09, 1.75, Q(6, 5, 4), 0.05), slot="trim", fam="metal"))
    out.append(paint(ball((0.0, vy0 + 0.16, DRUM_Z), 0.32, Q(8, 6, 4), Q(5, 4, 3)), slot="trim", fam="metal"))
    if lod < 2:
        # Crossed celestial vane arrow & crescent moon bar
        out.append(paint(span((-1.05, vy0 + 1.10, DRUM_Z), (1.05, vy0 + 1.10, DRUM_Z), 0.08, 0.08, 0.02), slot="trim", fam="metal"))
        out.append(paint(spike((0.88, vy0 + 1.10, DRUM_Z), (1.38, vy0 + 1.10, DRUM_Z), 0.16, 4), "gold", fam="metal"))
        out.append(paint(ball((-1.05, vy0 + 1.10, DRUM_Z), (0.20, 0.24, 0.08), 6, 4), "aurora_green", fam="glow"))
    out.append(_star_finial((0.0, vy0 + 1.85, DRUM_Z), r=0.44))
    return join(flat(out))


def build(lod):
    parts = lot()

    # 1. Heavy stone observatory plinth
    parts.append(paint(box((0, 0.30, 0), (HX + 0.20, 0.30, HZ + 0.20), 0.08, "y-"), "stone"))

    # 2. Twin flanking twilight-indigo study wings (keeping HX=5.0, HZ=2.5 flush with the front door!)
    wing_h = WING_H - 0.55
    body = box((0, 0.55 + wing_h * 0.5, 0), (HX, wing_h * 0.5, HZ), 0.12 if lod < 2 else 0.0, "y- y+")
    k = 0.04 + 0.10 * noise(body["v"] * A(0.6, 0.8, 0.6), 1.1, 13)
    parts.append(paint(body, slot="main", slot2="fluff", mix=k, fam="clay"))

    # Brass cornice molding & corner pilasters on the wing walls
    parts.append(paint(box((0, WING_H + 0.08, 0), (HX + 0.24, 0.14, HZ + 0.24), 0.05), slot="trim", fam="metal"))
    if lod < 2:
        for sx in (-1, 1):
            parts.append(paint(box((sx * (HX + 0.02), 0.55 + wing_h * 0.5, HZ + 0.02), (0.20, wing_h * 0.5, 0.20), 0.04, "y- y+"), slot="trim", fam="metal"))
        # Plush snow pillows resting on the left & right wing roofs
        for sx in (-1, 1):
            parts.append(mound((sx * 3.85, WING_H + 0.18, 0.0), (1.35, 0.34, 2.25), Q(9, 6), Q(3, 2), 20 + sx, 0.04))
    else:
        for sx in (-1, 1):
            parts.append(paint(sbox((sx * 3.85, WING_H + 0.28, 0.0), (1.25, 0.16, 2.05), "y-"), "snow_lit", fam="snow"))

    # 3. Central cylindrical astronomical tower drum rising through the wings up to the dome gallery
    seg = Q(20, 12, 8)
    drum = lathe([(DRUM_R * 1.04, DRUM_Y0), (DRUM_R, DRUM_TOP - 0.35), (DRUM_R * 1.16, DRUM_TOP - 0.12), (DRUM_R * 1.16, DRUM_TOP)], seg, (0.0, 0.0, DRUM_Z))
    kd = 0.04 + 0.08 * noise(drum["v"] * A(0.5, 1.2, 0.5), 1.0, 29)
    parts.append(paint(drum, slot="main", slot2="fluff", mix=kd, fam="clay"))

    # Brass gallery ring & observation balcony railing around the top of the drum
    parts.append(paint(lathe([(DRUM_R * 1.14, DRUM_TOP - 0.18), (DRUM_R * 1.22, DRUM_TOP - 0.06), (DRUM_R * 1.18, DRUM_TOP + 0.05)], seg, (0.0, 0.0, DRUM_Z)), slot="trim", fam="metal"))
    if lod < 2:
        n_post = Q(12, 8)
        rr_g = DRUM_R * 1.14
        rail_pts = [(rr_g * math.sin(a), DRUM_TOP + 0.58, DRUM_Z + rr_g * math.cos(a)) for a in np.linspace(0, 2 * math.pi, n_post, endpoint=False)]
        parts.append(paint(tube(rail_pts, 0.065, Q(5, 4), closed=True), slot="trim", fam="metal"))
        for a in np.linspace(0, 2 * math.pi, n_post, endpoint=False):
            parts.append(paint(cyl((rr_g * math.sin(a), DRUM_TOP, DRUM_Z + rr_g * math.cos(a)), 0.055, 0.58, 4), slot="trim", fam="metal"))

    # 4. Brass-rimmed porthole windows!
    # Two big cozy warm portholes on the front wings
    for sx in (-1, 1):
        c_front = (sx * 3.25, 2.28, HZ + 0.04)
        parts += round_window(c_front, 0.74, seg=Q(14, 10, 6), cool=False, slot="trim", frame=0.18)
        if lod == 0:
            # Brass porthole rivets around the outer bezel
            for k in range(6):
                a = k * math.pi / 3.0 + 0.25
                parts.append(paint(ball((c_front[0] + math.cos(a) * 0.83, c_front[1] + math.sin(a) * 0.83, c_front[2] + 0.14), 0.05, 5, 3), "brass", fam="metal"))
        # Side wall portholes
        if lod < 2:
            parts += round_window((sx * (HX + 0.04), 2.28, 0.0), 0.62, n=(sx, 0, 0), seg=Q(10, 7), cool=False, slot="trim", frame=0.15)

    # Upper observatory drum aurora-lit portholes (glowing cool northern-lights cyan/ice!)
    if lod < 2:
        for ang in (-0.82, 0.0, 0.82):
            px = (DRUM_R + 0.02) * math.sin(ang)
            pz = DRUM_Z + (DRUM_R + 0.02) * math.cos(ang)
            if ang == 0.0:
                # Center upper window sits nicely above the door at y = 4.42
                parts += round_window((0.0, 4.42, pz), 0.46, n=(0, 0, 1), seg=Q(10, 7), cool=True, slot="trim", frame=0.12)
            else:
                parts += round_window((px, 4.42, pz), 0.42, n=(math.sin(ang), 0, math.cos(ang)), seg=Q(10, 7), cool=True, slot="trim", frame=0.12)

    # 5. Celestial brass door arch + porch astrolabe lamp bollards on deck outer corners (leaves yard_0 / yard_1 open!)
    parts.append(paint(box((0.0, DECK_Y + 2.78, HZ + 0.12), (1.08, 0.14, 0.14), 0.04, "z-"), slot="trim", fam="metal"))
    if lod < 2:
        # Glowing aurora crescent ornament above door arch
        parts.append(paint(ball((0.0, DECK_Y + 3.12, HZ + 0.14), (0.34, 0.22, 0.10), Q(8, 6), Q(4, 3)), "aurora_green", fam="glow"))
    for sx in (-1, 1):
        bx, bz = sx * 2.95, 5.32
        parts.append(paint(cyl((bx, DECK_Y, bz), 0.15, 1.38, Q(8, 6, 4), 0.12), "iron", fam="metal"))
        parts.append(paint(ball((bx, DECK_Y + 1.54, bz), 0.24, Q(8, 6, 4), Q(5, 4, 3)), "aurora_green", fam="glow"))
        if lod < 2:
            # Brass astrolabe ring encircling each porch globe lamp
            ring_p = [(bx + 0.34 * math.cos(a), DECK_Y + 1.54 + 0.34 * math.sin(a), bz) for a in np.linspace(0, 2 * math.pi, Q(10, 7), endpoint=False)]
            parts.append(paint(tube(ring_p, 0.035, 4, closed=True), slot="trim", fam="metal"))

    # 6. Rotating starry northern-lights dome + telescope + vane (move1)
    parts.append(mover(_dome_assembly(lod), 1))

    # 7. Ground snow drifts
    parts += drifts(4, 73)
    return finish(parts, ao_dist=1.2, lean_amount=0.0, seed=79, strength=0.48)


def motion():
    return {"move1": dict(kind="spin", pivot=[0.0, DRUM_TOP, DRUM_Z], axis=[0, 1, 0], period=24.0, phase=0.0)}


def sockets():
    return theme_sockets(
        DOME_PEAK + 1.9,
        WING_H + 0.08,
        HZ + 0.22,
        lamps=[(-2.95, DECK_Y + 1.54, 5.32), (2.95, DECK_Y + 1.54, 5.32)],
        windows=[(-3.25, 2.28, HZ + 0.06), (3.25, 2.28, HZ + 0.06), (0.0, 4.42, DRUM_Z + DRUM_R + 0.05)],
        chimney=None,
        land=(3.85, WING_H + 0.50, -0.2),
        lights_half=5.05,
    )
