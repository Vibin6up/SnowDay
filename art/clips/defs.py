"""defs.py: the kid's clips, written as poses over time (see rig.py for the words a pose is written in).

How the motion is made to feel alive (and where to look when changing a clip):
  anticipation   a move starts with a small move the other way (the dip before a jump, the draw back before a throw)
  overlap        parts arrive one after another: hips, then chest, then head; shoulder, elbow, wrist. Written as a
                 later time for the further part (`t - 0.04`), and by the sway springs for hair, scarf and pack
  arcs           arms are swung from the shoulder (never slid along a line); feet lift on a curve
  weight         the hips drop when a foot takes the load and when the body lands; a move ends with a small settle
  offset timing  left and right never do the same thing on the same key
Every clip that is not a loop starts from, and hands back, a pose another clip starts from (`next` names it).
"""
import math

import kitspec as K
import rig as R

CLIPS = []
F = 1.0 / 15.0                  # one key at the usual rate
RIG = [R.G23]                   # the band a clip is being worked out for (make.py sets it; most clips never look)


def clip(name, pack, dur, loop=False, fps=15, **kw):
    def reg(fn):
        CLIPS.append(dict(name=name, pack=pack, dur=dur, loop=loop, fps=fps, fn=fn, **kw))
        return fn
    return reg


# ---------------------------------------------------------------------------------------------------------------
# Curves
# ---------------------------------------------------------------------------------------------------------------
def clamp(u, a=0.0, b=1.0): return a if u < a else b if u > b else u
def sm(u): u = clamp(u); return u * u * (3 - 2 * u)                    # ease in and out
def seg(t, a, b): return sm((t - a) / (b - a))                         # 0 before a, 1 after b
def bump(t, a, b, c, d): return seg(t, a, b) * (1 - seg(t, c, d))      # up between a and b, down between c and d
def lerp(a, b, u): return a + (b - a) * u
def wave(t, period, shift=0.0): return math.sin(2 * math.pi * (t / period - shift))


def spl(t, keys):
    """A smooth curve through (time, value) keys that never overshoots a key (values may be numbers or tuples).
    It flows through a key that lies between a lower and a higher one, and rests at a key that is a turning point."""
    if isinstance(keys[0][1], (tuple, list)):
        return tuple(spl(t, [(k[0], k[1][i]) for k in keys]) for i in range(len(keys[0][1])))
    if t <= keys[0][0]:
        return float(keys[0][1])
    if t >= keys[-1][0]:
        return float(keys[-1][1])
    n = len(keys)
    d = [(keys[i + 1][1] - keys[i][1]) / (keys[i + 1][0] - keys[i][0]) for i in range(n - 1)]
    m = [0.0] * n
    for i in range(1, n - 1):
        if d[i - 1] * d[i] > 0:
            m[i] = 2 * d[i - 1] * d[i] / (d[i - 1] + d[i])
    for i in range(n - 1):
        if keys[i][0] <= t <= keys[i + 1][0]:
            h = keys[i + 1][0] - keys[i][0]
            u = (t - keys[i][0]) / h
            return ((2 * u ** 3 - 3 * u ** 2 + 1) * keys[i][1] + (u ** 3 - 2 * u ** 2 + u) * h * m[i]
                    + (-2 * u ** 3 + 3 * u ** 2) * keys[i + 1][1] + (u ** 3 - u ** 2) * h * m[i + 1])


def mixv(a, b, u):
    if isinstance(a, dict):
        return {k: mixv(a.get(k, 0.0 if not isinstance(b.get(k), (tuple, list, dict)) else type(b[k])()), b.get(k, a.get(k)), u) if k in a and k in b
                else (a[k] if k in a else b[k]) for k in set(a) | set(b)}
    if isinstance(a, (tuple, list)):
        n = max(len(a), len(b))
        a, b = tuple(a) + (0.0,) * (n - len(a)), tuple(b) + (0.0,) * (n - len(b))
        return tuple(mixv(x, y, u) for x, y in zip(a, b))
    return a + (b - a) * u


def mix(A, B, u):
    """Blend two pose descriptions written with the same words (an arm swung in both, or reaching in both)."""
    if u <= 0:
        return A
    if u >= 1:
        return B
    out = {}
    for k in set(A) | set(B):
        a, b = A.get(k), B.get(k)
        if a is None or b is None:
            z = b if a is None else a
            zero = {kk: (tuple(0.0 for _ in vv) if isinstance(vv, tuple) else 0.0) for kk, vv in z.items()} if isinstance(z, dict) else tuple(0.0 for _ in z)
            a, b = (zero, b) if a is None else (a, zero)
        if isinstance(a, dict) and (("to" in a) != ("to" in b)):
            raise ValueError(f"mix: {k} is swung in one pose and reaching in the other")
        out[k] = mixv(a, b, u)
    return out


def arm(side=-13.0, fwd=3.0, twist=0.0, bend=14.0, hand=(0.0, 0.0, 0.0)):
    return dict(side=side, fwd=fwd, twist=twist, bend=bend, hand=hand)


def face(name, w=1.0):
    return {k: v * w for k, v in K.EXPRESSIONS[name].items()}


def faces(*parts):
    """Blend of expressions: faces(("smile", 0.4), ("surprised", 0.6))."""
    out = {}
    for name, w in parts:
        for k, v in (K.EXPRESSIONS[name] if isinstance(name, str) else name).items():
            out[k] = out.get(k, 0.0) + v * w
    return {k: clamp(v) for k, v in out.items()}


def blink(t, at, shapes):
    """A blink at time `at`: shut in one key, open over two."""
    v = bump(t, at - 0.06, at, at + 0.04, at + 0.16)
    if v > 0:
        shapes["x_blinkL"] = shapes["x_blinkR"] = v
    return shapes


def stand():
    """The pose every clip leaves from and comes home to: weight on both feet, knees not locked, arms a little bent."""
    return dict(hips=(0.0, -0.010, 0.0), footL=(0.012, 0.0, 0.0, 0.0, 7.0), footR=(-0.012, 0.0, 0.0, 0.0, -7.0),
                armL=arm(), armR=arm(), head=(-1.0, 0.0, 0.0), shapes=face("neutral"))


R.HOME[0] = stand()


# ---------------------------------------------------------------------------------------------------------------
# Steps
# ---------------------------------------------------------------------------------------------------------------
WALK = 0.70                     # how far one walk cycle carries a grade 2-3 kid


def _pivot(pitch, piv):
    """How far the ankle moves when the foot rolls by `pitch` about its heel or the ball of the foot -> (dy, dz)."""
    y, z = -piv[1], -piv[2]
    p = math.radians(pitch)
    return y * math.cos(p) - z * math.sin(p) - y, y * math.sin(p) + z * math.cos(p) - z


def step(ph, duty, stride, lift, strike=-14.0, toe=28.0, kick=6.0):
    """One foot of a gait at phase 0..1 (0 = this heel meets the ground) -> (dz, dy, pitch, fy, fz) of the ankle.
    On the ground the foot goes back at the ground's own speed, rolling on at the heel and off at the ball
    (fy, fz: the part of the ankle's move that comes from that roll, see rig.py)."""
    ph %= 1.0
    a = stride * duty / 2
    if ph < duty:
        u = ph / duty
        zc = a * (1 - 2 * u)
        if u < 0.16:
            p, piv = strike * (1 - sm(u / 0.16)), R.HEEL
        elif u > 0.58:
            p, piv = toe * sm((u - 0.58) / 0.42), R.BALL
        else:
            return zc, 0.0, 0.0, 0.0, 0.0
        dy, dz = _pivot(p, piv)
        return zc, 0.0, p, dy, dz
    u = (ph - duty) / (1 - duty)
    dy0, dz0 = _pivot(toe, R.BALL)
    dy1, dz1 = _pivot(strike, R.HEEL)
    v = -2 * a / duty * (1 - duty)                                    # the ground's speed, so the foot leaves and lands without a jerk
    z = (2 * u ** 3 - 3 * u ** 2 + 1) * -a + (u ** 3 - 2 * u ** 2 + u) * v + (-2 * u ** 3 + 3 * u ** 2) * a + (u ** 3 - u ** 2) * v
    p = spl(u, [(0.0, toe), (0.22, toe + kick), (0.72, strike - 5.0), (1.0, strike)])
    return z, lift * math.sin(math.pi * u ** 0.75), p, lerp(dy0, dy1, sm(u)), lerp(dz0, dz1, sm(u))


def walk_pose(ph, stride=WALK, amount=1.0):
    """The walk at phase 0..1 (0 = left heel down). `amount` fades the swing of the body in and out for start and stop."""
    c, s = math.cos(2 * math.pi * ph), math.sin(2 * math.pi * ph)
    c2 = math.cos(2 * math.pi * (ph - 0.045))                         # the chest answers the hips a moment later
    s2 = math.sin(2 * math.pi * (ph - 0.045))
    c3 = math.cos(2 * math.pi * (ph - 0.085))                         # head & neck overlap behind chest
    s3 = math.sin(2 * math.pi * (ph - 0.085))
    bounce = math.cos(4 * math.pi * (ph - 0.055))
    P = stand()
    zl, yl, pl, al, bl = step(ph, 0.60, stride, 0.105, strike=-16.0, toe=34.0, kick=13.0)
    zr, yr, pr, ar, br = step(ph + 0.5, 0.60, stride, 0.105, strike=-16.0, toe=34.0, kick=13.0)
    P["footL"], P["footR"] = (0.012, yl, zl, pl, 7.0, al, bl), (-0.012, yr, zr, pr, -7.0, ar, br)        # the same width and toe-out as standing: a foot never shuffles between the two
    # Joyful buoyant bounce + livelier lateral hip weight-shift & figure-8 roll
    P["hips"] = (0.025 * math.sin(2 * math.pi * (ph - 0.02)) * amount, -0.040 - 0.026 * bounce * amount, 0.008 * math.cos(4 * math.pi * (ph - 0.03)) * amount)
    P["hips_r"] = ((4.5 + 1.8 * bounce) * amount, -10.5 * c * amount, 5.5 * math.sin(2 * math.pi * (ph - 0.035)) * amount)
    P["spine"] = ((1.2 - 1.5 * bounce) * amount, 7.5 * c2 * amount, -2.8 * s2 * amount)
    P["chest"] = ((2.2 - 2.6 * math.cos(4 * math.pi * (ph - 0.09))) * amount, 11.0 * c2 * amount, -2.6 * s2 * amount)
    P["neck"] = (-2.0 * amount + 1.4 * math.cos(4 * math.pi * (ph - 0.11)) * amount, -3.5 * c3 * amount, 0.8 * s3 * amount)
    P["head"] = (-4.0 * amount + 3.2 * math.cos(4 * math.pi * (ph - 0.14)) * amount - 1.0, -5.0 * c3 * amount, 2.2 * s3 * amount)
    for sd, o, sg in (("L", 0.0, 1.0), ("R", 0.5, -1.0)):
        q = ph + o
        sw = -math.cos(2 * math.pi * (q - 0.04))                      # this arm is forward when the other leg is
        el = -math.cos(2 * math.pi * (q - 0.115))                     # soft elbow follow-through behind shoulder
        ha = -math.cos(2 * math.pi * (q - 0.195))                     # playful wrist lag behind elbow
        side_flare = 3.2 * max(0.0, -sw) + 1.6 * (0.5 - 0.5 * bounce)
        P["arm" + sd] = arm(side=-10.5 + side_flare * amount, fwd=3.0 + (4.0 + 44.0 * sw) * amount, twist=-6.0 * sw * amount,
                            bend=14.0 + (18.0 + 23.0 * el) * amount, hand=(16.0 * ha * amount, 4.0 * sg * el * amount, 0.0))
        P["shoulder" + sd] = ((1.5 + 2.2 * math.cos(4 * math.pi * (q - 0.09))) * amount, 8.5 * sw * amount)
    P["shapes"] = faces(("neutral", 1.0 - 0.45 * amount), ("smile", 0.55 * amount))
    return P


@clip("walk", "clips_core", 1.0, loop=True, speed=WALK, note="in place: move the kid at speed x the band's leg scale x the playback rate")
def walk(t):
    return walk_pose(t / 1.0)


