#!/usr/bin/env python3
"""What every home costs, read from the manifest: triangles at the three levels, draw calls, bytes.

    python3 tools/art_check/house_numbers.py [KIT] [--md]

A home is its modules merged into one draw call, and one small draw call for each moving piece (art/DIRECTION.md,
section 20). "new bytes" is what a child who already has the six ladder files downloads to see this home."""
import json, os, sys
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(HERE)), "art"))
import kitspec as K

NAMES = ["Cozy Cabin", "Porch Lights", "Big Porch and Yard", "Star Roof", "Two-Storey House", "Snow Castle Trim"]


def cost(assets, ids):
    es = [assets[i] for i in ids]
    own = K.house_split(ids)[0]
    home = [e for i, e in zip(ids, es) if i in own]
    return dict(tris=[sum(e["tris"][l] for e in es) for l in range(3)], house=[sum(e["tris"][l] for e in home) for l in range(3)],
                movers=sum(len(e.get("motion") or {}) for e in es), bytes=sum(e["bytes"] for e in es), gzip=sum(e["gzip"] for e in es))


def main():
    a = [x for x in sys.argv[1:] if not x.startswith("--")]
    kit = a[0] if a else os.path.join(os.path.dirname(os.path.dirname(HERE)), "assets", "kit")
    md = "--md" in sys.argv
    assets = json.load(open(os.path.join(kit, "manifest.json")))["assets"]
    rows = []
    for i, name in enumerate(NAMES):
        ids = K.house_parts(K.HOUSE_STEPS[:i + 1])
        rows.append((f"{i + 1}. {name}", ids, cost(assets, ids)))
    for r in K.HOUSE_ROOFS[2:]:
        ids = K.house_parts(K.HOUSE_STEPS[:4], roof=r)
        rows.append((f"roof: {r} (on step 4)", ids, cost(assets, ids)))
    for t in K.HOUSE_THEMES:
        ids = K.house_parts(K.HOUSE_STEPS[:3], theme=t)
        rows.append((f"theme: {t} (picket fence)", ids, cost(assets, ids)))
    if md:
        print("| home | triangles near / mid / far (all of it) | building alone | draw calls | bytes | gzip |\n|---|---|---|---|---|---|")
    for name, ids, c in rows:
        t, h = c["tris"], c["house"]
        if md:
            print(f"| {name} | {t[0]:,} / {t[1]:,} / {t[2]:,} | {h[0]:,} / {h[1]:,} / {h[2]:,} | {1 + c['movers']} (far: 1) | {c['bytes']:,} | {c['gzip']:,} |")
        else:
            print(f"{name:30s} tris {t[0]:5d} /{t[1]:5d} /{t[2]:4d}   building alone {h[0]:5d} /{h[1]:5d} /{h[2]:4d}   draws {1 + c['movers']} (far 1)   {c['bytes']:7d} B  gzip {c['gzip']:6d} B   {' + '.join(ids)}")
    home = {k: v for k, v in assets.items() if k.startswith(("home_", "theme_"))}
    print(f"{'|' if md else ''} all {len(home)} home files: {sum(v['bytes'] for v in home.values()):,} bytes, {sum(v['gzip'] for v in home.values()):,} gzip")
    return 0


if __name__ == "__main__":
    sys.exit(main())
