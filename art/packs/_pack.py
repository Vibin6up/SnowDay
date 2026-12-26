"""Shared flush-fit harness, curved spine backing plate, and contoured shoulder straps for all packs.
Origin is the `chest` bone frame (g23 root y=1.10, z=0). Coordinates hug the common envelope of
coat_puffer, coat_parka, coat_santa, coat_elf, coat_varsity, coat_hoodie, coat_sweater, coat_vest."""
import math
import numpy as np
from clay import *
import _rig as G

# Representative winter-coat torso envelope (y_root, half_width, half_depth, z_centre)
_PW = 2.55
_ENVELOPE = [
    (0.820, 0.222, 0.175, 0.006),
    (0.905, 0.214, 0.167, 0.006),
    (0.985, 0.215, 0.167, 0.006),
    (1.045, 0.211, 0.162, 0.005),
    (1.145, 0.201, 0.148, 0.000),
    (1.215, 0.186, 0.134, -0.004),
    (1.268, 0.166, 0.118, -0.006),
    (1.305, 0.128, 0.100, -0.008),
    (1.338, 0.088, 0.086, -0.008),
]
_EY = [r[0] for r in _ENVELOPE]
_EHW = [r[1] for r in _ENVELOPE]
_EHD = [r[2] for r in _ENVELOPE]
_EZC = [r[3] for r in _ENVELOPE]


def coat_props(yc):
    """(hw, hd, zc) of the winter-coat envelope at chest-local height yc."""
    y = yc + 1.10
    return (
        float(np.interp(y, _EY, _EHW)),
        float(np.interp(y, _EY, _EHD)),
        float(np.interp(y, _EY, _EZC)),
    )


def coat_z(x, yc, side=-1):
    """Coat surface Z at (x, chest-local yc). side=-1 for back, +1 for front."""
    hw, hd, zc = coat_props(yc)
    t = min(abs(x) / max(hw, 1e-6), 0.992)
    return zc + side * ((1.0 - t ** _PW) ** (1.0 / _PW)) * hd


def coat_back_z(x, yc):
    return coat_z(x, yc, side=-1)


def coat_outer_point(theta, yc, lift=0.005):
    """Point on the superellipse coat ring at angle theta (0=+Z front, pi/2=+X left, pi=-Z back)
    pushed outward by `lift` along the radial surface direction."""
    hw, hd, zc = coat_props(yc)
    ct, st = math.cos(theta), math.sin(theta)
    p = 2.0 / _PW
    x = math.copysign(abs(st) ** p, st) * hw
    z = zc + math.copysign(abs(ct) ** p, ct) * hd
    # Outward direction approx along (x/hw^2, 0, (z-zc)/hd^2)
    nx, nz = x / (hw * hw), (z - zc) / (hd * hd)
    ln = max(math.hypot(nx, nz), 1e-6)
    return (x + nx / ln * lift, yc, z + nz / ln * lift), (nx / ln, 0.0, nz / ln)


def backing_plate(lod, hw=0.115, y0=-0.105, y1=0.105, depth=0.036, colour=None, slot=None, fam="wool", sink=0.014):
    """Curved spine-hugging harness backing plate whose front face tucks `sink` inside the coat back curve
    across all winter coats (zero daylight gap in side/3-4 views!) and whose rear face mounts the pack cleanly."""
    ny = Q(3, 2, 2)
    rings = []
    y_samples = np.linspace(y0, y1, ny)
    for yc in y_samples:
        t = (yc - y0) / max(y1 - y0, 1e-6)
        end_fade = math.sin(max(0.12, min(0.88, t)) * math.pi)
        w = hw * (0.80 + 0.20 * end_fade)
        d = depth * (0.76 + 0.24 * end_fade)
        zc_back = coat_back_z(0.0, float(yc))
        zc_side = coat_back_z(min(w * 0.85, 0.16), float(yc))
        z_mid = 0.5 * (zc_back + zc_side) + sink - d * 0.5
        rings.append(((0.0, float(yc), z_mid), (0.0, 0.0, 1.0), (1.0, 0.0, 0.0), d * 0.62, w, 3.4))

    plate, _, _ = G.loft(rings, Q(8, 6, 4), cap0=True, cap1=True)
    v = plate["v"]
    for i in range(len(v)):
        cb = coat_back_z(float(v[i, 0]), float(v[i, 1]))
        c_mid = coat_back_z(0.0, float(v[i, 1]))
        v[i, 2] += (cb - c_mid) * 0.82
    G.recalc_normals(plate)
    plate = fix_winding(plate)
    if slot is not None:
        paint(plate, slot=slot, fam=fam)
    else:
        paint(plate, colour=colour, fam=fam)
    return plate


