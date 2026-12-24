"""build.py: builds assets from their scripts. Run through tools/art.sh (inside Blender):

    blender -b --factory-startup --python art/build.py -- <out dir> <asset id> [<asset id> ...]

Each asset is one Python file in a folder of art/ (props, hats, hair, kid, ...) with:
    ASSET = dict(id="prop_lantern", cls="prop_small", version=1, title="Porch lantern", ...)
    def build(lod): return a part (see clay.py) for detail level 0, 1 or 2
    def sockets():  return {name: (x, y, z)}            (optional)
Writes <out>/<id>.glb and a report art/.build/<id>.json that art/manifest.py gathers into the manifest.
"""
import hashlib
import importlib.util
import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, "kid"))            # the shared body makers
sys.path.insert(0, os.path.join(HERE, "hair"))
sys.path.insert(0, os.path.join(HERE, "buildings"))   # the shared house makers
import clay
import glb
import kitspec as K

FOLDERS = ("props", "hats", "hair", "kid", "pets", "rides", "buildings", "clothes", "devices", "packs", "trees")


def registry():
    """{asset id: path of its script}. A script's file name is its id (dots allowed: hair_tuft.cap.py is not used;
    variants are listed in ASSET['variants'] and built by the same file as <id>.<variant>)."""
    reg = {}
    for d in FOLDERS:
        p = os.path.join(HERE, d)
        if not os.path.isdir(p):
            continue
        for f in sorted(os.listdir(p)):
            if f.endswith(".py") and not f.startswith("_"):
                reg[f[:-3]] = os.path.join(p, f)
    return reg


def load(path):
    spec = importlib.util.spec_from_file_location("asset_" + os.path.basename(path)[:-3], path)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def source_hash(path):
    """Hash of everything the asset's bytes depend on: its script and the toolkit."""
    h = hashlib.sha256()
    src = open(path, encoding="utf-8").read()
    helpers = sorted(os.path.join(HERE, d, n) for d in FOLDERS if os.path.isdir(os.path.join(HERE, d)) for n in os.listdir(os.path.join(HERE, d))
                     if n.startswith("_") and n.endswith(".py") and ("import " + n[:-3]) in src)       # the shared makers this asset imports (art/kid/_rig.py ...)
    for f in [path] + [os.path.join(HERE, n) for n in ("clay.py", "glb.py", "kitspec.py", "palette.py")] + helpers:
        h.update(open(f, "rb").read())
    return h.hexdigest()[:16]


def build_one(base_id, path, out):
    m = load(path)
    meta = dict(m.ASSET)
    assert meta["id"] == base_id, f"{path}: ASSET id {meta['id']} must equal the file name"
    reports = []
    for variant in meta.get("variants", [None]):
        aid = base_id if variant is None else f"{base_id}.{variant}"
        t0 = time.time()
        lods = []
        for lod in range(K.LOD_COUNT):
            clay.LOD = lod
            lods.append(m.build(lod) if variant is None else m.build(lod, variant))
        clay.LOD = 0
        socks = (m.sockets() if variant is None or m.sockets.__code__.co_argcount == 0 else m.sockets(variant)) if hasattr(m, "sockets") else {}
        extras = {k: meta[k] for k in ("slot", "fit", "covers", "skeleton") if k in meta}
        if variant is not None:
            extras["variant"] = variant
        rep = glb.write(os.path.join(out, aid + ".glb"), aid, meta["cls"], lods, socks, extras)
        rep.update(id=aid, cls=meta["cls"], version=meta.get("version", 1), title=meta.get("title", aid), source=os.path.relpath(path, os.path.dirname(HERE)).replace(os.sep, "/"),
                   source_hash=source_hash(path), sockets=sorted(socks), **extras)
        for k in ("anchors", "notes", "study", "family", "needs", "theme"):
            if k in meta:
                rep[k] = meta[k]
        if hasattr(m, "motion"):                               # a building's idle motions: {bone: {kind, pivot, axis, ...}} (contract 1.3)
            mo = m.motion() if variant is None or m.motion.__code__.co_argcount == 0 else m.motion(variant)
            if mo:
                rep["motion"] = mo
        os.makedirs(os.path.join(HERE, ".build"), exist_ok=True)
        json.dump(rep, open(os.path.join(HERE, ".build", aid + ".json"), "w"), indent=1)
        print(f"BUILT {aid:28s} tris {rep['tris']}  verts {rep['verts']}  {rep['bytes']} bytes  {time.time() - t0:.1f}s", flush=True)
        reports.append(rep)
    return reports


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:]
    out, ids = args[0], args[1:]
    os.makedirs(out, exist_ok=True)
    reg = registry()
    bad = 0
    for i in ids:
        if i not in reg:
            print(f"FAIL {i}: no script art/<folder>/{i}.py (known: {', '.join(reg)})")
            bad += 1
            continue
        try:
            build_one(i, reg[i], out)
        except Exception as e:           # report and carry on with the others; the exit code tells
            import traceback
            traceback.print_exc()
            print(f"FAIL {i}: {e!r}")
            bad += 1
    sys.exit(1 if bad else 0)
