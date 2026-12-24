#!/usr/bin/env python3
"""make.py: bakes the kid's clips (art/clips/defs.py) into the clip packs of the kit. Plain Python, no Blender:

    python3 art/clips/make.py <kit dir>          (tools/art.sh build --all and tools/art.sh build clips run it)

A clip is a function of time that returns a pose description (art/clips/rig.py). This file samples it on the
clip's key grid, runs the sway bones as springs behind the body (so hair, scarf and pack overlap the action), and
writes art/CONTRACT.md section 11's pack: a small valid GLB whose nodes are the 27 bones at rest and whose
`extras.sd_clips` lists the clips; the keys are in the one binary block:

    per clip, from `off`:  still bones   int16 x 4 each (a bone that holds one rotation for the whole clip)
                           moving bones  keys x bones x int16 x 4 (key by key)
                           hips move     keys x int16 x 3, when `hips` is true (value / 32767 = grade 2-3 units)
                           shapes        keys x shapes x uint8 (value / 255)
    per clip and band (`bands.k1`, `bands.g45`), from its own `off`: keys x bones x int16 x 4 for the bones that
                           must turn differently on that band so that feet and hands still meet what they touch
    A loop's last key is a copy of its first. The root never moves. Same input, same bytes.
"""
import json
import math
import os
import struct
import sys
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.dirname(HERE))
import kitspec as K
import rig as R

import defs

FINE = 60                      # the sway springs run at 60 steps a second
OTHER_BANDS = [b for b in K.BANDS if b != "g23"]
RIGS = {b: R.Rig(b) for b in OTHER_BANDS}
BAND_TOL = 0.0015              # a band gets its own keys for a bone when its rotation differs by more than this (about 0.17 degrees)
G = 9.8
SWAY = list(K.SWAY_BONES)


def sway_tracks(frames, loop, dt):
    """frames: [(world rotations, world positions)] at the fine rate -> {sway bone: [quaternion per fine frame]}."""
    n = len(frames)
    out = {}
    for b in SWAY:
        sp = K.SWAY_BONES[b]
        par = R.PARENT[b]
        h = R.unit(sp["dir"])
        lim = math.radians(sp["max_deg"])
        xs = [f[1][b] for f in frames]
        acc = []
        for i in range(n):
            if loop:
                a, c = xs[(i - 1) % (n - 1)], xs[(i + 1) % (n - 1)]
            else:
                a, c = xs[max(i - 1, 0)], xs[min(i + 1, n - 1)]
            acc.append(tuple((a[k] - 2 * xs[i][k] + c[k]) / (dt * dt) for k in range(3)))
        th, om = [0.0, 0.0, 0.0], [0.0, 0.0, 0.0]
        res = [R.ID] * n
        for rnd in range(4 if loop else 1):                  # a loop is run until it repeats itself
            for i in range(n - 1 if loop else n):
                rp = frames[i][0][par]
                pull = R.qrot(R.qconj(rp), (-acc[i][0], -G - acc[i][1], -acc[i][2]))
                u = R.unit(tuple(h[k] * G + sp["hang"] * (pull[k] - (0.0, -G, 0.0)[k]) for k in range(3)))
                tgt = R.cross(h, u)
                for k in range(3):
                    om[k] += (sp["stiff"] * (tgt[k] - th[k]) - sp["damp"] * om[k]) * dt
                    th[k] += om[k] * dt
                if b == "scarf" and th[0] > 0.03:            # the scarf's end lies on the coat: it swings away from the chest, not into it
                    th[0], om[0] = 0.03, min(om[0], 0.0)
                m = math.sqrt(sum(c * c for c in th))
                if m > lim:
                    th = [c * lim / m for c in th]
                    om = [c * 0.5 for c in om]
                res[i] = R.qvec(th)
        if loop:
            res[n - 1] = res[0]
        else:                                                # a one-shot hands the kid back at rest
            tail = max(1, int(0.25 / dt))
            for i in range(n - tail, n):
                w = (n - 1 - i) / tail
                q = res[i]
                res[i] = R.qnorm((q[0] * w, q[1] * w, q[2] * w, 1 - w + q[3] * w))
        out[b] = res
    return out


