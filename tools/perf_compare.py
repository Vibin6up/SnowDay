#!/usr/bin/env python3
"""Puts reports of the speed lap (?perf=lap, "Save file" or "Copy report") side by side in one table.

Usage:  python3 tools/perf_compare.py a.json b.json c.json          fps, worst picture, freeze and script time
        python3 tools/perf_compare.py --all a.json b.json           every number
        --names "Chromebook 1,Chromebook 2,iPad"                    column names (default: the file names)
One report beside the budget: python3 tools/perf_lap.py --report a.json --as NAME
"""
import argparse, json, os

SHORT = [("fps", "fps"), ("worst", "worst picture ms"), ("freeze", "freeze on the way in ms"), ("script", "script ms")]
MORE = [("first", "first picture ms"), ("frame", "usual picture ms"), ("calls", "draw calls"), ("triangles", "triangles"), ("textures", "textures"), ("geometries", "shapes"), ("programs", "programs"), ("built", "programs built"), ("memory", "memory MB")]
TESTS = [("warm-up: fps at first, at the end", lambda t: " then ".join(map(str, t["heat"]))),
         ("edge smoothing: ms with, without", lambda t: f"{t['smoothing']['on']} / {t['smoothing']['off']}"),
         ("blur: fps with, without", lambda t: f"{t['blur']['on']['fps']} / {t['blur']['off']['fps']}"),
         ("small picture read back, ms", lambda t: t["readBack"]["each"]),
         ("held at 30 fps, steady", lambda t: f"{t['lock30']['steady']}%")]

def main():
    ap = argparse.ArgumentParser(description="Speed lap reports side by side.")
    ap.add_argument("reports", nargs="+"); ap.add_argument("--all", action="store_true"); ap.add_argument("--names")
    a = ap.parse_args(); reports = []
    for f in a.reports:
        with open(f, encoding="utf-8") as fh: reports.append(json.load(fh))
    names = a.names.split(",") if a.names else [os.path.splitext(os.path.basename(f))[0] for f in a.reports]
    if len(names) != len(reports): ap.error("--names needs one name for each report")
    places = list(dict.fromkeys((r["id"], r["name"]) for rep in reports for r in rep["rows"]))   # in the order of the lap
    w = max(14, *(len(n) + 2 for n in names))
    line = lambda first, cells: print(f"{first[:36]:36}" + "".join(f"{str('-' if c is None else c)[:w - 1]:>{w}}" for c in cells))
    line("", names)
    for key, label in (("date", "date"), ("build", "build"), ("level", "level"), ("scale", "picture scale"), ("deviceMemoryGB", "memory of the computer GB")): line(label, [r.get(key) for r in reports])
    for n, r in zip(names, reports): print(f"{n}: {r['chip']}, {r['screen']}" + (", stopped early" if r.get("stopped") else "") + (", PAGE WAS OUT OF SIGHT" if r.get("screenWasHidden") else ""))
    by = [{r["id"]: r for r in rep["rows"]} for rep in reports]
    for key, label in SHORT + (MORE if a.all else []):
        print(f"\n{label}")
        for pid, name in places: line("  " + name, [b.get(pid, {}).get(key) for b in by])
    print("\nshort tests")
    for label, get in TESTS:
        cells = []
        for r in reports:
            try: cells.append(get(r["tests"]))
            except (KeyError, TypeError): cells.append(None)
        line("  " + label, cells)

if __name__ == "__main__":
    main()
