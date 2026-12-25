"""Shimmering Northern Lights (Aurora) woven winter mantle: sleek deep-sky celestial under-tunic,
multi-tiered ribbon-pleated northern-lights woven mantle sweeping dramatically over the shoulders,
a luminous undulating aurora glow hem ribbon blending emerald-green (`aurora_green`) into arctic
violet (`aurora_violet`) and ice-cyan (`ice`) using the `glow` surface family so it shimmers softly
by day and radiantly at night, topped with crystalline aurora shoulder crests and a faceted crystal
clasp at the throat.
Rigged to the kid skeleton (art/kid/_rig.py) across all three grade bands.
Slots: main (celestial woven mantle & tunic), trim (aurora accent inner lining & cuffs),
metal (shimmering clasp chain); luminous hem uses `glow` family and shoulder crystals use `ice`."""
import numpy as np
from clay import *
import _rig as G
import palette as P

ASSET = dict(
    id="coat_aurora_cape", cls="coat", version=1, title="Northern Lights aurora cape", slot="torso",
    covers=["spine", "chest", "neck", "shoulderL", "shoulderR", "armL", "armR", "foreL", "foreR"],
)

PW = 2.4
TUNIC = [
    (0.700, 0.190, 0.150, 0.004),
    (0.750, 0.200, 0.158, 0.005),
    (0.865, 0.206, 0.162, 0.006),
    (1.000, 0.204, 0.158, 0.005),
    (1.135, 0.198, 0.146, 0.001),
    (1.230, 0.184, 0.130, -0.004),
    (1.290, 0.144, 0.106, -0.007),
    (1.334, 0.085, 0.082, -0.008),
]


def _cape_weights(p):
    v = p["v"]
    y = v[:, 1]
    w_chest = sstep(0.92, 1.24, y)
    w_hips = (1.0 - sstep(0.60, 0.96, y)) * 0.55
    w_spine = np.clip(1.0 - w_chest - w_hips, 0.0, 1.0)
    t_share = (1.0 - sstep(0.54, 0.84, y)) * 0.22
    wL = t_share * sstep(-0.04, 0.14, v[:, 0])
    wR = t_share * sstep(-0.04, 0.14, -v[:, 0])
    rem = np.clip(1.0 - wL - wR, 0.0, 1.0)
    weights(p, chest=w_chest * rem, spine=w_spine * rem, hips=w_hips * rem, thighL=wL, thighR=wR)
    return p