def _strap_frame(pts, nrms):
    """Build flattened rectangular-oval strap ribbon rings hugging the coat surface normal."""
    rings = []
    n = len(pts)
    for i in range(n):
        p = A(*pts[i])
        nrm = A(*nrms[i])
        nrm /= max(float(np.linalg.norm(nrm)), 1e-6)
        a = A(*pts[max(0, i - 1)])
        b = A(*pts[min(n - 1, i + 1)])
        tang = b - a
        tang /= max(float(np.linalg.norm(tang)), 1e-6)
        # Re-orthogonalize outward normal to tangent
        out = nrm - tang * float(nrm @ tang)
        ol = float(np.linalg.norm(out))
        if ol < 1e-5:
            out = A(0.0, 1.0, 0.0) if abs(tang[1]) < 0.9 else A(0.0, 0.0, 1.0)
            out -= tang * float(out @ tang)
            ol = max(float(np.linalg.norm(out)), 1e-6)
        out /= ol
        side = np.cross(tang, out)
        side /= max(float(np.linalg.norm(side)), 1e-6)
        rings.append((p, out, side))
    return rings


def make_straps(lod, top_anchor=(0.068, 0.092), bot_anchor=(0.070, -0.092),
                colour=None, slot=None, fam="wool", half_w=0.017, half_t=0.0085, lift=0.006):
    """Ergonomic flattened backpack harness straps anchored *directly inside* the pack backing plate
    at top_anchor & bot_anchor, hugging the coat contour tightly over the shoulder, down the front chest,
    and smoothly around the underarm back into the lower backing plate. Zero stubs, zero mid-air gaps."""
    tx, ty = top_anchor
    bx, by = bot_anchor
    # Anchor points sit slightly *inside* the backing plate (sink=-0.002 -> embedded cleanly!)
    top_z = coat_back_z(tx, ty) - 0.012
    bot_z = coat_back_z(bx, by) - 0.014

    # Upper back -> over shoulder yoke -> down front chest -> under arm -> lower back -> lower anchor
    pts_full = [
        ((tx, ty, top_z), (0.0, 0.0, -1.0)),
        ((0.094, 0.145, coat_back_z(0.094, 0.145) - lift - 0.004), (0.22, 0.42, -0.88)),
        ((0.106, 0.198, coat_back_z(0.106, 0.180) - lift - 0.004), (0.24, 0.78, -0.58)),
        ((0.114, 0.214, -0.006), (0.22, 0.97, 0.02)),
        ((0.122, 0.194, coat_z(0.122, 0.175, +1) + lift + 0.004), (0.25, 0.76, 0.60)),
        ((0.134, 0.112, coat_z(0.134, 0.112, +1) + lift + 0.002), (0.35, 0.22, 0.91)),
        ((0.150, 0.008, coat_z(0.150, 0.008, +1) + lift + 0.002), (0.48, -0.04, 0.87)),
        (coat_outer_point(1.16, -0.088, lift + 0.004)[0], coat_outer_point(1.16, -0.088, lift + 0.004)[1]),
        (coat_outer_point(1.62, -0.106, lift + 0.005)[0], coat_outer_point(1.62, -0.106, lift + 0.005)[1]),
        (coat_outer_point(2.22, -0.106, lift + 0.004)[0], coat_outer_point(2.22, -0.106, lift + 0.004)[1]),
        ((bx, by, bot_z), (0.0, 0.0, -1.0)),
    ]

    if lod == 1:
        idxs = (0, 2, 3, 5, 7, 9, 10)
        pts = [pts_full[i][0] for i in idxs]
        nrms = [pts_full[i][1] for i in idxs]
        seg = 4
    elif lod == 2:
        idxs = (0, 3, 6, 8, 10)
        pts = [pts_full[i][0] for i in idxs]
        nrms = [pts_full[i][1] for i in idxs]
        seg = 3
    else:
        idxs = (0, 1, 2, 3, 4, 5, 6, 8, 9, 10)
        pts = [pts_full[i][0] for i in idxs]
        nrms = [pts_full[i][1] for i in idxs]
        seg = 4

    frames = _strap_frame(pts, nrms)
    # Flattened webbing profile; both ends sit buried inside the pack backing plate so open caps save tris & avoid flipped end normals
    rings = [(c, out, side, half_t, half_w, 3.2) for c, out, side in frames]
    s_l, _, _ = G.loft(rings, seg, cap0=False, cap1=False, phase=0.5 if seg == 4 else 0.0)
    s_l = fix_winding(G.recalc_normals(s_l))
    if slot is not None:
        paint(s_l, slot=slot, fam=fam)
    else:
        paint(s_l, colour=colour, fam=fam)
    return [s_l, flipx(s_l)]
