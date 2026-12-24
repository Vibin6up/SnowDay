"""The toy workshop: the whole house is a pile of giant toys. Three building blocks stand in a row (the door is in
the middle one, and the letters on the other two are the lit windows), a ring-stack toy rises from the middle as the
spire, a toy train runs round and round it on a track on the roof, a teddy bear sits on one end with its legs over the
edge, a jack-in-the-box nods out of a box on the other, and a brass wind-up key as tall as the door turns in the side
wall. Blocks are slot main, trim and legs, the box and the engine slot accent."""
import math
import numpy as np
import clay
from clay import *
from _house import *
from _theme import *

ASSET = dict(id="theme_workshop", cls="building", version=2, title="Toy workshop",
             theme=dict(palette=dict(main="#D9584A", trim="#FFF0D2", legs="#2E9D6B", accent="#3B7BD9", fluff="#FFF3E4"), recolour=["main", "trim", "legs", "accent"]))
H = 3.5                                      # the top of the three blocks: the train's floor
BW = HX / 3                                  # half a block
TRACK = 2.05
RING = (0.0, H, 0.0)
KEY = (HX + 1.15, 2.15, 0.0)
JACK = (-3.72, H + 2.1, -0.15)               # the top of the box the jack nods out of
TED = (3.62, H, 0.35)
LET_Y = 1.98


def block(c, h, slot, yaw=0.0, drop="y-", r=0.16):
    b = box((0, 0, 0), h, r, drop)
    b = turn(b, yaw, (0, 0, 0))
    b["v"] += A(*c)
    return paint(b, slot=slot, slot2="fluff", mix=0.06, fam="gloss")


def lit(p):
    p["ao"][:] = 1.0
    return paint(p, "flame", fam="glow")


def letters(lod):
    """A on the left block and B on the right: thick lit strokes, so the letters are the windows."""
    z, t = HZ + 0.05, 0.06
    out = []
    ax = -2 * BW
    for sx in (-1, 1):
        out.append(lit(span((ax + sx * 0.72, LET_Y - 0.85, z), (ax + sx * 0.10, LET_Y + 0.85, z), 0.34, t, 0.0)))
    out.append(lit(sbox((ax, LET_Y - 0.28, z), (0.46, 0.15, t / 2))))
    bx = 2 * BW
    out.append(lit(sbox((bx - 0.52, LET_Y, z), (0.17, 0.85, t / 2))))
    for (yy, w) in ((0.70, 0.36), (0.0, 0.44), (-0.70, 0.44)):
        out.append(lit(sbox((bx - 0.35 + w, LET_Y + yy, z), (w, 0.15, t / 2))))
    out.append(lit(sbox((bx + 0.40, LET_Y + 0.36, z), (0.16, 0.30, t / 2))))
    out.append(lit(sbox((bx + 0.56, LET_Y - 0.36, z), (0.16, 0.30, t / 2))))
    return out


