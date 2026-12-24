#!/usr/bin/env python3
"""Smoke run: does the game still start, play and stop everywhere without an error? Headless Chrome, 2 to 5 minutes.

Usage:  python3 tools/smoke.py                      everything
        python3 tools/smoke.py --only bakery,sled   only these games ("app" = new player, lodge, closet, title;
                                                    "loops" = the same thing many times over, for leaks)
        python3 tools/smoke.py --root dist/snowday  test the built copy (run tools/make_web.py first)
        python3 tools/smoke.py --browser firefox    second browser
        --jobs N browsers at once (default: by the number of processor cores)   --play S seconds of real-time play (5)

What it does
  each game  1. real time: start, a few seconds of real taps, drags and keys with the sound on, leave with the home button
             2. fast: tools/playbot.py plays the game to its own end with every answer right, then back to town. What it
                paid must match tests/payouts.json, and the results card must show the same number.
  app        first visit: make a player, town, lodge twice, every closet tab, title, reload (the player is still there)
  loops      fast: 6 rounds of 10 player cards, 10 lodge trips, 6 rounds of 10 classmates who come, walk about and leave
What makes it fail (exit code 1)
  a page error or console.error; a file the page asks for that is missing; a screen that does not open in time;
  a 3D picture that is lost or one single colour; a browser that dies (tools/qa/driver.py sees to all of these);
  a game that ends itself, shows "Let's try another game" or never reaches its end; a picture that stops being drawn;
  a payout that is not the one in tests/payouts.json;
  a texture, shape, material, listener or canvas that a visit to a game or the lodge, or a round of classmates, leaves
  behind every time (or every second time): not one is allowed. The message says where it was made. tools/leakwatch.py explains what counts.
Pictures of every screen and results.json go to test-results/smoke/ (not in git). The outside network is blocked, so a
run also shows that the game works offline.
"""
import argparse, json, os, signal, sys, threading, time, traceback
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import leakwatch, playbot, shot
from qa import driver

OUT = os.path.join(shot.ROOT, "test-results", "smoke")
W, H = 1366, 600
END = 900  # game seconds a play may take; the slowest needs about 200
LOOK = {"type": "girl", "skin": 3, "hair": 1, "hairStyle": "buns", "jacket": 5, "pants": 0, "boots": 2}
SEED = {"players": [{"id": "smoke", "name": "Ada", "grade": 3, "subject": "both", "coins": 40, "look": LOOK}],
        "settings": {"v": 3, "roamLimit": 0, "quality": "high", "music": False}}   # high: the full look, and no quality change half way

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
class Told(Fail): """The driver has reported it already."""

