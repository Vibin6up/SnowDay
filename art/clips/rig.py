"""rig.py: the kid's skeleton as plain numbers, for making clips and for checking them. Plain Python, no Blender.

A pose is written the way an animator thinks of it (where the hips are, how the back bends, where each foot stands,
what each arm does) and `solve` turns it into one rotation per bone:

    hips=(dx, dy, dz)          move of the hips from rest, grade 2-3 units (the player scales it by the band's legs)
    hips_r, spine, chest, neck, head = (pitch, yaw, roll) in degrees: + pitch bows forward, + yaw turns to the kid's
                               own left (+X), + roll tips the top to the kid's right
    footL, footR = (dx, dy, dz, pitch, yaw, fy, fz, spin)   where the ANKLE is, measured from where it rests, in root
                               space; the leg is solved to reach it (the foot stays where the ground is, whatever the
                               hips do). + pitch points the toes down. fy, fz = the part of the move that comes from
                               the foot rolling on its heel or its ball (it grows with the FOOT, the rest with the
                               LEG); spin = degrees the whole foot place is turned about the root (a turn on the spot).
                               kneeL / kneeR = degrees the knee turns outward.
    armL, armR = dict(side, fwd, twist, bend, hand=(bend, out, twist))      swing the arm from the shoulder, or
                 dict(to=(x, y, z), pole=(x, y, z), hand=..., ground=0..1, abs=0..1, home=0..1)   reach a point with the wrist

The three grade bands. A pose is written for the middle band and solved for each band with that band's own bones
(`solve(P, Rig(band))`): the hips move and the foot places grow with the legs, so a foot stands where it stands on
every band. A point an arm reaches for is carried over with the body: as it lies from the chest, scaled by the arm
(`ground` = 0), or as it lies on the ground, scaled by the legs (`ground` = 1); `abs` = 1 says the point was already
worked out for this band (defs.py at_chest, ground_hand); `home` = 1 puts the wrist where it rests when this band stands.
    shoulderL, shoulderR = (up, forward) degrees        gaze = (yaw, pitch) degrees        shapes = {name: 0..1}

Rotations are quaternions (x, y, z, w) in the parent's frame; every bone rests at identity (art/CONTRACT.md 6).
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import kitspec as K

ID = (0.0, 0.0, 0.0, 1.0)
X, Y, Z = (1.0, 0.0, 0.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0)
NAMES = [n for n, _ in K.KID_BONES]
PARENT = dict(K.KID_BONES)


def vadd(a, b): return (a[0] + b[0], a[1] + b[1], a[2] + b[2])
def vsub(a, b): return (a[0] - b[0], a[1] - b[1], a[2] - b[2])
def vmul(a, s): return (a[0] * s, a[1] * s, a[2] * s)
def dot(a, b): return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
def cross(a, b): return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])
def vlen(a): return math.sqrt(dot(a, a))


def unit(a):
    n = vlen(a)
    return (a[0] / n, a[1] / n, a[2] / n) if n > 1e-12 else (0.0, 1.0, 0.0)


def qmul(a, b):
    """a after b (b is applied first)."""
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    return (aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz)


def qaxis(axis, deg):
    n = vlen(axis) or 1.0
    s = math.sin(math.radians(deg) / 2) / n
    return (axis[0] * s, axis[1] * s, axis[2] * s, math.cos(math.radians(deg) / 2))


def qconj(q): return (-q[0], -q[1], -q[2], q[3])
def qmirror(q): return (q[0], -q[1], -q[2], q[3])           # the same turn seen in a mirror across the kid's middle


def qnorm(q):
    n = math.sqrt(sum(c * c for c in q)) or 1.0
    q = tuple(c / n for c in q)
    return q if q[3] >= 0 else tuple(-c for c in q)


def qrot(q, v):
    x, y, z, w = q
    t = (2 * (y * v[2] - z * v[1]), 2 * (z * v[0] - x * v[2]), 2 * (x * v[1] - y * v[0]))
    return (v[0] + w * t[0] + y * t[2] - z * t[1], v[1] + w * t[1] + z * t[0] - x * t[2], v[2] + w * t[2] + x * t[1] - y * t[0])


def qeul(p=0.0, y=0.0, r=0.0):
    """Turn (yaw), then bow (pitch), then tip (roll): the order a body does it."""
    return qmul(qaxis(Y, y), qmul(qaxis(X, p), qaxis(Z, r)))


def qvec(v):
    """Rotation vector (axis times angle in radians) to a quaternion."""
    a = vlen(v)
    return ID if a < 1e-9 else qaxis(v, math.degrees(a))


def qbasis(c):
    """Quaternion of the rotation whose matrix has the columns c[0], c[1], c[2]."""
    m = [[c[j][i] for j in range(3)] for i in range(3)]
    tr = m[0][0] + m[1][1] + m[2][2]
    if tr > 0:
        s = math.sqrt(tr + 1.0) * 2
        q = ((m[2][1] - m[1][2]) / s, (m[0][2] - m[2][0]) / s, (m[1][0] - m[0][1]) / s, 0.25 * s)
    elif m[0][0] > m[1][1] and m[0][0] > m[2][2]:
        s = math.sqrt(1.0 + m[0][0] - m[1][1] - m[2][2]) * 2
        q = (0.25 * s, (m[0][1] + m[1][0]) / s, (m[0][2] + m[2][0]) / s, (m[2][1] - m[1][2]) / s)
    elif m[1][1] > m[2][2]:
        s = math.sqrt(1.0 + m[1][1] - m[0][0] - m[2][2]) * 2
        q = ((m[0][1] + m[1][0]) / s, 0.25 * s, (m[1][2] + m[2][1]) / s, (m[0][2] - m[2][0]) / s)
    else:
        s = math.sqrt(1.0 + m[2][2] - m[0][0] - m[1][1]) * 2
        q = ((m[0][2] + m[2][0]) / s, (m[1][2] + m[2][1]) / s, 0.25 * s, (m[1][0] - m[0][1]) / s)
    return qnorm(q)


def qframes(d0, h0, d1, h1):
    """The rotation that carries the frame (d0, h0) onto (d1, h1): a bone's own direction and its hinge."""
    n0, n1 = cross(d0, h0), cross(d1, h1)
    b0, b1 = (d0, h0, n0), (d1, h1, n1)
    cols = tuple(tuple(sum(b1[k][i] * b0[k][j] for k in range(3)) for i in range(3)) for j in range(3))      # B1 * B0^T, column j
    return qbasis(cols)


