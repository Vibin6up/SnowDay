"""Shared makers for the kid's body and everything that bends with it (coat, trousers, boots, mittens, scarf).

The body is built for the MIDDLE band (grades 2-3) in the rest pose of kitspec.KID_REST: arms 24 degrees from straight
down, feet on y = 0, facing +Z. The two other bands are the same files stretched by the band table (kitspec.band_bones).

How it bends without collapsing, with one bone per limb segment and no helper bones:
  * shoulders and hips are BALL JOINTS: the sleeve and the trouser leg end in a ball round the joint that sits inside
    the coat body or the trouser seat and follows the limb only. Any angle keeps its volume; the seam is where a real
    coat has one.
  * elbows and knees are one piece of cloth. The outside of the bend (elbow point, kneecap) blends over a long zone
    and starts a little fuller; the inside blends over a short zone and folds like padded cloth does.
  * hands and boots are solid pieces on one bone that sit inside a cuff.
"""
import math
import numpy as np
from clay import *
import kitspec as K

R = {k: A(*v) for k, v in K.KID_REST.items()}
ARM_D = (R["foreL"] - R["armL"]) / np.linalg.norm(R["foreL"] - R["armL"])          # the left arm's direction at rest
ARM_OUT = A(ARM_D[1] * -1, ARM_D[0], 0.0)                                              # square to it, away from the body
ARM_OUT = ARM_OUT if ARM_OUT[0] > 0 else -ARM_OUT
UP_ARM, FORE = float(np.linalg.norm(R["foreL"] - R["armL"])), float(np.linalg.norm(R["handL"] - R["foreL"]))
PALM_N = -ARM_OUT                                                                     # out of the left palm: toward the body
Z = A(0, 0, 1.0)


def recalc_normals(p):
    v, t = p["v"], p["t"]
    fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    n = np.zeros_like(v)
    for k in range(3):
        np.add.at(n, t[:, k], fn)
    p["n"] = n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
    return p


def loft(rings, seg, cap0=True, cap1=True, phase=0.0):
    """A tube through rings. ring = (centre, e1, e2, r1, r2[, power]): a rounded-box cross-section (power 2 = ellipse).
    Returns (part, ring index per vertex, cos of the angle from e1 per vertex). Caps close an end with a point."""
    V, RI, CA, H = [], [], [], []
    a = (np.arange(seg) + phase) / seg * 2 * np.pi
    for i, rg in enumerate(rings):
        c, e1, e2, r1, r2 = A(*rg[0]), A(*rg[1]), A(*rg[2]), rg[3], rg[4]
        pw = rg[5] if len(rg) > 5 else 2.0
        ca, sa = np.cos(a), np.sin(a)
        x = np.sign(ca) * np.abs(ca) ** (2.0 / pw) * r1
        y = np.sign(sa) * np.abs(sa) ** (2.0 / pw) * r2
        V.append(c + x[:, None] * e1 + y[:, None] * e2)
        H.append(np.tile(c, (seg, 1)))
        RI += [i] * seg
        CA += ca.tolist()
    V, H = np.concatenate(V), np.concatenate(H)
    T = []
    for i in range(len(rings) - 1):
        for k in range(seg):
            l = (k + 1) % seg
            T += [(i * seg + k, i * seg + l, (i + 1) * seg + k), (i * seg + l, (i + 1) * seg + l, (i + 1) * seg + k)]
    for end, on in ((0, cap0), (len(rings) - 1, cap1)):
        if not on:
            continue
        b = len(V)
        V = np.vstack([V, A(*rings[end][0])])
        nb = A(*rings[end][0]) - A(*rings[1 if end == 0 else end - 1][0])
        H = np.vstack([H, A(*rings[end][0]) - nb / max(np.linalg.norm(nb), 1e-9) * 0.05])
        RI.append(end)
        CA.append(0.0)
        for k in range(seg):
            T.append((end * seg + k, end * seg + (k + 1) % seg, b))
    p = part(V, V - H, T)
    p["n"] /= np.maximum(np.linalg.norm(p["n"], axis=1, keepdims=True), 1e-12)
    p = recalc_normals(fix_winding(_drop_flat(p)))
    return p, np.array(RI), np.array(CA)