def q16(q):
    return tuple(max(-32767, min(32767, int(round(c * 32767)))) for c in q)


def bake(c):
    """One clip -> (entry for the pack's list, its bytes, the fine frames for the checker)."""
    fps = c["fps"]
    assert fps in K.CLIP_KEY_FPS, (c["name"], fps)
    n = c["dur"] * fps
    assert abs(n - round(n)) < 1e-6, f"{c['name']}: {c['dur']} s is not a whole number of keys at {fps} a second"
    n = int(round(n))
    sub = int(FINE / fps)
    nf = n * sub + 1
    fine, miss = [], 0.0
    defs.RIG[0] = R.G23
    for i in range(nf):
        t = i / FINE
        if c["loop"] and i == nf - 1:
            t = 0.0
        loc, hips, shapes, m = R.solve(c["fn"](t))
        if m > miss:
            miss, c["_miss"] = m, f"{R.LAST[0]} at {t:.2f} s"
        fine.append((loc, hips, shapes))
    only = c.get("only")
    if only is None:
        frames = [R.G23.fk(f[0], f[1]) for f in fine]
        sw = sway_tracks(frames, c["loop"], 1.0 / FINE)
        for b in SWAY:
            for i in range(nf):
                fine[i][0][b] = sw[b][i]
    bones = [b for b in R.NAMES if b != "root" and (only is None or b in only)]
    keys = [fine[i * sub] for i in range(n + 1)]
    still, moving = [], []
    for b in bones:
        qs = [q16(k[0][b]) for k in keys]
        (still if all(q == qs[0] for q in qs) else moving).append(b)
    hips = only is None and any(max(abs(v) for v in k[1]) > 1e-5 for k in keys)
    for k in keys:
        for i, v in enumerate(k[1]):
            assert abs(v) <= K.CLIP_HIPS_MOVE[i] + 1e-9, f"{c['name']}: the hips move {v:.3f} on axis {i}, more than {K.CLIP_HIPS_MOVE[i]}"
    names = sorted({s for k in keys for s, v in k[2].items() if v > 0.002}, key=lambda s: (K.EXPRESSION_CHANNELS + K.HAND_SHAPES).index(s))
    raw = bytearray()
    for b in still:
        raw += struct.pack("<4h", *q16(keys[0][0][b]))
    for k in keys:
        for b in moving:
            raw += struct.pack("<4h", *q16(k[0][b]))
    if hips:
        for k in keys:
            raw += struct.pack("<3h", *[int(round(v * 32767)) for v in k[1]])
    for k in keys:
        for s in names:
            raw += struct.pack("<B", max(0, min(255, int(round(k[2].get(s, 0.0) * 255)))))
    raw += b"\0" * (-len(raw) % 4)
    bands = {}
    for band in OTHER_BANDS if only is None else ():          # the same pose worked out with this band's own bones
        rig = RIGS[band]
        defs.RIG[0] = rig
        bk = []
        for i in range(n + 1):
            t = 0.0 if (c["loop"] and i == n) else i / fps
            loc, _, _, m = R.solve(c["fn"](t), rig)
            if m > miss:
                miss, c["_miss"] = m, f"{R.LAST[0]} at {t:.2f} s on {band}"
            bk.append(loc)
        differ = [b for b in bones if b not in SWAY and any(max(abs(bk[i][b][j] - keys[i][0][b][j]) for j in range(4)) > BAND_TOL for i in range(n + 1))]
        if differ:
            blk = bytearray()
            for i in range(n + 1):
                for b in differ:
                    blk += struct.pack("<4h", *q16(bk[i][b]))
            bands[band] = dict(bones=[R.NAMES.index(b) for b in differ], off=len(raw), len=len(blk))
            raw += blk
    defs.RIG[0] = R.G23
    e = {"name": c["name"], "fps": fps, "keys": n + 1, "dur": round(c["dur"], 4), "loop": bool(c["loop"]),
         "still": [R.NAMES.index(b) for b in still], "moving": [R.NAMES.index(b) for b in moving], "hips": bool(hips), "shapes": names}
    if bands:
        e["bands"] = bands
    if c.get("travel_by"):                                   # how far the game must have moved the kid at each key, so that the standing foot stays where it stands
        sd, pt = c["travel_by"]
        zs = []
        for k in keys:
            W, Pn = R.G23.fk(k[0], k[1])
            zs.append(R.vadd(Pn["foot" + sd], R.qrot(W["foot" + sd], getattr(R, pt.upper())))[2])
        e["travel"] = [round(zs[0] - z, 4) for z in zs]
    for k in ("speed", "turn", "events", "layer", "free_feet", "note", "next"):
        if c.get(k) is not None:
            e[k] = c[k]
    return e, bytes(raw), miss