class Rig:
    """One grade band's bones: where each rests, and the pose arithmetic."""

    def __init__(self, band="g23"):
        self.band = band
        tb = K.band_bones(band)
        self.rest = {n: tb[n]["pos"] for n in NAMES}
        self.off = {n: (vsub(self.rest[n], self.rest[PARENT[n]]) if PARENT[n] else self.rest[n]) for n in NAMES}
        self.leg_scale = K.band_numbers(band)["leg"] / K.band_numbers("g23")["leg"]
        self.foot_scale = K.BAND_SCALES[band].get("foot", 1.0) if band in K.BAND_SCALES else 1.0
        self.hand_scale = K.BAND_SCALES[band].get("hand", 1.0) if band in K.BAND_SCALES else 1.0
        self.arm_scale = K.band_numbers(band)["arm"] / K.band_numbers("g23")["arm"]

    def fk(self, loc, hips=(0.0, 0.0, 0.0)):
        """World rotation and position of every bone for local rotations `loc` and a hips move in grade 2-3 units."""
        W, Pn = {}, {}
        for n in NAMES:
            p = PARENT[n]
            q = loc.get(n, ID)
            if p is None:
                W[n], Pn[n] = q, self.off[n]
                continue
            o = self.off[n]
            if n == "hips":
                o = vadd(o, vmul(hips, self.leg_scale))
            W[n] = qmul(W[p], q)
            Pn[n] = vadd(Pn[p], qrot(W[p], o))
        return W, Pn