def run_pose(ph, stride=1.34):
    c, s = math.cos(2 * math.pi * ph), math.sin(2 * math.pi * ph)
    c2, s2 = math.cos(2 * math.pi * (ph - 0.045)), math.sin(2 * math.pi * (ph - 0.045))
    c3, s3 = math.cos(2 * math.pi * (ph - 0.09)), math.sin(2 * math.pi * (ph - 0.09))
    duty = 0.34
    bounce = math.cos(4 * math.pi * (ph - duty / 2))
    P = stand()
    zl, yl, pl, al, bl = step(ph, duty, stride, 0.235, strike=-6.0, toe=42.0, kick=27.0)
    zr, yr, pr, ar, br = step(ph + 0.5, duty, stride, 0.235, strike=-6.0, toe=42.0, kick=27.0)
    P["footL"], P["footR"] = (0.0, yl, zl + 0.02, pl, 2.0, al, bl), (0.0, yr, zr + 0.02, pr, -2.0, ar, br)
    # Buoyant joyful flight arc + lively lateral weight shift & snappy forward lean
    P["hips"] = (0.018 * math.sin(2 * math.pi * (ph - 0.05)), -0.072 - 0.044 * bounce, 0.012 * math.cos(4 * math.pi * (ph - 0.06)))
    P["hips_r"] = (10.5 + 2.5 * bounce, -12.0 * c, 4.2 * s)
    P["spine"] = (3.5 - 2.0 * bounce, 9.0 * c2, -2.5 * s2)
    P["chest"] = (4.5 - 3.8 * math.cos(4 * math.pi * (ph - 0.10)), 12.5 * c2, -2.4 * s2)
    P["neck"] = (-6.0 + 1.8 * math.cos(4 * math.pi * (ph - 0.12)), -4.0 * c3, 0.8 * s3)
    P["head"] = (-10.0 + 3.2 * math.cos(4 * math.pi * (ph - 0.15)), -6.0 * c3, 1.8 * s3)
    for sd, o, sg in (("L", 0.0, 1.0), ("R", 0.5, -1.0)):
        q = ph + o
        sw = -math.cos(2 * math.pi * (q - 0.03))
        el = -math.cos(2 * math.pi * (q - 0.105))
        ha = -math.cos(2 * math.pi * (q - 0.185))
        P["arm" + sd] = arm(side=-11.5 + 7.5 * max(0.0, -sw) + 2.0 * (0.5 - 0.5 * bounce), fwd=3.0 + 48.0 * sw, twist=-8.0 * sw,
                            bend=80.0 + 24.0 * el, hand=(15.0 * ha, 3.0 * sg * el, 0.0))
        P["shoulder" + sd] = (3.5 + 2.5 * math.cos(4 * math.pi * (q - 0.08)), 9.5 * sw)
    P["shapes"] = faces(("happy", 0.72), ("smile", 0.28))
    return P


@clip("run", "clips_core", 0.6, loop=True, fps=30, speed=1.34 / 0.6, note="in place; both feet are off the ground twice a cycle")
def run(t):
    return run_pose(t / 0.6)


@clip("start", "clips_core", 6 * F, next="walk", travel_by=("R", "ball"), note="stand to walk: a small sink, then the first step; move the kid along `travel` (it ends at the walk's speed)")
def start(t):
    d = 6 * F
    # the walk is entered at phase 0.80 (the left foot in the air, about to land) and left at phase 0 = the loop's first key
    W = walk_pose(0.80 + t * t / (2 * d), amount=seg(t, 0.03, d))       # the steps speed up evenly, to the walk's own pace at the last key
    S = stand()
    dip = bump(t, 0.0, 0.09, 0.11, 0.24)
    S["hips"] = (-0.016 * dip, -0.010 - 0.030 * dip, -0.014 * dip)      # crisp anticipation sink & lean onto right foot
    S["chest"] = (4.0 * bump(t, 0.05, 0.18, 0.22, d), 0.0, 0.0)
    S["head"] = (-1.0 - 3.5 * bump(t, 0.04, 0.16, 0.20, d), 0.0, 0.0)
    S["armL"] = arm(side=-10.0, fwd=3.0 - 6.0 * dip, bend=16.0 + 6.0 * dip)
    S["armR"] = arm(side=-10.0, fwd=3.0 + 5.0 * dip, bend=16.0 + 5.0 * dip)
    P = mix(S, W, seg(t, 0.04, d - 0.03))
    f = W["footL"]                                                     # the left foot is lifted first, then carried forward
    P["footL"] = (f[0], f[1] * seg(t, 0.0, 0.10), f[2] * seg(t, 0.07, 0.24), f[3] * seg(t, 0.05, 0.2), f[4], f[5] * seg(t, 0.06, 0.22), f[6] * seg(t, 0.06, 0.22))
    return P


@clip("stop", "clips_core", 7 * F, next="idle", travel_by=("L", "ball"), note="walk to stand, entered just after the left heel lands (walk phase 0.1): the right foot comes up beside it, the body rocks forward and settles; move the kid along `travel`")
def stop(t):
    d = 7 * F
    ds = d * 0.7
    tt = min(t, ds)
    W = walk_pose(0.10 + tt - tt * tt / (2 * ds), amount=1 - seg(t, 0.0, d * 0.75))      # the steps slow evenly from the walk's own pace to nothing
    S = stand()
    rock = bump(t, 0.05, 0.21, 0.23, d)
    settle = bump(t, 0.26, 0.35, 0.36, d)
    S["hips"] = (0.0, -0.010 - 0.022 * rock + 0.004 * settle, 0.018 * rock)
    S["chest"] = (6.0 * rock - 2.0 * settle, 0.0, 0.0)
    S["head"] = (-1.0 - 4.5 * bump(t, 0.09, 0.26, 0.28, d) + 2.0 * settle, 0.0, 0.0)
    S["armL"] = arm(side=-10.0 + 3.0 * rock, fwd=3.0 + 14.0 * bump(t, 0.07, 0.25, 0.27, d), bend=14.0 + 10.0 * rock, hand=(8.0 * rock, 0.0, 0.0))
    S["armR"] = arm(side=-10.0 + 2.5 * rock, fwd=3.0 + 11.0 * bump(t, 0.11, 0.29, 0.31, d), bend=14.0 + 9.0 * rock, hand=(7.0 * rock, 0.0, 0.0))
    P = mix(W, S, seg(t, 0.06, d * 0.72))
    uz = seg(t, 0.03, 0.24)                                            # both feet are where they will stand before the right one comes down
    P["footL"] = mixv(W["footL"], S["footL"], uz)
    fr = mixv(W["footR"], S["footR"], uz)
    P["footR"] = fr[:1] + (W["footR"][1] * (1 - seg(t, 0.20, 0.34)),) + fr[2:]
    return P


def _roty(p, deg):
    a = math.radians(deg)
    return (p[0] * math.cos(a) + p[2] * math.sin(a), p[1], -p[0] * math.sin(a) + p[2] * math.cos(a))


@clip("turn_l", "clips_core", 9 * F, turn=90.0, next="idle", note="a quarter turn to the kid's left in two steps: turn the kid evenly by `turn` degrees over the clip; play mirrored for a turn to the right")
def turn_l(t):
    d, ang = 9 * F, 90.0
    psi = ang * t / d                                                  # how far the game has turned the kid so far
    P = stand()
    def foot(dx, yaw0, a, b):
        u = sm((t - a - 0.035) / (b - a - 0.07))                       # the step turns the foot's place by the whole angle; before and after it, the place stays where it is in the world
        lift = 0.088 * math.sin(math.pi * clamp((t - a) / (b - a))) ** 0.7
        return (dx, lift, 0.0, 7.0 * math.sin(math.pi * clamp((t - a) / (b - a))) ** 2, yaw0 + ang * u - psi, 0.0, 0.0, ang * u - psi)
    P["footL"] = foot(0.012, 7.0, 0.03, 0.30)                          # the inside foot goes first
    P["footR"] = foot(-0.012, -7.0, 0.30, d - 0.03)
    step_bob = math.sin(math.pi * t / d) ** 2
    step_pop = math.sin(2 * math.pi * clamp(t / d)) ** 2
    P["hips"] = (0.020 * bump(t, 0.25, 0.4, 0.45, d) - 0.022 * bump(t, 0.0, 0.10, 0.2, 0.32), -0.036 - 0.018 * step_bob + 0.014 * step_pop + 0.026 * seg(t, d - 0.15, d), 0.0)
    lead = bump(t, 0.0, 0.13, 0.26, d - 0.04)                          # the eyes and head go first, the chest after them
    P["hips_r"] = (2.5 * step_bob, -7.0 * bump(t, 0.06, 0.22, 0.32, d), -3.2 * bump(t, 0.04, 0.20, 0.30, d))
    P["spine"] = (2.0 * lead, 5.5 * bump(t, 0.03, 0.18, 0.28, d - 0.02), -1.5 * lead)
    P["chest"] = (3.5 * lead, 13.0 * bump(t, 0.04, 0.20, 0.30, d - 0.02), -2.5 * lead)
    P["neck"] = (-1.5 * lead, 10.0 * lead, -1.5 * lead)
    P["head"] = (-2.5 * lead - 1.0, 26.0 * lead, -5.5 * lead)
    P["gaze"] = (12.0 * bump(t, 0.0, 0.08, 0.22, 0.42), 2.0 * lead)
    P["armL"] = arm(side=-10.0 + 10.0 * lead, fwd=3.0 - 13.0 * lead, bend=16.0 + 12.0 * lead, hand=(8.0 * lead, 0.0, 0.0))
    P["armR"] = arm(side=-10.0 + 8.0 * lead, fwd=3.0 + 18.0 * bump(t, 0.06, 0.22, 0.34, d), bend=16.0 + 15.0 * lead, hand=(10.0 * bump(t, 0.09, 0.25, 0.38, d), 0.0, 0.0))
    P["shoulderL"] = (3.0 * lead, -4.0 * lead)
    P["shoulderR"] = (4.0 * lead, 6.0 * lead)
    P["shapes"] = faces(("neutral", 1.0 - 0.55 * lead), ("smile", 0.55 * lead))
    return P


# ---------------------------------------------------------------------------------------------------------------
# Standing clips
# ---------------------------------------------------------------------------------------------------------------
@clip("idle", "clips_core", 3.2, loop=True, fps=7.5, note="one breath and one blink; the game may add its own blinks")
def idle(t):
    P = stand()
    # Warm organic double-harmonic breath + gentle curious weight shift & soft head tilt
    br = 0.5 - 0.5 * math.cos(2 * math.pi * t / 3.2)
    br_late = 0.5 - 0.5 * math.cos(2 * math.pi * (t - 0.24) / 3.2)
    br_arm = 0.5 - 0.5 * math.cos(2 * math.pi * (t - 0.36) / 3.2)
    sw = wave(t, 3.2, 0.08)
    sw2 = wave(t, 3.2, 0.22)
    bob = 0.5 - 0.5 * math.cos(4 * math.pi * t / 3.2)
    peek = bump(t, 0.85, 1.30, 1.85, 2.35) - 0.65 * bump(t, 2.25, 2.55, 2.80, 3.10)
    P["hips"] = (0.018 * sw, -0.014 - 0.009 * br - 0.005 * bob, 0.004 * sw2)
    P["hips_r"] = (1.0 * br, 2.2 * sw, 2.4 * sw)
    P["spine"] = (-2.6 * br + 0.8 * bob, -1.8 * sw, -1.8 * sw2)
    P["chest"] = (-4.2 * br, 2.8 * sw2 + 2.0 * peek, -1.2 * sw2)
    P["neck"] = (1.8 * br_late, 2.4 * peek, -1.4 * sw2)
    P["head"] = (-1.0 + 3.0 * br_late - 2.2 * abs(peek), 5.5 * peek - 2.8 * wave(t, 3.2, 0.26), 3.6 * sw2 + 3.2 * peek)
    for sd, k, sg in (("L", 1.0, 1.0), ("R", 0.85, -1.0)):
        P["shoulder" + sd] = (3.8 * br_late * k + 0.8 * sg * sw2, 1.4 * br_late)
        P["arm" + sd] = arm(side=-11.5 + 3.8 * br_arm * k + 1.0 * sg * sw, fwd=3.0 + 2.6 * br_arm + 2.8 * sg * sw2,
                            bend=14.0 + 5.5 * br_arm + 1.5 * bob, hand=(5.0 * wave(t, 3.2, 0.34 + (0.05 if sg < 0 else 0.0)), 1.5 * sg * br_arm, 0.0))
    P["gaze"] = (7.5 * peek, 2.5 * bump(t, 0.90, 1.35, 1.75, 2.15))
    P["shapes"] = blink(t, 2.4, faces(("neutral", 0.72), ("smile", 0.28 + 0.24 * br)))
    return P