def _drop_flat(p):
    v, t = p["v"], p["t"]
    p["t"] = t[np.linalg.norm(np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]), axis=1) > 1e-11]
    return p


def hinge(s, ca, s0, h_in, h_out):
    """Share of the far bone at distance s along a limb, for a joint at s0. ca = +1 on the outside of the bend, -1 inside."""
    h = lerp(h_in, h_out, (ca + 1) * 0.5)
    return sstep(s0 - h, s0 + h, s)


# ---- limbs -----------------------------------------------------------------------------------------------------
def sleeve(lod, r=1.0, cuff=True, ball=True, quilt=0.0):
    """The LEFT arm from the shoulder joint to the wrist as one tube. s = distance from the shoulder joint.
    -> (part with weights, s per vertex). r scales the thickness (1 = the puffy coat sleeve; the bare arm is thinner)."""
    seg = Q(10, 8, 4)
    e1, e2 = -Z, np.cross(ARM_D, -Z)                              # e1 = the outside of the elbow bend (the back)
    S = [(-0.064, 0.030), (-0.046, 0.058), (-0.020, 0.074)] if ball else []
    S += [(0.0, 0.079), (0.060, 0.081), (0.130, 0.077), (0.195, 0.073), (0.232, 0.072), (UP_ARM, 0.073), (0.290, 0.072), (0.330, 0.071), (0.390, 0.069), (0.445, 0.066)]
    if lod == 1:
        S = [x for i, x in enumerate(S) if i not in (1, 5, 9, 11)] if ball else [x for i, x in enumerate(S) if i not in (2, 6, 8)]
    if lod == 2:
        S = [(-0.030, 0.066), (0.150, 0.076), (UP_ARM, 0.073), (0.445, 0.066)] if ball else [(0.0, 0.079), (0.150, 0.076), (UP_ARM, 0.073), (0.445, 0.066)]      # far: the tube simply starts inside the coat
    if cuff:
        S += [(0.452, 0.073), (0.476, 0.073), (0.484, 0.056)] if lod < 2 else [(0.482, 0.068)]
    rings = []
    for s, rad in S:
        k = math.exp(-((s - UP_ARM) / 0.035) ** 2)                # the elbow starts a little fuller on its outside
        q = 1 - 0.085 * (math.exp(-((s - 0.130) / 0.012) ** 2) + math.exp(-((s - 0.390) / 0.012) ** 2)) * quilt      # a puffy sleeve's two seams
        rings.append((R["armL"] + ARM_D * s + e1 * 0.006 * k * r, e1, e2, rad * r * q * (1 + 0.05 * k), rad * r * q))
    p, ri, ca = loft(rings, seg, cap0=True, cap1=True)
    s = np.array([x[0] for x in S])[ri]
    wf = hinge(s, ca, UP_ARM, 0.016, 0.060)
    weights(p, armL=1 - wf, foreL=wf)
    return p, s


def leg(lod, r=1.0, ball=True, end=0.605):
    """The LEFT leg from the hip joint to the ankle. s = distance below the hip joint. -> (part with weights, s)."""
    seg = Q(10, 8, 5)
    e1, e2 = Z, A(-1.0, 0, 0)                                      # e1 = the outside of the knee bend (the front)
    TH = 0.36
    S = [(-0.078, 0.030), (-0.056, 0.068), (-0.024, 0.092)] if ball else []
    S += [(0.0, 0.100), (0.085, 0.099), (0.175, 0.094), (0.265, 0.088), (0.320, 0.085), (TH, 0.084), (0.400, 0.083), (0.450, 0.082), (0.520, 0.081), (0.575, 0.076), (end, 0.064)]
    if lod == 1:
        S = [x for i, x in enumerate(S) if i not in ((1, 4, 5, 10, 12) if ball else (1, 2, 7, 9))]
    if lod == 2:
        S = [(-0.040 if ball else 0.0, 0.094), (0.200, 0.092), (TH, 0.084), (min(end, 0.560), 0.070)]
    rings = []
    for s, rad in S:
        k = math.exp(-((s - TH) / 0.040) ** 2)
        rings.append((R["thighL"] + A(0, -s, 0) + e1 * 0.007 * k * r, e1, e2, rad * r * (1 + 0.06 * k), rad * r))
    p, ri, ca = loft(rings, seg, cap0=True, cap1=True)
    s = np.array([x[0] for x in S])[ri]
    wf = hinge(s, ca, TH, 0.018, 0.070)
    weights(p, thighL=1 - wf, shinL=wf)
    return p, s