class Run:
    """One browser working through a list of stages."""
    def __init__(self, args, report):
        self.args, self.report, self.b, self.stage = args, report, None, "start"

    def open(self, seed, inject=""):
        self.close()
        self.b = driver.Browser({"w": W, "h": H, "outDir": OUT, "on_fault": lambda text: self.note(text), "seed": seed, "root": self.args.root, "browser": self.args.browser, "inject": leakwatch.INJECT + inject,
                               "args": ["--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1"]})
        self.need("window.SD && SD.App && SD.App.mode === 'title' && !document.getElementById('title').hidden", 60, "the title screen")
        self.b.scene("the title")
        self.b.ev("SD.E.renderer.setPixelRatio(0.5); 0")   # a quarter of the pixels: software drawing is slow, and the errors are the same
    def close(self):
        if self.b: self.b.close(); self.b = None

    def note(self, text): self.report(self.stage, text)
    def need(self, expr, secs, what):
        if not self.b.wait_for(expr, secs, what): raise Told(what)
    def check(self):
        """Report what went wrong on the page since the last check: the driver tells note() about it."""
        self.b.listen(); self.b.told.clear()   # the same error in the next game counts again
    def shot(self, name): self.b.shot(name + ".jpg")
    def alive(self):
        """The picture is still being drawn (an error in the frame loop can stop it)."""
        a = self.b.ev("SD.E.renderer.info.render.frame")
        self.need(f"SD.E.renderer.info.render.frame > {a}", 60, "a new picture")
    def in_town(self):
        self.need("SD.App.mode === 'hub' && !document.getElementById('dock').hidden && !document.getElementById('fade').classList.contains('on')", 60, "the town")
        self.alive(); time.sleep(1.2)

    def town(self):
        """Seeded player: title -> town, without the front-door scene."""
        self.open(SEED, playbot.INJECT)
        self.b.ev("window.__botOff = true; window.__draw = 1; __setup(); window.SD_TOWN_TEST = {noIntro: true}; document.querySelector('#playerGrid button').click()")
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
    def game(self, g):
        # 1. in real time, with real input
        b = self.b
        b.ev("window.__botOff = true; window.__turbo = false; window.__draw = 1; SD.save.settings.sound = true")
        self.start(g)
        time.sleep(1); going = self.play(g, self.args.play)
        self.alive(); self.b.scene("the game"); self.shot(f"game-{g}-1-start"); self.check()
        b.ev("SD.save.player.pendingRemediation = null; 0")
        if going:
            b.ev("document.getElementById('homeBtn').click()")
            self.need("!document.getElementById('confirm').hidden", 10, "the leave question")
            b.ev("document.getElementById('cfYes').click()")
        else:
            self.need("!document.getElementById('results').hidden", 15, "the results card")
            b.ev("document.getElementById('resGo').click()")
        self.in_town()
        # 2. to the end, fast; and again while something keeps growing
        b.ev("SD.save.settings.sound = false; 0")
        visits = []
        def visit():
            visits.append(1); self.to_the_end(g, first=len(visits) == 1)
        self.leaks("every visit to " + g, visit)
        self.check()

    def to_the_end(self, g, first):
        b = self.b
        def slow(name):   # stop the rush for a moment to draw and take a picture
            b.ev("window.__turbo = false; window.__draw = 1; 0"); time.sleep(0.5); self.shot(name)
        # draw now and then even while rushing, so that everything a game shows is really drawn (and leaks show)
        fast = "window.__turbo = true; window.__draw = 90; 0"
        b.ev(f"window.__r = null; window.__botOff = false; window.__holdResults = {'true' if first else 'false'}; {fast}")
        b.ev(f"__play('{g}', null, {{right: true, seed: 1}}).then(function (r) {{ window.__r = r; }}, function (e) {{ console.error(e); }}); 0")
        stuck = f"{g} did not reach its end"
        if first:
            if b.maybe("window.__r || (SD.Q.session && SD.Q.session.total >= 2) || !document.getElementById('results').hidden", 240) and not b.ev("!!window.__r"):
                slow(f"game-{g}-2-middle"); b.ev(fast)
            self.need("window.__r || !document.getElementById('results').hidden", 600, "the end of " + g)
            if not b.ev("!!window.__r"):
                time.sleep(0.2); slow(f"game-{g}-3-results"); b.ev("window.__holdResults = false; " + fast)
        self.need("window.__r", 600, "the end of " + g)
        r = b.ev("__r")
        b.ev("window.__turbo = false; window.__draw = 1; window.__botOff = true; SD.save.player.pendingRemediation = null; 0")
        if r["stuck"]: raise Fail(f"{stuck} in {END} game seconds (stuck in its phase \"{r['stuck']}\")")
        if not r["card"]: raise Fail("the game ended without a results card")
        if "another game" in str(r["card"]["title"]).lower(): raise Fail("the game stopped with an error: " + r["card"]["title"])
        if first: self.payout(g, r)
        self.in_town()

    def payout(self, g, r):
        """Compare what the wallet gained with tests/payouts.json."""
        big, ones, end = sorted(n for n in r["early"] if n != 1), r["early"].count(1), sum(r["atEnd"])
        self.report.paid[g] = {"answers": big, "ones": ones, "finish": end, "card": r["card"]["coins"], "game_seconds": r["secs"]}
        rule = self.report.payouts.get(g)
        if not rule: self.note("payout: no entry in tests/payouts.json. This play paid " + json.dumps(self.report.paid[g])); return
        within = lambda n, lim: lim[0] <= n <= lim[1]
        want = rule["answers"]
        if isinstance(want, list): ok = big == want
        else: ok = within(len(big), want["count"]) and all(within(n, want["each"]) for n in big) and within(sum(big), want["total"])
        if not ok: self.note(f"payout: right answers paid {big}, tests/payouts.json says {json.dumps(want)}")
        if not within(ones, rule["ones"]): self.note(f"payout: {ones} one-coin extras, tests/payouts.json says {rule['ones']}")
        if not within(end, rule["finish"]): self.note(f"payout: {end} coins at the end, tests/payouts.json says {rule['finish']}")
        if r["card"]["coins"] != r["gained"]: self.note(f"payout: the results card shows {r['card']['coins']} coins, the wallet gained {r['gained']}")

    def left_behind(self, act):
        """Do something, then list what it made that is still held although nothing shows it."""
        self.b.ev("__leaks.mark()"); act()
        if self.b.is_chrome: self.b.cdp("HeapProfiler.collectGarbage")   # so that only canvases somebody still holds are counted
        left = self.b.ev("__leaks.left()")
        if not self.b.is_chrome: left["counts"]["canvases"] = 0; left["where"] = {w: n for w, n in left["where"].items() if not w.startswith("canvases:")}
        return left
    def leaks(self, name, visit, n=2):
        """n visits, then n more: at least two at a time (a leak may come only every second visit). The first of something may fill a store that is
        kept on purpose; a leak comes back from the same line of code, so only a line seen in both halves counts.
        New names in the stores must come with every single visit: a gift in its fifth colour is not a leak."""
        half = lambda: self.left_behind(lambda: [visit() for _ in range(n)])
        a = half()
        if not any(a["counts"].values()): return
        b = half(); old = a["where"]
        b["where"] = {w: k for w, k in b["where"].items() if w in old and (not w.startswith("stores:") or min(k, old[w]) >= n)}
        for k in b["counts"]:
            if k in ("scenes", "hidden"): b["counts"][k] = min(a["counts"][k], b["counts"][k])   # only totals, no lines
            else: b["counts"][k] = sum(v for w, v in b["where"].items() if w.startswith(k + ":"))
        if os.environ.get("SD_LEAK_LOG"): print(f"  second half, {name}: {b}", flush=True)
        self.leaked(b, name)
    def leaked(self, left, when):
        for k, v in left["counts"].items():
            if v > 0: self.note(f"leak: {v} more {k} after {when}. " + "; ".join(f"{n} x {w}" for w, n in left["where"].items() if w.startswith(k))[:500])

    def loops(self):
        """What a child does all day, many times over. The first two rounds fill the stores."""
        b = self.b
        def secs(n): t = b.ev("__vt()"); self.need(f"__vt() > {t + n}", 120, f"{n} game seconds")
        def trip():
            b.ev("window.__turbo = true; window.__draw = 40; SD.App.enterLodge(); 0")
            self.need("SD.App.mode === 'lodge' && !document.getElementById('fade').classList.contains('on')", 60, "the lodge"); secs(3)
            b.ev("document.getElementById('homeBtn').click()"); self.in_town()
        def classmates():
            b.ev("window.__turbo = true; window.__draw = 40; SD.Town.test.fakeRemotes(10)"); secs(3)
            # near enough for the detailed kid, far enough for the simple ones; and everybody makes a snow angel
            b.ev("(function (p) { for (var i = 0; i < 10; i++) SD.Town.updateRemote('fake' + i, p.x + i * 2, p.z + 2, 0, 'snowangel'); })(SD.Town.test.state())"); secs(6)
            b.ev("SD.Town.test.fakeRemotes(0)"); secs(1)
        def cards(): b.ev("for (var i = 0; i < 10; i++) SD.Kid.snapNow(SD.Kid.randomLook(1 + i % 5), 'bust', 96); 0")
        for what, act, n in (("rounds of 10 cards", cards, 6), ("lodge trips", trip, 10), ("rounds of 10 classmates", classmates, 6)):
            act(); act(); before = b.ev("__leaks.raw()")
            self.leaks(f"{n - 2} more {what}", act, (n - 2) // 2); after = b.ev("__leaks.raw()")
            print(f"  {what}: " + ", ".join(f"{k} {before[k]} -> {after[k]}" for k in ("textures", "geometries", "programs", "materials")), flush=True)
        b.ev("window.__turbo = false; window.__draw = 1; 0"); self.check()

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
        self.in_town(); self.b.scene("the town"); self.shot("town"); self.check()
        if b.ev("SD.save.player && SD.save.player.name") != "Ada": raise Fail("the new player is not called Ada")

        self.stage = "lodge"
        def visit():
            b.ev("SD.App.enterLodge(); 0")
            self.need("SD.App.mode === 'lodge' && !document.getElementById('fade').classList.contains('on')", 60, "the lodge")
            time.sleep(2); self.alive(); self.b.scene("the lodge"); self.shot("lodge")
            b.ev("document.getElementById('homeBtn').click()"); self.in_town()
        visit(); self.leaks("every visit to the lodge", visit); self.check()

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

class Report:
    """What all browsers found. Call it with (stage, text) for a problem."""
    def __init__(self):
        self.problems, self.paid, self.lock = [], {}, threading.Lock()
        with open(os.path.join(shot.ROOT, "tests", "payouts.json"), encoding="utf-8") as fh: self.payouts = json.load(fh)["games"]
    def __call__(self, stage, text):
        with self.lock:
            self.problems.append((stage, text)); driver.RUN.fail(f"{stage}: {text}"); print(f"  FAIL {stage}: {text}", flush=True)

OWN = ["app", "loops"]   # the cases that are not a game
def cases(b):
    """Every case of this run, by name. tools/ci/smoke_part.py shares them out from this same list."""
    return OWN + b.ev("SD.Games.list().map(function (g) { return g.id; })")

def main():
    ap = argparse.ArgumentParser(description="Smoke run of the whole game.")
    ap.add_argument("--only", default=""); ap.add_argument("--root", default=""); ap.add_argument("--browser", default=None)
    ap.add_argument("--jobs", type=int, default=0); ap.add_argument("--play", type=float, default=5)
    args = ap.parse_args()
    if not os.path.exists(os.path.join(shot.ROOT, args.root, "index.html")): sys.exit(f"smoke: no index.html in {args.root}")
    os.makedirs(OUT, exist_ok=True)
    for f in os.listdir(OUT):   # pictures of an earlier run would mislead
        if f.endswith((".jpg", ".json")): os.remove(os.path.join(OUT, f))
    args.jobs = args.jobs or max(1, min(6, (os.cpu_count() or 2) // 2))   # each browser draws in software on several cores
    t0 = time.time(); report = Report(); problems, times, lock = report.problems, {}, report.lock

    # ask the game itself which games exist, so a new one is tested without touching this file
    first = Run(args, report)
    try:
        first.open(SEED); todo = cases(first.b); games = todo[len(OWN):]; first.check()
    except Exception as e:
        try: first.check()
        except Exception: pass   # the browser is gone, or never came: e says so
        sys.exit(f"smoke: FAIL, the game does not start: {e}")
    finally: first.close()
    if args.only:
        want = args.only.split(","); unknown = [w for w in want if w not in todo]
        if unknown: sys.exit(f"smoke: unknown {', '.join(unknown)}. Choose from {', '.join(todo)}")
        todo = [t for t in todo if t in want]
    names, queue = list(todo), list(todo)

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
                        run.loops() if name == "loops" else run.game(name)
                except Exception as e:
                    # say what the page logged first: it is usually the reason for the time-out
                    try: run.check(); run.shot("failed-" + name)
                    except Exception: pass
                    if not isinstance(e, Told): report(run.stage, str(e) if isinstance(e, Fail) else "".join(traceback.format_exception_only(e)).strip()[:300])
                    run.close()   # the next stage starts in a fresh browser
                if name == "app": run.close()
                times[name] = round(time.time() - t, 1)
                with lock:
                    bad = any(p[0] == name for p in problems[had:]) or (name == "app" and any(p[0] not in games + ["loops"] for p in problems[had:]))
                    print(f"{'FAIL' if bad else 'ok  '} {name:9} {times[name]:5.1f} s", flush=True)
        finally: run.close()
    crew = [threading.Thread(target=work, daemon=True) for _ in range(max(1, min(args.jobs, len(todo))))]
    for c in crew: c.start()
    for c in crew: c.join()

    for n in names:
        if n not in times: problems.append((n, "was never run"))
    with open(os.path.join(OUT, "results.json"), "w", encoding="utf-8") as fh:
        json.dump({"ok": not problems, "seconds": round(time.time() - t0, 1), "stages": times, "paid": report.paid, "problems": problems}, fh, indent=1)
    print(f"smoke: {'FAIL, ' + str(len(problems)) + ' problem(s)' if problems else 'ok'}, {len(names)} stages in {time.time() - t0:.0f} s. Pictures: {OUT}")
    sys.exit(1 if problems else 0)

if __name__ == "__main__":
    # Each browser has its own guard (shot.py) that stops it when we are gone, however we go: so stop at once, workers and all.
    signal.signal(signal.SIGTERM, lambda *_: os._exit(143))
    signal.signal(signal.SIGINT, lambda *_: os._exit(130))
    driver.main(main)