def train(lod):
    """An engine and two trucks on the round track, noses along the track. One moving piece that turns about RING."""
    S = 1.45
    out = []

    def place(parts, a):
        p = join(flat(parts))
        p["v"] *= S
        p = turn(p, a + math.pi, (0, 0, 0))                       # nose along the way it runs
        p["v"] += A(TRACK * math.sin(a), H + 0.07, TRACK * math.cos(a))
        return p

    def wheels(xs, r=0.15):
        w = []
        for x in xs if lod < 2 else ():
            for sz in (-1, 1):
                w.append(paint(disc((x, r, sz * 0.26), r, Q(8, 6, 4), (0, 0, sz)), "coal", fam="gloss"))
                if lod == 0:
                    w.append(paint(disc((x, r, sz * 0.265), r * 0.45, 5, (0, 0, sz)), "gold", fam="metal"))
        return w
    eng = [paint(sbox((0, 0.24, 0), (0.56, 0.07, 0.24)), "coal")]
    bo = lathe([(0.0, 0.0), (0.23, 0.02), (0.23, 0.66), (0.13, 0.72), (0.0, 0.72)], Q(8, 6, 5))
    eng.append(paint(xf(bo, (0.56, 0.52, 0), rot=(0, 0, math.pi / 2)), slot="accent", fam="gloss"))
    eng.append(paint(box((-0.32, 0.64, 0), (0.24, 0.34, 0.25), 0.03, "y-"), slot="accent", fam="gloss"))
    eng.append(paint(sbox((-0.32, 1.01, 0), (0.31, 0.04, 0.30)), "berry", fam="gloss"))
    eng.append(paint(lathe([(0.07, 0.72), (0.07, 0.92), (0.13, 1.04), (0.0, 1.04)], Q(6, 5, 4), (0.36, 0, 0)), "berry", fam="gloss"))
    if lod < 2:
        eng.append(paint(ball((0.10, 0.78, 0), 0.08, 5, 3), "gold", fam="metal"))
        for sz in (-1, 1):
            eng.append(lit(sbox((-0.32, 0.74, sz * 0.255), (0.12, 0.11, 0.01))))
        eng.append(mound((0.36, 1.03, 0), (0.12, 0.08, 0.12), 5, 2, 3, 0.01))
    eng += wheels((-0.34, 0.02, 0.36))
    out.append(place(eng, 0.0))
    for k, (colr, load) in enumerate((("gold", "berry"), ("leaf", "sky_blue"))):
        car = [paint(box((0, 0.40, 0), (0.40, 0.20, 0.25), 0.03, "y-"), colr, fam="gloss")]
        car.append(paint(ball((0.0, 0.66, 0), (0.25, 0.22, 0.19), Q(7, 5, 4), Q(4, 3, 2)), load, fam="gloss"))
        if lod < 2:
            car.append(paint(ball((0.0, 0.86, 0), 0.09, 5, 3), "gold", fam="gloss"))
        car += wheels((-0.24, 0.24))
        out.append(place(car, -0.70 * (k + 1)))
    return join(out)


def teddy(lod):
    x, y, z = TED
    br = mixrole("timber_light", "timber", 0.45)
    pale = mixrole("cream", "timber_light", 0.25)
    sg, rg = Q(10, 8, 5), Q(6, 4, 3)
    out = [paint(ball((x, y + 0.98, z), (0.98, 1.05, 0.86), sg, rg), br, fam="wool"),
           paint(ball((x, y + 2.42, z + 0.08), (0.80, 0.72, 0.72), sg, rg), br, fam="wool"),
           paint(ball((x, y + 2.26, z + 0.72), (0.36, 0.28, 0.24), Q(8, 6, 4), Q(4, 3, 2)), pale, fam="wool")]
    for sx in (-1, 1):
        out.append(paint(ball((x + sx * 0.62, y + 3.02, z + 0.02), (0.30, 0.30, 0.16), Q(7, 6, 4), Q(4, 3, 2)), br, fam="wool"))
        out.append(paint(ball((x + sx * 0.60, y + 0.42, z + 1.05), (0.40, 0.40, 0.72), Q(8, 6, 4), Q(4, 3, 2)), br, fam="wool"))          # legs over the edge
        out.append(paint(ball((x + sx * 1.04, y + 1.30, z + 0.35), (0.32, 0.62, 0.36), Q(7, 6, 4), Q(4, 3, 2)), br, fam="wool"))         # arms
        if lod < 2:
            out.append(paint(disc((x + sx * 0.60, y + 0.42, z + 1.775), 0.27, 7), pale, fam="wool"))
            out.append(paint(ball((x + sx * 0.30, y + 2.56, z + 0.72), 0.09, 6, 3), "ink", fam="gloss"))
            out.append(paint(disc((x + sx * 0.62, y + 3.02, z + 0.185), 0.17, 6), pale, fam="wool"))
    out.append(paint(ball((x, y + 2.36, z + 0.95), (0.13, 0.10, 0.08), 6, 3), "ink", fam="gloss"))
    if lod < 2:
        out.append(paint(ball((x, y + 1.02, z + 0.50), (0.60, 0.66, 0.42), Q(8, 6), Q(4, 3)), pale, fam="wool"))
        bow = [(x - 0.42, y + 1.86, z + 0.70), (x + 0.42, y + 1.86, z + 0.70)]
        for bx_ in bow:
            out.append(paint(ball(bx_, (0.30, 0.20, 0.10), 6, 3), "berry", fam="wool"))
        out.append(mound((x, y + 3.10, z + 0.05), (0.46, 0.16, 0.40), Q(7, 5), 2, 5, 0.02))
    return out


