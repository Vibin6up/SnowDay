#!/usr/bin/env python3
"""manifest.py: gathers the build reports (art/.build/*.json) into assets/kit/manifest.json and writes
assets/kit/palette.json. Plain Python. The manifest is what the game's loader reads: classes, budgets, sockets,
fit numbers, grade bands, expressions and one entry per model file. No dates, fixed order: same input, same bytes.

    python3 art/manifest.py <kit dir>
"""
import hashlib
import json
import os
import sys
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import kitspec as K
import palette as P


def main(kit):
    assets = {}
    for f in sorted(os.listdir(kit)):
        if not f.endswith(".glb"):
            continue
        aid = f[:-4]
        if aid in K.CLIP_PACKS:
            continue
        rp = os.path.join(HERE, ".build", aid + ".json")
        if not os.path.exists(rp):
            print(f"manifest: {f} has no build report; build it with tools/art.sh build {aid.split('.')[0]}")
            return 1
        r = json.load(open(rp))
        raw = open(os.path.join(kit, f), "rb").read()
        if len(raw) != r["bytes"]:
            print(f"manifest: {f} is not the file its build report describes; rebuild it")
            return 1
        e = {"class": r["cls"], "version": r["version"], "contract": K.CONTRACT_VERSION, "title": r["title"], "file": f, "bytes": len(raw),
             "gzip": len(zlib.compress(raw, 9)), "sha256": hashlib.sha256(raw).hexdigest(), "tris": r["tris"], "verts": r["verts"],
             "lo": r["lo"], "hi": r["hi"], "sockets": r["sockets"], "shapes": r["shapes"][0], "source": r["source"], "source_hash": r["source_hash"]}
        for k in ("slot", "fit", "variant", "covers", "skeleton", "anchors", "notes", "study", "family", "needs", "theme", "motion"):
            if k in r:
                e[k] = r[k]
        assets[aid] = e
    man = {"format": 1, "generator": f"{K.GENERATOR} {K.CONTRACT_VERSION}", "palette_version": P.PALETTE_VERSION, "contract": K.export(), "assets": assets,
           "totals": {"files": len(assets), "bytes": sum(a["bytes"] for a in assets.values()), "gzip": sum(a["gzip"] for a in assets.values()),
                      "tris_lod0": sum(a["tris"][0] for a in assets.values())}}
    cp = os.path.join(HERE, ".build", "clips.json")
    packs = [p for p in K.CLIP_PACKS if os.path.exists(os.path.join(kit, p + ".glb"))]
    if packs:
        if not os.path.exists(cp):
            print("manifest: the clip packs have no build report; build them with tools/art.sh build clips")
            return 1
        rep = json.load(open(cp))
        man["clips"] = {}
        for p in packs:
            raw = open(os.path.join(kit, p + ".glb"), "rb").read()
            if p not in rep or len(raw) != rep[p]["bytes"]:
                print(f"manifest: {p}.glb is not the file its build report describes; run tools/art.sh build clips")
                return 1
            man["clips"][p] = {"file": p + ".glb", "contract": K.CONTRACT_VERSION, "bytes": len(raw), "gzip": len(zlib.compress(raw, 9)), "sha256": hashlib.sha256(raw).hexdigest(), "clips": rep[p]["clips"]}
        man["totals"]["clips"] = sum(len(v["clips"]) for v in man["clips"].values())
        man["totals"]["clip_bytes"] = sum(v["bytes"] for v in man["clips"].values())
        man["totals"]["clip_gzip"] = sum(v["gzip"] for v in man["clips"].values())
    study = sorted(a.split(".")[0] for a, e in assets.items() if e.get("study") and e["class"] == "hair")
    if study:
        have = sorted({a.split(".")[1] for a, e in assets.items() if e["class"] == "hair" and "." in a})
        man["hair_variants_required"] = have          # a study style may ship fewer than four variants; production may not
    with open(os.path.join(kit, "manifest.json"), "w") as fh:
        json.dump(man, fh, indent=1)
        fh.write("\n")
    with open(os.path.join(kit, "palette.json"), "w") as fh:
        json.dump(P.export(), fh, indent=1)
        fh.write("\n")
    print(f"manifest: {len(assets)} files, {man['totals']['bytes']} bytes ({man['totals']['gzip']} gzip), {man['totals']['tris_lod0']} triangles at lod0"
          + (f"; {man['totals']['clips']} clips, {man['totals']['clip_bytes']} bytes ({man['totals']['clip_gzip']} gzip)" if packs else ""))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