@clip("look", "clips_core", 3.2, fps=7.5, next="idle", note="looks to one side, then the other, then up; eyes first, head after, chest last")
def look(t):
    P = stand()
    eye = spl(t, [(0.0, 0.0), (0.2, -12.0), (0.9, -9.0), (1.15, 12.0), (1.9, 10.0), (2.2, 0.0), (3.2, 0.0)])
    hy = spl(t, [(0.0, 0.0), (0.12, 4.0), (0.62, -38.0), (1.05, -34.0), (1.6, 35.0), (2.0, 31.0), (2.5, 5.0), (2.8, -2.5), (3.2, 0.0)])
    cy = spl(t, [(0.0, 0.0), (0.25, 0.0), (0.8, -12.0), (1.2, -10.0), (1.8, 11.5), (2.1, 10.5), (2.8, 0.0), (3.2, 0.0)])
    up = bump(t, 2.15, 2.50, 2.72, 3.05)
    dip = bump(t, 0.08, 0.35, 0.95, 1.25) + 0.8 * bump(t, 1.25, 1.55, 1.95, 2.25)
    P["gaze"] = (eye, 8.5 * bump(t, 2.02, 2.30, 2.65, 2.92))
    P["head"] = (-1.0 - 14.0 * up + 3.0 * bump(t, 0.3, 0.7, 0.9, 1.3), hy * 0.72, -5.2 * hy / 38.0 + 3.0 * up)
    P["neck"] = (-4.0 * up, hy * 0.28, -1.5 * hy / 38.0)
    P["chest"] = (-3.2 * up + 1.5 * dip, cy, -1.8 * cy / 12.0)
    P["spine"] = (-1.0 * up, cy * 0.55, -1.2 * cy / 12.0)
    P["hips"] = (0.014 * cy / 12.0, -0.010 - 0.012 * dip + 0.004 * up, 0.006 * up)
    P["hips_r"] = (-1.5 * up, cy * 0.25, 2.2 * cy / 12.0)
    P["shoulderL"] = (3.5 * up + 1.5 * max(0.0, -cy / 12.0), 3.0 * max(0.0, -cy / 12.0))
    P["shoulderR"] = (3.5 * up + 1.5 * max(0.0, cy / 12.0), 3.0 * max(0.0, cy / 12.0))
    P["armL"] = arm(side=-10.0 + 4.5 * up + 2.0 * abs(cy / 12.0), fwd=3.0 - 0.75 * cy, bend=16.0 + 8.0 * up + 5.0 * dip, hand=(6.0 * up - 5.0 * cy / 12.0, 0.0, 0.0))
    P["armR"] = arm(side=-10.0 + 4.5 * up + 2.0 * abs(cy / 12.0), fwd=3.0 + 0.75 * cy, bend=16.0 + 8.0 * up + 5.0 * dip, hand=(6.0 * up + 5.0 * cy / 12.0, 0.0, 0.0))
    P["shapes"] = blink(t, 1.2, blink(t, 2.9, faces(("neutral", 1.0 - 0.65 * up), ("smile", 0.65 * up), ("surprised", 0.18 * bump(t, 2.25, 2.50, 2.68, 2.92)))))
    return P


def hop_foot(hy, pitch, tuck, x, yaw):
    """A foot for a hop on the spot: it rolls up on the ball of the foot while the hips rise, leaves the ground when
    the leg is straight, and comes back the same way (so the leg is never asked to be longer than it is)."""
    dy, dz = _pivot(pitch, R.BALL)
    h = max(0.0, hy + 0.016 - dy)
    return (x, h + tuck * min(1.0, h / 0.03), 0.0, pitch, yaw, dy, dz)


@clip("jump", "clips_core", 16 * F, events=dict(leave=0.37, land=0.70), next="idle", note="a hop on the spot: the hips carry the body up (the root stays)")
def jump(t):
    P = stand()
    # Crisp anticipation crouch -> energetic apex stretch -> cushioned landing squash -> bouncy overshoot settle
    hy = spl(t, [(0.0, -0.010), (0.21, -0.185), (0.29, -0.135), (0.36, 0.025), (0.53, 0.275), (0.70, 0.028), (0.81, -0.160), (0.93, 0.008), (1.00, -0.016), (16 * F, -0.010)])
    air = bump(t, 0.35, 0.42, 0.64, 0.71)
    toe = spl(t, [(0.0, 0.0), (0.24, 0.0), (0.37, 36.0), (0.54, 40.0), (0.70, 24.0), (0.79, 0.0), (16 * F, 0.0)])       # push off through toes, land softly through them
    P["footL"] = hop_foot(hy, toe, 0.042 * bump(t, 0.38, 0.50, 0.56, 0.70), 0.012, 7.0)
    P["footR"] = hop_foot(hy, toe * 0.90, 0.062 * bump(t, 0.40, 0.52, 0.58, 0.70), -0.012, -7.0)
    crouch = bump(t, 0.0, 0.20, 0.25, 0.35) + 0.85 * bump(t, 0.71, 0.81, 0.83, 0.94)
    rebound = bump(t, 0.88, 0.94, 0.96, 16 * F)
    P["hips"] = (0.0, hy, -0.040 * crouch + 0.010 * air)
    P["hips_r"] = (20.0 * crouch - 7.0 * air - 2.5 * rebound, 0.0, 0.0)
    P["spine"] = (12.0 * crouch - 6.0 * air - 2.0 * rebound, 0.0, 0.0)
    P["chest"] = (10.0 * bump(t - 0.02, 0.0, 0.20, 0.25, 0.35) + 8.0 * bump(t - 0.03, 0.71, 0.81, 0.83, 0.94) - 9.0 * air - 2.5 * rebound, 0.0, 0.0)
    P["head"] = (-1.0 - 13.0 * crouch - 9.0 * air + 3.0 * rebound, 0.0, 0.0)
    P["gaze"] = (0.0, 6.0 * air - 3.0 * bump(t, 0.70, 0.80, 0.84, 0.95))
    for sd, lag, k in (("L", 0.0, 1.0), ("R", 0.022, -1.0)):
        a = spl(t - lag, [(0.0, 3.0), (0.21, -48.0), (0.29, -36.0), (0.45, 162.0), (0.61, 148.0), (0.82, 28.0), (0.94, -10.0), (16 * F, 3.0)])
        side = -10.0 + 32.0 * bump(t - lag, 0.29, 0.45, 0.59, 0.83) + 5.0 * bump(t - lag, 0.04, 0.20, 0.26, 0.36)
        bd = 14.0 + 34.0 * bump(t - lag - 0.03, 0.04, 0.21, 0.27, 0.39) + 38.0 * bump(t - lag - 0.03, 0.65, 0.82, 0.85, 0.96) + 8.0 * bump(t - lag - 0.04, 0.44, 0.56, 0.60, 0.68)
        P["arm" + sd] = arm(side=side, fwd=a, twist=-14.0 * air, bend=bd,
                            hand=(-22.0 * bump(t - lag - 0.055, 0.28, 0.42, 0.52, 0.70) + 14.0 * bump(t - lag - 0.05, 0.70, 0.84, 0.88, 0.98), 4.0 * k * air, 0.0))
        P["shoulder" + sd] = (16.0 * bump(t - lag, 0.33, 0.45, 0.58, 0.78) - 4.0 * bump(t, 0.04, 0.20, 0.26, 0.34), 0.0)
    P["shapes"] = faces(("neutral", max(0.0, 1.0 - air - 0.5 * bump(t, 0.0, 0.15, 0.25, 0.35))), ("laugh", 0.55 * air), ("happy", 0.55 * air + 0.3 * rebound), ("determined", 0.55 * bump(t, 0.0, 0.15, 0.25, 0.35)))
    return P


@clip("shiver", "clips_core", 0.8, loop=True, note="hugging itself, knees together, a quick tremble; lay it over idle or play alone")
def shiver(t):
    P = stand()
    tr = wave(t, 0.8 / 3.0)                                            # three snappy shakes a loop
    tr2 = wave(t, 0.8 / 3.0, 0.22)
    slow = wave(t, 0.8)
    bounce = 0.5 - 0.5 * math.cos(4 * math.pi * t / 0.8)
    P["hips"] = (0.008 * slow, -0.048 + 0.006 * tr - 0.007 * bounce, -0.014)
    P["footL"], P["footR"] = (0.0, 0.0, 0.0, 0.0, 2.0), (0.0, 0.0, 0.0, 0.0, -2.0)
    P["kneeL"] = P["kneeR"] = -11.0 + 2.0 * tr
    P["hips_r"] = (6.0 + 1.5 * bounce, 1.5 * slow, 2.2 * slow)
    P["spine"] = (7.5, 2.0 * tr, -1.5 * slow)
    P["chest"] = (9.5 + 1.5 * bounce, 2.8 * tr2, -1.2 * slow)
    P["neck"] = (5.0, 1.2 * tr, 1.2 * slow)
    P["head"] = (-8.0 + 1.8 * tr2, 2.4 * tr, 3.8 * slow)
    for sd, k in (("L", 1.0), ("R", -1.0)):
        P["shoulder" + sd] = (13.0 + 2.8 * tr * k + 1.5 * bounce, 9.5)
        x = 0.115 if sd == "L" else -0.040                             # the left hand lies over the right arm
        P["arm" + sd] = dict(to=(-x, 1.080 + (0.032 if sd == "L" else -0.012) + 0.007 * tr * k, 0.268 + (0.014 if sd == "L" else 0.0)), pole=(k * 1.0, -0.9, -0.15), hand=(22.0 + 5.0 * tr2, 0.0, 0.0))
    P["shapes"] = faces(("worried", 0.65), ("neutral", 0.35))
    P["shapes"]["x_squint"] = 0.45 + 0.15 * abs(tr)
    return P


@clip("sad", "clips_core", 3.2, loop=True, fps=7.5, note="a pose to hold: head down, shoulders in, a slow sigh")
def sad(t):
    P = stand()
    # Organic heavy sigh: gentle lift-inhale, long slow release drop
    sg = 0.5 - 0.5 * math.cos(2 * math.pi * t / 3.2)
    late = 0.5 - 0.5 * math.cos(2 * math.pi * (t - 0.34) / 3.2)
    sw = wave(t, 3.2, 0.15)
    P["hips"] = (0.016 + 0.006 * sw, -0.026 - 0.009 * sg, -0.014)
    P["hips_r"] = (3.0 + 1.2 * sg, 0.0, 2.2 + 0.8 * sw)
    P["spine"] = (8.5 - 3.2 * sg, 0.0, -1.5 - 0.6 * sw)
    P["chest"] = (12.0 - 4.8 * sg, 1.2 * sw, -0.6 * sw)
    P["neck"] = (13.0 - 2.4 * late, 0.0, 1.0 * sw)
    P["head"] = (16.5 - 4.5 * late, -5.0 + 2.2 * sw, 4.5 + 1.5 * sw)
    P["footR"] = (-0.006, 0.0, 0.0, 0.0, 2.0)                          # toes turned in
    P["footL"] = (0.006, 0.0, 0.0, 0.0, -1.0)
    for sd, k in (("L", 1.0), ("R", 0.9)):
        P["shoulder" + sd] = (-4.5 + 4.8 * late * k, 13.0)
        # Slightly wider side angle clears k1 tummy/hips cleanly while preserving soft slumped silhouette
        P["arm" + sd] = arm(side=-5.0 + 1.8 * late, fwd=16.0 - 3.5 * late, bend=10.0 + 4.5 * late * k, hand=(9.0 - 3.0 * late, 0.0, 0.0))
    P["gaze"] = (1.5 * sw, -7.0 + 1.5 * late)
    P["shapes"] = blink(t, 1.9, face("sad", 0.92))
    return P


@clip("think", "clips_core", 3.2, loop=True, fps=7.5, note="a pose to hold: weight on one leg, a hand at the chin, eyes up and aside")
def think(t):
    P = stand()
    s = wave(t, 3.2)
    late = wave(t, 3.2, 0.14)
    aha = bump(t, 1.35, 1.70, 2.05, 2.45)
    P["hips"] = (-0.036 + 0.008 * s, -0.018 - 0.005 * abs(s) + 0.004 * aha, 0.0)   # lively weight shift onto right leg
    P["hips_r"] = (0.0, 5.0 + 1.5 * s, -5.0 - 1.2 * s)
    P["footL"] = (0.035, 0.0, 0.03, 0.0, 16.0)
    P["spine"] = (1.5, -2.5 - 1.0 * s, 3.5 + 0.8 * s)
    P["chest"] = (2.5 + 1.6 * s - 1.4 * aha, -3.5 + 2.0 * aha, 3.2 + 1.0 * s)
    P["neck"] = (-2.5, 3.5 + 1.2 * aha, 0.0)
    P["head"] = (-6.0 + 2.6 * late - 3.0 * aha, 10.5 + 3.2 * late, 7.5 + 2.2 * s + 2.5 * aha)
    P["armR"] = dict(to=(-0.060, 1.318 + 0.005 * late + 0.004 * aha, 0.215), pole=(-0.5, -1.0, 0.1), hand=(28.0 + 4.0 * aha, 0.0, 0.0))      # right hand at the chin
    P["armL"] = dict(to=(-0.105, 1.015 + 0.005 * s, 0.215), pole=(1.0, -0.6, -0.3), hand=(14.0 + 3.0 * s, 0.0, 0.0))                        # left arm across, clearing chest
    P["shoulderR"] = (3.5 + 1.2 * aha, 8.0)
    P["shoulderL"] = (0.5 + 0.8 * s, 9.0)
    P["gaze"] = (11.0, 8.5 - 4.0 * bump(t, 1.2, 1.6, 2.2, 2.6))
    P["shapes"] = blink(t, 2.0, faces(("thinking", 1.0 - 0.35 * aha), ("smile", 0.35 * aha)))
    return P


