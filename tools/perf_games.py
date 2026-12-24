#!/usr/bin/env python3
"""What every game and the town cost on a weak school computer, against a budget (G-56). About 8 minutes.

The stand-in for a slow Chromebook: headless Chrome drawing in software, a 1366x768 window, the processor held to a
quarter of its speed (DevTools "CPU throttling 4x"), the graphics setting "Fastest" (low). For the town and each game
it plays 12 seconds with the speed lap's own hands (js/core/perf.js, Perf.tool) and writes down:
  frame      time from picture to picture: the middle one (median), the 95th of 100 (p95), and "busy", the slowest second
  cpu        processor time the whole browser used for one picture, all its processes together. Unlike the frame
             time this hardly changes when other work runs on the computer, so it is the number the budget trusts
  script     the game's own time in one picture, as the throttled processor sees it
  calls, triangles (middle and most), textures and shapes alive, heap, garbage made per second, tasks over 50 ms,
  first      from choosing the game to its first picture that can be played
Then every game is played five times in a row. After each one the browser collects its garbage, and the heap, the
shapes and the textures are written down: a game that leaves something behind every time shows as growth from the
first play to the fifth.

Usage:  python3 tools/perf_games.py                 measure, write test-results/perf/games.json, compare with the budget
        --games cocoa,snowman,town     only these          --secs 12   how long each is measured
        --plays 5           how often each game is played for the leak check (0: no leak check)
        --level low|auto|high          the graphics setting (the budget is for low)
        --card              draw on the graphics card (needs CHROME to name a launcher for it); never compared
        --throttle 4        how much slower the processor is made (1: not at all)
        --root DIR          measure this copy of the game instead (the built one, or an older one to compare with)
        --settle            no games: the automatic graphics level on made-up slow graphics (a busy wait in every picture
                            that grows with the number of dots). It must come to rest and must not swing. 6 minutes; use
                            it with --card --throttle 1, and it sets the level to automatic itself
        --profile           also say which functions of the game took the script time (slower; not compared)
        --pre JS            run this in the page before each measurement (to try what a change would save)
        --out FILE          where the numbers go            --set   write the numbers as the new budget
        --report FILE ...   no run: compare these numbers; with --set the budget is the slowest of them, which is
                            steadier than one run (three runs are a good budget)
Exit code: 0 inside the budget, 1 over it (or a game failed), 2 wrong use.

The budget is tests/perf/games-budget.json; its "allowed" part says how far over a number may go, and why. Counts are
compared closely. Times in software drawing follow how busy the computer is, so they get a wide margin: they catch a
game that became twice as slow, not one that became a tenth slower. On another computer than the budget's (GitHub's, say)
the times are not compared at all, only the counts and the five plays. Only a real Chromebook shows real frames per
second (docs/SPEED-TEST.md).

Load: every place's row has the computer's 1-minute load average while it was measured. Over 8 the computer is too busy to
judge times: the tool says so at the start, a time over the budget is then a warning (WARN) and not a failure, and a
budget written with --set says in plain words that it was not taken on a quiet computer ("quiet", "load", "quietNote"). tools/test_games_speed.py is this same run for tools/qa/run.py and the nightly list.
"""
import argparse, json, os, re, subprocess, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import shot
from qa import driver

BUDGET = os.path.join(shot.ROOT, "tests", "perf", "games-budget.json")
QUIET = 8   # 1-minute load average under which this computer's times can be judged; above it other work shares the processor
def load_now():
    try: return r1(os.getloadavg()[0])
    except OSError: return 0.0
SOFTWARE = re.compile(r"SwiftShader|llvmpipe|Basic Render", re.I)
KEEP = ["frame", "p95", "busy", "cpu", "script", "calls", "callsMax", "triangles", "trianglesMax", "textures", "geometries", "first"]   # what the budget holds for each place
LOOK = {"type": "girl", "skin": 3, "hair": 1, "hairStyle": "buns", "jacket": 5, "pants": 0, "boots": 2}

