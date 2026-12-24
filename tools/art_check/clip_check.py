#!/usr/bin/env python3
"""clip_check.py: plays every clip of the kit on all three grade bands, in numbers, and measures what the eye
would catch (art/CONTRACT.md 11, art/DIRECTION.md 18). Plain Python.

    python3 tools/art_check/clip_check.py [kit dir] [--json out.json] [--clip name]

It reads the packs the way the game will (keys, then a straight blend between two keys), so what it measures is
what is drawn. Per clip and band:
  slide   the furthest a foot that is on the ground gets from the spot of ground it first stood on, as a share
          of one step (walk and run: the clip's own step; other clips: a step of 0.30 x the band's legs).
          The ground moves under a gait at the clip's `speed`, and turns under a `turn` clip.
  sink    how far the sole goes under the ground
  hand    how deep a hand presses into the body, the head or the default coat and trousers (measured against the
          kit's own model files, band by band), and how deep the two hands press into each other
  loop    for a loop: the largest difference between its first and last key (must be none)
Limits: kitspec CLIP_FOOT_SLIDE_MAX, CLIP_INTERSECT_MAX. Exit 0 when every clip on every band is inside them.
"""
import json
import math
import os
import struct
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(ROOT, "art"))
sys.path.insert(0, os.path.join(ROOT, "art", "clips"))
import kitspec as K
import rig as R
from glbfile import Glb

RATE = 60
TRACE = "--trace" in sys.argv
SINK_MAX = 0.012
OUTFIT = ("coat_puffer", "legs_snowpants")
TORSO, LEGS = ("hips", "spine", "chest"), ("thighL", "thighR", "shinL", "shinR")
SLICE, SECT = 0.02, 16


def read_pack(path):
    g = Glb(path)
    sc = g.json["nodes"][0]["extras"]["sd_clips"]
    v = g.json["bufferViews"][0]
    data = g.bin[v.get("byteOffset", 0): v.get("byteOffset", 0) + v["byteLength"]]
    out = {}
    for e in sc["clips"]:
        o, n = e["off"], e["keys"]
        still = {sc["bones"][b]: tuple(c / 32767 for c in struct.unpack_from("<4h", data, o + 8 * i)) for i, b in enumerate(e["still"])}
        o += 8 * len(e["still"])
        nm = len(e["moving"])
        mov = [[tuple(c / 32767 for c in struct.unpack_from("<4h", data, o + 8 * (k * nm + i))) for i in range(nm)] for k in range(n)]
        o += 8 * nm * n
        hips = None
        if e["hips"]:
            hips = [tuple(c / 32767 for c in struct.unpack_from("<3h", data, o + 6 * k)) for k in range(n)]
            o += 6 * n
        ns = len(e["shapes"])
        shp = [[data[o + k * ns + i] / 255 for i in range(ns)] for k in range(n)]
        o += ns * n
        assert o <= e["off"] + e["len"], f"{e['name']}: its keys run past its share of the pack"
        bands = {}
        for band, bd in e.get("bands", {}).items():
            nb = len(bd["bones"])
            assert bd["off"] + 8 * nb * n <= e["off"] + e["len"], f"{e['name']}: the keys for {band} run past the clip's share of the pack"
            bands[band] = ([sc["bones"][b] for b in bd["bones"]], [[tuple(c / 32767 for c in struct.unpack_from("<4h", data, bd["off"] + 8 * (k * nb + i))) for i in range(nb)] for k in range(n)])
        out[e["name"]] = dict(e, still_q=still, mov=mov, hips_k=hips, shp=shp, bone_names=[sc["bones"][b] for b in e["moving"]], band_q=bands)
    return out


def sample(c, t, band="g23"):
    """Local rotations and the hips move at time t: the two nearest keys, blended straight and made unit again."""
    x = max(0.0, min(c["keys"] - 1.0, t * c["fps"]))
    i = min(int(x), c["keys"] - 2)
    u = x - i
    loc = dict(c["still_q"])
    for names, keys in [(c["bone_names"], c["mov"])] + ([c["band_q"][band]] if band in c["band_q"] else []):
        for j, b in enumerate(names):
            a, q = keys[i][j], keys[i + 1][j]
            s = 1.0 if sum(a[k] * q[k] for k in range(4)) >= 0 else -1.0
            loc[b] = R.qnorm(tuple(a[k] + (s * q[k] - a[k]) * u for k in range(4)))
    h = (0.0, 0.0, 0.0)
    if c["hips_k"]:
        h = tuple(c["hips_k"][i][k] + (c["hips_k"][i + 1][k] - c["hips_k"][i][k]) * u for k in range(3))
    return loc, h


