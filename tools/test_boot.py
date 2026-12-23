#!/usr/bin/env python3
"""When the game cannot run or cannot load, a child sees one calm screen (js/boot/check.js) or a small line for a grown-up
(js/boot/notes.js). Every case is forced in a real browser. Headless Chrome, 3 to 5 minutes (two cases wait for a file that hangs).

Usage:  python3 tools/test_boot.py [--root dist/snowday] [--only load,3d] [--browser firefox] [--shots]
--root dist/snowday tests the built copy, with its content policy switched to blocking (needs: npm run build).
--shots also writes the pictures for the owner to shots/review/Q-04-for-owner/. Exit code 0 = pass, 1 = fail.

"real" cases use the browser's own switch (3D off, storage blocked, script off, offline, a server that fails). "stand-in"
cases replace one browser function, because no browser on this PC has the fault: an old browser, sound that stays off.
"""
import argparse, json, os, subprocess, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import make_web, shot

SEED = {"players": [{"id": "boot", "name": "Zebulon", "grade": 1, "subject": "both", "coins": 77}],
        "settings": {"v": 3, "roamLimit": 0, "quality": "high", "music": False}}
WATCH = """window.__bad=[];window.__csp=[];
addEventListener('error',function(e){setTimeout(function(){if(e.message&&!e.defaultPrevented)__bad.push(e.message)},0)});
addEventListener('unhandledrejection',function(e){__bad.push('promise '+e.reason)});
document.addEventListener('securitypolicyviolation',function(e){__csp.push(e.violatedDirective+' '+e.blockedURI)});
try{if(!localStorage.getItem('snowDay.v1'))localStorage.setItem('snowDay.v1',%s)}catch(e){}"""
UP = "!!(window.SD&&SD.App&&SD.App.mode==='title'&&!document.getElementById('title').hidden&&!document.getElementById('bootCard'))"
CARD = "!!(document.getElementById('bootCard')&&document.getElementById('bootCard').getAttribute('data-code'))"
STATE = """(()=>{const $=(i)=>document.getElementById(i),c=$('bootCard'),r=(e)=>e?e.getBoundingClientRect():null,b=r($('bootAgain'));
 return {code:c.getAttribute('data-code'),role:c.getAttribute('role'),say:$('bootSay').textContent,adult:$('bootAdult').textContent,focus:document.activeElement&&document.activeElement.id,
 pic:r(c.querySelector('svg')).height,btn:b&&[b.width,b.height,b.left+b.width/2,b.top+b.height/2],wide:c.scrollWidth<=c.clientWidth,fits:c.scrollHeight<=c.clientHeight,
 game:!!(window.SD&&SD.App&&document.getElementById('title')&&!document.getElementById('title').hidden),cover:document.elementFromPoint(innerWidth/2,innerHeight/2).closest('#bootCard')===c,
 seen:Array.from(document.querySelectorAll('button,input,select,a')).filter(e=>getComputedStyle(e).visibility==='visible'&&e.getClientRects().length).map(e=>e.id),bad:__bad,csp:__csp}})()"""
FAILS, SHOTS = [], False
def ok(good, what, more=""):
    print(f"  {'ok  ' if good else 'FAIL'}  {what}{'' if good or more == '' else ': ' + str(more)[:700]}", flush=True)
    if not good: FAILS.append(what)
    return good


