#!/usr/bin/env python3
"""The server away, no wifi, the Back button, and a child who cannot read (js/core/notices.js, tools/release/sw.js).

Usage:  export SNOWDAY_DEV_NAME=<a name of your own>
        python3 server/dev.py up && python3 server/dev.py seed
        python3 tools/test_offline.py                 all parts
        python3 tools/test_offline.py start back      only these (see PARTS)
        python3 tools/test_offline.py --shots         also the pictures for the owner, in shots/review/pilot-game-fixes-for-owner/
        python3 server/dev.py down

The relay of tools/test_sync.py stands between the browser and the server, so that the line can be cut. What is spoken is read
from the speech call (SD.A.say), never from real sound. The part "wifi" builds two small releases. Exit 0 = pass, 1 = fail."""
import functools, http.server, json, os, shutil, subprocess, sys, tempfile, threading, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import test_sync as T
from qa import driver

R, SHOTS = T.R, "--shots" in sys.argv
OUT = os.path.join(T.ROOT, "shots/review/pilot-game-fixes-for-owner" if SHOTS else "test-results/offline")
def ok(yes, what, info=""):
    print(("ok    " if yes else "FAIL  ") + what + (f"   {info}" if info != "" and not yes else ""), flush=True)
    return driver.check(yes, what)
EARS = """window.__said=[];document.addEventListener('DOMContentLoaded',()=>{if(!window.SD||!SD.A)return;const s=SD.A.say;SD.A.say=function(p){__said.push([].concat(p).map(x=>typeof x==='string'?x:x&&x.say||'').join(' '));return s.apply(this,arguments)}});"""
TOWN = "SD.App.mode==='hub'&&!document.getElementById('dock').hidden&&!document.getElementById('fade').classList.contains('on')"

class Page(driver.Browser):
    def __init__(self, w=1366, h=600, inject="window.SD_TOWN_TEST={noIntro:true};", site=T.SITE, touch=False):
        super().__init__({"w": w, "h": h, "url": site + "/legal/none", "outDir": OUT, "args": ["--lang=en-US"]}); self.site = site
        if touch: self.cdp("Emulation.setDeviceMetricsOverride", {"width": w, "height": h, "deviceScaleFactor": 2, "mobile": True})
        self.expect(r"\[request\] 404 .*/legal/none$", "an empty page to begin on"); self.expect(r"\[request\] 401 .*/api/v1/me", "nobody is signed in yet")
        self.cdp("Page.addScriptToEvaluateOnNewDocument", {"source": EARS + inject})
    def cut(self): self.expect(r"^\[(request|console\.\w+|page error)\] .*/api/v1/", "the line to the server is cut by this test"); R.mode = "down"
    def go(self):
        self.call("POST", "/url", {"url": "about:blank"}); self.call("POST", "/url", {"url": self.site + "/"}); self.title(); self.ev("SD.Account.ready.then(()=>0)")      # nobody can sign in before the server has answered
    def title(self): self.wait_for("window.SD&&SD.App&&SD.App.mode==='title'&&!document.getElementById('title').hidden", 60, "the title")
    def tap(self, css):
        self.wait_for(f"(e=>!!e&&!e.disabled&&e.getClientRects().length>0)(document.querySelector({json.dumps(css)}))", 30, css)
        self.maybe("[...document.querySelectorAll('.card')].every(c=>c.getAnimations().every(a=>a.playState==='finished'))", 5)
        x, y = self.ev(f"(e=>{{e.scrollIntoView({{block:'nearest'}});const r=e.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]}})(document.querySelector({json.dumps(css)}))")
        self.click(x, y); time.sleep(.25)
    def said(self): return self.ev("__said")
    def hush(self): self.ev("SD.A.hush();__said.length=0;0")
    def speaks(self, css, words, what):
        """The speaker button is there, and a tap on it says these words."""
        self.hush(); self.tap(css); s = " ".join(self.said()); ok(all(w.lower() in s.lower() for w in words), f"{what}: the speaker says it", s)
    def sign_in(self, who): self.ev(f"SD.Account.testSignIn('seed-f19-{who}').then(()=>0)")
    def play(self):
        self.ev("SD.Account.ready.then(()=>0)"); self.wait_for("SD.save.account", 30, "the account's save")
        self.ev("(()=>{const A=SD.Account,p=A.player()||A.makePlayer(SD.Kid.randomLook(),3);SD.App.enterHub(p);return 0})()"); self.town()
    def town(self): self.wait_for(TOWN, 60, "the town")
    def guest(self):
        """New player to the town, with the buttons, and without typing."""
        self.tap("#newBtn"); self.tap("#createGo"); name = self.ev("document.querySelector('.name-box').textContent"); ok(len(name) > 3, "no name typed: one is picked", name)
        for _ in range(12):
            if self.ev("document.getElementById('create').hidden"): break
            self.tap("#createGo")
        self.town(); return name
    def back(self): self.ev("history.back();0"); time.sleep(.7)