def proxies(kit, band):
    """The default outfit as it stands on one band: per torso and leg bone, the radius of its surface by height and
    direction in the bone's own frame."""
    tb = K.band_bones(band)
    out = {}
    for aid in OUTFIT:
        g = Glb(os.path.join(kit, aid + ".glb"))
        nd = [n for n in g.children(g.root()) if n.get("name", "").endswith("_lod1")][0]
        m = g.lod_mesh(nd)
        for p, js, ws in zip(m["v"], m["joints"], m["weights"]):
            j = R.NAMES[js[max(range(4), key=lambda k: ws[k])]]
            if j not in TORSO + LEGS:
                continue
            M, p0 = tb[j]["m"], K.KID_REST[j]
            d = [p[i] - p0[i] for i in range(3)]
            l = [M[0] * d[0] + M[1] * d[1] + M[2] * d[2], M[3] * d[0] + M[4] * d[1] + M[5] * d[2], M[6] * d[0] + M[7] * d[1] + M[8] * d[2]]
            key = (int(math.floor(l[1] / SLICE)), int((math.atan2(l[0], l[2]) + math.pi) / (2 * math.pi) * SECT) % SECT)
            r = math.hypot(l[0], l[2])
            tab = out.setdefault(j, {})
            if r > tab.get(key, 0.0):
                tab[key] = r
    return out


def depth_in(prox, bone, W, Pn, c, r):
    """How deep a ball (centre c, radius r, root space) presses into the outfit that rides on `bone`."""
    l = R.qrot(R.qconj(W[bone]), R.vsub(c, Pn[bone]))
    key = (int(math.floor(l[1] / SLICE)), int((math.atan2(l[0], l[2]) + math.pi) / (2 * math.pi) * SECT) % SECT)
    surf = prox.get(bone, {}).get(key)
    if surf is None:
        return 0.0
    return max(0.0, surf - (math.hypot(l[0], l[2]) - r))


def skull_depth(W, Pn, c, r):
    l = R.qrot(R.qconj(W["head"]), R.vsub(c, Pn["head"]))
    cc, rr = K.FIT_SKULL["centre"], K.FIT_SKULL["radii"]
    k = math.sqrt(sum(((l[i] - cc[i]) / rr[i]) ** 2 for i in range(3)))
    return max(0.0, (1.0 - k) * min(rr) + r)


