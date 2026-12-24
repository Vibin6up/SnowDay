#!/usr/bin/env python3
"""make_poses.py: the review poses for the kid, as data. Writes art/viewer/poses.json (plain Python, no Blender):

    python3 art/viewer/make_poses.py

These are KEY POSES for judging the body and its bending (pose sheets in art/refs and the viewer page), not the
game's clips: movement is packages A-27 and A-28. A pose is a rotation per bone (a quaternion x, y, z, w in the bone's
parent frame; every bone's rest rotation is identity), an optional move of the hips in middle-band units (the
viewer scales it by the band's leg length), hand shapes, an expression and props to show in the hands.
Angles below are in degrees and written for the LEFT side; `mirror` gives the right side the same pose.
"""
import json
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.dirname(HERE))
import kitspec as K


def q_axis(axis, deg):
    n = math.sqrt(sum(a * a for a in axis))
    s = math.sin(math.radians(deg) / 2) / n
    return (axis[0] * s, axis[1] * s, axis[2] * s, math.cos(math.radians(deg) / 2))


def q_mul(a, b):
    """a after b (b is applied first)."""
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    return (aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz)


def q_all(*qs):
    """Rotations applied left to right (first one first)."""
    out = (0.0, 0.0, 0.0, 1.0)
    for q in qs:
        out = q_mul(q, out)
    return out


X, Y, Z = (1, 0, 0), (0, 1, 0), (0, 0, 1)
_d = [K.KID_REST["foreL"][i] - K.KID_REST["armL"][i] for i in range(3)]
ELBOW = (_d[1] * 1 - 0, 0 - _d[0] * 1, 0.0)                      # arm direction x forward: the left elbow's hinge
ARM = tuple(_d)


def arm(side=0, fwd=0, twist=0):
    """Upper arm: lift it sideways by `side` (0 = the rest pose, 24 degrees out; -24 = straight down; 66 = level),
    then swing it forward by `fwd` (90 = pointing ahead; negative = back), then roll it round its own length."""
    return q_all(q_axis(ARM, twist), q_axis(Z, side), q_axis(X, -fwd))


def _unit(v):
    n = math.sqrt(sum(a * a for a in v))
    return tuple(a / n for a in v)


def _cross(a, b):
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def _quat(c):
    """Unit quaternion of the rotation whose matrix has the columns c[0], c[1], c[2]."""
    m = [[c[j][i] for j in range(3)] for i in range(3)]
    tr = m[0][0] + m[1][1] + m[2][2]
    if tr > 0:
        s = math.sqrt(tr + 1.0) * 2
        return ((m[2][1] - m[1][2]) / s, (m[0][2] - m[2][0]) / s, (m[1][0] - m[0][1]) / s, 0.25 * s)
    if m[0][0] > m[1][1] and m[0][0] > m[2][2]:
        s = math.sqrt(1.0 + m[0][0] - m[1][1] - m[2][2]) * 2
        return (0.25 * s, (m[0][1] + m[1][0]) / s, (m[0][2] + m[2][0]) / s, (m[2][1] - m[1][2]) / s)
    if m[1][1] > m[2][2]:
        s = math.sqrt(1.0 + m[1][1] - m[0][0] - m[2][2]) * 2
        return ((m[0][1] + m[1][0]) / s, 0.25 * s, (m[1][2] + m[2][1]) / s, (m[0][2] - m[2][0]) / s)
    s = math.sqrt(1.0 + m[2][2] - m[0][0] - m[1][1]) * 2
    return ((m[0][2] + m[2][0]) / s, (m[1][2] + m[2][1]) / s, 0.25 * s, (m[1][0] - m[0][1]) / s)


def reach(upper, fore):
    """An arm by where it points: the upper arm along `upper`, the forearm along `fore` (x = away from the body,
    y = up, z = forward; written for the left arm). -> dict(arm=..., fore=...) for a pose's L / R."""
    u, f = _unit(upper), _unit(fore)
    dot = sum(a * b for a, b in zip(u, f))
    perp = [f[i] - dot * u[i] for i in range(3)]
    if sum(a * a for a in perp) < 1e-8:                           # a straight arm: keep the elbow's own forward
        perp = [Z[i] - u[2] * u[i] for i in range(3)]
    t2 = _unit(perp)
    d = _unit(ARM)
    q = _quat((u, t2, _cross(u, t2)))                              # target frame ...
    q0 = _quat((d, Z, _cross(d, Z)))                               # ... from the rest frame (arm, forward, hinge)
    q0i = (-q0[0], -q0[1], -q0[2], q0[3])
    return dict(arm=q_mul(q, q0i), fore=q_axis(ELBOW, math.degrees(math.acos(max(-1.0, min(1.0, dot))))))


