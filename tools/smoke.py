#!/usr/bin/env python3
"""Smoke run: does the game still start, play and stop everywhere without an error? Headless Chrome, 2 to 4 minutes.

Usage:  python3 tools/smoke.py                      everything
        python3 tools/smoke.py --only bakery,sled   only these games ("app" = new player, lodge, closet, title)
        python3 tools/smoke.py --root dist/snowday  test the built copy (run tools/make_web.py first)
        python3 tools/smoke.py --browser firefox    second browser
        --jobs N browsers at once (default 3)   --play S seconds of play per game (default 8)

What it does
  each game  start, play a few seconds with taps, drags, keys and answers, leave with the home button;
             start again, end on the results card, go back to town
  app        first visit: make a player, town, lodge twice, every closet tab, title, reload (the player is still there)
What makes it fail (exit code 1)
  a page error or console.error; a file the page asks for that is missing; a screen that does not open in time;
  a game that ends itself or shows "Let's try another game"; a picture that stops being drawn;
  textures or geometries that grow by more than 2 every time a game or the lodge is visited (see KNOWN_LEAKS)
Pictures of every screen and results.json go to test-results/smoke/ (not in git). The outside network is blocked, so a
run also shows that the game works offline. The bot plays only the start of a game: tools/test_*.py can go deeper.
"""
import argparse, json, os, sys, threading, time, traceback
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import shot

OUT = os.path.join(shot.ROOT, "test-results", "smoke")
W, H = 1366, 600
LEAK = 2   # textures or geometries a visit may leave behind
# Leaks we know about: printed, but they do not fail the run. Empty this when F-12 has fixed them.
# bone_textures: E.dispose never frees the 4 bone textures of a character that is removed (RnD/01, PERF-09), so every
# return to a part of town with another kid in view leaves some behind. They are counted apart from all other textures.
KNOWN_LEAKS = {"bone_textures"}
COUNT_BONES = """(function () {
  var live = window.__smokeBones = new Set();
  Object.defineProperty(THREE.Skeleton.prototype, 'boneTexture', { configurable: true, get: function () { return this._smokeBt || null; },
    set: function (t) { this._smokeBt = t; if (t && t.addEventListener) { live.add(t); t.addEventListener('dispose', function () { live.delete(t); }); } } });
})()"""
LOOK = {"type": "girl", "skin": 3, "hair": 1, "hairStyle": "buns", "jacket": 5, "pants": 0, "boots": 2}
SEED = {"players": [{"id": "smoke", "name": "Ada", "grade": 3, "subject": "both", "coins": 40, "look": LOOK}],
        "settings": {"v": 3, "roamLimit": 0, "quality": "high"}}   # high: the full look, and no quality change half way

# One tap on whatever the game offers: an answer on the question card, else a button of the game. Never the top bar.
TAP = r"""(function (n) {
  var $ = function (i) { return document.getElementById(i); }, seen = function (b) { return !b.disabled && b.offsetParent !== null && b.getClientRects().length > 0; };
  if (SD.Whiteboard && SD.Whiteboard.isOpen && SD.Whiteboard.isOpen()) { SD.Whiteboard.close(); return "whiteboard"; }
  var list, card = $("qCard");
  if (card && card.classList.contains("open")) {
    if ($("qNext") && seen($("qNext"))) { $("qNext").click(); return "next"; }
    list = [].filter.call(document.querySelectorAll("#qAnswers .ans"), seen);
  } else list = [].filter.call(document.querySelectorAll("button"), function (b) {
    return seen(b) && !b.closest("#hud,#dock,#soundBtn,#audioMixer,#confirm,#results,#mathToolsDock,#mathBoard,.screen") && !/finish|quit|leave|back/i.test(b.textContent); });
  if (list.length) { list[n % list.length].click(); return "tap"; }
  return "";
})(__N__)"""
STATE = """({mode: SD.App.mode, running: SD.Games.running(), game: SD.Games.current(), frame: SD.E.renderer.info.render.frame,
  results: document.getElementById('results').hidden ? null : document.getElementById('resHead').textContent})"""