# In the page, before the game's scripts. The measuring itself is perf.js (every picture goes through it).
INJECT = r"""window.SD_TOWN_TEST = { noIntro: true }; window.SD_PERF_QUIET = 1;
try { localStorage.setItem('snowDay.account.v1', JSON.stringify({ none: Date.now() })); } catch (e) {}
(function () {
  var P = window.__pg = { long: [] }, $ = function (id) { return document.getElementById(id); };
  try { new PerformanceObserver(function (l) { l.getEntries().forEach(function (e) { P.long.push(Math.round(e.duration)); }); }).observe({ entryTypes: ['longtask'] }); } catch (e) {}
  var sleep = function (s) { return new Promise(function (r) { setTimeout(r, s * 1000); }); };
  var frames = function (n) { return new Promise(function (r) { var f = function () { if (n-- > 0) requestAnimationFrame(f); else r(); }; f(); }); };
  var until = async function (f, what, secs) { var t = performance.now(); while (!f()) { if (performance.now() - t > (secs || 50) * 1000) throw new Error(what + ' did not come'); await sleep(0.03); } };
  var clear = function () { return !$('fade').classList.contains('on'); };
  var inTown = function () { return SD.App.mode === 'hub' && !$('dock').hidden && clear(); };
  P.load = function () { return new Promise(function (ok, no) { var s = document.createElement('script'); s.src = 'js/core/perf.js'; s.onload = function () { SD.Perf.tool.watch(); ok(true); }; s.onerror = function () { no(new Error('no perf.js')); }; document.body.appendChild(s); }); };
  P.enter = async function () { SD.A.unlock(); SD.App.enterHub(SD.save.players[0]); await until(inTown, 'the town'); return true; };
  P.town = async function () {
    if (inTown()) return true;
    if (SD.Games.running()) SD.Games.quit(); else if (!$('results').hidden) $('resGo').click();
    if (SD.save.player) SD.save.player.pendingRemediation = null;
    await until(inTown, 'the town'); await frames(2); return true;
  };
  /* into a game; resolves with the time to its first picture that can be played */
  P.start = async function (g) {
    SD.save.player.pendingRemediation = null; SD.Perf.tool.luck(7);
    window[SD.Perf.tool.HOOKS[g]] = { auto: true, time: 1, tier: 'bunny', steer: 'right' };
    var t0 = performance.now(); SD.App.startGame(g);
    await until(function () { return SD.Games.current() === g && clear(); }, g); await frames(2);
    if (SD.E.worldClock) SD.E.worldClock.flurries = 1e3;   // no flurry comes by in one run and not in the next
    return Math.round(performance.now() - t0);
  };
  P.leave = async function (g) { window[SD.Perf.tool.HOOKS[g]] = undefined; return P.town(); };
  /* plays for secs and gives every picture's numbers */
  P.run = async function (g, secs) {
    var T = SD.Perf.tool, heap = [], on = true, n0 = P.long.length, legs = [['home', 'cocoa'], ['cocoa', 'bakery'], ['delivery', 'sled'], ['fishing', 'skating']];
    var f = function () { if (!on) return; heap.push(performance.memory ? performance.memory.usedJSHeapSize : 0); setTimeout(f, 100); };   // not every picture: asking costs time itself
    var iv = g === 'town' ? 0 : setInterval(function () { try { T.hands(g); } catch (e) {} }, 250);
    if (g === 'town') { T.luck(7); if (SD.E.worldClock) SD.E.worldClock.flurries = 1e3; }
    var m = T.record(); f();
    try {
      if (g === 'town') for (var i = 0; i < legs.length; i++) { SD.Town.test.teleport(legs[i][0]); SD.Town.test.walkTo(SD.Town.PLACES[legs[i][1]].ent); await sleep(secs / legs.length); }
      else await sleep(secs);
    } finally { on = false; clearInterval(iv); T.stop(); }
    var i = SD.E.renderer.info, e = SD.E;
    return { dt: m.dt, js: m.js, calls: m.calls, tris: m.tris, heap: heap, long: P.long.slice(n0), textures: i.memory.textures, geometries: i.memory.geometries, programs: i.programs.length,
      scale: i && e.renderer.getPixelRatio(), fx: e.fx, left: g !== 'town' && SD.App.mode !== 'game' };
  };
  P.counts = function () { var i = SD.E.renderer.info.memory; return { textures: i.textures, geometries: i.geometries, nodes: document.getElementsByTagName('*').length }; };
  /* the automatic level: where it stands now */
  P.level = function () { var e = SD.E; return { scale: e.renderer.getPixelRatio(), fx: e.fx, fps: Math.round(e.fps * 10) / 10, level: e.quality }; };
  /* made-up slow graphics: k ms for every picture at scale 1 with the plain look (see MACHINES) */
  P.machine = function (k) {
    if (P.busy) SD.E.offUpdate(P.busy); P.busy = null; if (!k) return 0;
    P.busy = function () { var e = SD.E, end = performance.now() + k * Math.pow(e.renderer.getPixelRatio(), 2) * (e.fx ? 1.5 : 1); while (performance.now() < end); };
    SD.E.onUpdate(P.busy); return k;
  };
})();"""