def jack(lod):
    """The clown who nods out of the box: a spring, a ruff, a round head, a pointed hat. One moving piece (bob)."""
    x, y, z = JACK
    out = [paint(lathe([(0.20 + 0.10 * (i % 2), 0.16 * i) for i in range(Q(7, 5, 3))], Q(7, 5, 4), (x, y - 0.05, z)), "tin", fam="metal"),
           paint(lathe([(0.0, 0.0), (0.74, 0.02), (0.78, 0.14), (0.0, 0.22)], Q(10, 7, 5), (x, y + 0.82, z)), "gold", fam="wool"),
           paint(ball((x, y + 1.50, z), 0.62, Q(10, 8, 5), Q(6, 4, 3)), "cream", fam="clay"),
           paint(lathe([(0.60, 0.0), (0.0, 1.45)], Q(8, 6, 5), (x, y + 1.84, z)), "berry", fam="wool")]
    if lod < 2:
        out.append(paint(ball((x, y + 3.32, z), 0.20, Q(6, 5), Q(4, 3)), "gold", fam="wool"))
        out.append(paint(ball((x, y + 1.46, z + 0.62), 0.15, Q(6, 5), Q(4, 3)), "berry", fam="gloss"))
    if lod < 2:
        for sx in (-1, 1):
            out.append(paint(ball((x + sx * 0.24, y + 1.66, z + 0.55), (0.07, 0.10, 0.05), 5, 3), "ink", fam="gloss"))
            out.append(paint(ball((x + sx * 0.38, y + 1.38, z + 0.46), 0.11, 5, 3), "rose", fam="clay"))
        out.append(mound((x, y + 2.75, z), (0.26, 0.5, 0.26), 6, 2, 9, 0.02))
    return join(out)