class Site(shot.Handler):
    """The game's files, with faults. rules: {part of a path: fault}; a fault "once:x" is over after the first request."""
    rules, asked, release, root, page_cache, files_cache = {}, [], True, "", False, False
    def end_headers(self):
        if not getattr(self, "said", False): self.send_header("Cache-Control", "max-age=600" if Site.files_cache or "js/boot/" in self.path else "no-store")
        self.said = False; shot.http.server.SimpleHTTPRequestHandler.end_headers(self)
    def send(self, body, kind, code=200, more=()):
        self.send_response(code); self.send_header("Content-Type", kind); self.send_header("Content-Length", str(len(body)))
        for k, v in more: self.send_header(k, v)
        self.said = any(k == "Cache-Control" for k, v in more); self.end_headers(); self.wfile.write(body)
    def do_GET(self):
        path = self.path.split("?")[0]; Site.asked.append(path)
        if path in ("/", "/index.html"):
            with open(os.path.join(self.directory, "index.html"), encoding="utf-8") as fh: s = fh.read()
            hook = (shot.HOOK + getattr(self.server, "inject", "")).replace("<script>", '<script nonce="t">')
            more = [("Cache-Control", "max-age=600" if Site.page_cache else "no-store")]
            if Site.root: more.append(("Content-Security-Policy", make_web.CSP.replace("script-src ", "script-src 'nonce-t' ")))
            return self.send(s.replace("<head>", "<head>" + hook, 1).encode(), "text/html; charset=utf-8", more=more)
        for part, fault in Site.rules.items():
            if part not in path: continue
            if fault.startswith("once:"):
                fault = fault[5:]
                if Site.asked.count(path) > 1: break
            if fault == "missing": return self.send(b"not found", "text/plain", 404, [("Cache-Control", "no-store")])
            if fault == "blockpage": return self.send(b"<!doctype html><h1>This site is blocked</h1>", "text/javascript", more=[("Cache-Control", "no-store")])
            if fault == "newer": return self.send(b"let a = #|new words|#;", "text/javascript", more=[("Cache-Control", "no-store")])
            if fault == "throws": return self.send(b"throw new Error('boom');", "text/javascript", more=[("Cache-Control", "no-store")])
            if fault == "cut":   # the connection drops half way
                self.send_response(200); self.send_header("Content-Type", "text/javascript"); self.send_header("Content-Length", "90000"); self.end_headers()
                self.wfile.write(b"/* half"); self.close_connection = True; return
            if fault == "hangs":
                t0 = time.time()
                while not Site.release and time.time() - t0 < 150: time.sleep(0.2)
        try: super().do_GET()
        except (BrokenPipeError, ConnectionResetError): pass