def make_aurora_mantle(lod):
    """Billowing ribbon-pleated northern-lights woven mantle + separate luminous `glow` hem skirt
    (kept as a separate part so ZERO triangles mix `wool` and `glow` families!)."""
    nu = Q(16, 10, 6)
    # Upper woven mantle body: neck (1.320) down to glow-hem seam (0.688)
    upper_rows = [
        (1.320, 0.130, 0.118, -0.012, 2.38, 0.000),
        (1.276, 0.232, 0.172, -0.022, 2.24, 0.008),
        (1.160, 0.264, 0.214, -0.052, 1.92, 0.018),
        (0.995, 0.296, 0.262, -0.088, 1.74, 0.028),
        (0.835, 0.330, 0.308, -0.122, 1.64, 0.036),
        (0.688, 0.360, 0.350, -0.152, 1.56, 0.042),
    ]
    if lod == 1:
        upper_rows = [upper_rows[0], upper_rows[1], upper_rows[3], upper_rows[5]]
    elif lod == 2:
        upper_rows = [upper_rows[0], upper_rows[2], upper_rows[5]]

    # Lower luminous aurora glow ribbon hem: seamlessly continues from 0.688 down to undulating 0.545!
    hem_rows = [
        (0.690, 0.360, 0.350, -0.152, 1.56, 0.042),
        (0.618, 0.376, 0.370, -0.168, 1.52, 0.046),
        (0.548, 0.392, 0.388, -0.184, 1.48, 0.050),
    ] if lod < 2 else [
        (0.690, 0.360, 0.350, -0.152, 1.56, 0.042),
        (0.556, 0.388, 0.384, -0.180, 1.48, 0.048),
    ]

    def eval_rows(rows_spec, u_arr, v_arr, inward=0.0, hem_wave=False):
        j = np.clip(np.round(v_arr * (len(rows_spec) - 1)).astype(int), 0, len(rows_spec) - 1)
        ys = np.array([r[0] for r in rows_spec])[j]
        rx = np.array([r[1] for r in rows_spec])[j]
        rz = np.array([r[2] for r in rows_spec])[j]
        zc = np.array([r[3] for r in rows_spec])[j]
        ang_max = np.array([r[4] for r in rows_spec])[j]
        pamp = np.array([r[5] for r in rows_spec])[j]
        s = u_arr * 2.0 - 1.0
        th = s * ang_max
        # Flowing northern-lights curtain waves (asymmetric graceful ribbon drape!)
        pleat = np.cos(s * np.pi * 4.0 + 0.35) * pamp
        edge_t = 1.0 - (np.abs(s) ** 6)
        x = np.sin(th) * (rx + pleat - inward * edge_t)
        z = zc - np.cos(th) * (rz + pleat - inward * edge_t)
        y = ys + (np.abs(s) ** 2.1) * (1.0 - np.clip((ys - 0.55) / 0.76, 0.0, 1.0)) * 0.060
        if hem_wave:
            # Undulating aurora-curtain wave along the lower luminous hem edge
            y = y + v_arr * np.sin(s * np.pi * 3.0) * 0.026
        return np.stack([x, y, z], 1)

    outer = surf(nu, len(upper_rows) - 1, lambda u, v: eval_rows(upper_rows, u, v, 0.0), wrap_u=False)
    outer = fix_winding(G.recalc_normals(outer))
    if np.sum(outer["n"] * (outer["v"] - A(0.0, 0.98, 0.08)), axis=1).mean() < 0:
        outer["t"] = outer["t"][:, ::-1]
        outer = G.recalc_normals(outer)
    # Soft gradient weave across the upper mantle from main midnight-blue toward aurora trim near the glow border
    mix_t = sstep(0.95, 0.69, outer["v"][:, 1]) * 0.65
    paint(outer, slot="main", slot2="trim", mix=mix_t, fam="wool")

    parts = [_cape_weights(outer)]

    if lod < 2:
        inner = surf(nu, len(upper_rows) - 1, lambda u, v: eval_rows(upper_rows, u, v, 0.015), wrap_u=False)
        inner = G.recalc_normals(inner)
        if np.sum(inner["n"] * (inner["v"] - A(0.0, 0.98, 0.08)), axis=1).mean() > 0:
            inner["t"] = inner["t"][:, ::-1]
            inner = G.recalc_normals(inner)
        paint(inner, slot="trim", fam="wool")
        inner["ao"] = np.full(len(inner["v"]), 0.76)
        parts.append(_cape_weights(inner))

    # Luminous aurora glow hem ribbon (pure `glow` family! Emerald -> Ice Cyan -> Aurora Violet wave!)
    def aurora_colour(vv):
        t = np.clip((vv[:, 0] + 0.38) / 0.76, 0.0, 1.0)
        g_col = A(*P.ROLE_RGB["aurora_green"])
        i_col = A(*P.ROLE_RGB["ice"])
        v_col = A(*P.ROLE_RGB["aurora_violet"])
        # Smooth tri-colour northern lights gradient across the cape sweep
        c1 = lerp(g_col, i_col, np.clip(t * 2.0, 0.0, 1.0)[:, None])
        c2 = lerp(i_col, v_col, np.clip((t - 0.5) * 2.0, 0.0, 1.0)[:, None])
        return np.where((t < 0.5)[:, None], c1, c2)

    hem_out = surf(nu, len(hem_rows) - 1, lambda u, v: eval_rows(hem_rows, u, v, 0.0, hem_wave=True), wrap_u=False)
    hem_out = fix_winding(G.recalc_normals(hem_out))
    if np.sum(hem_out["n"] * (hem_out["v"] - A(0.0, 0.62, 0.08)), axis=1).mean() < 0:
        hem_out["t"] = hem_out["t"][:, ::-1]
        hem_out = G.recalc_normals(hem_out)
    paint(hem_out, colour=aurora_colour, fam="glow")
    parts.append(_cape_weights(hem_out))

    if lod < 2:
        hem_in = surf(nu, len(hem_rows) - 1, lambda u, v: eval_rows(hem_rows, u, v, 0.014, hem_wave=True), wrap_u=False)
        hem_in = G.recalc_normals(hem_in)
        if np.sum(hem_in["n"] * (hem_in["v"] - A(0.0, 0.62, 0.08)), axis=1).mean() > 0:
            hem_in["t"] = hem_in["t"][:, ::-1]
            hem_in = G.recalc_normals(hem_in)
        paint(hem_in, colour=aurora_colour, fam="glow")
        parts.append(_cape_weights(hem_in))

    return parts