def elbow(bend=0, twist=0):
    return q_all(q_axis(ARM, twist), q_axis(ELBOW, bend))


def hip(fwd=0, out=0, turn=0):
    """Thigh: forward by `fwd` (90 = sitting), outward by `out`, toes turned out by `turn`."""
    return q_all(q_axis(Y, turn), q_axis(Z, out), q_axis(X, -fwd))


knee = lambda bend: q_axis(X, bend)
foot = lambda up=0, out=0: q_all(q_axis(Y, out), q_axis(X, -up))
lean = lambda fwd=0, side=0, turn=0: q_all(q_axis(Y, turn), q_axis(Z, -side), q_axis(X, fwd))      # spine, chest, neck, head: forward, to the kid's left, turned left
mir = lambda q: (q[0], -q[1], -q[2], q[3])


def pose(title, L=None, R=None, both=None, mid=None, hips=(0, 0, 0), shapes=None, face="neutral", gaze=(0, 0), props=None, turn=0):
    """L / R: {armbone: quaternion} written for the left side (R is mirrored for you). both: applied to both sides."""
    bones = {}
    for k, q in (both or {}).items():
        bones[k + "L"], bones[k + "R"] = q, mir(q)
    for k, q in (L or {}).items():
        bones[k + "L"] = q
    for k, q in (R or {}).items():
        bones[k + "R"] = mir(q)
    bones.update(mid or {})
    return dict(title=title, bones={k: [round(x, 5) for x in q] for k, q in bones.items()}, hips=list(hips), shapes=shapes or {}, face=face, gaze=list(gaze), props=props or [], turn=turn)


