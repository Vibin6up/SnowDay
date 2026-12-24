#!/usr/bin/env python3
"""The speed lap, by itself: opens ?perf=lap (js/core/perf.js) in headless Chrome, waits for its last screen, writes the
numbers to a JSON file and compares them with tests/perf/budgets.json. About 8 minutes.

Usage:  python3 tools/perf_lap.py                       run, write test-results/perf/lap.json, compare
        python3 tools/perf_lap.py --software            the same with software drawing, whatever CHROME says
        --quick             a short lap of 2 minutes to try the tool; it is not compared
        --yard              the child's house has every decoration the yard can hold (W-01); same budget
        --out FILE          where the numbers go            --shot FILE   also a picture of the last screen
        --root dist/snowday test the built copy             --size 1366x600
        --report FILE       no lap: compare this report, for example one saved on a Chromebook (with --as)
        --as NAME           compare with this machine's budget. Left out: found by the name of the graphics chip
        --set NAME          write the numbers into the budget file as the new budget of machine NAME. With several files after
                            --report the budget is the slowest of them, which is steadier than one lap

Exit code: 0 inside the budget (or nothing to compare with, which it says), 1 over it or a place failed, 2 wrong use.
What is compared, and how much is allowed on top, is in the budget file ("allowed"), with the reason. The counts (draw calls,
triangles, textures, shapes, programs) do not depend on how fast or busy the computer is. Times are compared only on the
machine they were taken on, and never with software drawing. The lap runs with a fixed graphics level (&hold=1), or a busy moment would change the counts.
"""
import argparse, datetime, json, os, re, subprocess, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import shot

BUDGETS = os.path.join(shot.ROOT, "tests", "perf", "budgets.json")
SOFTWARE = re.compile(r"SwiftShader|llvmpipe|Basic Render", re.I)
KEEP = ["calls", "triangles", "textures", "geometries", "programs", "script", "freeze", "worst", "first", "fps"]   # what a budget holds for each place

def load(path):
    with open(path, encoding="utf-8") as fh: return json.load(fh)

def machine_of(report, budgets):
    """Name of the machine in the budget file whose graphics chip made this report; (name, True),
    or a stand-in for the counts (name, False). Software drawing is always counts only: its times follow how busy the processor is."""
    soft = bool(SOFTWARE.search(report["chip"]))
    for name, m in budgets["machines"].items():
        if m.get("chip") == report["chip"]: return name, not soft
    for name, m in budgets["machines"].items():
        if m.get("chip") and bool(SOFTWARE.search(m["chip"])) == soft and m.get("headless"): return name, False
    return None, False

def host():
    """This computer's processor: times from another one say nothing. Never the computer's own name."""
    try:
        with open("/proc/cpuinfo", encoding="utf-8") as fh: return next(l.split(":", 1)[1].strip() for l in fh if l.startswith("model name"))
    except (OSError, StopIteration): return "unknown processor"

def compare(report, machine, allowed, times):
    """Problems as text, one per number over its budget. times: this is the machine the budget was taken on."""
    problems, rows = [], {r["id"]: r for r in report["rows"]}
    for r in report["rows"]:
        if r.get("error"): problems.append(f"{r['name']}: {r['error']}")
    for place, want in machine["places"].items():
        got = rows.get(place)
        if not got or got.get("fps") is None: problems.append(f"{place}: no numbers"); continue
        for key, rule in allowed.items():
            if key == "why" or want.get(key) is None or got.get(key) is None or (rule["kind"] == "time" and not times): continue
            if rule.get("lower"):
                limit = want[key] * (1 - rule["percent"] / 100)
                if got[key] < limit: problems.append(f"{place}: {key} {got[key]}, the budget is {want[key]} (at least {limit:.1f})")
            else:
                limit = want[key] * (1 + rule["percent"] / 100) + rule["plus"]
                if got[key] > limit: problems.append(f"{place}: {key} {got[key]}, the budget is {want[key]} (at most {limit:.1f})")
    return problems

def table(report):
    cols = [("fps", 6), ("worst", 6), ("script", 7), ("first", 6), ("freeze", 6), ("calls", 6), ("triangles", 9), ("textures", 8), ("geometries", 10), ("programs", 8), ("memory", 6)]
    out = [f"{'place':22}" + "".join(f"{c:>{w + 1}}" for c, w in cols)]
    for r in report["rows"]:
        out.append(f"{r['name'][:22]:22}" + "".join(f"{'-' if r.get(c) is None else r[c]:>{w + 1}}" for c, w in cols) + (f"  {r['error']}" if r.get("error") else ""))
    return "\n".join(out)

def run(a):
    if a.software: os.environ.pop("CHROME", None)
    w, h = (int(x) for x in a.size.lower().split("x"))
    path = "?perf=lap&hold=1" + ("&quick=1" if a.quick else "") + ("&yard=full" if a.yard else "")
    # a player who is really saved here: the lap must leave every byte of this browser's storage as it was
    seed = {"players": [{"id": "real", "name": "Ada", "grade": 2, "subject": "both", "coins": 123}], "settings": {"v": 3}}
    keys = "JSON.stringify(Object.keys(localStorage).sort().map(function (k) { return [k, localStorage[k]]; }))"
    with shot.Browser({"w": w, "h": h, "root": a.root, "path": path, "seed": seed, "outDir": os.path.dirname(os.path.abspath(a.shot)) if a.shot else "shots",
                       "args": ["--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1"]}) as b:
        # named properties go past the functions the lap replaced, so this reads what is really stored
        before = b.ev(keys)
        if not b.wait_for("document.getElementById('perfGo')", 120): sys.exit("perf_lap: the start button did not come: " + "; ".join(b.errors())[:500])
        b.ev("document.getElementById('perfGo').click()"); t0, said = time.time(), ""
        while not b.wait_for("SD.Perf.state === 'done'", 15):
            at = b.ev("(document.querySelector('#perfEnd, #perfBar span') || document.body).textContent.split('.')[0]")
            if at != said: said = at; print(f"  {time.time() - t0:4.0f} s  {at}", flush=True)
            if time.time() - t0 > a.limit: sys.exit(f"perf_lap: not done after {a.limit} s ({at})")
        report = b.ev("SD.Perf.report"); time.sleep(0.5)
        if a.shot: print("picture: " + b.shot(os.path.basename(a.shot)))
        report["errors"] = [e[:300] for e in dict.fromkeys(b.errors()) if e.startswith(("[PAGE ERROR]", "[console.error]"))] + ["missing file: " + f for f in dict.fromkeys(b.srv.missing)]
        if b.ev(keys) != before or not report["savedPlayersUntouched"]: report["errors"].append("the lap changed what this browser has saved")
    report["host"] = host()
    return report