G23 = Rig("g23")
_dA = unit(vsub(G23.rest["foreL"], G23.rest["armL"]))                 # the left arm's own direction at rest (the A pose)
ARM_D = {"L": _dA, "R": (-_dA[0], _dA[1], _dA[2])}
ARM_H = {"L": unit((_dA[1], -_dA[0], 0.0)), "R": unit((_dA[1], _dA[0], 0.0))}      # the elbow's hinge: a + turn brings the forearm forward
LEG_D, LEG_H = (0.0, -1.0, 0.0), X                                    # the leg hangs straight down; a + turn of the knee takes the shin back
UP_ARM, FORE = vlen(vsub(G23.rest["foreL"], G23.rest["armL"])), vlen(vsub(G23.rest["handL"], G23.rest["foreL"]))
THIGH, SHIN = vlen(vsub(G23.rest["shinL"], G23.rest["thighL"])), vlen(vsub(G23.rest["footL"], G23.rest["shinL"]))


def two_bone(S, T, pole, a, b, d0, h0):
    """Reach T from S with two bones of length a and b, bending toward `pole`.
    -> (world rotation of the first bone, bend of the hinge in degrees, how far short of T it falls)."""
    v = vsub(T, S)
    L = vlen(v)
    miss = max(0.0, L - (a + b) * 0.9985)
    Lc = min(max(L, abs(a - b) + 1e-4), (a + b) * 0.9985)
    along = unit(v)
    p = vsub(pole, vmul(along, dot(pole, along)))
    p = unit(p) if vlen(p) > 1e-6 else unit(cross(along, X))
    ca = (a * a + Lc * Lc - b * b) / (2 * a * Lc)
    sa = math.sqrt(max(0.0, 1 - ca * ca))
    d1 = unit(vadd(vmul(along, ca), vmul(p, sa)))
    h1 = unit(cross(p, along))
    cb = (a * a + b * b - Lc * Lc) / (2 * a * b)
    bend = 180.0 - math.degrees(math.acos(max(-1.0, min(1.0, cb))))
    return qframes(d0, h0, d1, h1), bend, miss


def arm_fk(s, side=0.0, fwd=0.0, twist=0.0):
    """Upper arm: lift it sideways (0 = the rest pose, 24 degrees out; -24 = straight down; 66 = level), then swing it
    forward (90 = pointing ahead), after rolling it round its own length. Written for the left arm; the right mirrors."""
    q = qmul(qaxis(X, -fwd), qmul(qaxis(Z, side), qaxis(ARM_D["L"], twist)))
    return q if s == "L" else qmirror(q)


def hand_fk(s, h):
    q = qmul(qaxis(ARM_H["L"], h[0]), qmul(qaxis(Z, h[1]), qaxis(ARM_D["L"], h[2])))
    return q if s == "L" else qmirror(q)


HOME = [None, {}]               # the pose a kid stands in (defs.py sets it), and each band's wrist places in it


def home_hand(rig, s):
    if (rig.band, s) not in HOME[1]:
        loc, hips, _, _ = solve(HOME[0], rig)
        HOME[1][(rig.band, s)] = rig.fk(loc, hips)[1]["hand" + s]
    return HOME[1][(rig.band, s)]


LAST = [""]                     # which limb fell short in the last solve that fell short