# ---------------------------------------------------------------------------------------------------------------
# Gestures
# ---------------------------------------------------------------------------------------------------------------
@clip("wave", "clips_emote", 21 * F, next="idle", note="the right hand; play mirrored for the left")
def wave_(t):
    d = 21 * F
    P = stand()
    up = bump(t, 0.07, 0.36, 1.02, 1.32)
    ant = bump(t, 0.0, 0.08, 0.10, 0.21)                               # crisp anticipation dip before springing up
    sw = math.sin(2 * math.pi * (t - 0.34) / 0.28) * bump(t, 0.32, 0.42, 0.96, 1.06)       # snappy joyful waves
    sw_late = math.sin(2 * math.pi * (t - 0.40) / 0.28) * bump(t, 0.36, 0.46, 1.00, 1.10)
    hop = 0.5 - 0.5 * math.cos(2 * math.pi * (t - 0.34) / 0.28)
    P["armR"] = arm(side=-10.0 + 96.0 * up - 2.0 * ant, fwd=3.0 + 22.0 * up - 7.0 * ant, twist=-58.0 * up,
                    bend=14.0 + 54.0 * up + 16.0 * sw * up,
                    hand=(16.0 * sw_late * up, -20.0 * sw_late * up, 0.0))
    P["shoulderR"] = (16.0 * up, 0.0)
    P["armL"] = arm(side=-10.0 + 8.0 * up, fwd=3.0 - 8.0 * bump(t, 0.1, 0.4, 1.0, 1.3), bend=16.0 + 12.0 * up, hand=(6.0 * sw_late * up, 0.0, 0.0))
    P["hips"] = (0.022 * up + 0.008 * sw * up, -0.010 - 0.022 * ant - 0.012 * hop * up, 0.0)
    P["hips_r"] = (2.0 * ant, 3.0 * up, 2.5 * up + 1.8 * sw * up)
    P["spine"] = (0.0, 2.0 * up, 3.2 * up + 1.2 * sw * up)
    P["chest"] = (-4.0 * up + 2.5 * ant, 7.0 * up, 4.8 * up + 2.8 * sw * up)
    P["neck"] = (-1.0 * up, -2.0 * up, -2.5 * up)
    P["head"] = (-1.0 - 5.0 * up, 4.5 * up, -6.0 * bump(t - 0.05, 0.1, 0.4, 1.0, 1.3) - 2.0 * sw_late * up)
    P["shapes"] = blink(t, 1.22, faces(("neutral", 1 - bump(t, 0.08, 0.30, 1.05, d)), ("happy", 0.72 * bump(t, 0.08, 0.30, 1.05, d)), ("laugh", 0.28 * bump(t, 0.34, 0.48, 0.90, 1.08))))
    for k in ("x_cheek", "x_squint", "x_browUp", "x_open"):
        P["shapes"].setdefault(k, 0.0)
    return P


@clip("cheer", "clips_emote", 19 * F, events=dict(top=0.47), next="idle", note="both arms up with a hop")
def cheer(t):
    d = 19 * F
    P = stand()
    hy = spl(t, [(0.0, -0.010), (0.17, -0.145), (0.24, -0.105), (0.31, 0.015), (0.45, 0.165), (0.60, 0.002), (0.70, -0.115), (0.85, 0.006), (1.02, -0.018), (d, -0.010)])
    crouch = bump(t, 0.0, 0.15, 0.20, 0.30) + 0.78 * bump(t, 0.60, 0.70, 0.72, 0.88)
    air = bump(t, 0.32, 0.38, 0.52, 0.58)
    rebound = bump(t, 0.78, 0.86, 0.88, 1.06)
    toe = spl(t, [(0.0, 0.0), (0.22, 0.0), (0.33, 32.0), (0.46, 36.0), (0.58, 22.0), (0.68, 0.0), (d, 0.0)])
    P["footL"] = hop_foot(hy, toe, 0.018 * air, 0.012, 7.0)
    P["footR"] = hop_foot(hy, toe * 0.90, 0.036 * air, -0.012, -7.0)
    P["hips"] = (0.010 * math.sin(2 * math.pi * (t - 0.38) / 0.34) * bump(t, 0.32, 0.42, 0.82, 0.96), hy, -0.030 * crouch + 0.012 * air)
    P["hips_r"] = (16.0 * crouch - 6.0 * air - 2.0 * rebound, 4.0 * math.sin(2 * math.pi * (t - 0.45) / 0.30) * bump(t, 0.35, 0.45, 0.82, 0.96), 0.0)
    P["spine"] = (9.5 * crouch - 7.5 * air, 0.0, 0.0)
    P["chest"] = (8.0 * bump(t - 0.02, 0.0, 0.15, 0.20, 0.30) - 12.0 * bump(t, 0.30, 0.42, 0.74, 1.02) - 2.5 * rebound, 0.0, 0.0)
    P["head"] = (-1.0 - 11.0 * crouch - 15.0 * bump(t - 0.04, 0.30, 0.44, 0.80, 1.08) + 2.5 * rebound, 0.0, 3.0 * math.sin(2 * math.pi * (t - 0.48) / 0.22) * bump(t, 0.48, 0.56, 0.84, 0.96))
    shake = math.sin(2 * math.pi * (t - 0.48) / 0.19) * bump(t, 0.46, 0.54, 0.86, 0.96)
    for sd, lag, k in (("L", 0.0, 1.0), ("R", 0.032, -1.0)):
        up = bump(t - lag, 0.21, 0.43, 0.88, 1.16)
        ant = bump(t - lag, 0.0, 0.15, 0.20, 0.30)
        P["arm" + sd] = arm(side=-10.0 + 52.0 * up + 6.0 * ant, fwd=3.0 - 34.0 * ant + 158.0 * up, twist=-22.0 * up,
                            bend=14.0 + 40.0 * ant + 28.0 * up * (1 - bump(t - lag, 0.38, 0.46, 0.52, 0.62)) + 12.0 * shake * k,
                            hand=(-18.0 * up + 16.0 * shake * k, 4.0 * k * up, 0.0))
        P["shoulder" + sd] = (18.0 * up - 4.0 * ant, 0.0)
    P["shapes"] = blink(t, 1.12, faces(("neutral", 1 - seg(t, 0.2, 0.4) + seg(t, 1.05, d)), ("laugh", bump(t, 0.2, 0.4, 0.95, d)), ("determined", 0.45 * bump(t, 0.0, 0.1, 0.18, 0.28))))
    return P


@clip("point", "clips_emote", 18 * F, events=dict(there=0.40), next="idle", note="the right arm points ahead and a little aside; the first finger on bare hands (h_pointR)")
def point(t):
    d = 18 * F
    P = stand()
    out = spl(t, [(0.0, 0.0), (0.14, -0.18), (0.20, -0.12), (0.36, 1.14), (0.46, 0.96), (0.56, 1.0), (0.82, 1.0), (1.04, 0.08), (1.12, -0.04), (d, 0.0)])     # bigger anticipation, crisp overshoot, settle
    hold = bump(t, 0.20, 0.36, 0.84, 1.04)
    ant = bump(t, 0.0, 0.13, 0.17, 0.29)
    P["armR"] = arm(side=-10.0 + 34.0 * out, fwd=3.0 + 82.0 * out, twist=-32.0 * hold, bend=14.0 + 36.0 * bump(t, 0.02, 0.16, 0.20, 0.34) - 12.0 * hold, hand=(-8.0 * hold, 0.0, 0.0))
    P["shoulderR"] = (6.0 * hold - 2.0 * ant, 13.0 * out)
    P["armL"] = arm(fwd=3.0 - 16.0 * hold, side=-10.0 + 9.0 * hold, bend=16.0 + 12.0 * hold, hand=(8.0 * hold, 0.0, 0.0))
    P["hips"] = (-0.012 * ant + 0.014 * hold, -0.010 - 0.018 * ant - 0.008 * hold, -0.012 * ant + 0.024 * hold)
    P["hips_r"] = (2.5 * hold, 4.0 * hold, 0.0)
    P["spine"] = (3.5 * hold, 6.0 * out, 0.0)
    P["chest"] = (5.0 * hold - 2.0 * ant, 13.0 * bump(t - 0.02, 0.2, 0.38, 0.84, 1.06), -2.0 * hold)
    P["neck"] = (-1.0 * hold, -5.0 * hold, 0.0)
    P["head"] = (-1.0 - 3.5 * hold, -16.0 * bump(t, 0.06, 0.26, 0.90, 1.12), -3.5 * hold)
    P["gaze"] = (-10.0 * bump(t, 0.0, 0.14, 0.90, 1.10), 2.5 * hold)
    P["shapes"] = faces(("neutral", 1 - hold), ("happy", 0.75 * hold), ("smile", 0.25 * hold))
    P["shapes"]["h_pointR"] = seg(t, 0.12, 0.30) * (1 - seg(t, 0.92, 1.08))
    P["shapes"]["x_browUp"] = 0.7 * hold
    return P


def _crouch(P, k, fwd=0.0):
    """Sink into a squat: k = 1 is all the way down (the hands reach the ground in front of the feet)."""
    P["hips"] = (0.0, -0.010 - 0.440 * k, -0.150 * k + fwd)
    P["hips_r"] = (45.0 * k, 0.0, 0.0)
    P["spine"] = (20.0 * k, 0.0, 0.0)
    P["chest"] = (15.0 * k, 0.0, 0.0)
    P["neck"] = (-20.0 * k, 0.0, 0.0)
    P["head"] = (-1.0 - 24.0 * k, 0.0, 0.0)
    P["kneeL"] = P["kneeR"] = 20.0 * k
    return P


REST_HAND = {"L": None, "R": None}


def rest_hand(sd):
    """Where the wrist is in the stand pose, so a reaching arm can start from and return to it."""
    if REST_HAND[sd] is None:
        loc, hips, _, _ = R.solve(stand())
        REST_HAND[sd] = R.G23.fk(loc, hips)[1]["hand" + sd]
    return REST_HAND[sd]


@clip("pickup", "clips_emote", 20 * F, events=dict(grab=0.53), next="idle", note="squats and picks something up from the ground between the feet with the right hand; ends standing with the hand closed")
def pickup(t):
    d = 20 * F
    P = stand()
    k = spl(t, [(0.0, 0.0), (0.10, -0.05), (0.46, 1.0), (0.62, 1.0), (1.06, -0.035), (1.20, 0.015), (d, 0.0)])
    _crouch(P, max(k, 0.0))
    pop = max(-k, 0.0)
    P["hips"] = (0.010 * bump(t, 0.22, 0.48, 0.62, 0.86), P["hips"][1] + 0.012 * pop * 4, P["hips"][2])
    h0 = rest_hand("R")
    hand = spl(t, [(0.0, h0), (0.14, (h0[0] - 0.035, h0[1] + 0.035, h0[2] + 0.07)), (0.34, (-0.065, 0.520, 0.395)), (0.50, (-0.032, 0.155, 0.340)), (0.60, (-0.032, 0.150, 0.340)),
                   (0.80, (-0.125, 0.720, 0.335)), (1.06, (h0[0] - 0.020, h0[1] + 0.030, h0[2] + 0.075)), (d, h0)])           # wider arc clears k1 hips cleanly without over-reaching
    P["armR"] = dict(to=hand, pole=(-1.0, -0.2, -0.8), hand=(lerp(0.0, 28.0, bump(t, 0.3, 0.5, 0.62, 0.9)), 0.0, 0.0), ground=bump(t, 0.28, 0.48, 0.62, 0.76),
                     home=1 - seg(t, 0.0, 0.22) + seg(t, 0.84, 1.10))
    P["shoulderR"] = (2.0 * pop, 14.0 * bump(t, 0.2, 0.46, 0.62, 0.9))
    P["armL"] = arm(side=-10.0 + 24.0 * max(k, 0), fwd=3.0 - 12.0 * max(k, 0), bend=14.0 + 44.0 * max(k, 0), hand=(10.0 * max(k, 0), 0.0, 0.0))       # bigger lively balance arm
    P["chest"] = (P["chest"][0], -12.0 * bump(t, 0.2, 0.46, 0.62, 0.9), -2.5 * bump(t, 0.2, 0.46, 0.62, 0.9))
    P["head"] = (P["head"][0] - 4.0 * bump(t, 0.86, 1.06, 1.14, d), -6.0 * bump(t, 0.2, 0.46, 0.62, 0.88), 3.0 * bump(t, 0.86, 1.06, 1.14, d))
    P["gaze"] = (0.0, -8.5 * bump(t, 0.05, 0.3, 0.62, 0.85))
    P["shapes"] = dict(faces(("neutral", 1 - bump(t, 0.72, 0.95, 1.12, d)), ("smile", bump(t, 0.72, 0.95, 1.12, d))), h_gripR=seg(t, 0.50, 0.60))
    return P