class Tab:
    """A browser on a Site. Nothing waits for the page to be ready: some never are."""
    def __init__(self, a, inject="", w=1366, h=600, prefs=None, args=(), rules=None, seed=SEED, page_cache=False, files_cache=False, go=True):
        Site.rules, Site.asked, Site.release, Site.root, Site.page_cache, Site.files_cache = rules or {}, [], False, a.root, page_cache, files_cache
        real = shot.requests.post
        def post(url, json=None, **k):
            if url.endswith("/session"):
                m = json["capabilities"]["alwaysMatch"]; m["pageLoadStrategy"] = "none"
                if prefs: m["goog:chromeOptions"]["prefs"] = prefs
            return real(url, json=json, **k)
        shot.requests.post, shot.Handler = post, Site
        try:
            self.b = shot.Browser({"w": w, "h": h, "root": a.root, "browser": a.browser, "path": "" if go else "__blank", "inject": WATCH % json.dumps(json.dumps(seed)) + ";" + inject,
                                   "outDir": os.path.join(shot.ROOT, "shots/review/Q-04-for-owner"), "args": ["--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1", *args]})
        finally: shot.requests.post = real
    def __enter__(self): return self
    def __exit__(self, *x): Site.release = True; self.b.close()
    def ev(self, js):
        for i in range(40):      # the page may be loading itself again just now
            try: return self.b.ev(js)
            except RuntimeError as e:
                if i == 39: raise
                time.sleep(0.25)
    def wait(self, js, secs):
        t0 = time.time()
        while time.time() - t0 < secs:
            if self.ev(js): return True
            time.sleep(0.2)
        return False
    def loads(self): return Site.asked.count("/") + Site.asked.count("/index.html")

    def playing(self, what, secs=90):
        if not ok(self.wait(UP, secs), what + ": the title is up", self.ev("document.getElementById('bootCard')&&document.getElementById('bootCard').textContent")): return False
        ok(self.ev("getComputedStyle(document.querySelector('#newBtn')).visibility") == "visible", what + ": nothing lies over it")
        ok(not self.ev("__bad"), what + ": no uncaught error", self.ev("__bad")); return True

    def card(self, code, button=True, secs=90, picture="", errors=False):
        """The calm screen: complete, readable, reachable by keyboard and touch, and nothing goes on behind it."""
        if not ok(self.wait(CARD, secs), code + ": the screen comes", self.ev("document.body&&document.body.innerText.slice(0,200)")): return
        time.sleep(0.5); s = self.ev(STATE)
        ok(s["code"] == code and s["adult"].endswith("Code: " + code), code + ": the code for a grown-up", s)
        ok(s["role"] == "alertdialog" and s["cover"] and not s["game"], code + ": it covers everything, and no half a game runs", s)
        ok(s["pic"] > 100 and len(s["say"].split()) <= 12 and not any(x in s["say"] for x in ("WebGL", "3D", "error", "browser", "script", "SD-")), code + ": a picture and one short sentence", s["say"])
        ok(s["wide"] and s["fits"], code + ": all of it fits on the screen", s)
        ok(set(s["seen"]) <= {"bootAgain", "bootHear"}, code + ": only its own buttons can be reached", s["seen"])
        ok("Zebulon" not in json.dumps(s) and "at " + "http" not in s["adult"], code + ": nothing about the child, no stack")
        ok(errors or not s["bad"], code + ": no uncaught error", s["bad"]); ok(not s["csp"], code + ": allowed by the content policy", s["csp"])
        if button:
            ok(s["btn"] and s["btn"][0] >= 120 and s["btn"][1] >= 60 and s["focus"] == "bootAgain", code + ": one big button, and the keyboard is on it", s)
        else: ok(not s["btn"] and s["focus"] == "bootSay", code + ": no button that cannot help; a screen reader is on the sentence", s)
        ok(self.ev("matchMedia('(prefers-reduced-motion: reduce)').matches||document.getAnimations().filter(a=>a.effect.target.closest&&a.effect.target.closest('#bootCard')).length===0"), code + ": nothing moves")
        ok(self.painted(picture or "tmp.png"), code + ": the screen is really painted")
        # twice the text size: it may scroll, never sideways, and the button is still reached
        big = self.ev("(()=>{const r=document.documentElement,c=document.getElementById('bootCard');r.style.fontSize='200%';const b=document.getElementById('bootAgain')||document.getElementById('bootAdult');b.scrollIntoView();const x=b.getBoundingClientRect(),o=[c.scrollWidth<=c.clientWidth,x.left>=0&&x.right<=innerWidth&&x.top>=0&&x.top<innerHeight];r.style.fontSize='';c.scrollTop=0;return o})()")
        ok(all(big), code + ": twice the text size", big)
        if s["btn"]:
            n = self.loads(); self.b.key("Enter"); ok(self.until(lambda: self.loads() > n, 10), code + ": Enter tries again")
            if self.wait(CARD, secs):
                n = self.loads(); s = self.ev(STATE); self.b.click(s["btn"][2], s["btn"][3], "touch"); ok(self.until(lambda: self.loads() > n, 10), code + ": a touch tries again")
    def painted(self, name):
        """A picture with many colours came out: the browser can show the screen, not only hold it."""
        from PIL import Image
        f = self.b.shot(name); good = len(Image.open(f).convert("RGB").getcolors(1 << 20) or range(99)) > 30
        if name == "tmp.png" or not SHOTS: os.remove(f)
        return good
    def until(self, fn, secs):
        t0 = time.time()
        while time.time() - t0 < secs:
            if fn(): return True
            time.sleep(0.1)
        return False


# ---------- the cases ----------
def normal(a):
    with Tab(a) as t:
        if not t.playing("nothing wrong"): return
        ok(t.wait("performance.getEntriesByType('resource').some(e=>/boot\\/notes\\.js/.test(e.name))", 20), "the checks after the start are loaded"); time.sleep(4)
        ok(not t.ev("!!document.getElementById('bootNote')||!!document.getElementById('tapSound')"), "no note and no sound button when all is well", t.ev("(document.getElementById('bootNote')||{}).textContent"))
        ok(t.loads() == 1 and not t.ev("__csp"), "loaded once, nothing against the content policy", t.ev("__csp"))
        out = t.ev("performance.getEntriesByType('resource').map(e=>e.name).filter(n=>/^http/.test(n)&&!n.startsWith(location.origin)&&!/cdnjs/.test(n))"); ok(not out, "nobody else is asked for anything", out)
        t.b.click(700, 300); time.sleep(3); ok(not t.ev("!!document.getElementById('tapSound')"), "no sound button after a tap when sound works")

