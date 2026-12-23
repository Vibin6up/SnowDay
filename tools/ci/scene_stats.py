#!/usr/bin/env python3
"""What each screen costs to draw: draw calls, triangles, shader programs, textures, geometries.

Usage:  python3 tools/ci/scene_stats.py [out.json]      (default test-results/stats.json)

A report, not a gate: software drawing makes times meaningless, but these counts compare from run to run. It visits the
title, the town, the lodge and each game a few seconds after it starts, with the smoke run's own helpers.
tools/smoke.py does not write these numbers itself; when it does, this file can go.
"""
import json, os, sys, time, types
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import smoke, shot

STATS = """(function (i) { return {calls: i.render.calls, triangles: i.render.triangles, programs: i.programs.length,
  textures: i.memory.textures, geometries: i.memory.geometries}; })(SD.E.renderer.info)"""

def main():
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(shot.ROOT, "test-results", "stats.json")
    problems, screens = [], {}
    report = lambda stage, text: problems.append(f"{stage}: {text}")
    args = types.SimpleNamespace(root="", browser=None)
    run = smoke.Run(args, report)
    def measure(name):
        time.sleep(3); run.alive(); screens[name] = run.b.ev(STATS)
        print(f"{name:9} {json.dumps(screens[name])}", flush=True)
    try:
        run.open(smoke.SEED); measure("title")
        games = run.b.ev("SD.Games.list().map(function (g) { return g.id; })")
        run.town(); measure("town")
        run.b.ev("SD.App.enterLodge(); 0")
        run.need("SD.App.mode === 'lodge' && !document.getElementById('fade').classList.contains('on')", 60, "the lodge")
        measure("lodge")
        for g in games:
            run.stage = g
            try:
                run.town(); run.start(g); measure(g)      # a fresh browser each time, so one game's leftovers do not count for the next
            except Exception as e: report(g, str(e)[:300])
    except Exception as e: report(run.stage, str(e)[:300])
    finally: run.close()
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    with open(out, "w", encoding="utf-8") as fh: json.dump({"screens": screens, "problems": problems}, fh, indent=1)
    for p in problems: print("FAIL " + p)
    sys.exit(1 if problems else 0)

if __name__ == "__main__":
    main()