def _hold(P, t, y=1.02, z=0.265, half=0.105, bob=0.004, period=1.0, tilt=18.0):
    """Both hands hold something in front of the belly; the points ride with the chest, so this lies over any body clip."""
    for sd, k in (("L", 1.0), ("R", -1.0)):
        ph = 0.14 if sd == "L" else 0.22
        P["arm" + sd] = dict(to=(k * (half + 0.004 * wave(t, period, ph)), y + bob * wave(t, period / 2, ph), z + 0.004 * wave(t, period, ph + 0.25)),
                             pole=(k * 1.0, -0.8, -0.5), hand=(tilt + 3.5 * wave(t, period / 2, ph + 0.14), 0.0, 0.0))
        P["shoulder" + sd] = (1.5 * wave(t, period / 2, ph), 5.0 + 1.0 * wave(t, period, ph))
    return P


ARMS = ["shoulderL", "armL", "foreL", "handL", "shoulderR", "armR", "foreR", "handR"]


@clip("carry", "clips_emote", 1.0, loop=True, only=ARMS, layer="arms", note="arms only: lay it over idle, walk or run; both hands hold a box or a big snowball at the belly")
def carry(t):
    P = _hold(stand(), t, y=1.00, z=0.275, half=0.125, bob=0.011, period=1.0, tilt=18.0)
    P["shapes"] = dict(h_gripL=0.55, h_gripR=0.55)
    return P


@clip("hold_tray", "clips_emote", 1.6, loop=True, fps=7.5, only=ARMS, layer="arms", note="arms only: a tray held level with both hands, steadier than carry")
def hold_tray(t):
    P = _hold(stand(), t, y=1.045, z=0.285, half=0.165, bob=0.005, period=1.6, tilt=26.0)
    P["shapes"] = dict(h_gripL=0.35, h_gripR=0.35)
    return P


@clip("hold_mug", "clips_emote", 1.6, loop=True, fps=7.5, only=ARMS[4:], layer="armR", note="right arm only: a mug held at the chest (socket handR)")
def hold_mug(t):
    P = stand()
    P["armR"] = dict(to=(-0.132, 1.090 + 0.008 * wave(t, 1.6), 0.248 + 0.004 * wave(t, 1.6, 0.25)), pole=(-1.0, -0.9, -0.4), hand=(24.0 + 4.0 * wave(t, 1.6, 0.18), 0.0, 0.0))
    P["shoulderR"] = (1.5 * wave(t, 1.6, 0.08), 4.0)
    P["shapes"] = dict(h_gripR=0.8)
    return P


@clip("knock", "clips_emote", 18 * F, events=dict(knock=[0.40, 0.58, 0.76]), next="idle", note="three knocks at a door in front of the kid, with the right hand")
def knock(t):
    d = 18 * F
    P = stand()
    up = bump(t, 0.04, 0.30, 0.84, 1.10)
    ant = bump(t, 0.0, 0.10, 0.12, 0.22)
    rap = 0.0
    for at in (0.40, 0.58, 0.76):                                      # back a little, then a crisp playful rap
        rap += -0.75 * bump(t, at - 0.11, at - 0.05, at - 0.05, at) + 1.15 * bump(t, at - 0.045, at, at, at + 0.06)
    h0 = rest_hand("R")
    tgt = (-0.130, 1.255, 0.335 + 0.036 * rap)
    hand = mixv(h0, tgt, up)
    hand = (hand[0] - 0.09 * math.sin(math.pi * up), hand[1] + 0.08 * math.sin(math.pi * up) * (1 if t < 0.5 else 0.45), hand[2] + 0.095 * math.sin(math.pi * up))      # wide curved arc clears k1 hips
    P["armR"] = dict(to=hand, pole=(-1.0, -1.0, -0.2), hand=(-20.0 * up + 26.0 * rap * up, 0.0, 0.0), home=1 - sm(up * 2.5))
    P["shoulderR"] = (5.0 * up, 10.0 * up)
    P["hips"] = (0.010 * up, -0.010 - 0.010 * ant - 0.008 * max(0.0, rap), -0.012 * ant + 0.026 * up + 0.008 * rap)
    P["hips_r"] = (2.0 * up, 2.5 * up, 0.0)
    P["chest"] = (4.5 * up + 2.5 * rap, 7.5 * up, 0.0)
    P["head"] = (-1.0 + 3.0 * up + 2.0 * rap, -8.5 * bump(t, 0.5, 0.8, 0.9, 1.1), -8.0 * bump(t, 0.6, 0.9, 0.95, 1.15))      # curious ear lean to the door
    P["gaze"] = (-4.0 * bump(t, 0.55, 0.85, 0.95, 1.15), 2.5 * up)
    P["armL"] = arm(side=-10.0 + 4.0 * up, fwd=3.0 - 9.0 * up, bend=16.0 + 10.0 * up)
    P["shapes"] = dict(mixv(face("neutral"), face("smile"), up), h_gripR=seg(t, 0.1, 0.3) * (1 - seg(t, 0.9, 1.1)))
    P["shapes"]["x_browUp"] = 0.45 * bump(t, 0.62, 0.88, 0.95, 1.14)
    return P


# ---------------------------------------------------------------------------------------------------------------
# Snowballs
# ---------------------------------------------------------------------------------------------------------------
@clip("throw", "clips_game", 14 * F, fps=30, events=dict(release=0.47), next="idle", note="a snowball from the right hand (socket handR): wind-up, release at the event, follow-through; let the ball go at `release`")
def throw(t):
    d = 14 * F
    P = stand()
    wind = bump(t, 0.0, 0.30, 0.34, 0.46)                              # coiled weight back, chest turns away, arm draws back
    after = bump(t, 0.44, 0.58, 0.66, 0.90)
    lift = 0.056 * (math.sin(math.pi * clamp((t - 0.10) / 0.26)) + math.sin(math.pi * clamp((t - 0.70) / 0.20)))
    stepf = bump(t, 0.13, 0.33, 0.72, 0.88)                            # travels only while off the ground
    hp = -10.0 * bump(t, 0.14, 0.30, 0.34, 0.44)                       # lands on the heel and rolls flat
    P["footL"] = (0.012, lift, 0.165 * stepf, hp, 7.0) + _pivot(hp, R.HEEL)
    heel = 28.0 * bump(t, 0.40, 0.56, 0.66, 0.86)                      # back heel pushes up as weight snaps forward
    dy, dz = _pivot(heel, R.BALL)
    P["footR"] = (-0.012, 0.0, 0.0, heel, -7.0, dy, dz)
    P["hips"] = (0.028 * wind - 0.018 * after, -0.042 * bump(t, 0.02, 0.26, 0.70, d) - 0.010 - 0.024 * after, -0.055 * wind + 0.095 * bump(t, 0.36, 0.52, 0.66, 0.90))
    P["hips_r"] = (-4.5 * wind + 6.5 * after, -27.0 * wind + 20.0 * bump(t, 0.36, 0.48, 0.62, 0.88), 3.0 * after)
    P["spine"] = (-4.5 * wind + 6.0 * after, -13.0 * bump(t - 0.02, 0.0, 0.30, 0.36, 0.48) + 10.5 * bump(t - 0.02, 0.38, 0.50, 0.64, 0.90), 0.0)
    P["chest"] = (-6.0 * wind + 9.0 * after, -18.0 * bump(t - 0.04, 0.0, 0.30, 0.37, 0.49) + 17.0 * bump(t - 0.04, 0.40, 0.52, 0.64, 0.90), -4.5 * wind + 3.0 * after)
    P["neck"] = (0.0, 17.0 * wind - 16.0 * after, 0.0)                 # eyes lock straight on target
    P["head"] = (-1.0 - 3.0 * wind - 3.0 * after, 31.0 * wind - 25.0 * after, 2.0 * wind)
    # overarm whip: bigger elbow coil, snappy forearm whip, crisp wrist snap past release
    keys = [(0.00, -13.0, 3.0, 0.0, 14.0), (0.16, 26.0, -18.0, -35.0, 66.0), (0.30, 68.0, -8.0, -132.0, 112.0), (0.38, 72.0, -2.0, -142.0, 115.0), (0.42, 48.0, 56.0, -88.0, 88.0),
            (0.45, 22.0, 108.0, -25.0, 40.0), (0.47, 10.0, 132.0, 0.0, 18.0), (0.51, 2.0, 108.0, 0.0, 14.0), (0.57, -10.0, 68.0, 0.0, 24.0), (0.66, -19.0, 40.0, 0.0, 38.0), (0.84, -9.0, 10.0, 0.0, 22.0), (d, -13.0, 3.0, 0.0, 14.0)]
    sd_, fw, tw, bd = (spl(t, [(k[0], k[i]) for k in keys]) for i in (1, 2, 3, 4))
    hd = spl(t, [(0.0, 0.0), (0.34, -36.0), (0.44, -40.0), (0.50, 38.0), (0.66, 22.0), (0.84, 0.0), (d, 0.0)])
    P["armR"] = arm(side=sd_, fwd=fw, twist=tw, bend=bd, hand=(hd, 0.0, 0.0))
    P["shoulderR"] = (13.0 * wind + 6.0 * after, -13.0 * wind + 16.0 * after)
    P["armL"] = arm(side=-10.0 + 30.0 * wind + 7.0 * after, fwd=3.0 + 68.0 * bump(t, 0.04, 0.30, 0.36, 0.50) - 20.0 * after, bend=14.0 + 12.0 * wind + 40.0 * after, hand=(8.0 * wind + 12.0 * after, 0.0, 0.0))
    P["shoulderL"] = (2.0 * wind, 11.0 * wind)
    P["shapes"] = dict(faces(("neutral", 1 - wind - after), ("determined", wind), ("happy", after)), h_gripR=1 - seg(t, 0.45, 0.50))
    for k in ("x_smile", "x_browDown", "x_squint", "x_cheek", "x_browUp"):
        P["shapes"].setdefault(k, 0.0)
    return P