def syntax(a):
    """An old browser can read check.js: Node's own parser, told to accept only the JavaScript of 2009."""
    r = subprocess.run(["node", "--expose-internals", "-e", "require('internal/deps/acorn/acorn/dist/acorn').parse(require('fs').readFileSync('js/boot/check.js','utf8'),{ecmaVersion:5})"], cwd=shot.ROOT, capture_output=True, text=True)
    ok(r.returncode == 0, "check.js is plain old JavaScript (ES5)", r.stderr[-300:])

def no3d(a):
    with Tab(a, args=["--disable-3d-apis"]) as t:   # what the school policy "Disable3DAPIs" does
        t.card("SD-3D", picture="1-no-3d.png"); ok(not any("/games/" in p for p in Site.asked) or t.ev("!window.SD"), "SD-3D: nothing of the game ran")
    with Tab(a, inject="(function(g){var n=0;HTMLCanvasElement.prototype.getContext=function(k){return /webgl/.test(k)&&n++?null:g.apply(this,arguments)}})(HTMLCanvasElement.prototype.getContext)") as t:
        t.card("SD-3D")   # the first look finds 3D, the game itself then gets none (stand-in)

def slow(a):
    """Software drawing on a big window, as on a PC with its graphics switched off."""
    seed = dict(SEED, settings=dict(SEED["settings"], quality="auto"))
    with Tab(a, seed=seed, w=1920, h=1080, args=["--use-angle=swiftshader-webgl", "--enable-unsafe-swiftshader"]) as t:
        if not t.playing("SD-SLOW"): return
        ok(t.wait("/SD-SLOW/.test((document.getElementById('bootNote')||{}).textContent)", 60), "SD-SLOW: the line for a grown-up"); s = t.ev("[SD.E.quality,SD.save.settings.quality,document.getElementById('bootNote').textContent]")
        ok(s[0] == "low" and s[1] == "auto", "SD-SLOW: the fastest look, for this visit only", s); ok("Graphics acceleration" in s[2], "SD-SLOW: it says that graphics acceleration is off", s[2])
        ok(t.ev("SD.Diag.read().filter(x=>x.where==='start SD-SLOW').length") == 1, "SD-SLOW: written down once")

def old(a):
    old_css = "CSS.supports=function(k){return k!=='inset'};"
    with Tab(a, inject=old_css) as t: t.card("SD-OLD", button=False, picture="2-too-old.png"); ok(not t.ev("!!window.SD"), "SD-OLD: nothing of the game ran")
    with Tab(a, rules={"js/core/util.js": "newer"}) as t: t.card("SD-OLD", button=False); ok(t.loads() == 2, "a file it cannot read: tried twice", t.loads())

def load(a):
    for f, fault in (("js/core/town.js", "missing"), ("css/style.css", "missing"), ("lib/three.min.js", "cut")):
        with Tab(a, rules={f: "once:" + fault}) as t: t.playing(f"{f} {fault} once"); ok(t.loads() == 2, "the second try came by itself", t.loads())
    for i, (f, fault) in enumerate((("js/games/sled.js", "missing"), ("css/town.css", "missing"), ("js/core/ui.js", "cut"), ("js/main.js", "blockpage"))):
        print(f"  -- {f} {fault}")
        with Tab(a, rules={f: fault}) as t: t.card("SD-LOAD", picture="" if i else "3-file-missing.png"); ok(t.loads() == 4, "two tries, then only when asked", t.loads())
    with Tab(a, rules={"js/games/sled.js": "missing"}, w=390, h=664) as t: t.card("SD-LOAD", picture="5-phone-upright.png")
    with Tab(a, rules={"js/games/sled.js": "missing"}) as t:
        ok(t.wait(CARD, 60), "the file comes back later"); Site.rules = {}; t.b.key("Enter"); t.playing("after Try again")

def hang(a):
    for f in ("js/core/town.js", "css/style.css"):
        with Tab(a, rules={f: "hangs"}) as t:
            ok(t.wait("!!document.getElementById('bootCard')", 10), f + " hangs: a picture while it loads"); s = t.ev("[document.getElementById('bootCard').textContent,document.getElementById('bootCard').getAttribute('data-code')]")
            ok("Getting the snow ready" in s[0] and s[1] == "", f + " hangs: calm words, no code yet", s)
            ok(t.painted("tmp.png"), f + " hangs: the screen is really painted")
            ok(t.until(lambda: t.loads() == 2, 45), f + " hangs: tried again after about 30 s"); ok(t.wait(CARD, 60), f + " hangs: then the screen, not an endless wait")
            s = t.ev(STATE); ok(s["code"] == "SD-LOAD" and s["focus"] == "bootAgain" and not s["bad"], f + " hangs: code and button", s)
            Site.release = True; t.playing(f + " comes after all")

