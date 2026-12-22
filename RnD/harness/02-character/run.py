#!/usr/bin/env python3
"""run.py name 'js;...' -> builds steps and runs shot.py. Steps given as python list via file name.steps.py defining STEPS (list)."""
import json, os, subprocess, sys
HERE = os.path.dirname(os.path.abspath(__file__)); REPO = "/run/media/superinodez/SSD1/snow-day/snow-day"
def run(name, steps, seed=None, w=1366, h=768, pre=None):
    harness = open(os.path.join(HERE, "harness.js")).read()
    cfg = {"w": w, "h": h, "outDir": "shots/review/audit-02", "steps": [{"waitFor": "window.SD&&SD.App&&SD.Kid", "timeout": 20000}, {"wait": 1500}] + (pre or []) + [{"eval": harness + ";1"}] + steps}
    if seed is not None: cfg["seed"] = seed
    fn = os.path.join(HERE, name + ".json"); json.dump(cfg, open(fn, "w"))
    r = subprocess.run(["python3", "tools/shot.py", fn], cwd=REPO, capture_output=True, text=True, timeout=900)
    open(os.path.join(HERE, name + ".out"), "w").write(r.stdout + "\n" + r.stderr); print(r.stdout[-int(os.environ.get("TAIL", "6000")):]); print(r.stderr[-1500:])