def build(lod):
    parts = lot() + drifts(2, 80)
    # three giant blocks: the house
    for i, slot in enumerate(("main", "trim", "legs")):
        cx = (i - 1) * 2 * BW
        parts.append(block((cx, H / 2, 0), (BW - 0.02, H / 2, HZ), slot))
        if lod < 2 and i != 1:                                   # the raised border every toy block has
            for (c, h) in (((cx, LET_Y + 1.22, HZ + 0.05), (1.36, 0.11, 0.05)), ((cx, LET_Y - 1.22, HZ + 0.05), (1.36, 0.11, 0.05)),
                           ((cx - 1.25, LET_Y, HZ + 0.05), (0.11, 1.11, 0.05)), ((cx + 1.25, LET_Y, HZ + 0.05), (0.11, 1.11, 0.05))):
                parts.append(paint(sbox(c, h, "z-"), slot=slot, slot2="fluff", mix=0.55, fam="gloss"))
    parts += letters(lod)
    if lod < 2:                                                  # a striped awning board over the door
        parts.append(paint(box((0, 3.02, HZ + 0.12), (1.05, 0.17, 0.10), 0.04, "z-"), slot="accent", fam="gloss"))
        for k in range(Q(3, 0)):
            parts.append(paint(ball((-0.6 + 0.6 * k, 3.02, HZ + 0.24), 0.10, 6, 3), "gold", fam="glow"))
    # the track and the ring-stack toy in the middle of it
    parts.append(paint(lathe([(TRACK - 0.36, H - 0.02), (TRACK - 0.36, H + 0.06), (TRACK + 0.36, H + 0.06), (TRACK + 0.36, H - 0.02)], Q(20, 12, 8), (0, 0, 0)), "timber_dark", fam="wood"))
    if lod == 2:
        parts.pop()
    if lod == 0:
        for rr in (TRACK - 0.24, TRACK + 0.24):
            parts.append(paint(lathe([(rr - 0.04, H + 0.06), (rr - 0.04, H + 0.10), (rr + 0.04, H + 0.10), (rr + 0.04, H + 0.06)], 20), "tin", fam="metal"))
    parts.append(paint(cyl((0, H, 0), 0.18, 4.6, Q(6, 5, 4)), "timber_light", fam="wood"))
    for k, colr in enumerate(("berry", "gold", "leaf", "sky_blue", "rose")):
        R = 1.52 - 0.23 * k
        parts.append(paint(ball((0, H + 0.42 + k * 0.80, 0), (R, 0.42, R), Q(12, 9, 6), Q(5, 4, 3)), colr, fam="gloss"))
    parts.append(paint(ball((0, H + 4.55, 0), 0.50, Q(9, 7, 5), Q(5, 4, 3)), "barn_red", fam="gloss"))
    if lod < 2:
        parts.append(mound((0, H + 4.92, 0), (0.36, 0.2, 0.36), 7, 2, 4, 0.02))
    parts.append(mover(train(lod), 1))
    # the wind-up key in the side wall: a shaft and two brass loops
    kx, ky, kz = KEY
    sh = lathe([(0.17, 0.0), (0.17, 1.2), (0.0, 1.2)], Q(7, 5, 4))
    key = [paint(xf(sh, (HX + 1.25, ky, kz), rot=(0, 0, math.pi / 2)), "tin", fam="metal")]
    for sy in (-1, 1):
        n = Q(10, 7, 5)
        ring = [(kx + 0.80 + 0.50 * math.cos(a), ky + sy * (0.92 + 0.78 * math.sin(a)), kz) for a in np.linspace(0, 2 * math.pi, n, endpoint=False)]
        key.append(paint(tube(ring, 0.17, Q(6, 5, 3), closed=True), "brass", fam="metal"))
    parts.append(mover(join(key), 2))
    parts.append(xf(paint(lathe([(0.42, 0.0), (0.34, 0.12), (0.0, 0.12)], Q(8, 6, 4)), "timber_dark"), (HX, ky, kz), rot=(0, 0, -math.pi / 2)))
    # the jack-in-the-box on the left block
    jx, jy, jz = JACK
    parts.append(block((jx, H + 1.05, jz), (1.05, 1.05, 1.05), "accent", 0.16))
    lid = xf(box((0, 1.0, 0), (1.05, 1.0, 0.07), 0.03), rot=(-0.42, 0, 0))                     # the lid, thrown open at the back
    lid = turn(lid, 0.16, (0, 0, 0))
    lid["v"] += A(jx - 0.17, jy - 0.05, jz - 1.05)
    parts.append(paint(lid, slot="accent", slot2="fluff", mix=0.06, fam="gloss"))
    if lod < 2:
        st = turn(disc((0, 0, 1.07), 0.55, 5), 0.16, (0, 0, 0))
        st["v"] += A(jx, H + 1.05, jz)
        st["ao"][:] = 1.0
        parts.append(paint(st, "gold", fam="glow"))
    parts.append(mover(jack(lod), 3))
    parts += teddy(lod)
    # snow on the blocks
    if lod < 2:
        for i, (c, r) in enumerate((((-1.3, H - 0.02, 2.0), (1.1, 0.2, 0.5)), ((1.5, H - 0.02, 2.05), (0.9, 0.18, 0.42)), ((-4.6, H - 0.02, 1.9), (0.42, 0.2, 0.6)),
                                    ((4.75, H - 0.02, -1.6), (0.3, 0.2, 0.8)), ((-2.2, H - 0.02, -2.1), (1.0, 0.22, 0.4)))[:Q(5, 3)]):
            parts.append(mound(c, r, Q(8, 6), 2, 20 + i, 0.03))
    return finish(parts, ao_dist=1.2, lean_amount=0.0, seed=59, strength=0.5)


def motion():
    return {"move1": dict(kind="spin", pivot=list(RING), axis=[0, -1, 0], period=9.0, phase=0.0),
            "move2": dict(kind="spin", pivot=list(KEY), axis=[1, 0, 0], period=5.0, phase=0.0),
            "move3": dict(kind="bob", pivot=[JACK[0], JACK[1] + 1.0, JACK[2]], axis=[0, 1, 0], amount=0.22, period=1.7, phase=0.0)}


def sockets():
    return theme_sockets(H + 5.1, H - 0.08, HZ + 0.14, windows=[(-2 * BW, LET_Y, HZ), (2 * BW, LET_Y, HZ)], chimney=None, land=(1.9, H + 0.05, -1.9), lights_half=4.85)