def both(p):
    """A left-side part and its mirror."""
    return join(p, flipx(p))


# ---- trunk -----------------------------------------------------------------------------------------------------
def trunk_weights(p, hem_follows_thighs=0.0):
    """Hips, spine and chest by height; the collar bones lift the shoulders; a jacket's front hem rides up on the lap."""
    v = p["v"]
    y, x = v[:, 1], np.abs(v[:, 0])
    hips = 1 - sstep(0.84, 0.97, y)
    chest = sstep(1.00, 1.13, y)
    spine = np.clip(1 - hips - chest, 0, 1)
    sh = 0.55 * sstep(0.09, 0.19, x) * sstep(1.17, 1.26, y)
    shl, shr = sh * (v[:, 0] > 0), sh * (v[:, 0] < 0)
    neck = 0.5 * sstep(1.30, 1.36, y) * sstep(0.12, 0.06, x)
    th = hem_follows_thighs * sstep(0.88, 0.74, y) * sstep(-0.03, 0.09, v[:, 2])
    thl, thr = th * sstep(-0.02, 0.06, v[:, 0]), th * sstep(0.02, -0.06, v[:, 0])
    k = 1 - sh - neck
    k2 = 1 - thl - thr
    return weights(p, hips=hips * k * k2, spine=spine * k * k2, chest=chest * k, shoulderL=shl, shoulderR=shr, neck=neck, thighL=thl, thighR=thr)


def trunk(rows, seg, pw=2.5, z0=0.0):
    """Rows of (y, half width, half depth[, z centre]) from bottom to top -> a closed tube."""
    rings = [((0, r[0], r[3] if len(r) > 3 else z0), (0, 0, 1.0), (1.0, 0, 0), r[2], r[1], pw) for r in rows]
    p, ri, ca = loft(rings, seg)
    return p


# ---- hands and feet ----------------------------------------------------------------------------------------------
def hand_frame():
    """The left hand's own axes at rest: along the fingers, out of the palm, toward the thumb."""
    return ARM_D, PALM_N, Z


def w_grip(v, scale=1.0):
    """The hand closes round something held across the palm: the finger block curls toward the palm at two knuckles,
    the thumb comes to meet it. (A shape, so it is exact when fully closed and a fair in-between.)"""
    d, n, t = hand_frame()
    W = R["handL"]
    q = v - W
    a, b, c = q @ d / scale, q @ n / scale, q @ t / scale          # along the fingers, out of the palm, toward the thumb
    thumb = sstep(0.024, 0.042, c) * sstep(-0.01, 0.02, a)
    for ang, ha in ((1.10, 0.056), (0.95, 0.092)):                 # two knuckles, each turns what lies beyond it
        k = sstep(ha - 0.010, ha + 0.016, a) * (1 - thumb)
        th = ang * k
        pa, pb = a - ha, b - 0.008
        a, b = ha + pa * np.cos(th) - pb * np.sin(th), 0.008 + pa * np.sin(th) + pb * np.cos(th)
    far = sstep(0.02, 0.07, q @ d / scale)
    b = b + thumb * 0.030 * far                                    # the thumb swings in front of the palm
    c = c - thumb * 0.022 * far
    return W + (a[:, None] * d + b[:, None] * n + c[:, None] * t) * scale


def in_frame(g, origin, ax, ay, az):
    """Field g written in a local frame (origin + three axes) -> the same field in body space."""
    return lambda p: g(np.stack([(p - origin) @ ax, (p - origin) @ ay, (p - origin) @ az], 1))