GUESTS = "JSON.parse(localStorage.getItem('snowDay.v1')||'{\"players\":[]}').players.map(p=>[p.name,p.coins])"

def start():
    print("\n== the server does not answer at the start, and comes back ==")
    T.child("kid", "Fern A.")
    for size, (w, h, touch) in {"chromebook": (1366, 600, False), "phone": (390, 844, True)}.items():
        with Page(w, h, touch=touch) as p:
            p.cut(); p.go(); p.wait_for("SD.Account.resting", 30, "the notice")
            ok(p.ev("(e=>e.getClientRects().length>0&&/can’t reach/.test(e.textContent))(document.querySelector('#restBox p'))") and p.ev("newBtn.textContent") == "Play as a guest" and p.ev("document.querySelector('.nt-pic').getClientRects().length>0"), f"{size}: the title says so, with a picture")
            ok(p.ev("[...document.querySelectorAll('#restBox,#restAgain,#newBtn')].every(e=>{const r=e.getBoundingClientRect();return r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight})"), f"{size}: all of it is on the screen")
            time.sleep(1); p.shot(f"1-cannot-reach-{size}.png"); p.hush(); p.click(w - 12, h // 2); ok(p.maybe("__said.some(s=>/can’t reach/.test(s))", 15), f"{size}: the first tap beside the buttons reads it aloud", p.said())
            p.speaks("#restBox .nt-ear", ["can’t reach", "guest", "not be saved"], size); p.hush(); p.tap("#restAgain"); ok(p.maybe("__said.some(s=>/Not yet/.test(s))", 12), f"{size}: “Try again” answers", p.said())
            if touch:
                R.mode = ""; ok(p.maybe("SD.Account.state==='out'&&document.getElementById('restBox').hidden&&document.getElementById('newBtn').textContent==='New player'", 40), "the server is back: sign-in is offered without a tap"); continue
            name = p.guest(); ok(p.ev("!guestBadge.hidden&&!guestFrame.hidden&&guestBadge.getBoundingClientRect().height>=36"), "a guest: the badge and the frame"); p.ev("SD.save.addCoins(9);0")
            time.sleep(4); p.tap("#mapBtn"); time.sleep(.8); p.shot("2-guest-badge-on-the-map.png"); p.tap("#tmClose")
            R.mode = ""; p.wait_for("!document.getElementById('confirm').hidden", 60, "the offer in the town"); ok("back" in p.ev("cfHead.textContent"), "the server is back: the child is asked, the game stays"); ok(p.ev("SD.save.player.coins") == 9, "with the coins")
            p.speaks("#confirm .nt-ear", ["Snow Day is back", "sign in", "keep playing"], "the offer"); p.tap("#cfYes"); p.wait_for("SD.Account.state==='out'&&SD.App.mode==='title'", 40, "the title with the sign-in")
            p.sign_in("kid"); p.play(); p.ev("SD.save.addCoins(4);0"); ok(p.ev("SD.save.player.coins") == 4 and p.ev(GUESTS) == [[name, 9]] and p.ev("guestBadge.hidden"), "signed in: none of the guest's coins, and the guest is as before", p.ev(GUESTS))
            ok(p.maybe("SD.Sync.state.word==='saved'", 60) and T.server("kid")["balance"] == 4, "and at the server", T.server("kid"))

def held():
    print("\n== a child whose sign-in this browser cannot prove: a guest plays, then the account comes back ==")
    T.child("held", "Moss B.")
    with Page() as p:
        p.go(); p.sign_in("held"); p.play(); p.ev("SD.save.addCoins(20);0"); p.wait_for("SD.Sync.state.word==='saved'", 60, "the first coins at the server")
        p.cut(); p.ev("SD.save.addCoins(7);SD.save.flush();document.cookie='sd_here=1; path=/; max-age=0';0"); p.go(); p.wait_for("SD.Account.resting", 30, "the notice")
        ok(p.ev("SD.save.players.length") == 0, "the child is not shown to whoever sits there"); name = p.guest(); p.ev("SD.save.addCoins(3);0"); acc = "Object.keys(localStorage).filter(k=>/^snowDay.(acct|sealed)/.test(k)).length"
        R.mode = ""; p.wait_for("SD.Account.back", 60, "the server's answer"); time.sleep(2); ok(p.ev("SD.App.mode==='hub'&&SD.save.player.coins===3&&SD.save.players.length===1&&!SD.Account.user"), "in the town nobody is signed in behind the guest's back")
        p.wait_for("!document.getElementById('confirm').hidden", 30, "the offer"); p.tap("#cfYes"); p.wait_for("SD.Account.state==='in'", 40, "the account, still signed in at the server"); p.play()
        ok(p.ev("SD.save.player.coins") == 27 and p.ev(GUESTS) == [[name, 3]], "the seven unsent coins are there, the guest's three are not", (p.ev("SD.save.player.coins"), p.ev(GUESTS)))
        ok(p.maybe("SD.Sync.state.word==='saved'&&!SD.save.player.box.length", 90) and T.server("held")["balance"] == 27, "and all of them arrive", T.server("held"))

def middle():
    print("\n== the server goes away in the middle and comes back ==")
    T.child("mid", "Reed C."); T.sql("UPDATE users SET self_grade = 5 WHERE google_sub = 'seed-f19-mid'")
    with Page() as p:
        p.go(); p.sign_in("mid"); p.play(); p.ev("SD.save.addCoins(10);0"); p.wait_for("SD.Sync.state.word==='saved'", 60, "at first"); p.hush()
        p.cut(); p.ev("SD.save.addCoins(6);0"); p.wait_for("SD.Sync.state.word==='offline'", 120, "the end of the line")
        ok(p.maybe("__said.some(s=>/internet is resting/.test(s))", 20), "it is said aloud", p.said()); p.speaks("#acctLine .nt-ear", ["Keep playing", "coins are safe"], "the small line"); ok(p.ev("SD.App.mode") == "hub", "the game goes on")
        p.ev("SD.save.addCoins(5);0"); p.hush(); R.mode = ""; ok(p.maybe("SD.Sync.state.word==='saved'&&!SD.save.player.box.length", 240), "back: the queue empties by itself", p.ev("SD.Sync.state"))
        s = T.server("mid"); ok(s["balance"] == s["sum"] == 21 and s["rows"] == s["distinct"], "every coin arrived, once", s); ok(p.maybe("__said.some(s=>/We are back/.test(s))&&document.getElementById('acctLine').hidden", 80), "and the child hears it", p.said())

def back():
    print("\n== the Back button, at each depth ==")
    with Page() as p:
        p.go(); p.wait_for("SD.Account.state==='out'", 20, "the title"); p.tap(".acct-title .btn[data-ic]"); p.back(); ok(p.ev("acctScreen.hidden&&SD.App.mode==='title'"), "the code pad: back to the title")
        p.tap("#newBtn"); p.tap("#namePick"); p.tap("#createGo"); p.back(); ok(p.ev("SD.App.mode==='create'&&document.getElementById('cpages').dataset.tab==='name'"), "the grade page: back to the name page")
        p.tap("#createGo")
        for _ in range(12):
            if p.ev("document.getElementById('create').hidden"): break
            p.tap("#createGo")
        p.town(); p.tap("#mapBtn"); p.back(); ok(p.ev("townMap.hidden&&SD.App.mode==='hub'"), "the Map closes"); p.tap("#goalsBtn"); p.back(); ok(p.ev("goalsModal.hidden"), "the goals close")
        p.tap("#emoteBtn"); p.back(); ok(p.ev("!document.getElementById('confirm').hidden&&cfHead.textContent==='Leave Snow Day?'"), "the town: “Leave Snow Day?”"); time.sleep(.5); p.shot("3-leave-snow-day.png")
        p.speaks("#confirm .nt-ear", ["Leave Snow Day", "come back"], "the question"); p.back(); ok(p.ev("document.getElementById('confirm').hidden&&SD.App.mode==='hub'&&!SD.E.paused"), "Back once more: keep playing"); 
        p.tap("#emoteBtn"); p.ev("SD.App.enterLodge();0"); p.wait_for("SD.App.mode==='lodge'&&!document.getElementById('lodgeDock').hidden&&!document.getElementById('fade').classList.contains('on')", 60, "the lodge"); time.sleep(.5); p.back(); p.town(); ok(True, "the lodge: back to the town")
        p.tap("#emoteBtn"); p.ev("SD.App.startGame('cocoa');0"); p.wait_for("SD.Games.current()==='cocoa'&&!document.getElementById('fade').classList.contains('on')", 60, "a game"); time.sleep(1); p.back()
        ok(p.ev("!document.getElementById('confirm').hidden&&cfHead.textContent==='Leave this game?'"), "a game: “Leave this game?”"); p.speaks("#confirm .nt-ear", ["Leave this game"], "that question"); p.tap("#cfYes"); p.town()
        p.ev("SD.save.addCoins(3);0"); p.tap("#emoteBtn"); p.back(); p.tap("#cfYes"); p.maybe("location.href==='about:blank'", 8); ok(p.ev("location.href") == "about:blank", "Leave: the page before the game", p.ev("location.href"))
        p.call("POST", "/url", {"url": T.SITE + "/"}); p.title(); ok(p.ev(GUESTS)[0][1] == 3, "and everything was saved")

class Files(http.server.SimpleHTTPRequestHandler):
    """A built release on localhost. mode: "" | 404 | 503 (the site is closed: that answer to everything) | "cut" (no answer at all). off: sw.js and sw-live.txt answer as after "switch.sh offline off"."""
    mode, off, bent, asked, folder = "", False, b"", [], ""
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".glb": "model/gltf-binary", ".woff2": "font/woff2"}
    def translate_path(self, path):
        q = path.split("?v="); old = os.path.join(os.path.dirname(Files.folder), q[-1])      # as the host's rules: a page of an older release gets its own scripts
        self.directory = old if len(q) == 2 and q[0].startswith(("/js/", "/css/", "/lib/")) and os.path.isdir(old) else Files.folder
        return super().translate_path(path)
    def do_GET(self):
        Files.asked.append(self.path); del self.headers["If-Modified-Since"]      # this little server would take an older release for "not changed"
        if Files.mode == "cut": self.close_connection = True; self.connection.close(); return
        if Files.mode: return self.send_error(Files.mode)
        if self.path.startswith("/api/"): return self.send_error(404)
        if self.path in ("/sw.js", "/sw-live.txt") and (Files.off or (self.path == "/sw.js" and Files.bent)):
            data = open(os.path.join(T.ROOT, "tools/release/sw-off.js"), "rb").read() if Files.off else Files.bent + open(os.path.join(Files.folder, "sw.js"), "rb").read()
            self.send_response(200); self.send_header("Content-Type", "text/javascript"); self.send_header("Content-Length", str(len(data))); self.end_headers(); self.wfile.write(data); return
        super().do_GET()
    def end_headers(self): self.send_header("Cache-Control", "no-cache" if "?v=" not in self.path else "public, max-age=31536000, immutable"); super().end_headers()
    def log_message(self, *a): pass