POSES = {
    "rest": pose("Rest pose (how the files are built)"),
    "stand": pose("Stand", both=dict(arm=arm(-15, 4), fore=elbow(14), thigh=hip(0, 1.5), foot=foot(0, 6)), mid=dict(head=lean(-2)), face="neutral"),
    "walk_a": pose("Walk: contact", L=dict(arm=arm(-17, -26), fore=elbow(12), thigh=hip(28), shin=knee(6), foot=foot(16)),
                   R=dict(arm=arm(-17, 30), fore=elbow(34), thigh=hip(-20), shin=knee(22), foot=foot(-18)),
                   mid=dict(spine=lean(3, 0, -6), chest=lean(0, 0, 12), head=lean(-2, 0, -6)), hips=(0, -0.030, 0), face="smile", turn=-0.55),
    "walk_b": pose("Walk: passing", L=dict(arm=arm(-17, 4), fore=elbow(18), thigh=hip(2), shin=knee(2)),
                   R=dict(arm=arm(-17, 0), fore=elbow(22), thigh=hip(26), shin=knee(62), foot=foot(-8)),
                   mid=dict(spine=lean(3), head=lean(-2)), hips=(0, 0.0, 0), face="smile", turn=-0.55),
    "run": pose("Run", L=dict(arm=arm(-14, -52), fore=elbow(88), thigh=hip(58), shin=knee(74), foot=foot(8)),
                R=dict(arm=arm(-14, 46), fore=elbow(96), thigh=hip(-30), shin=knee(40), foot=foot(-32)),
                mid=dict(spine=lean(11, 0, -10), chest=lean(4, 0, 20), head=lean(-12, 0, -10)), hips=(0, -0.020, 0), face="happy", turn=-0.7),
    "throw": pose("Throw a snowball", L=dict(thigh=hip(26, 4), shin=knee(20), **reach((0.30, -0.20, 0.93), (0.20, 0.05, 0.98))),
                  R=dict(thigh=hip(-18, 6, 12), shin=knee(16), foot=foot(-12, 10), **reach((0.62, 0.30, -0.72), (0.20, 0.97, -0.10))),
                  mid=dict(spine=lean(-6, 0, -14), chest=lean(-4, 0, -20), head=lean(4, 0, 30)), shapes={"h_gripR": 0.8}, face="determined",
                  props=[dict(kind="snowball", hand="R")], turn=-0.5),
    "sit_sled": pose("Sit on a sled", both=dict(thigh=hip(100, 6), shin=knee(58), foot=foot(10), **reach((0.22, -0.62, 0.75), (0.02, -0.10, 0.99))),
                     mid=dict(spine=lean(-4), chest=lean(6), head=lean(-2)), hips=(0, -0.50, 0), shapes={"h_gripL": 1, "h_gripR": 1}, face="happy",
                     props=[dict(kind="sled"), dict(kind="rope")], turn=-0.6),
    "skate": pose("Skate glide", L=dict(arm=arm(34, -14), fore=elbow(18), thigh=hip(14, 3), shin=knee(26), foot=foot(10)),
                  R=dict(arm=arm(26, 24), fore=elbow(26), thigh=hip(-34, 10, 16), shin=knee(38), foot=foot(-22, 6)),
                  mid=dict(spine=lean(16, 0, 0), chest=lean(6, 0, 6), head=lean(-18)), hips=(0, -0.040, 0), face="smile", props=[dict(kind="skates")], turn=-0.75),
    "rod": pose("Hold a fishing rod", L=dict(thigh=hip(0, 3), **reach((0.20, -0.80, 0.56), (-0.45, 0.10, 0.88))),
                R=dict(thigh=hip(0, 3), **reach((0.18, -0.72, 0.66), (-0.20, 0.35, 0.92))),
                mid=dict(spine=lean(3), head=lean(4)), shapes={"h_gripL": 1, "h_gripR": 1}, face="thinking", gaze=(0, -8), props=[dict(kind="rod", hand="R")], turn=-1.15),
    "wave": pose("Wave", L=dict(arm=arm(-15, 4), fore=elbow(14), thigh=hip(0, 2)),
                 R=dict(arm=arm(96, 8, -70), fore=elbow(62), hand=q_axis(Z, 12), thigh=hip(0, 2)),
                 mid=dict(spine=lean(0, 3), head=lean(-2, -6)), face="happy"),
    "cheer": pose("Cheer", both=dict(arm=arm(142, 6, -30), fore=elbow(22), thigh=hip(4, 7), shin=knee(8), foot=foot(-4, 4)),
                  mid=dict(spine=lean(-5), chest=lean(-5), head=lean(-8)), hips=(0, 0.035, 0), face="laugh"),
    "think": pose("Thinking (never sad about a wrong answer for long)", L=dict(arm=arm(-18, 24), fore=elbow(52, 40), thigh=hip(0, 2)),
                  R=dict(arm=arm(-22, 40, 10), fore=elbow(128, 10), thigh=hip(0, 2)),
                  mid=dict(spine=lean(2, 2), head=lean(4, 6, -6)), face="thinking", gaze=(14, 10)),
    "sad": pose("A soft, brief 'oh'", both=dict(arm=arm(-20, -2), fore=elbow(6), thigh=hip(0, 1)), mid=dict(spine=lean(7), chest=lean(6), head=lean(14)), face="sad", gaze=(0, -10)),
    "arms_up": pose("Bend test: arms straight up", both=dict(arm=arm(150, 0), fore=elbow(0))),
    "crouch": pose("Bend test: full crouch", both=dict(arm=arm(-10, 50), fore=elbow(40), thigh=hip(112, 9), shin=knee(128), foot=foot(22)),
                   mid=dict(spine=lean(16), chest=lean(8), head=lean(-20)), hips=(0, -0.50, -0.06), turn=-0.7),
    "chair": pose("Bend test: sitting on a chair", both=dict(arm=arm(-16, 16), fore=elbow(40), thigh=hip(90, 3), shin=knee(90)), hips=(0, -0.36, 0), props=[dict(kind="stool")], turn=-0.7),
}

if __name__ == "__main__":
    out = os.path.join(HERE, "poses.json")
    with open(out, "w") as fh:
        json.dump(dict(note="Generated by art/viewer/make_poses.py: review poses, not game clips.", poses=POSES), fh, indent=1)
        fh.write("\n")
    print(f"poses: {len(POSES)} written to {out}")