def load(path):
    with open(path, encoding="utf-8") as fh: return json.load(fh)

def host():
    try:
        with open("/proc/cpuinfo", encoding="utf-8") as fh: return next(l.split(":", 1)[1].strip() for l in fh if l.startswith("model name"))
    except (OSError, StopIteration): return "unknown processor"

def cpu_of(pid):
    """Processor seconds used so far by pid and everything started from it (the driver, the browser, its helpers)."""
    parent, used = {}, {}
    for d in os.listdir("/proc"):
        if not d.isdigit(): continue
        try:
            with open(f"/proc/{d}/stat") as fh: f = fh.read().rsplit(")", 1)[1].split()
            parent[int(d)] = int(f[1]); used[int(d)] = int(f[11]) + int(f[12])
        except (OSError, ValueError, IndexError): pass
    found = {pid}
    while True:
        more = {c for c, up in parent.items() if up in found} - found
        if not more: break
        found |= more
    return sum(used.get(p, 0) for p in found) / os.sysconf("SC_CLK_TCK")

def mid(a): return sorted(a)[len(a) // 2] if a else 0
def pct(a, p): return sorted(a)[min(len(a) - 1, int(len(a) * p / 100))] if a else 0
def r1(x): return round(x, 1)

def busiest(dt):
    """The slowest second: the highest average frame time over any run of pictures that lasts a second or more."""
    worst, j, total = 0, 0, 0
    for i, d in enumerate(dt):
        total += d
        while total - dt[j] >= 1000: total -= dt[j]; j += 1
        if total >= 1000: worst = max(worst, total / (i - j + 1))
    return worst or (sum(dt) / len(dt) if dt else 0)

def digest(m, secs, cpu):
    """One place's numbers from its pictures."""
    dt, heap = m["dt"], m["heap"]
    grown = sum(max(0, b - a) for a, b in zip(heap, heap[1:]))
    return {"frames": len(dt), "frame": r1(mid(dt)), "p95": r1(pct(dt, 95)), "busy": r1(busiest(dt)), "cpu": r1(1000 * cpu / max(1, len(dt))),
            "script": r1(mid(m["js"])), "scriptP95": r1(pct(m["js"], 95)), "calls": mid(m["calls"]), "callsMax": max(m["calls"] or [0]), "triangles": mid(m["tris"]), "trianglesMax": max(m["tris"] or [0]),
            "textures": m["textures"], "geometries": m["geometries"], "programs": m["programs"], "heapMB": r1(heap[-1] / 1048576) if heap else None,
            "garbageMBs": r1(grown / 1048576 / secs), "long": len(m["long"]), "longMs": sum(m["long"]), "scale": m["scale"], "fx": m["fx"], **({"left": True} if m.get("left") else {})}

def hot(profile, top=14):
    """Where the script time went, from a DevTools profile: the game's own functions with everything they call (three.js
    and the browser included), and after "|" the functions that used the most time themselves."""
    nodes = {n["id"]: n for n in profile["nodes"]}; up = {c: n["id"] for n in profile["nodes"] for c in n.get("children") or []}
    def label(n):
        f = n["callFrame"]; name = f["functionName"] or "(anonymous)"
        return f"{name} {os.path.basename(f['url'])}:{f['lineNumber'] + 1}" if f.get("url") else name
    own, whole, total = {}, {}, 0
    for nid, d in zip(profile.get("samples") or [], profile.get("timeDeltas") or []):
        k = label(nodes[nid])
        if k in ("(idle)", "(program)", "(root)"): continue
        total += d; own[k] = own.get(k, 0) + d; seen = set()
        while nid is not None:
            k = label(nodes[nid])
            if "three.min" not in k and ".js:" in k and k not in seen: seen.add(k); whole[k] = whole.get(k, 0) + d
            nid = up.get(nid)
    total = total or 1
    return [(k, round(v / 1000), round(100 * v / total)) for k, v in sorted(whole.items(), key=lambda x: -x[1])[:top]] + [("| " + k, round(v / 1000), round(100 * v / total)) for k, v in sorted(own.items(), key=lambda x: -x[1])[:8]]

class Lap:
    def __init__(self, a):
        self.a = a
        if not a.card: os.environ.pop("CHROME", None)
        if a.settle: a.level = "auto"
        seed = {"players": [{"id": "speed", "name": "Speed", "grade": 3, "subject": "both", "coins": 40, "look": LOOK}],
                "settings": {"v": 3, "roamLimit": 0, "unlockAllGames": True, "quality": a.level}}
        # the graphics level is this computer's own choice, kept apart from the players (save.js): the engine reads it before the save
        inject = INJECT + "\ntry { localStorage.setItem('snowDay.device.v1', JSON.stringify({ quality: '%s' })); } catch (e) {}" % a.level
        self.faults = []   # what the driver finds wrong by itself: errors in the page, missing files, a lost 3D picture, a dead browser
        self.b = driver.Browser({"w": 1366, "h": 768, "root": a.root, "seed": seed, "inject": inject, "on_fault": self.faults.append,
                               "args": ["--enable-precise-memory-info", "--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1"]})
    def __enter__(self): return self
    def __exit__(self, *x): self.b.close()
    def ev(self, js, tries=1):
        for i in range(tries):
            try: return self.b.ev(js)
            except Exception as e:
                if i == tries - 1: raise
    def open(self):
        b = self.b
        if not b.wait_for("window.SD && SD.App && SD.App.mode === 'title' && SD.E.renderer.info.render.frame > 2", 180): sys.exit("perf_games: the title did not come: " + "; ".join(b.errors())[:500])
        b.call("POST", "/timeouts", {"script": 240000, "pageLoad": 60000})
        if self.a.throttle > 1: b.cdp("Emulation.setCPUThrottlingRate", {"rate": self.a.throttle})
        b.ev("__pg.load()"); b.ev("__pg.enter()"); time.sleep(2)
        self.chip = b.ev("(function () { var gl = SD.E.renderer.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info'); return String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); })()")
        self.games = b.ev("SD.Games.list().map(function (g) { return g.id; })")
    def heap(self):
        """What is still held after the browser collected its garbage, in MB."""
        for _ in range(2): self.b.cdp("HeapProfiler.collectGarbage")
        return r1(self.b.cdp("Runtime.getHeapUsage")["usedSize"] / 1048576)
    def measure(self, g):
        b, a = self.b, self.a
        if a.pre: b.ev(a.pre)
        if a.profile: b.cdp("Profiler.enable"); b.cdp("Profiler.setSamplingInterval", {"interval": 400}); b.cdp("Profiler.start")
        c0, busy = cpu_of(b.proc.pid), load_now()
        m = b.ev(f"__pg.run('{g}', {a.secs})")
        row = digest(m, a.secs, cpu_of(b.proc.pid) - c0); row["load"] = max(busy, load_now())   # how busy the computer was meanwhile
        if a.profile: row["hot"] = hot(b.cdp("Profiler.stop")["profile"]); b.cdp("Profiler.disable")
        return row
    def play(self, g, short):
        """One visit to a game from the town and back. short: only a few seconds of play, for the leak check."""
        b = self.b; first = b.ev(f"__pg.start('{g}')")
        if short: b.ev(f"__pg.run('{g}', 3)"); row = None
        else: row = self.measure(g); row["first"] = first
        b.ev(f"__pg.leave('{g}')")
        return row
    def kept(self): return dict(self.b.ev("__pg.counts()"), heapMB=self.heap())

def table(rows):
    cols = [("frame", 6), ("p95", 6), ("busy", 6), ("cpu", 6), ("script", 6), ("calls", 5), ("callsMax", 8), ("triangles", 9), ("textures", 8), ("geometries", 10), ("heapMB", 6), ("garbageMBs", 10), ("long", 4), ("first", 6), ("load", 5)]
    out = [f"{'place':9}" + "".join(f"{c:>{w + 1}}" for c, w in cols)]
    for g, r in rows.items():
        out.append(f"{g:9}" + ("".join(f"{'-' if r.get(c) is None else r[c]:>{w + 1}}" for c, w in cols) if "frame" in r else "") + (f"  {r['error']}" if r.get("error") else "") + ("  (the game ended by itself)" if r.get("left") else ""))
    return "\n".join(out)

def leak_table(leaks):
    out = [f"{'five plays':9}  heap MB: before, after 1..n" + " " * 14 + "shapes" + " " * 20 + "textures"]
    for g, k in leaks.items():
        seq = lambda key: " ".join(str(x[key]) for x in k)
        out.append(f"{g:9}  {seq('heapMB'):40}  {seq('geometries'):24}  {seq('textures')}")
    return "\n".join(out)

def busiest_load(report):
    v = [r["load"] for r in report["places"].values() if r.get("load") is not None]
    return max(v) if v else None

def compare(report, budget, whole=True):
    """Problems as text: one for every number over its budget, and warnings: times over the budget while the computer was
    too busy to judge them (load over QUIET, or not written down). whole: every place of the budget must be there."""
    bad, warn, allowed, want = [], [], budget["allowed"], budget["places"]
    here = report.get("host") == budget.get("host")   # times mean something only on the computer the budget was measured on
    for g, w in want.items():
        got = report["places"].get(g)
        if not got and not whole: continue
        if not got or got.get("error") or "frame" not in got: bad.append(f"{g}: no numbers" + (f" ({got['error']})" if got and got.get("error") else "")); continue
        for key, rule in allowed.items():
            if key == "why" or w.get(key) is None or got.get(key) is None or (rule.get("kind") == "time" and not here): continue
            base = w.get(rule.get("against", key), w[key])   # "against": the middle count of a run is held to the budget's busiest moment
            limit = base * (1 + rule["percent"] / 100) + rule["plus"]
            if got[key] <= limit: continue
            quiet = got.get("load") is not None and got["load"] <= QUIET
            (bad if rule.get("kind") != "time" or quiet else warn).append(f"{g}: {key} {got[key]}, the budget is {base} (at most {limit:.1f})" + ("" if rule.get("kind") != "time" else f", load {got.get('load', 'unknown')}"))
    grow = budget["fivePlays"]
    for g, k in (report.get("leaks") or {}).items():
        if len(k) < 3: continue
        for key in ("heapMB", "geometries", "textures"):
            d = k[-1][key] - k[1][key]
            if d > grow[key]: bad.append(f"{g}: {key} grew by {r1(d)} from the first play to the last ({k[1][key]} to {k[-1][key]}); at most {grow[key]}")
    return bad, warn

# Made-up slow graphics for --settle: every picture costs "k" ms at picture scale 1 with the plain look, and that goes with
# the number of dots and half as much again for the soft look, as on a chip that cannot fill the screen fast enough.
MACHINES = [("a little too slow", [(60, 20)]), ("slow", [(60, 45)]), ("very slow", [(60, 75)]),
            ("busy now and then", [(16, 12), (14, 40), (16, 12), (14, 40), (16, 12), (14, 40), (16, 12), (14, 40), (30, 12)])]

def settle(lap, a):
    """The automatic level on made-up slow graphics, looked at every 2 seconds. It must come to rest on a steady load, and
    must not swing with a load that comes and goes. Gives the problems as text."""
    b, seen, bad = lap.b, {}, []
    b.ev("SD.Town.test.teleport('home'); 0")
    for name, plan in MACHINES:
        b.ev("__pg.machine(0); SD.E.applyQuality('auto'); 0"); time.sleep(1); path = []
        for secs, k in plan:
            b.ev(f"__pg.machine({k})")
            for _ in range(secs // 2): time.sleep(2); path.append(dict(b.ev("__pg.level()"), k=k))
        b.ev("__pg.machine(0)")
        steps = [(s["scale"], s["fx"]) for s in path]
        changes = [i for i in range(1, len(steps)) if steps[i] != steps[i - 1]]
        up = [(steps[i][1], steps[i][0]) > (steps[i - 1][1], steps[i - 1][0]) for i in changes]
        ups, bounces = sum(up), sum(1 for i in range(1, len(up)) if up[i - 1] and not up[i])   # a bounce: a climb that had to be given back
        rest = (len(steps) - (changes[-1] if changes else 0)) * 2
        seen[name] = path
        print(f"{name}: " + " ".join(f"{s['scale']:g}{'' if s['fx'] else 'p'}/{s['fps']:.0f}" for s in path))
        print(f"  {len(changes)} change(s), {ups} of them up, {bounces} climb(s) given back; at rest for the last {rest} s; ends at scale {steps[-1][0]:g}, {'soft' if steps[-1][1] else 'plain'} look, {path[-1]['fps']:.0f} a second")
        # a steady load: only down (scale, then the look), so it ends by itself; a load that comes and goes: three climbs given back at most
        if len(plan) == 1 and (ups or len(changes) > 4): bad.append(f"{name}: {len(changes)} changes, {ups} of them up, on a steady load")
        if len(plan) == 1 and rest < 10: bad.append(f"{name}: still changing after {len(steps) * 2 - rest} s")
        if bounces > 3: bad.append(f"{name}: gave back {bounces} climbs; after the third it must stay")
    return seen, bad

def slowest(runs):
    """One report with the slowest number of several runs; of the five plays, the run that grew most."""
    out = json.loads(json.dumps(runs[-1]))
    for g, row in out["places"].items():
        same = [r["places"][g] for r in runs if g in r["places"]]
        for k in KEEP:
            v = [x[k] for x in same if x.get(k) is not None]
            if v: row[k] = max(v)
        if any(x.get("load") is not None for x in same): row["load"] = max(x.get("load") or 0 for x in same)
        if any(x.get("error") for x in same): row["error"] = next(x["error"] for x in same if x.get("error"))
    grew = lambda k: k[-1]["heapMB"] - k[1]["heapMB"] if len(k) > 2 else 0
    for g in out.get("leaks") or {}: out["leaks"][g] = max((r["leaks"][g] for r in runs if g in (r.get("leaks") or {})), key=grew)
    out["errors"] = [e for r in runs for e in r.get("errors") or []]
    return out

def set_budget(report, budget, runs):
    budget = budget or {}
    budget.update({"chip": report["chip"], "host": report["host"], "screen": report["screen"], "throttle": report["throttle"], "level": report["level"], "taken": report["date"], "build": report["build"], "runs": runs,
                   "load": busiest_load(report), "quiet": busiest_load(report) is not None and busiest_load(report) <= QUIET,
                   "quietNote": (f"Measured on a quiet computer (1-minute load at most {busiest_load(report)})." if busiest_load(report) is not None and busiest_load(report) <= QUIET else
                                 f"NOT measured on a quiet computer: the 1-minute load went up to {busiest_load(report)} (quiet is under {QUIET}; other builders' browsers were running). The times here are higher than a quiet computer gives and only catch a collapse; the counts and the five plays do not depend on load. Set it again with three runs when the load is under {QUIET}."),
                   "places": {g: {k: r[k] for k in KEEP if r.get(k) is not None} for g, r in report["places"].items()}})
    text = json.dumps(budget, indent=1, ensure_ascii=False)
    text = re.sub(r"\{\n\s+(\"(?:frame|kind|heapMB)\"[^{}]*?)\n\s+\}", lambda m: "{ " + re.sub(r"\s*\n\s*", " ", m[1]) + " }", text)   # one line for each place
    with open(BUDGET, "w", encoding="utf-8") as fh: fh.write(text + "\n")

def finish(a, report, budget, t0, runs):
    """The tables, then the budget: written (--set) or compared. Ends the program."""
    places, leaks, busy = report["places"], report.get("leaks") or {}, busiest_load(report)
    print("\n" + table(places))
    if leaks: print("\n" + leak_table(leaks))
    bad = list(report.get("errors") or []) + [f"{g}: {r['error']}" for g, r in places.items() if r.get("error")]
    if a.set:
        if bad: print("perf_games: this run had a problem, so it is no budget. " + "; ".join(bad)); sys.exit(1)
        set_budget(report, budget, runs); print(f"budget written to {os.path.relpath(BUDGET, shot.ROOT)}")
        if busy is None or busy > QUIET: print(f"WARNING: not a quiet computer (1-minute load {busy}; quiet is under {QUIET}). The budget says so. Its times are too high: set it again when the computer is quiet.")
        sys.exit(0)
    if not budget or not budget.get("places"): print("no budget yet: nothing compared")
    elif not SOFTWARE.search(report["chip"]) or report.get("level") != "low" or report.get("throttle") != 4 or report.get("changed"): print("not the budget's conditions: nothing compared")
    else:
        if report.get("host") != budget.get("host"): print(f"another computer than the budget's ({budget.get('host')}): the counts and the five plays are compared, the times are not")
        over, warn = compare(report, budget, whole=len(places) >= len(budget["places"])); bad += over
        if warn: print(f"The computer was too busy to judge times (1-minute load {busy}; quiet is under {QUIET}), so these are warnings. Counts and the five plays are judged all the same.")
        for w in warn: print("WARN " + w)
    for p in bad: driver.check(False, p)   # for tools/test_games_speed.py, which runs this below qa/driver.py
    driver.check(True, "measured")
    for p in bad: print("FAIL " + p)
    print(f"perf_games: {'FAIL, ' + str(len(bad)) + ' problem(s)' if bad else 'ok'} ({time.time() - t0:.0f} s)")
    sys.exit(1 if bad else 0)

def main():
    ap = argparse.ArgumentParser(description="Every game and the town on a slow computer, against a budget.")
    for f in ("card", "profile", "set", "settle"): ap.add_argument("--" + f, action="store_true")
    ap.add_argument("--games", default=""); ap.add_argument("--secs", type=float, default=12); ap.add_argument("--plays", type=int, default=5); ap.add_argument("--level", default="low", choices=["low", "auto", "high"])
    ap.add_argument("--throttle", type=float, default=4); ap.add_argument("--root", default=""); ap.add_argument("--pre", default=""); ap.add_argument("--out", default=os.path.join(shot.ROOT, "test-results", "perf", "games.json"))
    ap.add_argument("--report", nargs="+")
    a = ap.parse_args()
    budget = load(BUDGET) if os.path.isfile(BUDGET) else None
    changed = bool(a.card or a.profile or a.pre or a.level != "low" or a.throttle != 4 or a.settle or a.secs != 12)   # then it is not what the budget measured
    if a.set and (changed or a.games or a.root or a.plays != 5): print("perf_games: a budget is the whole run as it is: no other switches with --set"); sys.exit(2)
    t0 = time.time(); places, leaks = {}, {}
    if a.report:
        runs = [load(f) for f in a.report]; report = slowest(runs)
        if a.set and any(r.get("changed") or not SOFTWARE.search(r["chip"]) for r in runs): print("perf_games: a budget needs whole runs in software drawing, 4x slower, on the Fastest level"); sys.exit(2)
        print(f"{report['chip']}\n{len(runs)} run(s), the slowest number of each")
        finish(a, report, budget, t0, len(runs))
    with Lap(a) as lap:
        lap.open(); b = lap.b
        a.games = [g for g in (a.games.split(",") if a.games else ["town"] + lap.games) if g]
        unknown = [g for g in a.games if g != "town" and g not in lap.games]
        if unknown: print(f"perf_games: no game {unknown[0]}. There are: town, {', '.join(lap.games)}"); sys.exit(2)
        print(f"{lap.chip}\n1366x768, processor {a.throttle:g}x slower, graphics setting {'auto' if a.settle else a.level}, 1-minute load {load_now()}", flush=True)
        if load_now() > QUIET: print(f"WARNING: this computer is busy (quiet is a load under {QUIET}). Counts and the five plays can be judged; times cannot, so a time over the budget will be a warning.", flush=True)
        if a.settle:
            seen, bad = settle(lap, a)
            report = {"what": "Snow Day automatic level", "chip": lap.chip, "seen": seen, "problems": bad}
        else:
            for g in a.games:
                try:
                    if g == "town": places[g] = lap.measure(g)
                    else:
                        before = lap.kept() if a.plays else None
                        places[g] = lap.play(g, False)
                        if a.plays:
                            leaks[g] = [before, lap.kept()]
                            for _ in range(a.plays - 1): lap.play(g, True); leaks[g].append(lap.kept())
                except Exception as e:   # one more try at getting home, then go on with the next game
                    places[g] = dict(places.get(g) or {}, error=str(e).split("\n")[0][:200])
                    try: b.ev("__pg.town()")
                    except Exception: pass
                r = places[g]
                print(f"  {time.time() - t0:4.0f} s  {g}: " + (r.get("error") or f"frame {r['frame']} ms, p95 {r['p95']}, cpu {r['cpu']}, {r['calls']} calls, {r['triangles']} triangles"), flush=True)
                for name, ms, share in r.get("hot") or []: print(f"          {share:3d}%  {ms:6d} ms  {name}")
            b.listen(); errors = [e[:300] for e in dict.fromkeys(lap.faults)]
            report = {"what": "Snow Day games on a slow computer", "v": 1, "date": time.strftime("%Y-%m-%d", time.gmtime()), "chip": lap.chip, "host": host(), "screen": "1366x768", "throttle": a.throttle, "level": a.level,
                      "secs": a.secs, **({"changed": True} if changed else {}), "build": subprocess.run(["git", "-C", shot.ROOT, "rev-parse", "--short=10", "HEAD"], capture_output=True, text=True).stdout.strip(),
                      "places": places, "leaks": leaks, "errors": errors}
    os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
    with open(a.out, "w", encoding="utf-8") as fh: json.dump(report, fh, indent=1)
    print("numbers: " + a.out)
    if not a.settle: finish(a, report, budget, t0, 1)
    for p in report["problems"]: print("FAIL " + p); driver.check(False, p)
    driver.check(True, "watched")
    print(f"perf_games: {'FAIL, ' + str(len(report['problems'])) + ' problem(s)' if report['problems'] else 'ok'} ({time.time() - t0:.0f} s)")
    sys.exit(1 if report["problems"] else 0)

if __name__ == "__main__":
    main()