def solve(P, rig=G23):
    """A pose description -> ({bone: quaternion}, hips move, shapes, the furthest a foot or hand fell short)."""
    loc = {n: ID for n in NAMES}
    hips = tuple(P.get("hips", (0.0, 0.0, 0.0)))
    loc["hips"] = qeul(*P.get("hips_r", (0, 0, 0)))
    for n in ("spine", "chest", "neck", "head"):
        loc[n] = qeul(*P.get(n, (0, 0, 0)))
    g = P.get("gaze", (0, 0))
    yw = max(-K.EYE_BALL["yaw_max"], min(K.EYE_BALL["yaw_max"], g[0]))
    pt = max(-K.EYE_BALL["pitch_max"], min(K.EYE_BALL["pitch_max"], g[1]))
    loc["eyeL"] = loc["eyeR"] = qmul(qaxis(Y, yw), qaxis(X, -pt))
    miss = 0.0
    for s, sg in (("L", 1.0), ("R", -1.0)):
        sh = P.get("shoulder" + s, (0, 0))
        loc["shoulder" + s] = qmul(qaxis(Z, sg * sh[0]), qaxis(Y, -sg * sh[1]))
        A = P.get("arm" + s, {})
        if "to" in A:
            W, Pn = rig.fk(loc, hips)
            pole = A.get("pole", (sg * 0.35, -0.45, -1.0))
            to = A["to"]
            if rig is not G23 and A.get("abs", 0.0) < 1.0:
                Pg = G23.fk(loc, hips)[1]["chest"]
                v = qrot(qconj(W["chest"]), vsub(to, Pg))
                body = vadd(Pn["chest"], qrot(W["chest"], vmul(v, rig.arm_scale)))
                floor = (to[0] * rig.leg_scale, to[1] * rig.hand_scale, to[2] * rig.leg_scale)
                g, ab = A.get("ground", 0.0), A.get("abs", 0.0)
                mapped = tuple(body[i] + (floor[i] - body[i]) * g for i in range(3))
                to = tuple(mapped[i] + (to[i] - mapped[i]) * ab for i in range(3))
            hm = A.get("home", 0.0)
            if hm > 0.0 and rig is not G23:                  # toward where this band's own hand rests
                hb = home_hand(rig, s)
                to = tuple(to[i] + (hb[i] - to[i]) * min(hm, 1.0) for i in range(3))
            qw, bend, m = two_bone(Pn["arm" + s], to, pole, UP_ARM * rig.arm_scale, FORE * rig.arm_scale, ARM_D[s], ARM_H[s])
            if m > miss:
                miss, LAST[0] = m, "arm" + s
            loc["arm" + s] = qnorm(qmul(qconj(W["shoulder" + s]), qw))
            loc["fore" + s] = qaxis(ARM_H[s], bend)
            if "hand_w" in A:
                Wf = qmul(qw, loc["fore" + s])
                loc["hand" + s] = qnorm(qmul(qconj(Wf), qeul(*A["hand_w"])))
            else:
                loc["hand" + s] = hand_fk(s, A.get("hand", (0, 0, 0)))
        else:
            loc["arm" + s] = arm_fk(s, A.get("side", 0), A.get("fwd", 0), A.get("twist", 0))
            loc["fore" + s] = qaxis(ARM_H[s], A.get("bend", 0))
            loc["hand" + s] = hand_fk(s, A.get("hand", (0, 0, 0)))
    W, Pn = rig.fk(loc, hips)
    for s, sg in (("L", 1.0), ("R", -1.0)):
        f = P.get("foot" + s, (0, 0, 0, 0, 0))
        f = tuple(f) + (0.0,) * (8 - len(f))
        ls, fs = rig.leg_scale, rig.foot_scale
        T = vadd(rig.rest["foot" + s], (f[0] * ls, f[1] * ls + f[5] * fs, f[2] * ls + f[6] * fs))
        if f[7]:
            a = math.radians(f[7])
            T = (T[0] * math.cos(a) + T[2] * math.sin(a), T[1], -T[0] * math.sin(a) + T[2] * math.cos(a))
        yaw = f[4]
        k = math.radians(yaw + sg * P.get("knee" + s, 0.0))
        pole = (math.sin(k), P.get("knee_up", 0.0), math.cos(k))          # knee_up: for sitting with the legs out in front, where "forward" no longer says which way a knee bends
        qw, bend, m = two_bone(Pn["thigh" + s], T, pole, THIGH * ls, SHIN * ls, LEG_D, LEG_H)
        if m > miss:
            miss, LAST[0] = m, "leg" + s
        loc["thigh" + s] = qnorm(qmul(qconj(W["hips"]), qw))
        loc["shin" + s] = qaxis(LEG_H, bend)
        Ws = qmul(qw, loc["shin" + s])
        loc["foot" + s] = qnorm(qmul(qconj(Ws), qeul(f[3], yaw, 0.0)))
    return {n: qnorm(q) for n, q in loc.items()}, hips, dict(P.get("shapes", {})), miss


# Points of the default outfit in a bone's own frame (grade 2-3 units), for the checks: the sole of the boot.
SOLE_Y = -K.KID_REST["footL"][1]
HEEL, BALL = (0.0, SOLE_Y, -0.080), (0.0, SOLE_Y, 0.115)        # where the boot rolls on at the heel and off at the ball