def make_aurora_collar_and_clasp(lod):
    """Woven iridescent collar shawl + faceted ice-crystal northern-lights shoulder crests & chest gem clasp."""
    parts = []
    # Soft woven shawl collar framing the shoulders
    n = Q(14, 9, 6)
    ring = [
        (np.sin(a) * 0.130, 1.334 - 0.028 * np.cos(a), -0.016 + np.cos(a) * 0.120)
        for a in np.linspace(0.0, 2.0 * np.pi, n, endpoint=False)
    ]
    rads = [0.036 + 0.010 * (1.0 - np.cos(a)) * 0.5 for a in np.linspace(0.0, 2.0 * np.pi, n, endpoint=False)]
    col = tube(ring, rads, Q(6, 4, 3), closed=True)
    paint(col, slot="trim", fam="wool")
    weights(col, chest=0.80, neck=0.20)
    parts.append(col)

    if lod < 2:
        # Glowing aurora prism diamond gem centered at the throat clasp!
        gem = ball((0.0, 1.248, 0.148), (0.028, 0.040, 0.016), Q(6, 4), Q(4, 3))
        paint(gem, colour="aurora_green", fam="glow")
        weights(gem, chest=0.92, neck=0.08)
        parts.append(gem)

        # Metallic bezel + braided aurora clasp cord sweeping to crystal shoulder brooches
        chain = tube(
            [(-0.096, 1.278, 0.114), (-0.048, 1.254, 0.138), (0.0, 1.248, 0.144), (0.048, 1.254, 0.138), (0.096, 1.278, 0.114)],
            0.0075, Q(5, 4),
        )
        paint(chain, slot="metal", fam="metal")
        weights(chain, chest=0.92, neck=0.08)
        parts.append(chain)

        # Twin sparkling crystalline aurora shoulder brooches (`ice` family!)
        for sx in (1.0, -1.0):
            crys = ball((sx * 0.112, 1.292, 0.096), (0.026, 0.032, 0.018), Q(6, 4), 3)
            paint(crys, colour="ice", fam="ice")
            weights(crys, chest=0.72, shoulderL=0.28 if sx > 0 else 0.0, shoulderR=0.28 if sx < 0 else 0.0)
            parts.append(crys)

    if lod == 0:
        # Graceful sweeping luminous aurora shoulder ribbon arcs (`glow` family!)
        for sx in (1.0, -1.0):
            arc = tube(
                [(sx * 0.116, 1.296, 0.094), (sx * 0.210, 1.280, -0.010), (sx * 0.236, 1.195, -0.145)],
                [0.012, 0.015, 0.011], 4,
            )
            paint(arc, colour="aurora_violet" if sx > 0 else "aurora_green", fam="glow")
            weights(arc, chest=0.80, shoulderL=0.20 if sx > 0 else 0.0, shoulderR=0.20 if sx < 0 else 0.0)
            parts.append(arc)

    return parts


def build(lod):
    t_seg = Q(14, 9, 6)
    if lod == 0:
        t_rows = [(0.696, 0.120, 0.098, 0.004)] + TUNIC
    elif lod == 1:
        t_rows = [(0.696, 0.120, 0.098, 0.004)] + [TUNIC[i] for i in (0, 2, 4, 5, 7)]
    else:
        t_rows = [TUNIC[i] for i in (0, 3, 5, 7)]
    tunic = G.trunk(t_rows, t_seg, pw=PW)
    paint(tunic, slot="main", fam="wool")
    paint(tunic, slot="trim", fam="wool", where=tunic["v"][:, 1] < 0.745)
    G.trunk_weights(tunic, hem_follows_thighs=0.45)

    # Sleek celestial sleeves with shimmering aurora wrist cuffs
    if lod < 2:
        arm, _ = G.sleeve(lod, 0.92, cuff=False, quilt=0.0, seg=Q(8, 6, 4))
        paint(arm, slot="main", fam="wool")
        cuff = G.rib_cuff(lod, rad=0.070, ribs=Q(8, 6, 4))
        paint(cuff, colour="aurora_green", fam="glow")
        arms = G.both(join(arm, cuff))
    else:
        arm, s = G.sleeve(lod, 0.92, seg=4)
        paint(arm, slot="main", fam="wool")
        paint(arm, slot="trim", fam="wool", where=s > 0.440)
        arms = G.both(arm)

    parts = [tunic, arms] + make_aurora_mantle(lod) + make_aurora_collar_and_clasp(lod)

    p = join(parts)
    keep = p["ao"].copy()
    bake_ao(p, dist=0.16, rays=Q(36, 24, 12), strength=0.40)
    smooth_ao(p, 1)
    p["ao"] = p["ao"] * keep / np.maximum(keep.max(), 1e-9)
    return p


def sockets():
    return {}