def slowest(reports):
    """One report with the slowest number of several laps of the same machine."""
    if len({r["chip"] for r in reports}) > 1: print("perf_lap: these reports are from different graphics chips"); sys.exit(2)
    out = json.loads(json.dumps(reports[-1]))
    for row in out["rows"]:
        same = [x for r in reports for x in r["rows"] if x["id"] == row["id"]]
        for k in KEEP:
            v = [x[k] for x in same if x.get(k) is not None]
            if v: row[k] = min(v) if k == "fps" else max(v)
    return out

def set_budget(name, report, budgets, laps):
    old = budgets["machines"].get(name, {})
    budgets["machines"][name] = {
        "what": old.get("what") or name, "chip": report["chip"], "drawing": "software" if SOFTWARE.search(report["chip"]) else "graphics card", **({"headless": True, "host": report["host"]} if report.get("host") else {}),
        "screen": report["screen"], "level": report["level"], "taken": report["date"][:10], "build": report["build"], "laps": laps,
        "places": {r["id"]: {k: r[k] for k in KEEP if r.get(k) is not None} for r in report["rows"] if r.get("fps") is not None}}
    text = json.dumps(budgets, indent=1, ensure_ascii=False)
    text = re.sub(r"\{\n\s+(\"(?:calls|kind)\"[^{}]*?)\n\s+\}", lambda m: "{ " + re.sub(r"\s*\n\s*", " ", m[1]) + " }", text)   # one line for each place
    with open(BUDGETS, "w", encoding="utf-8") as fh: fh.write(text + "\n")

def main():
    ap = argparse.ArgumentParser(description="The speed lap in headless Chrome, compared with a budget.")
    for f in ("software", "quick", "yard"): ap.add_argument("--" + f, action="store_true")
    ap.add_argument("--out", default=os.path.join(shot.ROOT, "test-results", "perf", "lap.json")); ap.add_argument("--shot"); ap.add_argument("--root", default="")
    ap.add_argument("--size", default="1366x600"); ap.add_argument("--report", nargs="+"); ap.add_argument("--as", dest="name"); ap.add_argument("--set"); ap.add_argument("--limit", type=int, default=1500)
    a = ap.parse_args(); budgets = load(BUDGETS)
    if a.name and a.name not in budgets["machines"]: print(f"perf_lap: no machine {a.name}. There are: {', '.join(budgets['machines'])}"); sys.exit(2)
    if a.report and len(a.report) > 1 and not a.set: print("perf_lap: several reports only with --set. To see them side by side: tools/perf_compare.py"); sys.exit(2)
    laps = [load(f) for f in a.report or []]
    if a.report: report = slowest(laps)
    else:
        report = run(a)
        report["build"] = subprocess.run(["git", "-C", shot.ROOT, "rev-parse", "--short=10", "HEAD"], capture_output=True, text=True).stdout.strip() or report["build"]
        os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
        with open(a.out, "w", encoding="utf-8") as fh: json.dump(report, fh, indent=1)
        print("numbers: " + a.out)
    print(f"\n{report['chip']}\n{report['level']}, screen {report['screen']}\n{table(report)}\n\ntests: {json.dumps(report['tests'])}\n")
    bad = list(report.get("errors") or [])
    if a.set:
        if bad or any(r.get("error") for x in laps or [report] for r in x["rows"]) or any(x.get("quick") or x.get("stopped") or x.get("errors") for x in laps or [report]): print("perf_lap: this lap was short, stopped or had a problem, so it is no budget. " + "; ".join(bad)); sys.exit(1)
        set_budget(a.set, report, budgets, len(laps) or 1); print(f"budget of {a.set} written to {os.path.relpath(BUDGETS, shot.ROOT)}"); return
    name, times = (a.name, not SOFTWARE.search(report["chip"])) if a.name else machine_of(report, budgets)
    m = budgets["machines"].get(name) if name else None
    if report.get("quick"): print("short lap: not compared"); bad += [f"{r['name']}: {r['error']}" for r in report["rows"] if r.get("error")]
    elif not m or not m.get("places"): print(f"no budget yet for {name or report['chip']}: nothing compared"); bad += [f"{r['name']}: {r['error']}" for r in report["rows"] if r.get("error")]
    else:
        bad += compare(report, m, budgets["allowed"], times)
        print(f"compared with {name}" + ("" if times else ", counts only (" + ("software drawing" if SOFTWARE.search(report["chip"]) else "another computer") + ")"))
    for p in bad: print("FAIL " + p)
    print("perf_lap: " + (f"FAIL, {len(bad)} problem(s)" if bad else "ok"))
    sys.exit(1 if bad else 0)

if __name__ == "__main__":
    main()