@clip("pack_snow", "clips_game", 24 * F, events=dict(scoop=0.42, ready=1.46), next="idle", note="scoops snow with both hands, pats it into a ball, ends with the ball held in front in the right hand (socket handR)")
def pack_snow(t):
    d = 24 * F
    P = stand()
    k = spl(t, [(0.0, 0.0), (0.06, -0.04), (0.42, 1.0), (0.54, 1.0), (0.90, 0.12), (1.30, 0.09), (1.50, -0.025), (d, 0.0)])
    _crouch(P, max(k, 0.0))
    pat = bump(t, 0.76, 0.84, 1.26, 1.36)
    beat = math.sin(2 * math.pi * (t - 0.80) / 0.20) * pat             # lively press-press-press bounce
    turn_ = math.sin(2 * math.pi * (t - 0.80) / 0.40) * pat
    P["hips"] = (0.010 * turn_, P["hips"][1] - 0.012 * abs(beat) + 0.016 * max(-k, 0.0) * 4, P["hips"][2])
    hL, hR = rest_hand("L"), rest_hand("R")
    cx, cy, cz = 0.0, 1.022 + 0.016 * beat, 0.322
    gap = 0.100 - 0.015 * max(beat, 0.0)
    L = spl(t, [(0.0, hL), (0.16, (hL[0] + 0.04, hL[1] + 0.03, hL[2] + 0.07)), (0.30, (0.105, 0.520, 0.395)), (0.42, (0.110, 0.155, 0.340)), (0.52, (0.102, 0.150, 0.340)), (0.66, (0.105, 0.565, 0.452)), (0.80, (gap, cy + 0.022, cz)), (1.30, (gap, cy + 0.022, cz)), (1.50, (hL[0] + 0.055, hL[1] + 0.04, hL[2] + 0.06)), (d, hL)])
    Rr = spl(t, [(0.0, hR), (0.18, (hR[0] - 0.04, hR[1] + 0.03, hR[2] + 0.07)), (0.32, (-0.105, 0.520, 0.395)), (0.44, (-0.110, 0.155, 0.340)), (0.54, (-0.102, 0.150, 0.340)), (0.68, (-0.105, 0.565, 0.452)), (0.82, (-gap, cy - 0.022, cz)), (1.30, (-gap, cy - 0.022, cz)), (1.46, (-0.195, 1.005, 0.255)), (d, (-0.205, 0.995, 0.245))])
    L = (L[0], L[1] + 0.028 * turn_, L[2] + 0.016 * beat)
    Rr = (Rr[0], Rr[1] - 0.028 * turn_, Rr[2] - 0.016 * beat)
    gnd = bump(t, 0.24, 0.42, 0.56, 0.74)
    P["armL"] = dict(to=L, pole=(1.0, -0.5, -0.7), hand=(24.0 * bump(t, 0.3, 0.5, 1.3, 1.5), 0.0, 0.0), ground=gnd, home=1 - seg(t, 0.0, 0.2) + seg(t, 1.34, d))
    P["armR"] = dict(to=Rr, pole=(-1.0, -0.5, -0.7), hand=(24.0 * bump(t, 0.3, 0.5, 1.3, 1.5), 0.0, 0.0), ground=gnd, home=1 - seg(t, 0.0, 0.2))
    P["shoulderL"] = P["shoulderR"] = (3.5 * pat + 2.0 * abs(beat), 11.0 * bump(t, 0.2, 0.4, 1.3, 1.5))
    P["chest"] = (P["chest"][0] + 2.5 * beat, 3.0 * turn_, 2.0 * turn_)
    P["head"] = (P["head"][0] + 15.0 * pat + 3.0 * beat - 4.0 * seg(t, 1.34, d), 5.0 * turn_, 3.5 * turn_)
    P["gaze"] = (0.0, -7.5 * bump(t, 0.1, 0.3, 1.3, 1.46))
    P["shapes"] = dict(faces(("neutral", 1 - seg(t, 0.8, 1.2)), ("happy", 0.5 * seg(t, 0.8, 1.3)), ("smile", 0.5 * seg(t, 0.8, 1.3))), h_gripL=0.5 * bump(t, 0.42, 0.52, 1.3, 1.46), h_gripR=0.6 * seg(t, 0.44, 0.54))
    return P


# ---------------------------------------------------------------------------------------------------------------
# The sled: sitting poses to hold and to blend (lean by weight; mirror the lean for the other side)
# ---------------------------------------------------------------------------------------------------------------
def _near(P, s, to, part=0.955):
    """The point `to`, pulled toward the shoulder until this band's arm reaches it with the elbow still a little bent."""
    rig = RIG[0]
    v = R.vsub(rig.rest["armL"], rig.rest["chest"])
    S = at_chest({k_: v_ for k_, v_ in P.items() if k_ in ("hips", "hips_r", "spine", "chest")}, (s * v[0], v[1], v[2]))
    d = math.sqrt(sum((to[i] - S[i]) ** 2 for i in range(3)))
    reach = (R.UP_ARM + R.FORE) * rig.arm_scale * part
    return to if d <= reach else tuple(S[i] + (to[i] - S[i]) * reach / d for i in range(3))


def sled_pose(t, lean=0.0, brace=0.0):
    b = 0.012 * wave(t, 0.8) + 0.006 * wave(t, 0.4, 0.22)              # lively sled-bump rhythm over the snow
    sw = wave(t, 0.8, 0.12)
    P = dict(hips=(0.052 * lean + 0.008 * sw, -0.585 + b, -0.060 - 0.055 * brace), hips_r=(-12.0 - 15.0 * brace + 2.2 * wave(t, 0.4, 0.1), 2.5 * sw, -16.0 * lean + 2.5 * sw))
    P["spine"] = (4.5 + 4.0 * brace - 2.0 * wave(t, 0.4, 0.18), 0.0, -6.5 * lean - 1.5 * sw)
    P["chest"] = (8.0 + 6.0 * brace + 3.2 * wave(t, 0.8, 0.16), 4.5 * lean + 2.8 * sw, -6.5 * lean + 2.2 * sw)
    P["neck"] = (2.0 - 7.0 * brace, 0.0, 11.0 * lean)                  # head counter-levels and looks into the turn
    P["head"] = (-4.0 - 10.0 * brace + 4.2 * wave(t, 0.8, 0.30), 10.0 * lean + 3.5 * wave(t, 0.8, 0.24), 12.5 * lean - 3.0 * sw)
    rig = RIG[0]                                                       # hands hold the sled beside the hips
    hx, hy = rig.rest["thighL"][0], rig.rest["hips"][1] + P["hips"][1] * rig.leg_scale
    for sd, k in (("L", 1.0), ("R", -1.0)):
        inn = max(0.0, k * lean)
        P["foot" + sd] = (k * 0.045, 0.095 + 0.028 * brace, 0.492 + 0.048 * brace - 0.032 * inn, -22.0 - 14.0 * brace, k * 12.0)
        P["knee" + sd] = 16.0
        out = max(0.0, -k * lean)
        P["arm" + sd] = dict(to=_near(P, k, (k * (hx * 2.9 + 0.02 * inn - 0.035 * out) + 0.04 * lean, hy + 0.007 * rig.hand_scale + (-0.050 * inn + 0.075 * out + 0.03 * brace) * rig.arm_scale + b, (0.085 - 0.100 * brace) * rig.arm_scale)),
                             pole=(k * 1.0, 0.2, -1.0), hand=(18.0 + 4.0 * wave(t, 0.4, 0.25), 0.0, 0.0), abs=1.0)
        P["shoulder" + sd] = (5.0 * brace + 2.2 * wave(t, 0.4, 0.18), 6.0)
    P["knee_up"] = 2.5
    P["gaze"] = (8.0 * lean, 2.5 * wave(t, 0.8, 0.2))
    P["shapes"] = dict(faces(("laugh", 0.35 + 0.25 * brace), ("happy", 0.65 - 0.45 * brace), ("surprised", 0.28 * brace)), h_gripL=0.9, h_gripR=0.9)
    return P


@clip("sled_sit", "clips_game", 0.8, loop=True, fps=7.5, note="sitting on a sled, hands on the sides (put the body socket `seat` on the ride's `seat`)")
def sled_sit(t):
    return sled_pose(t)


@clip("sled_lean_l", "clips_game", 0.8, loop=True, fps=7.5, note="leaning into a turn to the kid's left; blend with sled_sit by weight; play mirrored for the right")
def sled_lean_l(t):
    return sled_pose(t, lean=1.0)


@clip("sled_brace", "clips_game", 0.8, loop=True, fps=7.5, note="leaning back, feet pushed out, for a bump or for braking; blend with sled_sit by weight")
def sled_brace(t):
    return sled_pose(t, brace=1.0)


# ---------------------------------------------------------------------------------------------------------------
# Skating (the feet slide on purpose: `free_feet`)
# ---------------------------------------------------------------------------------------------------------------
def skate_base(t=0.0, sway=0.0, low=0.0):
    P = stand()
    P["hips"] = (0.022 * sway, -0.075 - 0.055 * low, -0.014)
    P["hips_r"] = (11.0 + 7.0 * low, 2.5 * sway, 3.2 * sway)
    P["spine"] = (5.5, -1.5 * sway, -2.2 * sway)
    P["chest"] = (6.5 + 3.5 * low, -2.5 * sway, -2.2 * sway)
    P["neck"] = (-8.5, 0.0, 1.5 * sway)
    P["head"] = (-12.0 - 4.5 * low, 0.0, 2.2 * sway)
    P["footL"] = (0.030, 0.0, 0.035, 0.0, 9.0)
    P["footR"] = (-0.030, 0.0, -0.035, 0.0, -9.0)
    P["armL"] = arm(side=18.0 + 4.5 * sway, fwd=16.0, bend=26.0, hand=(-10.0, 0.0, 0.0))
    P["armR"] = arm(side=18.0 - 4.5 * sway, fwd=12.0, bend=30.0, hand=(-10.0, 0.0, 0.0))
    P["shapes"] = faces(("happy", 0.45), ("smile", 0.55))
    return P


@clip("skate_glide", "clips_game", 1.6, loop=True, fps=7.5, free_feet=True, note="gliding on both skates, arms out for balance")
def skate_glide(t):
    s = wave(t, 1.6)
    s_late = wave(t, 1.6, 0.16)
    bob = wave(t, 0.8, 0.10)
    P = skate_base(t, sway=s)
    P["hips"] = (P["hips"][0] * 1.15, P["hips"][1] + 0.012 * bob, P["hips"][2])
    P["chest"] = (P["chest"][0] - 2.2 * bob, -4.0 * s_late, -3.5 * s_late)
    P["armL"] = arm(side=20.0 + 9.0 * s_late, fwd=16.0 + 6.0 * s, bend=24.0 + 8.0 * bob, hand=(-12.0 - 8.0 * wave(t, 1.6, 0.25), 0.0, 0.0))
    P["armR"] = arm(side=20.0 - 9.0 * s_late, fwd=12.0 - 6.0 * s, bend=26.0 - 8.0 * bob, hand=(-12.0 + 8.0 * wave(t, 1.6, 0.25), 0.0, 0.0))
    P["shoulderL"] = (3.5 * s_late, 0.0)
    P["shoulderR"] = (-3.5 * s_late, 0.0)
    P["head"] = (P["head"][0] - 2.0 * bob, 5.5 * wave(t, 1.6, 0.22), 3.8 * s_late)
    P["gaze"] = (4.5 * wave(t, 1.6, 0.18), 0.0)
    return P


@clip("skate_push", "clips_game", 1.2, loop=True, free_feet=True, speed=1.6, note="one push with each skate; the body goes over the gliding leg")
def skate_push(t):
    P = skate_base(t)
    ph = t / 1.2
    for sd, k, o in (("L", 1.0, 0.0), ("R", -1.0, 0.5)):
        q = (ph + o) % 1.0
        push = bump(q, 0.02, 0.30, 0.32, 0.52)                         # skate sweeps out and back, then lifts cleanly home
        rec = bump(q, 0.30, 0.42, 0.44, 0.60)
        P["foot" + sd] = (k * (0.030 + 0.165 * push), 0.055 * rec, -0.245 * push + 0.035 * k, 18.0 * rec, k * (9.0 + 26.0 * push))
    side = math.sin(2 * math.pi * (ph - 0.30))                         # glides smoothly over the planted leg
    low = 0.5 + 0.5 * math.cos(4 * math.pi * (ph - 0.07))              # deepest as each joyful push begins
    P["hips"] = (0.064 * side, -0.088 - 0.056 * low, -0.012)
    P["hips_r"] = (12.0 + 5.0 * low, 9.5 * math.sin(2 * math.pi * (ph - 0.26)), -5.5 * side)
    P["spine"] = (5.5, -5.5 * math.sin(2 * math.pi * (ph - 0.30)), 3.2 * side)
    P["chest"] = (8.0 + 4.5 * low, -8.5 * math.sin(2 * math.pi * (ph - 0.34)), 3.2 * side)
    P["neck"] = (-9.5, 0.0, 0.0)
    P["head"] = (-12.5 - 4.0 * low, 4.5 * math.sin(2 * math.pi * (ph - 0.38)), -3.0 * side)
    for sd, k, o in (("L", 1.0, 0.0), ("R", -1.0, 0.5)):
        sw = math.sin(2 * math.pi * (ph + o - 0.34))
        el = math.sin(2 * math.pi * (ph + o - 0.42))
        ha = math.sin(2 * math.pi * (ph + o - 0.50))
        P["arm" + sd] = arm(side=14.0 + 14.0 * max(0.0, -sw), fwd=10.0 + 36.0 * sw, twist=0.0, bend=28.0 + 18.0 * el, hand=(-10.0 + 14.0 * ha, 0.0, 0.0))
        P["shoulder" + sd] = (3.0 * max(0.0, -sw), 6.0 * sw)
    P["shapes"] = faces(("happy", 0.65), ("smile", 0.35))
    return P