def measure(c, band, rig, prox):
    n = int(round(c["dur"] * RATE))
    step = (c["speed"] * c["dur"] / 2 if c.get("speed") and not c.get("free_feet") else 0.30) * rig.leg_scale
    v = c.get("speed", 0.0) * rig.leg_scale if not c.get("free_feet") else 0.0
    dpsi = math.radians(c.get("turn", 0.0)) / max(n, 1)
    fs, hs = rig.foot_scale, rig.hand_scale
    sole = -rig.rest["footL"][1]
    pts = {"heel": (0.0, sole, R.HEEL[2] * fs), "ball": (0.0, sole, R.BALL[2] * fs)}
    slide, sink, hand, worst_hand = 0.0, 0.0, 0.0, ""
    run = {}
    prev = None
    full = "hips" in c["still_q"] or "hips" in c["bone_names"]
    trav = c.get("travel")
    for i in range(n + 1):
        loc, h = sample(c, i / RATE, band)
        if trav and i:                                       # the game moves the kid along the clip's `travel`, straight between keys
            x0, x1 = min((i - 1) / RATE * c["fps"], len(trav) - 1.0), min(i / RATE * c["fps"], len(trav) - 1.0)
            at = lambda x: trav[min(int(x), len(trav) - 2)] + (trav[min(int(x), len(trav) - 2) + 1] - trav[min(int(x), len(trav) - 2)]) * (x - min(int(x), len(trav) - 2))
            v = (at(x1) - at(x0)) * RATE * rig.leg_scale
        W, Pn = rig.fk(loc, h)
        cur = {}
        if full:
            for s in "LR":
                for nm, p in pts.items():
                    cur[s + nm] = R.vadd(Pn["foot" + s], R.qrot(W["foot" + s], p))
                    if -cur[s + nm][1] > sink:
                        sink = -cur[s + nm][1]
                        if TRACE:
                            print(f"   sink {s}{nm} {sink * 1000:.1f} mm at {i / RATE:.2f}s")
            if prev is not None and not c.get("free_feet"):
                for k, p in cur.items():
                    q = prev[k]
                    if p[1] < 0.010 and q[1] < 0.010:
                        q = run.get(k) or q                  # the spot of ground it first stood on, carried along with the ground
                        g = (q[0] * math.cos(dpsi) - q[2] * math.sin(dpsi), q[1], q[0] * math.sin(dpsi) + q[2] * math.cos(dpsi) - v / RATE)
                        run[k] = g
                        dist = math.hypot(p[0] - g[0], p[2] - g[2])
                        if dist > 0.004 and TRACE and i % 3 == 0:
                            print(f"   slide {k} {dist * 1000:.1f} mm at {i / RATE:.2f}s")
                        slide = max(slide, dist)
                    else:
                        run[k] = None
            prev = cur
            hc = {}
            for s in "LR":
                d = R.qrot(W["hand" + s], R.ARM_D[s])
                hc[s] = R.vadd(Pn["hand" + s], R.vmul(d, 0.052 * hs))
                for b in TORSO + LEGS:
                    dp = depth_in(prox, b, W, Pn, hc[s], 0.044 * hs)
                    if dp > hand:
                        hand, worst_hand = dp, f"hand{s} in {b} at {i / RATE:.2f}s"
                dp = skull_depth(W, Pn, hc[s], 0.044 * hs)
                if dp > hand:
                    hand, worst_hand = dp, f"hand{s} in head at {i / RATE:.2f}s"
            dp = max(0.0, 2 * 0.044 * hs - R.vlen(R.vsub(hc["L"], hc["R"])))
            if dp > hand:
                hand, worst_hand = dp, f"hand in hand at {i / RATE:.2f}s"
    loop = 0.0
    if c["loop"]:
        rows = [c["mov"]] + [v[1] for v in c["band_q"].values()] + ([[[h] for h in c["hips_k"]]] if c["hips_k"] else []) + [[[tuple(r)] for r in c["shp"]]]
        loop = max([abs(x - y) for rws in rows for a, b in zip(rws[0], rws[-1]) for x, y in zip(a, b)] + [0.0])
    return dict(slide=slide, slide_share=slide / step, sink=sink, hand=hand, where=worst_hand, loop=loop, step=step)


def main(argv):
    kit = os.path.join(ROOT, "assets", "kit")
    out_json, only = None, None
    a = list(argv)
    while a:
        x = a.pop(0)
        if x == "--json":
            out_json = a.pop(0)
        elif x == "--trace":
            pass
        elif x == "--clip":
            only = a.pop(0)
        else:
            kit = x
    clips = {}
    for pack in K.CLIP_PACKS:
        clips.update(read_pack(os.path.join(kit, pack + ".glb")))
    bad, res = 0, {}
    print(f"{'clip':15s} {'band':4s} {'slide':>7s} {'of step':>8s} {'sink':>7s} {'hand':>7s}  where")
    for band in K.BANDS:
        rig, prox = R.Rig(band), proxies(kit, band)
        for name, c in clips.items():
            if only and name != only:
                continue
            m = measure(c, band, rig, prox)
            res.setdefault(name, {})[band] = {k: (round(v, 4) if isinstance(v, float) else v) for k, v in m.items()}
            why = []
            if not c.get("free_feet") and m["slide_share"] > K.CLIP_FOOT_SLIDE_MAX:
                why.append("feet slide")
            if m["sink"] > SINK_MAX:
                why.append("a foot goes under the ground")
            if m["hand"] > K.CLIP_INTERSECT_MAX:
                why.append("a hand goes into the body")
            if m["loop"] > 1e-9:
                why.append("the loop does not close")
            bad += bool(why)
            print(f"{name:15s} {band:4s} {m['slide'] * 1000:6.1f}mm {m['slide_share'] * 100:7.1f}% {m['sink'] * 1000:6.1f}mm {m['hand'] * 1000:6.1f}mm  {m['where']}{'   FAIL: ' + ', '.join(why) if why else ''}")
    if out_json:
        json.dump(res, open(out_json, "w"), indent=1)
    print(f"clip_check: {len(res)} clips x {len(K.BANDS)} bands, {bad} outside the limits (slide {K.CLIP_FOOT_SLIDE_MAX * 100:.0f} % of a step, sink {SINK_MAX * 1000:.0f} mm, hand {K.CLIP_INTERSECT_MAX * 1000:.0f} mm)")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