class Fail(Exception): pass

class Run:
    """One browser working through a list of stages."""
    def __init__(self, args, report):
        self.args, self.report, self.b, self.stage = args, report, None, "start"

    def open(self, seed):
        self.close()
        self.b = shot.Browser({"w": W, "h": H, "outDir": OUT, "seed": seed, "root": self.args.root, "browser": self.args.browser,
                               "args": ["--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1"]})
        self.need("window.SD && SD.App && SD.App.mode === 'title' && !document.getElementById('title').hidden", 60, "the title screen")
        self.b.ev("SD.E.renderer.setPixelRatio(0.5); 0")   # a quarter of the pixels: software drawing is slow, and the errors are the same
        self.b.ev(COUNT_BONES)
    def close(self):
        if self.b: self.b.close(); self.b = None

    def note(self, text): self.report(self.stage, text)
    def need(self, expr, secs, what):
        if not self.b.wait_for(expr, secs): raise Fail(f"{what} did not come within {secs} s")
    def check(self):
        """Report what went wrong on the page since the last check."""
        for line in dict.fromkeys(self.b.errors()):
            if line.startswith(("[PAGE ERROR]", "[console.error]")): self.note(line)
        for f in dict.fromkeys(self.b.srv.missing): self.note("missing file: " + f)
        self.b.srv.missing.clear()
    def shot(self, name): self.b.shot(name + ".jpg")
    def memory(self): return self.b.ev("(function(m,n){return {textures: m.textures - n, bone_textures: n, geometries: m.geometries}})(SD.E.renderer.info.memory, __smokeBones.size)")
    def alive(self):
        """The picture is still being drawn (an error in the frame loop can stop it)."""
        a = self.b.ev("SD.E.renderer.info.render.frame")
        self.need(f"SD.E.renderer.info.render.frame > {a}", 15, "a new picture")
    def in_town(self):
        self.need("SD.App.mode === 'hub' && !document.getElementById('dock').hidden && !document.getElementById('fade').classList.contains('on')", 60, "the town")
        self.alive(); time.sleep(1.2)

    def town(self):
        """Seeded player: title -> town, without the front-door scene."""
        self.open(SEED)
        self.b.ev("window.SD_TOWN_TEST = {noIntro: true}; document.querySelector('#playerGrid button').click()")
        self.in_town()

    def start(self, g):
        self.b.ev(f"SD.App.startGame('{g}'); 0")
        self.need(f"SD.Games.current() === '{g}' && !document.getElementById('fade').classList.contains('on')", 60, "the game")
    def still(self, g):
        """False when the game reached its own results card; an early end of any other kind is a failure."""
        s = self.b.ev(STATE)
        if s["results"] and not s["running"]:
            if "another game" in s["results"].lower(): raise Fail("the game stopped with an error: " + s["results"])
            return False
        if s["game"] != g: raise Fail(f"the game ended by itself (now: {s['mode']})")
        return True
    def play(self, g, secs):
        t0, n = time.time(), 0
        keys = ["ArrowLeft", "ArrowRight", "Space", "ArrowUp"]
        while time.time() - t0 < secs:
            if not self.still(g): return False
            did = self.b.ev(TAP.replace("__N__", str(n)))
            if not did or n % 3 == 0:
                x = W * (0.35 + 0.1 * (n % 4))
                if n % 2: self.b.drag((x, H * 0.62), (x + 120, H * 0.55), 5)
                else: self.b.click(x, H * 0.6)
            self.b.key(keys[n % 4], 120)
            n += 1; time.sleep(0.25)
        return self.still(g)
    def back(self):
        """From the results card to town."""
        self.need("!document.getElementById('results').hidden", 15, "the results card")
        time.sleep(0.6); self.b.ev("SD.save.player.pendingRemediation = null; document.getElementById('resGo').click()")
        self.in_town()

    def game(self, g):
        # first visit: play, then leave with the home button
        self.start(g)
        time.sleep(1); going = self.play(g, self.args.play)
        self.alive(); self.shot("game-" + g); self.check()
        if going:
            self.b.ev("document.getElementById('homeBtn').click()")
            self.need("!document.getElementById('confirm').hidden", 10, "the leave question")
            self.b.ev("SD.save.player.pendingRemediation = null; document.getElementById('cfYes').click()")
            self.in_town()
        else: self.back()
        # more visits: end on the results card, and measure what each one leaves behind
        def visit():
            self.start(g); time.sleep(2.5)
            if self.still(g): self.b.ev("SD.Games.finish({title: 'Smoke run', lines: ['1 of 1 right'], coins: 1}); 0")
            self.back()
        self.leaks(g, visit)
        self.check()

    def leaks(self, name, visit):
        """Grows on every visit = a leak. The town itself moves (kids, animals), so growth must repeat to count."""
        grew, before = None, self.memory()
        for _ in range(3):
            visit()
            now = self.memory(); d = {k: now[k] - before[k] for k in now}; before = now
            grew = d if grew is None else {k: min(grew[k], d[k]) for k in d}
            if max(grew.values()) <= LEAK: return
        for k, v in grew.items():
            if v <= LEAK: continue
            if k in KNOWN_LEAKS: print(f"  known leak: {name} +{v} {k} per visit", flush=True)
            else: self.note(f"leak: {v} more {k} after every visit")

    def app(self):
        self.stage = "new player"
        self.open(None); b = self.b
        self.shot("title"); self.check()
        b.ev("window.SD_TOWN_TEST = {noIntro: true}; SD.save.settings.roamLimit = 0; document.getElementById('newBtn').click()")
        self.need("!document.getElementById('create').hidden", 20, "the new player screen"); time.sleep(0.5)
        for k in "ada": b.key(k)
        for i in range(12):
            if b.ev("document.getElementById('create').hidden"): break
            time.sleep(0.6); self.shot(f"create-{i + 1}"); b.ev("document.getElementById('createGo').click()")
        self.in_town(); self.shot("town"); self.check()
        if b.ev("SD.save.player && SD.save.player.name") != "Ada": raise Fail("the new player is not called Ada")

        self.stage = "lodge"
        def visit():
            b.ev("SD.App.enterLodge(); 0")
            self.need("SD.App.mode === 'lodge' && !document.getElementById('fade').classList.contains('on')", 60, "the lodge")
            time.sleep(2); self.alive(); self.shot("lodge")
            b.ev("document.getElementById('homeBtn').click()"); self.in_town()
        visit(); self.leaks("lodge", visit); self.check()

        self.stage = "closet"
        b.ev("document.getElementById('closetBtn').click()")
        self.need("SD.App.mode === 'closet' && !document.getElementById('create').hidden && !document.getElementById('fade').classList.contains('on')", 40, "the closet")
        tabs = b.ev("[].map.call(document.querySelectorAll('#ctabs .tab'), function (t) { return t.dataset.tab; })")
        if len(tabs) < 2: raise Fail("the closet has no tabs")
        for t in tabs:
            b.ev(f"document.querySelector('#ctabs .tab[data-tab=\"{t}\"]').click()")
            self.need(f"document.querySelector('#ctabs .tab[data-tab=\"{t}\"]').getAttribute('aria-selected') === 'true' && document.getElementById('cpages').textContent.trim()", 10, "closet tab " + t)
            time.sleep(0.7); self.shot("closet-" + t); self.check()
        b.ev("document.getElementById('createBack').click()"); self.in_town(); self.check()

        self.stage = "back to title"
        b.ev("document.getElementById('homeBtn').click()")
        self.need("SD.App.mode === 'title' && !document.getElementById('title').hidden && !document.getElementById('fade').classList.contains('on')", 30, "the title screen")
        self.alive(); self.check()
        b.ev("location.reload()"); time.sleep(1)
        self.need("window.SD && SD.App && SD.App.mode === 'title' && document.querySelector('#playerGrid button')", 60, "the saved player after a reload")
        if "Ada" not in b.ev("document.getElementById('playerGrid').textContent"): raise Fail("the saved player is gone after a reload")
        time.sleep(1); self.check()

