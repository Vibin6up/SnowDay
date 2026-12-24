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
    def cut(self): self.expect(r".*/api/v1/", "the line to the server is cut by this test"); R.mode = "down"
    def go(self):
        self.call("POST", "/url", {"url": "about:blank"}); self.call("POST", "/url", {"url": self.site + "/"}); self.title()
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
    T.child("mid", "Reed C."); T.sql("UPDATE users SET self_grade = 1 WHERE google_sub = 'seed-f19-mid'")
    with Page() as p:
        p.go(); p.sign_in("mid"); p.play(); ok(p.ev("SD.Notices.young()"), "one of the youngest"); p.ev("SD.save.addCoins(10);0"); p.wait_for("SD.Sync.state.word==='saved'", 60, "at first"); p.hush()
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
    """A built release on localhost. mode: "" | "gone" (404 for everything) | a list of what was asked is kept."""
    mode, asked = "", []
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, ".js": "text/javascript", ".glb": "model/gltf-binary", ".woff2": "font/woff2"}
    folder = ""
    def translate_path(self, path): self.directory = Files.folder; return super().translate_path(path)
    def do_GET(self):
        Files.asked.append(self.path)
        if Files.mode == "gone" or self.path.startswith("/api/"): return self.send_error(404)
        super().do_GET()
    def end_headers(self): self.send_header("Cache-Control", "no-cache" if "?v=" not in self.path else "public, max-age=31536000, immutable"); super().end_headers()
    def log_message(self, *a): pass
KEPT = "caches.keys().then(async ks=>{const o={};for(const k of ks)o[k]=(await (await caches.open(k)).keys()).map(r=>r.url.replace(location.origin,''));return o})"
def wifi():
    print("\n== a refresh without wifi, a new release, and the switch ==")
    tmp = tempfile.mkdtemp(prefix="off-")
    try:
        for name, more in (("one", []), ("two", []), ("none", ["--no-offline"])):
            r = subprocess.run([sys.executable, os.path.join(T.ROOT, "tools/make_web.py"), "--build", name, "--out", os.path.join(tmp, name), *more], capture_output=True, text=True); ok(r.returncode == 0, f"the release “{name}” is built", r.stdout + r.stderr)
        def serve(port=0):
            s = http.server.ThreadingHTTPServer(("127.0.0.1", port), Files); s.daemon_threads = True; threading.Thread(target=s.serve_forever, daemon=True).start(); return s
        Files.folder = os.path.join(tmp, "one"); s = serve(); port = s.server_address[1]; done = lambda n: f"{KEPT}.then(o=>Object.keys(o).join()==='snowday-game-{n}'&&o['snowday-game-{n}'].includes('/index.html'))"
        with Page(site=f"http://localhost:{port}") as p:
            p.expect(r"\[request\] 404 .*/api/v1/bootstrap", "plain files without our server"); p.go(); p.guest(); p.ev("SD.save.addCoins(8);0")
            ok(p.maybe(done("one"), 60), "the game is kept", p.ev(KEPT + ".then(o=>Object.entries(o).map(x=>[x[0],x[1].length]))")); k = p.ev(KEPT)["snowday-game-one"]
            ok(all(u == "/index.html" or "?v=" in u for u in k) and not any(x in u for u in k for x in ("/api", "/teach", "/legal")) and len(k) > 45, f"{len(k)} files: the page and versioned files only, no reply of the server", k)
            p.expect(r"localhost", "the server's files are gone, or the server is, by this test")
            for how in ("gone", "off"):
                if how == "gone": Files.mode = "gone"
                else: Files.mode = ""; s.shutdown(); s.server_close()
                p.cdp("Network.clearBrowserCache"); p.ev("location.reload();0"); time.sleep(1); p.title()
                ok(p.ev("SD.save.players[0].coins") == 8 and p.ev("window.SDBoot.lost.length") == 0, f"a refresh with the {'files gone (404)' if how == 'gone' else 'server switched off, and the browser cache empty'}: the title, and the player with the coins"); p.tap(".pcard"); p.town(); ok(True, "and into the town")
            Files.folder = os.path.join(tmp, "two"); s = serve(port); p.go(); ok(p.ev("document.querySelector('meta[name=snowday-build]').content") == "two", "a new release: it is there at the first visit")
            ok(p.maybe(done("two"), 60), "it is kept, and the old copy is deleted", p.ev(KEPT + ".then(o=>Object.keys(o))"))
            Files.folder = os.path.join(tmp, "none"); p.go(); ok(p.maybe("Promise.all([caches.keys(),navigator.serviceWorker.getRegistrations()]).then(x=>!x[0].length&&!x[1].length)", 40), "built with --no-offline: copy and worker take themselves away"); s.shutdown(); s.server_close()
    finally: shutil.rmtree(tmp, True)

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
        p.tap("#createGo"); p.town(); ok(p.ev("SD.save.player.grade===1&&SD.Notices.young()"), "one of the youngest"); p.hush(); p.tap("#mapBtn"); ok("Where do you want to go" in " ".join(p.said()), "the Map: said by itself"); p.speaks("#townMap .nt-ear", ["Tap a picture"], "the Map")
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
        p.ev("SD.save.settings.roamLimit=0;0"); day = lambda n: time.strftime("%Y-%m-%d", time.gmtime(time.time() + n * 86400)); p.ev(f"SD.Account.boot.pilot_ends='{day(5)}';0"); ok(p.maybe(show, 60), "with a date from the server: once more in the last week", p.ev("[SD.App.mode,SD.E.paused,SD.Town.isIntro(),SD.Town.asking(),SD.A.isSpeaking(),speechSynthesis.speaking,document.getElementById('dock').hidden,[...document.querySelectorAll('.screen,.card')].filter(e=>e.getClientRects().length).map(e=>e.id||e.className),SD.Account.connected,SD.Account.klass,SD.Account.boot.pilot_ends,localStorage['snowDay.notices.v1']]")); p.tap("#cfYes"); ok(not p.maybe(show, 15), "and only once")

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