KEPT = "caches.keys().then(async ks=>{const o={};for(const k of ks)o[k]=(await (await caches.open(k)).keys()).map(r=>r.url.replace(location.origin,''));return o})"
WORKERS = "navigator.serviceWorker.getRegistrations().then(r=>r.length)"
BUILD = "(e=>e?e.content:'')(document.querySelector('meta[name=snowday-build]'))"
WHOLE = lambda n: f"{KEPT}.then(o=>Object.keys(o).join()==='snowday-game-{n}'&&['/index.html','/sw-live.txt'].every(x=>o['snowday-game-{n}'].includes(x)))"
NONE = f"Promise.all([caches.keys(),{WORKERS}]).then(x=>!x[0].length&&!x[1])"
def wifi():
    print("\n== a refresh without wifi; new, older and closed; the switch; the age of a copy ==")
    tmp = tempfile.mkdtemp(prefix="off-"); at = lambda n: os.path.join(tmp, n)
    def serve(port=0):
        s = http.server.ThreadingHTTPServer(("127.0.0.1", port), Files); s.daemon_threads = True; threading.Thread(target=s.serve_forever, daemon=True).start(); return s
    try:
        for name, more in (("one", []), ("two", []), ("none", ["--no-offline"])):
            r = subprocess.run([sys.executable, os.path.join(T.ROOT, "tools/make_web.py"), "--build", name, "--out", at(name), *more], capture_output=True, text=True); ok(r.returncode == 0 and os.path.isfile(at(name) + "/sw.js"), f"the release “{name}” is built, with a sw.js", r.stdout + r.stderr)
        # a release from before there was a worker: no sw.js, and a page that knows nothing of it
        shutil.copytree(at("one"), at("before")); [os.remove(at("before") + f) for f in ("/sw.js", "/sw-live.txt")]
        html = open(at("before") + "/index.html", encoding="utf-8").read().replace('<meta name="snowday-offline" content="on">\n', "").replace('snowday-build" content="one"', 'snowday-build" content="before"').replace("?v=one", "?v=before"); open(at("before") + "/index.html", "w", encoding="utf-8").write(html)
        Files.folder, Files.mode, Files.off, Files.bent = at("one"), "", False, b""; s = serve(); port = s.server_address[1]
        def put(folder, mode="", off=False): Files.folder, Files.mode, Files.off = at(folder), mode, off
        with Page(site=f"http://localhost:{port}") as p:
            p.expect(r"^\[(request|console\.\w+|page error)\] .*(localhost|ERR_|sw\.js)", "the site is closed, away or older, by this test")
            def visit(url="/", wait=1.5):
                """Which release opens; "" when it is not the game."""
                p.call("POST", "/url", {"url": "about:blank"})
                try: p.call("POST", "/url", {"url": p.site + url})
                except Exception: pass                   # the browser's own page: no internet
                time.sleep(wait); return p.ev(BUILD)
            def fresh(n):
                put(n); ok(visit() == n and p.title() is None and p.maybe(WHOLE(n), 90), f"     (release {n} is live and kept)", p.ev(KEPT + ".then(o=>Object.keys(o))"))
            p.go(); p.guest(); p.ev("SD.save.addCoins(8);0")
            ok(p.maybe(WHOLE("one"), 60), "the game is kept"); k = p.ev(KEPT)["snowday-game-one"]
            ok(all(u in ("/index.html", "/sw-live.txt") or "?v=" in u for u in k) and not any(x in u for u in k for x in ("/api", "/teach", "/legal")) and len(k) > 45, f"{len(k)} files: the page, its versioned files and the time, no reply of the server", k)
            for how in ("cut", "off"):
                if how == "off": Files.mode = ""; s.shutdown(); s.server_close()
                else: Files.mode = "cut"
                p.cdp("Network.clearBrowserCache"); p.ev("location.reload();0"); time.sleep(1); p.title()
                ok(p.ev("SD.save.players[0].coins") == 8 and p.ev("window.SDBoot.lost.length") == 0, f"a refresh {'while the line is cut' if how == 'cut' else 'with the server switched off'}, browser cache empty: the title, and the player with the coins"); p.tap(".pcard"); p.town()
            s = serve(port)

            print("  -- a new release while a tab stays open")
            put("one"); p.go(); first = p.call("GET", "/window"); put("two"); second = p.call("POST", "/window/new", {"type": "tab"})["handle"]; p.call("POST", "/window", {"handle": second})
            ok(visit() == "two", "a second tab gets release two at once"); p.title(); ok(p.maybe(WHOLE("two"), 90), "two is kept, one's copy is gone", p.ev(KEPT + ".then(o=>Object.keys(o))"))
            seen = set()
            for _ in range(70): seen |= set(p.ev("caches.keys()")); time.sleep(1)
            ok(seen == {"snowday-game-two"}, "the old tab stays open for 70 s: it never brings a copy of its own release", seen)
            p.call("POST", "/window", {"handle": first}); ok(p.ev(BUILD) == "one", "the old tab still runs one"); Files.mode = "cut"; p.ev("location.reload();0"); time.sleep(2); p.title()
            ok(p.ev(BUILD) == "two" and p.ev("[...document.scripts].filter(x=>x.src&&!/[?]v=two$/.test(x.src)).length") == 0 and p.ev("window.SDBoot.lost.length") == 0, "refreshed without the site: release two, no file of one in it")
            Files.mode, Files.folder = "", at("one"); ok(p.ev("fetch('/js/main.js?v=two').then(r=>r.text()).then(t=>t.length)") > 1000, "and it goes on with its own files when the site is back with another release")

            print("  -- going back")
            for older, what in (("none", "a release made with --no-offline"), ("before", "a release from before the worker, sw.js answered by the host's rule"), ("before", "the same, and nobody answers sw.js")):
                fresh("two"); rule = older == "before" and "rule" in what; put(older, off=rule); ok(visit() == older, f"back to {what}: the device shows it")
                ok(p.maybe("caches.keys().then(k=>!k.length)" if "nobody" in what else NONE, 40), "  the copy is gone" + ("" if "nobody" in what else ", and so is the worker"), [p.ev("caches.keys()"), p.ev(WORKERS)])
                Files.mode = "cut"; ok(visit() == "", "  without the site nothing of the release that was taken back opens")
            print("  -- the site is closed")
            for code in (404, 503):
                fresh("two"); Files.mode = code; ok(visit() == "", f"closed with {code}: that is shown, not the copy"); ok(p.maybe("caches.keys().then(k=>!k.length)", 20) or not p.ev("window.isSecureContext"), "  and the copy is deleted")
                Files.mode = "cut"; ok(visit() == "", "  so nothing opens afterwards without the site")
            print("  -- the switch, with a second tab open")
            fresh("two"); put("two", off=True); ok(visit() == "two", "offline off: the game opens as always"); ok(p.maybe("caches.keys().then(k=>!k.length)", 40), "the copy is gone"); time.sleep(8); ok(p.ev("caches.keys()") == [], "and does not come back"); Files.mode = "cut"; ok(visit() == "", "without the site nothing opens")
            fresh("two"); ok(True, "offline on: kept again, though the other tab stayed open all the time")
            for older in ("one", "none", "two"): put(older); visit(wait=7)
            ok(p.maybe(WHOLE("two"), 90), "one, none, two in a row under an open tab: two is kept", p.ev(KEPT + ".then(o=>Object.keys(o))"))
            print("  -- the age of a copy")
            age = lambda d: p.ev(f"caches.open('snowday-game-two').then(c=>c.put('/sw-live.txt',new Response(String(Date.now()-{d}*864e5)))).then(()=>0)")
            age(13); Files.mode = "cut"; ok(visit() == "two", "13 days without the site: it opens"); age(15); ok(visit() == "", "15 days: it does not"); Files.mode = ""; ok(visit() == "two" and p.maybe(WHOLE("two"), 90), "with the site again: all is well")
        print("  -- storage blocked")
        Files.bent = b"Object.defineProperty(self,'caches',{get(){throw new DOMException('denied','SecurityError')}});\n"; put("two")
        with Page(site=f"http://localhost:{port}") as p:
            p.expect(r"^\[(request|console\.\w+|page error)\] .*(localhost|ERR_)", "the site goes away by this test"); p.go(); time.sleep(9); ok(p.ev(WORKERS) == 1, "the worker may not store anything"); p.go(); p.guest(); ok(p.ev("window.SDBoot.lost.length") == 0, "the game starts and plays as always")
        Files.bent = b""
        with Page(site=f"http://localhost:{port}", inject="window.SD_TOWN_TEST={noIntro:true};if(navigator.serviceWorker)navigator.serviceWorker.register=()=>Promise.reject(new DOMException('denied','SecurityError'));") as p:
            p.expect(r"\[request\] 404 .*/api/v1/bootstrap", "plain files without our server"); p.go(); time.sleep(7); p.guest(); ok(p.ev(WORKERS) == 0, "the browser allows no worker: the same")
        s.shutdown(); s.server_close()
    finally: Files.mode = ""; shutil.rmtree(tmp, True)