@clip("skate_turn_l", "clips_game", 0.8, loop=True, fps=7.5, free_feet=True, note="leaning into a curve to the kid's left; blend with skate_glide by weight; play mirrored for the right")
def skate_turn_l(t):
    P = skate_base(t, low=0.5)
    b = 0.011 * wave(t, 0.8)
    s = wave(t, 0.8, 0.16)
    P["hips"] = (0.056 + 0.008 * s, -0.102 + b, -0.012)
    P["hips_r"] = (13.0 + 1.8 * s, 12.0, -11.5 - 2.0 * s)
    P["spine"] = (5.5, 5.0, -5.0 - 1.2 * s)
    P["chest"] = (9.0 + 2.0 * s, 9.5 + 2.2 * s, -6.5 - 1.5 * s)
    P["neck"] = (-8.5, 7.0, 7.5)
    P["head"] = (-13.0 + 2.5 * wave(t, 0.8, 0.28), 14.5 + 3.0 * wave(t, 0.8, 0.24), 10.0 + 2.0 * s)
    P["footL"] = (0.020, 0.0, 0.115, 0.0, 17.0)                        # inside skate leads the carve
    P["footR"] = (-0.050, 0.0, -0.095, 0.0, 6.0)
    P["armL"] = arm(side=2.0 + 3.0 * s, fwd=-8.0 + 4.0 * s, bend=24.0 + 5.0 * s, hand=(-10.0 + 6.0 * wave(t, 0.8, 0.28), 0.0, 0.0))
    P["armR"] = arm(side=30.0 - 3.5 * s, fwd=34.0 + 5.0 * wave(t, 0.8, 0.20), bend=26.0 + 5.0 * s, hand=(-12.0 - 6.0 * wave(t, 0.8, 0.30), 0.0, 0.0))
    P["shoulderR"] = (4.0 + 2.0 * s, 0.0)
    P["gaze"] = (10.0, 0.0)
    P["shapes"] = faces(("happy", 0.72), ("smile", 0.28))
    return P


@clip("skate_wobble", "clips_game", 20 * F, free_feet=True, next="skate_glide", note="nearly falls and catches itself: arms wheel, feet shuffle")
def skate_wobble(t):
    d = 20 * F
    k = bump(t, 0.0, 0.16, 0.9, d - 0.06)
    back = spl(t, [(0.0, 0.0), (0.22, 1.10), (0.40, 0.62), (0.56, -0.85), (0.78, 0.42), (0.98, -0.15), (1.16, 0.04), (d, 0.0)])       # bigger comical over-corrections
    P = skate_base(t)
    P["hips"] = (0.022 * math.sin(2 * math.pi * t / 0.40) * k, -0.075 - 0.042 * abs(back), -0.012 - 0.058 * back)
    P["hips_r"] = (11.0 - 15.5 * back, 0.0, 4.5 * math.sin(2 * math.pi * t / 0.40) * k)
    P["spine"] = (5.5 - 11.0 * back, 0.0, 0.0)
    b2 = spl(t - 0.04, [(0.0, 0.0), (0.22, 1.10), (0.40, 0.62), (0.56, -0.85), (0.78, 0.42), (0.98, -0.15), (1.16, 0.04), (d, 0.0)])
    P["chest"] = (6.5 - 13.5 * b2, 0.0, 0.0)
    P["neck"] = (-8.5 + 11.0 * b2, 0.0, 0.0)
    P["head"] = (-12.0 + 15.0 * spl(t - 0.08, [(0.0, 0.0), (0.22, 1.10), (0.40, 0.62), (0.56, -0.85), (0.78, 0.42), (0.98, -0.15), (1.16, 0.04), (d, 0.0)]), 0.0, 4.5 * math.sin(2 * math.pi * t / 0.40) * k)
    sh = math.sin(2 * math.pi * t / 0.30) * k                          # lift toes/heels via pivot so g45 stays well under 12 mm sink
    fp = -6.0 * back
    piv_dy, piv_dz = _pivot(fp, R.HEEL if fp < 0 else R.BALL)
    P["footL"] = (0.030 + 0.02 * k, 0.018 * max(0.0, -sh), 0.035 + 0.080 * sh + 0.05 * back, fp, 9.0 + 5.0 * k, piv_dy, piv_dz)
    P["footR"] = (-0.030 - 0.02 * k, 0.018 * max(0.0, sh), -0.035 - 0.080 * sh + 0.05 * back, fp, -9.0 - 5.0 * k, piv_dy, piv_dz)
    for sd, o, kk in (("L", 0.0, 1.0), ("R", 0.36, -1.0)):
        ang = 2 * math.pi * ((t - 0.06) / 0.5 + o)                     # the arms wheel, one behind the other
        P["arm" + sd] = arm(side=14.0 + (46.0 + 20.0 * math.sin(ang)) * k, fwd=12.0 + (-20.0 * back + 46.0 * math.cos(ang)) * k, bend=28.0 - 10.0 * k + 14.0 * math.sin(ang + 0.8) * k, hand=(-8.0 + 16.0 * math.sin(ang + 1.4) * k, 0.0, 0.0))
        P["shoulder" + sd] = (8.0 * k, 0.0)
    P["shapes"] = blink(t, 1.1, faces(("smile", 1 - k), ("surprised", 0.9 * bump(t, 0.02, 0.16, 0.6, 0.86)), ("laugh", 0.6 * bump(t, 0.7, 0.95, 1.2, d))))
    for kx in ("x_smile", "x_cheek", "x_open", "x_ooh", "x_wide", "x_browUp", "x_squint"):
        P["shapes"].setdefault(kx, 0.0)
    return P


def at_chest(P, v, bone="chest"):
    """A point given in the chest's own frame, as a point in root space for the body pose P (so a hand can stay with the body)."""
    rig = RIG[0]
    loc, hips, _, _ = R.solve({k: P[k] for k in ("hips", "hips_r", "spine", "chest") if k in P}, rig)
    W, Pn = rig.fk(loc, hips)
    return R.vadd(Pn[bone], R.qrot(W[bone], v))


def ground_hand(P, s, y=0.135, x=0.250, reach=0.452):
    """Where a hand can lean on the ground behind the body: as far back as the arm reaches from where the shoulder is."""
    rig = RIG[0]
    S = at_chest(P, R.vsub(rig.rest["armL"], rig.rest["chest"]))
    y, x, reach = y * rig.hand_scale, x * rig.arm_scale, reach * rig.arm_scale
    y = max(y, S[1] - 0.93 * reach)                                    # a short arm leans on its finger tips
    d2 = reach ** 2 - (S[1] - y) ** 2 - (x - abs(S[0])) ** 2
    return (s * x, y, S[2] - math.sqrt(max(d2, 0.0004)))


def knee_top(P, sd):
    """Where the wrist is when the hand lies on top of the knee, for the body pose P on the band being worked out."""
    rig = RIG[0]
    loc, hips, _, _ = R.solve({k: v for k, v in P.items() if not k.startswith("arm")}, rig)
    W, Pn = rig.fk(loc, hips)
    kn = Pn["shin" + sd]
    return (kn[0] * 1.08, kn[1] + 0.150 * rig.hand_scale, kn[2] - 0.050 * rig.hand_scale)


def sat_pose(k=1.0):
    """Sitting on the ice after a soft fall: legs out in front, leaning back on the hands."""
    P = skate_base()
    P["hips"] = (0.0, lerp(-0.070, -0.655, k), lerp(-0.012, -0.150, k))
    P["hips_r"] = (lerp(10.0, -36.0, k), 0.0, 0.0)
    P["spine"] = (lerp(5.0, 0.0, k), 0.0, 0.0)
    P["chest"] = (lerp(6.0, 6.0, k), 0.0, 0.0)
    P["neck"] = (lerp(-8.0, 10.0, k), 0.0, 0.0)
    P["head"] = (lerp(-11.0, 14.0, k), 0.0, 0.0)
    P["footL"] = (lerp(0.030, 0.070, k), lerp(0.0, 0.032, k), lerp(0.035, 0.470, k), lerp(0.0, -40.0, k), 9.0 + 6.0 * k)
    P["footR"] = (lerp(-0.030, -0.075, k), lerp(0.0, 0.032, k), lerp(-0.035, 0.440, k), lerp(0.0, -40.0, k), -9.0 - 8.0 * k)
    P["knee_up"] = 3.0 * sm(k / 0.6)
    return P


def _sat_arms(P, k, lift=0.0):
    """Arms from beside the body (k = 0) to leaning on the ground behind it (k = 1); `lift` throws them up on the way."""
    for sd, s in (("L", 1.0), ("R", -1.0)):
        a = RIG[0].arm_scale
        side = at_chest(P, (s * (0.275 + 0.06 * lift), (-0.230 + 0.34 * lift) * a, (0.060 + 0.20 * lift) * a))
        P["arm" + sd] = dict(to=mixv(side, ground_hand(P, s), k), pole=(s * 0.6, 0.3 - 0.5 * (1 - k), -1.0), hand=(-30.0 * k, 0.0, 0.0), abs=1.0)
        P["shoulder" + sd] = (6.0 * k + 8.0 * lift, -8.0 * k)
    return P


@clip("skate_fall", "clips_game", 16 * F, free_feet=True, events=dict(sit=0.60), next="skate_getup", note="a soft sit-down on the ice: feet slip forward, it lands on its seat, hands behind, and laughs")
def skate_fall(t):
    d = 16 * F
    slip = seg(t, 0.04, 0.50)
    k = spl(t, [(0.0, 0.0), (0.14, 0.09), (0.56, 1.0), (0.66, 0.925), (0.78, 1.0), (d, 1.0)])          # crisper plop & bigger joyful bounce
    P = sat_pose(k)
    P["footL"] = (P["footL"][0], P["footL"][1] + 0.068 * bump(t, 0.10, 0.34, 0.40, 0.60), lerp(0.035, 0.470, slip), P["footL"][3], P["footL"][4])
    P["footR"] = (P["footR"][0], P["footR"][1] + 0.045 * bump(t, 0.14, 0.38, 0.44, 0.62), lerp(-0.035, 0.440, seg(t, 0.08, 0.54)), P["footR"][3], P["footR"][4])
    up = bump(t, 0.02, 0.20, 0.30, 0.52)                               # arms fly wider first, then catch
    _sat_arms(P, seg(t, 0.34, 0.60), lift=1.18 * up)
    gig = math.sin(2 * math.pi * (t - 0.68) / 0.20) * bump(t, 0.68, 0.76, 0.96, d)
    P["head"] = (P["head"][0] + 13.0 * bump(t, 0.50, 0.60, 0.64, 0.84) - 11.0 * up + 3.0 * gig, 0.0, 2.5 * gig)
    P["chest"] = (P["chest"][0] + 8.5 * bump(t, 0.52, 0.62, 0.66, 0.86) + 2.0 * gig, 0.0, 0.0)
    P["shapes"] = faces(("smile", 1 - seg(t, 0.0, 0.12)), ("surprised", bump(t, 0.02, 0.14, 0.62, 0.84)), ("laugh", seg(t, 0.64, 0.90)))
    for kx in ("x_smile", "x_cheek", "x_open", "x_ooh", "x_wide", "x_browUp", "x_squint"):
        P["shapes"].setdefault(kx, 0.0)
    return P