def write_pack(path, pack, clips):
    buf, entries, missed = bytearray(), [], {}
    for c in clips:
        e, raw, miss = bake(c)
        e["off"], e["len"] = len(buf), len(raw)
        for bd in e.get("bands", {}).values():
            bd["off"] += len(buf)
        buf += raw
        entries.append(e)
        if miss > 0.004:
            missed[c["name"]] = f"{miss:.3f} ({c['_miss']})"
    nodes = []
    for n in R.NAMES:
        nd = {"name": n, "translation": [round(v, 5) for v in R.G23.off[n]]}
        kids = [R.NAMES.index(k) for k in R.NAMES if R.PARENT[k] == n]
        if kids:
            nd["children"] = kids
        nodes.append(nd)
    nodes[0]["extras"] = {"sd": {"contract": K.CONTRACT_VERSION, "id": pack, "class": "clips"},
                          "sd_clips": {"version": 1, "bones": R.NAMES, "clips": entries}}
    gltf = {"asset": {"version": "2.0", "generator": f"{K.GENERATOR} {K.CONTRACT_VERSION}"}, "scene": 0, "scenes": [{"nodes": [0]}], "nodes": nodes,
            "bufferViews": [{"buffer": 0, "byteOffset": 0, "byteLength": len(buf)}], "buffers": [{"byteLength": len(buf)}]}
    js = json.dumps(gltf, separators=(",", ":")).encode()
    js += b" " * (-len(js) % 4)
    out = struct.pack("<4sII", b"glTF", 2, 12 + 8 + len(js) + 8 + len(buf)) + struct.pack("<I4s", len(js), b"JSON") + js + struct.pack("<I4s", len(buf), b"BIN\0") + bytes(buf)
    with open(path, "wb") as fh:
        fh.write(out)
    rep = {"file": os.path.basename(path), "bytes": len(out), "gzip": len(zlib.compress(out, 9)), "clips": {}}
    for e in entries:
        info = {k: e[k] for k in ("dur", "loop", "fps", "speed", "turn", "travel", "events", "layer", "free_feet", "next", "note") if k in e}
        info["bytes"] = e["len"] + len(json.dumps(e, separators=(",", ":")))
        info["bones"] = len(e["moving"])
        if e.get("bands"):
            info["band_bones"] = {b: len(v["bones"]) for b, v in e["bands"].items()}
        rep["clips"][e["name"]] = info
    return rep, missed


def main(kit):
    reports, bad = {}, 0
    for pack in K.CLIP_PACKS:
        clips = [c for c in defs.CLIPS if c["pack"] == pack]
        rep, missed = write_pack(os.path.join(kit, pack + ".glb"), pack, clips)
        reports[pack] = rep
        for nm, m in missed.items():
            print(f"FAIL clip {nm}: a foot or a hand falls {m} short of where the clip puts it (lower the hips or bring the point nearer)")
            bad += 1
        big = [f"{k} {v['bytes']}" for k, v in rep["clips"].items() if v["bytes"] > K.CLIP_MAX_BYTES]
        if big:
            print(f"FAIL {pack}: over {K.CLIP_MAX_BYTES} bytes: {', '.join(big)}")
            bad += 1
        print(f"BUILT {pack:28s} clips {len(clips):3d}  {rep['bytes']} bytes  gzip {rep['gzip']}", flush=True)
    os.makedirs(os.path.join(os.path.dirname(HERE), ".build"), exist_ok=True)
    with open(os.path.join(os.path.dirname(HERE), ".build", "clips.json"), "w") as fh:
        json.dump(reports, fh, indent=1)
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