def start(a):
    with Tab(a, rules={"js/core/save.js": "throws"}) as t: t.card("SD-START", errors=True); ok(t.loads() == 4, "SD-START: one try by itself", t.loads())

def offline(a):
    net = {"offline": True, "latency": 0, "downloadThroughput": -1, "uploadThroughput": -1}
    with Tab(a, page_cache=True, files_cache=True) as t:   # everything is still in the browser from last time
        if t.playing("before"):
            t.b.call("POST", "/url", {"url": t.b.origin + "/__blank"}); t.b.cdp("Network.enable"); t.b.cdp("Network.emulateNetworkConditions", net)
            t.b.call("POST", "/url", {"url": t.b.url}); t.playing("no Wi-Fi, but all files kept from last time")
    with Tab(a, page_cache=True) as t:   # the page is still in the browser from last time, most files are not, the Wi-Fi is off
        if not t.playing("before"): return
        t.b.call("POST", "/url", {"url": t.b.origin + "/__blank"}); t.b.cdp("Network.enable"); t.b.cdp("Network.emulateNetworkConditions", net)
        t.b.call("POST", "/url", {"url": t.b.url}); ok(t.wait(CARD, 60), "SD-NET: the screen comes")
        s = t.ev(STATE); ok(s["code"] == "SD-NET" and s["focus"] == "bootAgain" and not s["bad"] and s["fits"], "SD-NET: code, button, no error", s); ok(t.painted("4-no-internet.png"), "SD-NET: the screen is really painted")
        t.b.cdp("Network.emulateNetworkConditions", dict(net, offline=False)); t.playing("the Wi-Fi is back: starts by itself")

def plain(a):
    """js/boot/check.js itself does not come."""
    with Tab(a, rules={"js/boot/check.js": "missing"}) as t: t.playing("only check.js is missing")
    with Tab(a, rules={"js/": "missing", "css/": "missing"}) as t:
        see = "(e=>!!e&&getComputedStyle(e).visibility==='visible'&&e.innerText)(document.getElementById('bootPlain'))"
        ok(t.wait(see, 30), "no script at all: a message after a while"); s = t.ev(see); ok("Try again" in s and "SD-PAGE" in s, "no script at all: words and code", s); ok(t.painted("tmp.png"), "no script at all: really painted")
        n = t.loads(); r = t.ev("(r=>[r.left+r.width/2,r.top+r.height/2])(document.querySelector('#bootPlain a').getBoundingClientRect())"); t.b.click(r[0], r[1], "touch"); ok(t.until(lambda: t.loads() > n, 10), "no script at all: the button loads the page again")

def storage(a):
    note = "(document.getElementById('bootNote')||{}).textContent||''"
    with Tab(a, prefs={"profile.default_content_setting_values.cookies": 2}) as t:
        if t.playing("storage blocked"):
            t.wait(f"/SD-COOKIE/.test({note})", 20); s = t.ev(note); ok("(SD-SAVE)" in s and "(SD-COOKIE)" in s, "both codes for a grown-up", s)
            ok(t.ev("!document.getElementById('saveNote').hidden"), "the game says that progress will be lost"); t.ev("document.getElementById('newBtn').click()"); ok(t.wait("SD.App.mode==='create'", 20), "and lets the child play")
            ok(not t.ev("__bad"), "no uncaught error", t.ev("__bad"))
    fill = "try{if(!localStorage.getItem('other')){var s='x'.repeat(1<<20),k=0;while(s){try{localStorage.setItem('other'+k,s);k++}catch(e){s=s.slice(s.length>>1||s.length)}}}window.__save=localStorage.getItem('snowDay.v1')}catch(e){}"
    with Tab(a, inject=fill) as t:
        if t.playing("storage full"):
            ok(t.wait(f"/SD-SAVE/.test({note})", 20), "storage full: SD-SAVE", t.ev(note)); time.sleep(6)
            s = t.ev("[localStorage.getItem('snowDay.v1'),__save].map(x=>x&&JSON.parse(x).players[0].coins)"); ok(s == [77, 77], "storage full: the save that was there is still there", s)
            ok(not t.ev("__bad"), "storage full: no uncaught error", t.ev("__bad"))