def reader():
    print("\n== a child who cannot read: each screen from the address to a game ==")
    see = "e=>e.getClientRects().length>0"
    with Page(1024, 768) as p:
        p.go(); p.wait_for("SD.Account.state==='out'", 20, "the title"); p.hush(); p.click(1010, 380); ok(p.maybe("__said.some(s=>/card from your teacher/.test(s))", 15), "title: read aloud at the first tap", p.said())
        p.speaks("#acctBox .acct-ear", ["card from your teacher", "red button"], "title"); ok(p.ev("[...document.querySelectorAll('#title .btn')].filter(%s).every(b=>b.dataset.ic||b.querySelector('svg'))" % see), "title: a picture on every button")
        p.tap(".acct-title .btn[data-ic]"); p.speaks(".acct-card .acct-ear", ["class code"], "code pad"); p.tap(".acct-back"); p.tap("#newBtn"); time.sleep(.5); ok("I pick a name" in " ".join(p.said()), "name page: said by itself", p.said())
        p.speaks("#create .nt-ear", ["yellow button", "pick a name"], "name page"); p.hush(); p.tap("#namePick"); ok("Your name is" in " ".join(p.said()), "the picked name is said")
        for tab in ("grade", "me", "face", "hair", "clothes", "extras"):
            p.hush(); p.tap("#createGo"); ok(p.ev("document.getElementById('cpages').dataset.tab") == tab and p.said() != [], f"{tab} page: said by itself", p.said()); p.speaks("#create .nt-ear", ["Pick" if tab != "grade" else "What grade", "green button"], f"{tab} page")
            if tab == "grade": p.hush(); p.tap("#cpages .gs-btn"); ok(len(p.said()) == 1, "each of its buttons speaks", p.said())
            ok(p.ev("[...document.querySelectorAll('#createGo,#createBack')].every(b=>b.dataset.ic)"), f"{tab} page: pictures on both buttons")
        p.tap("#createGo"); p.town(); p.hush(); p.tap("#mapBtn"); ok("Where do you want to go" in " ".join(p.said()), "the Map: said by itself"); p.speaks("#townMap .nt-ear", ["Tap a picture"], "the Map")
        p.hush(); p.tap('.tm-spot[data-id="cocoa"]'); p.wait_for("!document.getElementById('townCard').hidden", 60, "the card at the door"); time.sleep(.6); ok("want to play" in " ".join(p.said()), "the card at the door: said by itself", p.said()); p.speaks("#townCard .nt-ear", ["Cocoa", "play"], "the card at the door"); time.sleep(.4); p.shot("4-spoken-card-with-its-speaker.png"); p.tap("#tcNo")
        p.ev("SD.App.enterLodge();0"); p.wait_for("SD.App.mode==='lodge'&&!document.getElementById('fade').classList.contains('on')", 60, "the lodge"); ok(not p.ev("document.getElementById('banner').classList.contains('show')&&/snow/.test(bannerText.textContent)"), "no “Tap the snow” in the lodge"); time.sleep(1.5); p.hush()
        p.ev("SD.Lodge.go('pets',{ask:true});0"); p.wait_for("!document.getElementById('confirm').hidden", 60, "the counter's question"); ok("want to enter" in " ".join(p.said()), "a counter: said by itself", p.said()); p.speaks("#confirm .nt-ear", ["enter", "Yes", "No"], "a counter"); p.tap("#cfYes")
        p.wait_for("!document.getElementById('create').hidden", 30, "the shop"); time.sleep(.5); p.speaks("#create .nt-ear", ["buddy", "saves", "goes back"], "the shop"); p.ev("createBack.click();homeBtn.click();0"); p.town()
        p.ev("mapBtn.click();document.querySelector('.tm-spot[data-id=\"cocoa\"]').click();0"); p.wait_for("!document.getElementById('townCard').hidden", 60, "the door again"); time.sleep(.6); p.tap("#tcPlay"); p.wait_for("SD.Games.current()==='cocoa'", 60, "the game"); ok(True, "the game begins")