@clip("skate_getup", "clips_game", 24 * F, free_feet=True, next="skate_glide", note="from sitting on the ice: feet under, a push from the hands, up with a small wobble")
def skate_getup(t):
    d = 24 * F
    k = spl(t, [(0.0, 1.0), (0.40, 1.0), (0.64, 0.82), (1.0, 0.26), (1.24, -0.035), (1.44, 0.018), (d, 0.0)])
    tuckf = seg(t, 0.10, 0.62)                                         # first feet come under the body
    P = sat_pose(max(k, 0.0))
    fl, fr = sat_pose(1.0)["footL"], sat_pose(1.0)["footR"]
    gl, gr = skate_base()["footL"], skate_base()["footR"]
    P["footL"] = tuple(mixv(fl, gl, tuckf)[:1]) + (mixv(fl, gl, tuckf)[1] + 0.036 * math.sin(math.pi * tuckf),) + tuple(mixv(fl, gl, tuckf)[2:])
    tr = seg(t, 0.18, 0.70)
    P["footR"] = tuple(mixv(fr, gr, tr)[:1]) + (mixv(fr, gr, tr)[1] + 0.036 * math.sin(math.pi * tr),) + tuple(mixv(fr, gr, tr)[2:])
    lean = bump(t, 0.16, 0.58, 0.84, 1.24)                             # body rocks enthusiastically forward over feet
    P["hips"] = (0.0, P["hips"][1], P["hips"][2] + 0.105 * seg(t, 0.3, 0.7) * max(k, 0.0))
    P["hips_r"] = (P["hips_r"][0] + 64.0 * lean * max(k, 0.25), 0.0, 0.0)
    P["chest"] = (P["chest"][0] + 13.0 * lean, 0.0, 0.0)
    P["head"] = (P["head"][0] - 28.0 * lean, 0.0, 0.0)
    wob = math.sin(2 * math.pi * (t - 1.1) / 0.36) * bump(t, 1.06, 1.16, 1.36, d)
    out = bump(t, 0.80, 1.10, 1.30, d)
    w1, w2 = seg(t, 0.26, 0.60), seg(t, 0.84, 1.16)
    rig = RIG[0]
    loc, hips, _, _ = R.solve(skate_base(), rig)
    Pn = rig.fk(loc, hips)[1]
    for sd, s_ in (("L", 1.0), ("R", -1.0)):
        a = ground_hand(P, s_)
        knee = knee_top(P, sd)
        g = Pn["hand" + sd]
        g = _near(P, s_, (g[0] + s_ * 0.072 * out, g[1] + 0.090 * out + 0.025 * wob * s_, g[2]), part=0.975)
        side = at_chest(P, (s_ * 0.335, -0.030 * rig.arm_scale, 0.070))
        over = math.sin(math.pi * seg(t, 0.42, 0.66))
        knee = (knee[0] + s_ * 0.055 * over, knee[1] + 0.12 * over, knee[2])
        P["arm" + sd] = dict(to=mixv(mixv(mixv(a, side, seg(t, 0.24, 0.44)), knee, seg(t, 0.42, 0.66)), g, w2), pole=mixv((s_ * 0.6, 0.3, -1.0), (s_ * 0.35, -0.45, -1.0), w1), hand=(-30.0 * (1 - w1) - 10.0 * w2, 0.0, 0.0), abs=1.0)
        P["shoulder" + sd] = (6.0 * (1 - w1) + 4.0 * out, -8.0 * (1 - w1))
    P["hips"] = (0.013 * wob, P["hips"][1], P["hips"][2])
    P["shapes"] = faces(("laugh", 1 - seg(t, 0.0, 0.5)), ("determined", 0.65 * bump(t, 0.3, 0.6, 0.9, 1.2)), ("happy", 0.55 * seg(t, 0.85, 1.2)), ("smile", 0.45 * seg(t, 0.5, 1.2)))
    for kx in ("x_smile", "x_cheek", "x_open", "x_browDown", "x_browUp", "x_squint"):
        P["shapes"].setdefault(kx, 0.0)
    return P


# ---------------------------------------------------------------------------------------------------------------
# Fishing (the rod is held in the right hand, socket handR; the left hand steadies it or turns the reel)
# ---------------------------------------------------------------------------------------------------------------
def fish_pose(t=0.0, pump=0.0):
    P = stand()
    P["hips"] = (0.0, -0.024, -0.010)
    P["footL"] = (0.030, 0.0, 0.050, 0.0, 9.0)
    P["footR"] = (-0.030, 0.0, -0.040, 0.0, -12.0)
    P["hips_r"] = (0.0, -6.0, 0.0)
    P["spine"] = (-2.0 - 3.0 * pump, 0.0, 0.0)
    P["chest"] = (-2.5 - 4.5 * pump, 4.0, 0.0)
    P["head"] = (2.0, 3.0, 0.0)
    P["armR"] = dict(to=(-0.150, 1.035 + 0.038 * pump, 0.265 - 0.024 * pump), pole=(-1.0, -0.9, -0.5), hand=(30.0 + 18.0 * pump, 0.0, 0.0))
    P["armL"] = dict(to=(0.020, 1.010 + 0.026 * pump, 0.300 - 0.018 * pump), pole=(1.0, -0.8, -0.4), hand=(16.0 + 4.0 * pump, 0.0, 0.0))
    P["shoulderL"] = P["shoulderR"] = (1.5 * pump, 6.0)
    P["shapes"] = dict(face("smile"), h_gripR=1.0, h_gripL=0.5)
    return P


@clip("fish_wait", "clips_game", 3.2, loop=True, fps=7.5, note="holding the rod out over the hole, watching the float")
def fish_wait(t):
    sw = wave(t, 3.2, 0.1)
    br = 0.5 - 0.5 * math.cos(2 * math.pi * t / 3.2)
    P = fish_pose(t, pump=0.22 * wave(t, 3.2) + 0.08 * wave(t, 1.6, 0.15))
    P["hips"] = (0.014 * sw, -0.024 - 0.008 * br, -0.010 + 0.006 * sw)
    P["hips_r"] = (1.5 * br, -6.0 + 2.0 * sw, 2.0 * sw)
    P["chest"] = (P["chest"][0] - 2.2 * br, 4.0 + 2.5 * sw, -1.5 * sw)
    P["head"] = (2.0 + 3.2 * wave(t, 3.2, 0.22), 3.0 + 4.0 * wave(t, 3.2, 0.16), 3.5 * sw)
    P["gaze"] = (3.5 * wave(t, 3.2, 0.12), -5.0 + 2.0 * wave(t, 3.2, 0.28))
    P["shapes"] = blink(t, 2.1, faces(("smile", 0.72), ("happy", 0.28 * br)))
    P["shapes"]["h_gripR"], P["shapes"]["h_gripL"] = 1.0, 0.5
    return P


@clip("fish_cast", "clips_game", 20 * F, events=dict(release=0.60), next="fish_wait", note="the rod goes back over the right shoulder and is whipped forward; starts and ends in fish_wait's pose")
def fish_cast(t):
    d = 20 * F
    back = bump(t, 0.04, 0.42, 0.46, 0.62)
    fwd = spl(t, [(0.0, 0.0), (0.46, 0.0), (0.62, 1.08), (0.76, 0.72), (1.0, 0.25), (d, 0.0)])
    P = fish_pose(t)
    P["hips"] = (0.010 * back - 0.008 * fwd, -0.024 - 0.020 * back - 0.016 * fwd, -0.010 - 0.055 * back + 0.068 * fwd)
    P["hips_r"] = (-5.0 * back + 7.5 * fwd, -6.0 - 15.0 * back + 13.0 * fwd, 0.0)
    P["spine"] = (-2.0 - 6.5 * back + 8.0 * fwd, -8.0 * back + 5.5 * fwd, 0.0)
    P["chest"] = (-2.5 - 9.5 * bump(t - 0.03, 0.04, 0.42, 0.46, 0.62) + 12.0 * spl(t - 0.03, [(0.0, 0.0), (0.46, 0.0), (0.62, 1.08), (0.76, 0.72), (1.0, 0.25), (d, 0.0)]), 4.0 - 13.0 * back + 8.5 * fwd, -2.5 * back)
    P["head"] = (2.0 - 6.0 * back + 4.5 * fwd, 3.0 + 11.0 * back - 4.0 * fwd, 0.0)
    r0, l0 = P["armR"]["to"], P["armL"]["to"]
    rb, rf = (-0.210, 1.445, -0.025), (-0.140, 1.200, 0.415)           # bigger over-shoulder coil & lively cast release
    r = mixv(mixv(r0, rb, back), rf, fwd) if t < 0.62 else mixv(r0, rf, fwd)
    P["armR"] = dict(to=r, pole=(-1.0, -0.6 + 0.9 * back, -0.5), hand=(30.0 - 68.0 * bump(t - 0.03, 0.04, 0.42, 0.47, 0.60) + 38.0 * bump(t, 0.52, 0.64, 0.70, 1.0), 0.0, 0.0))
    P["armL"] = dict(to=mixv(l0, (0.140, 0.990, 0.255), bump(t, 0.06, 0.4, 0.8, d - 0.06)), pole=(1.0, -0.8, -0.4), hand=(16.0, 0.0, 0.0))
    P["shoulderR"] = (15.0 * back, 6.0 - 18.0 * back + 14.0 * fwd)
    P["shapes"] = dict(faces(("smile", 1 - back - 0.5 * fwd), ("determined", back), ("happy", 0.5 * fwd)), h_gripR=1.0, h_gripL=0.5 * (1 - bump(t, 0.06, 0.3, 0.9, d - 0.04)))
    for kx in ("x_smile", "x_cheek", "x_browDown", "x_squint", "x_browUp"):
        P["shapes"].setdefault(kx, 0.0)
    return P


@clip("fish_reel", "clips_game", 8 * F, loop=True, note="the left hand turns the reel in small circles, the rod pumps a little; lean back for a big fish by the game's own tilt")
def fish_reel(t):
    d = 8 * F
    a = 2 * math.pi * t / d
    pull = 0.5 + 0.5 * math.sin(a - 0.6)
    P = fish_pose(t, pump=0.85 * pull)
    P["armL"] = dict(to=(0.030, 1.038 + 0.038 * math.sin(a), 0.285 + 0.034 * math.cos(a)), pole=(1.0, -0.8, -0.4), hand=(16.0 + 18.0 * math.sin(a + 0.6), 0.0, 0.0))
    P["hips"] = (0.008 * math.sin(a), -0.032 - 0.012 * pull, -0.018 - 0.008 * pull)
    P["hips_r"] = (-3.0 - 3.0 * pull, -6.0 + 2.5 * math.sin(a), 2.0 * math.sin(a))
    P["chest"] = (P["chest"][0] - 3.0 * pull, 4.0 + 3.5 * math.sin(a - 0.3), -2.0 * math.sin(a - 0.3))
    P["head"] = (3.0 + 2.5 * math.sin(a - 1.0), 3.0 + 2.0 * math.sin(a - 0.8), 2.0 * math.sin(a - 0.8))
    P["shapes"] = dict(faces(("happy", 0.55), ("laugh", 0.45 * pull)), h_gripR=1.0, h_gripL=0.7)
    return P


# ---------------------------------------------------------------------------------------------------------------
# Faces without words: the eyes and the face shapes only, to lay over any body clip
# ---------------------------------------------------------------------------------------------------------------
EYES = ["eyeL", "eyeR"]
ALLX = list(K.EXPRESSION_CHANNELS)


def _face(P):
    for k in ALLX:
        P["shapes"].setdefault(k, 0.0)
    return P


@clip("face_right", "clips_emote", 18 * F, only=EYES, layer="face", next="face", note="a right answer: the eyes widen, then a big smile that eases back")
def face_right(t):
    d = 18 * F
    P = dict(gaze=(2.5 * bump(t, 0.25, 0.45, 0.65, 0.85), 5.5 * bump(t, 0.02, 0.14, 0.32, 0.52)))
    P["shapes"] = blink(t, 0.92, faces(("neutral", 1 - seg(t, 0.0, 0.1) + seg(t, 0.95, d)), ("surprised", 0.85 * bump(t, 0.0, 0.10, 0.16, 0.28)),
                                      ("laugh", 1.0 * bump(t, 0.14, 0.28, 0.56, 0.78)), ("happy", 0.9 * bump(t, 0.52, 0.74, 0.95, d))))
    return _face(P)


@clip("face_wrong", "clips_emote", 21 * F, only=EYES, layer="face", next="face", note="a wrong answer, kindly: a small oh, a look down and aside, then a little try-again smile. Never a frown")
def face_wrong(t):
    d = 21 * F
    P = dict(gaze=(-7.5 * bump(t, 0.20, 0.42, 0.82, 1.02), -7.0 * bump(t, 0.16, 0.38, 0.78, 0.98) + 2.5 * bump(t, 0.95, 1.15, 1.25, d)))
    oh = bump(t, 0.0, 0.13, 0.30, 0.52)
    P["shapes"] = blink(t, 0.44, faces(("neutral", 1 - seg(t, 0.0, 0.12) + seg(t, 1.2, d)), ("surprised", 0.42 * oh), ("worried", 0.42 * bump(t, 0.06, 0.24, 0.6, 0.9)),
                                      ("determined", 0.62 * bump(t, 0.70, 0.95, 1.20, d)), ("smile", 0.60 * bump(t, 0.74, 1.0, 1.20, d))))
    P["shapes"]["x_frown"] = 0.0
    return _face(P)


@clip("face_surprised", "clips_emote", 15 * F, only=EYES, layer="face", next="face", note="surprised: brows up, eyes wide, a round mouth, then a smile")
def face_surprised(t):
    d = 15 * F
    P = dict(gaze=(0.0, 4.5 * bump(t, 0.0, 0.10, 0.52, 0.72)))
    P["shapes"] = blink(t, 0.70, faces(("neutral", 1 - seg(t, 0.0, 0.08) + seg(t, 0.82, d)), ("surprised", spl(t, [(0.0, 0.0), (0.09, 1.0), (0.18, 0.92), (0.54, 0.96), (0.78, 0.0)])),
                                      ("happy", 0.65 * bump(t, 0.56, 0.78, 0.84, d))))
    P["shapes"]["x_blinkL"] = P["shapes"]["x_blinkR"] = max(P["shapes"].get("x_blinkL", 0.0), 0.65 * bump(t, 0.0, 0.03, 0.03, 0.08))      # crisp flinch before wide open
    return _face(P)