def main():
    ap = argparse.ArgumentParser(description="Smoke run of the whole game.")
    ap.add_argument("--only", default=""); ap.add_argument("--root", default=""); ap.add_argument("--browser", default=None)
    ap.add_argument("--jobs", type=int, default=3); ap.add_argument("--play", type=float, default=8)
    args = ap.parse_args()
    if not os.path.exists(os.path.join(shot.ROOT, args.root, "index.html")): sys.exit(f"smoke: no index.html in {args.root}")
    os.makedirs(OUT, exist_ok=True)
    for f in os.listdir(OUT):   # pictures of an earlier run would mislead
        if f.endswith((".jpg", ".json")): os.remove(os.path.join(OUT, f))
    t0 = time.time(); problems, times, lock = [], {}, threading.Lock()

    # ask the game itself which games exist, so a new one is tested without touching this file
    first = Run(args, lambda stage, text: problems.append((stage, text)))
    try:
        first.open(SEED); games = first.b.ev("SD.Games.list().map(function (g) { return g.id; })"); first.check()
    except Exception as e:
        first.check() if first.b else None
        for _, p in problems: print("  - " + p)
        sys.exit(f"smoke: FAIL, the game does not start: {e}")
    finally: first.close()
    todo = ["app"] + games
    if args.only:
        want = args.only.split(","); unknown = [w for w in want if w not in todo]
        if unknown: sys.exit(f"smoke: unknown {', '.join(unknown)}. Choose from {', '.join(todo)}")
        todo = [t for t in todo if t in want]
    names, queue = list(todo), list(todo)

    def report(stage, text):
        with lock:
            problems.append((stage, text)); print(f"  FAIL {stage}: {text}", flush=True)
    def work():
        run = Run(args, report)
        try:
            while True:
                with lock:
                    if not queue: return
                    name = queue.pop(0)
                run.stage, t = name, time.time(); had = len(problems)
                try:
                    if name == "app": run.app()
                    else:
                        if not run.b: run.town()
                        run.game(name)
                except Exception as e:
                    # say what the page logged first: it is usually the reason for the time-out
                    try: run.check(); run.shot("failed-" + name)
                    except Exception: pass
                    report(run.stage, str(e) if isinstance(e, Fail) else "".join(traceback.format_exception_only(e)).strip()[:300])
                    run.close()   # the next stage starts in a fresh browser
                if name == "app": run.close()
                times[name] = round(time.time() - t, 1)
                with lock:
                    bad = any(p[0] == name for p in problems[had:]) or (name == "app" and any(p[0] not in games for p in problems[had:]))
                    print(f"{'FAIL' if bad else 'ok  '} {name:9} {times[name]:5.1f} s", flush=True)
        finally: run.close()
    crew = [threading.Thread(target=work) for _ in range(max(1, min(args.jobs, len(todo))))]
    for c in crew: c.start()
    for c in crew: c.join()

    for n in names:
        if n not in times: problems.append((n, "was never run"))
    with open(os.path.join(OUT, "results.json"), "w", encoding="utf-8") as fh:
        json.dump({"ok": not problems, "seconds": round(time.time() - t0, 1), "stages": times, "problems": problems}, fh, indent=1)
    print(f"smoke: {'FAIL, ' + str(len(problems)) + ' problem(s)' if problems else 'ok'}, {len(names)} stages in {time.time() - t0:.0f} s. Pictures: {OUT}")
    sys.exit(1 if problems else 0)

if __name__ == "__main__":
    main()