def hand_field(scale=1.0, mitten=True):
    """The left hand as clay: a palm-and-fingers block with a thumb, gently cupped. Mitten = fuller and rounder.
    Local axes: x along the fingers, y out of the palm, z toward the thumb."""
    k = 1.0 if mitten else 0.86
    palm = ell((0.060, 0.004, 0.0), (0.062, 0.041 * k, 0.052 * k))
    tips = ell((0.092, 0.012, -0.002), (0.036, 0.034 * k, 0.046 * k))
    thumb = cap((0.030, 0.006, 0.034), (0.074, 0.014, 0.066), 0.024 * k, 0.019 * k)
    wrist = cap((-0.030, 0, 0), (0.020, 0, 0), 0.040 * k, 0.042 * k)
    f = U(0.018, U(0.020, U(0.016, palm, tips), thumb), wrist)
    d, n, t = hand_frame()
    return in_frame(mv(f, (0, 0, 0), scale), R["handL"], d, n, t)


def hand_socket(scale=1.0):
    """Where a held thing sits in the LEFT hand and how it is turned: socket +Y runs along the grip (toward the thumb),
    +Z comes out of the palm, +X points to the fingertips."""
    d, n, t = hand_frame()
    pos = R["handL"] + d * 0.078 * scale + n * 0.040 * scale
    return pos, _quat(d, t, n)


def _quat(x, y, z):
    """Unit quaternion (x, y, z, w) of the rotation whose columns are the axes x, y, z."""
    m = np.stack([x, y, z], 1)
    tr = m[0, 0] + m[1, 1] + m[2, 2]
    if tr > 0:
        s = math.sqrt(tr + 1.0) * 2
        q = ((m[2, 1] - m[1, 2]) / s, (m[0, 2] - m[2, 0]) / s, (m[1, 0] - m[0, 1]) / s, 0.25 * s)
    elif m[0, 0] > m[1, 1] and m[0, 0] > m[2, 2]:
        s = math.sqrt(1.0 + m[0, 0] - m[1, 1] - m[2, 2]) * 2
        q = (0.25 * s, (m[0, 1] + m[1, 0]) / s, (m[0, 2] + m[2, 0]) / s, (m[2, 1] - m[1, 2]) / s)
    elif m[1, 1] > m[2, 2]:
        s = math.sqrt(1.0 + m[1, 1] - m[0, 0] - m[2, 2]) * 2
        q = ((m[0, 1] + m[1, 0]) / s, 0.25 * s, (m[1, 2] + m[2, 1]) / s, (m[0, 2] - m[2, 0]) / s)
    else:
        s = math.sqrt(1.0 + m[2, 2] - m[0, 0] - m[1, 1]) * 2
        q = ((m[0, 2] + m[2, 0]) / s, (m[1, 2] + m[2, 1]) / s, 0.25 * s, (m[1, 0] - m[0, 1]) / s)
    return tuple(round(float(a), 6) for a in q)


def mirror_socket(pos, quat):
    """The same socket on the right side."""
    x, y, z, w = quat
    return (-pos[0], pos[1], pos[2]), (x, -y, -z, w)


def foot_field(boot=True):
    """The left foot as clay, standing on y = 0: a chunky snow boot (or a sock foot for the bare body)."""
    x = float(R["footL"][0])
    k = 1.0 if boot else 0.72
    sole = ell((x, 0.044, 0.040), (0.082 * k, 0.056, 0.138 * k))
    toe = ell((x, 0.066, 0.112), (0.078 * k, 0.066 * k, 0.074 * k))
    heel = ell((x, 0.060, -0.052), (0.070 * k, 0.060, 0.056 * k))
    shaft = cap((x, 0.080, -0.010), (x, 0.225 if boot else 0.150, -0.006), 0.078 * k, 0.084 * k if boot else 0.052)
    f = U(0.045, U(0.034, sole, toe, heel), shaft)
    return cut(0.006, f, plane((0, 1, 0), 0.0))