def test():
    print("\n== the notice about the pilot's end ==")
    T.child("test", "Sage D."); T.sql("""INSERT INTO users (public_id, google_sub, role, role_source, approval, email, email_domain, display_name, created_at) VALUES (LEFT(MD5('f19teach'), 12), 'seed-f19-teach', 'teacher', 'question', 'approved', 'f19@school.example', 'school.example', 'Robin T.', UTC_TIMESTAMP())""")
    import requests
    s = requests.Session(); csrf = s.post(T.SITE + "/api/v1/auth/test", json={"google_id": "seed-f19-teach"}, headers={"Origin": T.SITE}).json()["me"]["csrf"]
    code = s.post(T.SITE + "/api/v1/teacher/classes", json={"name": "Fir Room", "grade": 1, "domain_lock": "any"}, headers={"Origin": T.SITE, "X-SD-CSRF": csrf}).json()["code"]
    show = "!document.getElementById('confirm').hidden&&/trying out/.test(cfHead.textContent)"
    with Page(inject="") as p:
        p.go(); p.sign_in("test"); p.ev(f"SD.Account.join({json.dumps(code)}).then(()=>0)"); p.ev("SD.Account.makePlayer(SD.Kid.randomLook(),1).townSeen={tour:{v:1,step:5,done:1}};SD.save.persist(true);0"); p.play(); p.hush()
        p.wait_for(show, 90, "the notice"); ok(p.ev("cfNo.hidden") and any("start again" in x and "badge" in x for x in p.said()), "shown and said aloud in the town, with one button", p.said()); time.sleep(.6); p.shot("5-pilot-reset-notice.png"); p.speaks("#confirm .nt-ear", ["start again", "badge", "share"], "the notice"); p.tap("#cfYes"); ok(p.ev("!SD.E.paused"), "and the game goes on")
        p.go(); p.play(); ok(not p.maybe(show, 25), "once on a device")

PARTS = {"start": start, "held": held, "middle": middle, "back": back, "wifi": wifi, "reader": reader, "test": test}
def main():
    want = [a for a in sys.argv[1:] if a != "--shots"] or list(PARTS)
    if any(w not in PARTS for w in want): sys.exit(__doc__)
    was = dict(line.split(None, 1) for line in T.flags().splitlines())
    T.clean(); T.flags("accounts_mode", "optional"); T.flags("answers_upload", "on")
    try:
        for w in want: R.mode = ""; T.clean(); PARTS[w]()
    finally:
        R.mode = ""; T.clean()
        for f in ("accounts_mode", "answers_upload"): T.flags(f, was[f].strip())
if __name__ == "__main__": driver.main(main)