def sound(a):
    hold = "window.__hold=true;['AudioContext','webkitAudioContext'].forEach(function(n){var C=window[n];if(!C)return;var r=C.prototype.resume,d=Object.getOwnPropertyDescriptor(BaseAudioContext.prototype,'state');C.prototype.resume=function(){return __hold?Promise.reject(new Error('not allowed')):r.apply(this,arguments)};Object.defineProperty(C.prototype,'state',{configurable:true,get:function(){return __hold?'suspended':d.get.call(this)}})});"
    with Tab(a, inject=hold) as t:
        if not t.playing("sound blocked"): return
        time.sleep(3); ok(not t.ev("!!document.getElementById('tapSound')"), "before the first tap nothing is claimed"); t.b.click(700, 300)
        ok(t.wait("!!document.getElementById('tapSound')&&!document.getElementById('tapSound').hidden", 15), "sound blocked: Tap for sound"); s = t.ev("document.getElementById('bootNote').textContent"); ok("Kindergarten" in s and "(SD-SOUND)" in s, "sound blocked: a grown-up reads why it matters", s)
        r = t.ev("(r=>[r.left+r.width/2,r.top+r.height/2,r.height,document.elementFromPoint(r.left+r.width/2,r.top+r.height/2).closest('button').id])(document.getElementById('tapSound').getBoundingClientRect())"); ok(r[2] >= 44 and r[3] == "tapSound", "the button is big enough and free", r)
        t.ev("window.__hold=false;0"); t.b.click(r[0], r[1], "touch"); ok(t.wait("document.getElementById('tapSound').hidden&&document.getElementById('bootNote').hidden", 15), "one tap brings the sound, and both go away")
        ok(not t.ev("__bad"), "no uncaught error", t.ev("__bad"))

def noscript(a):
    with Tab(a, go=False) as t:
        t.b.cdp("Emulation.setScriptExecutionDisabled", {"value": True}); t.b.call("POST", "/url", {"url": t.b.origin + "/"}); time.sleep(4)
        d = t.b.cdp("DOM.getDocument", {"depth": 0}); n = t.b.cdp("DOM.querySelector", {"nodeId": d["root"]["nodeId"], "selector": "noscript h1"})
        ok(n["nodeId"] and t.b.cdp("DOM.getBoxModel", {"nodeId": n["nodeId"]})["model"]["height"] > 10, "script off: the message is on the screen")
        ok("SD-JS" in t.b.cdp("DOM.getOuterHTML", {"nodeId": t.b.cdp("DOM.querySelector", {"nodeId": d["root"]["nodeId"], "selector": "noscript"})["nodeId"]})["outerHTML"], "script off: code SD-JS"); ok(t.painted("6-script-off.png"), "script off: really painted")

CASES = {"normal": normal, "syntax": syntax, "3d": no3d, "slow": slow, "old": old, "load": load, "hang": hang, "start": start, "offline": offline, "plain": plain, "storage": storage, "sound": sound, "noscript": noscript}
CHROME_ONLY = {"slow", "offline", "storage", "noscript"}   # they need Chrome's own switches

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--root", default=""); ap.add_argument("--only", default=""); ap.add_argument("--browser", default="chrome"); ap.add_argument("--shots", action="store_true"); a = ap.parse_args()
    global SHOTS; SHOTS = a.shots
    names = a.only.split(",") if a.only else list(CASES)
    for n in names:
        if a.browser != "chrome" and n in CHROME_ONLY: print(f"\n{n}: Chrome only, left out"); continue
        print("\n" + n, flush=True)
        try: CASES[n](a)
        except Exception as e: ok(False, n + " stopped", repr(e))
    print("\nboot: " + (f"{len(FAILS)} FAILED\n  " + "\n  ".join(FAILS) if FAILS else "all passed")); sys.exit(1 if FAILS else 0)

if __name__ == "__main__": main()
