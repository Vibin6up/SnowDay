#!/usr/bin/env python3
"""Phone and tablet layouts, by touch, with an iPhone's name (user agent), in headless Chrome.
This proves OUR layout and code paths. It is not Safari: what Safari itself does, only a real iPad or iPhone shows.
The rules for sound and speech: tests/apple.test.mjs.

Usage:  python3 tools/test_apple.py [card login bakery studio]     Exit code 0 = pass, 1 = fail. Pictures: shots/review/apple/

  card    a browser that knows no regex lookbehind (as Safari before iOS 16.4): the question card opens and can be answered
  login   the picture login: all twelve pictures can be reached and tapped, 320 to 430 px wide and on its side
  bakery  a phone on its side: a cookie is finished by touch, with "Box It!" on the screen
  studio  a phone on its side: every note square can be reached and tapped, and the jingle saved
"""
import json, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import shot
from qa import driver

UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 15_8 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.6 Mobile/15E148 Safari/604.1"
OUT = os.path.join(shot.ROOT, "shots", "review", "apple")
LOOK = {"type": "girl", "skin": 3, "hair": 1, "hairStyle": "buns", "jacket": 5, "pants": 0, "boots": 2}
SEED = {"players": [{"id": "p1", "name": "Maya", "grade": 2, "subject": "both", "coins": 0, "owned": [], "equip": {}, "look": LOOK}],
        "settings": {"v": 3, "sound": False, "music": False, "readAloud": False, "roamLimit": 0, "quality": "low", "unlockAllGames": True}}
SIDEWAYS = [(750, 340), (667, 375), (568, 320)]
fails = []
def check(ok, what):
    print(("  ok    " if ok else "  FAIL  ") + what, flush=True)
    if not driver.check(ok, what): fails.append(what)
class Stop(Exception): pass
def need(b, expr, secs, what):
    if not b.wait_for(expr, secs): print("\n".join(b.errors())); raise Stop(f"{what} did not come within {secs} s")

class Handler(shot.Handler):
    """The few answers of the account server that the picture login needs, made up."""
    login = False
    def reply(self, status, data):
        raw = json.dumps(data).encode(); self.send_response(status); self.send_header("Content-Type", "application/json"); self.send_header("Content-Length", str(len(raw))); self.end_headers(); self.wfile.write(raw)
    def do_GET(self):
        p = self.path.split("?")[0]
        if not Handler.login or not p.startswith("/api/"): return super().do_GET()
        if p.endswith("/me"): return self.reply(401, {"error": {"code": "not_signed_in"}})
        self.reply(200, {"accounts_mode": "on", "guest_play": True, "picture_login": True, "google_client_id": None})
    def do_POST(self):
        self.rfile.read(int(self.headers.get("Content-Length") or 0))
        if self.path.endswith("/auth/roster/names"): return self.reply(200, {"taps": 4, "names": [{"handle": "h1", "display_name": "Ada B."}, {"handle": "h2", "display_name": "Bo C."}]})
        self.reply(404, {"error": {"code": "not_found"}})
shot.Handler = Handler

class Phone(driver.Browser):
    def __init__(self, w, h, inject=""):
        super().__init__({"w": 900, "h": 900, "seed": SEED, "inject": "window.SD_TOWN_TEST={noIntro:true};window.SD_BAKERY_TEST={skipQuestions:true};window.SD_STUDIO_TEST={skipQuestions:true};" + inject,
                          "args": ["--user-agent=" + UA, "--touch-events=enabled"], "outDir": OUT,
                          "expect": [[r"\[request\] 401 .*/api/v1/me$", "the made-up account server: nobody is signed in"]] if Handler.login else []})
        self.size(w, h); need(self, "window.SD&&SD.App&&SD.App.mode==='title'&&document.querySelector('#playerGrid button')", 60, "the title")
    def size(self, w, h):
        self.at = f"{w}x{h}"; self.cdp("Emulation.setDeviceMetricsOverride", {"width": w, "height": h, "deviceScaleFactor": 1, "mobile": True}); time.sleep(.8)
    def spot(self, el, scroll=True):
        """Where a finger would tap it: scrolled into sight first (only boxes a finger can scroll), and nothing lies on top. None = cannot be reached."""
        return self.ev("""(async()=>{const e=%s;if(!e)return null;
          if(%s)for(let p=e.parentElement;p;p=p.parentElement){const s=getComputedStyle(p),r=e.getBoundingClientRect(),q=p.getBoundingClientRect();
            if(/auto|scroll/.test(s.overflowY)&&p.scrollHeight>p.clientHeight&&!/^(none|pan-x)$/.test(s.touchAction))p.scrollTop+=r.y+r.height/2-(Math.max(q.y,0)+Math.min(q.bottom,innerHeight))/2;
            if(/auto|scroll/.test(s.overflowX)&&p.scrollWidth>p.clientWidth&&!/^(none|pan-y)$/.test(s.touchAction))p.scrollLeft+=r.x+r.width/2-(q.x+q.width/2)}
          await new Promise(f=>setTimeout(f,60));
          const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2,t=x>0&&y>0&&x<innerWidth&&y<innerHeight?document.elementFromPoint(x,y):null;
          return t&&(t===e||e.contains(t))&&r.x>=-1&&r.right<=innerWidth+1?[x,y,Math.round(r.width),Math.round(r.height)]:null})()""" % (el, "1" if scroll else "0"))
    def tap(self, el, what):
        at = self.spot(el)
        if not at: check(False, f"{self.at}: {what} cannot be reached"); return None
        self.click(at[0], at[1], "touch"); time.sleep(.25); return at
    def town(self):
        self.ev("document.querySelector('#playerGrid button').click();0"); need(self, "SD.App.mode==='hub'", 60, "the town")
    def clean(self):
        for line in self.errors():
            if "401" not in line: check(False, line[:300])

def card():
    print("\nquestions without regex lookbehind (stand-in for iOS 16.3 and older)", flush=True)
    old = "(function(){const R=window.RegExp;const bad=s=>/\\(\\?<[=!]/.test(String(s&&s.source||s));window.RegExp=new Proxy(R,{construct(t,a){if(bad(a[0]))throw new SyntaxError('Invalid regular expression: invalid group specifier name');return new t(...a)},apply(t,_,a){if(bad(a[0]))throw new SyntaxError('Invalid regular expression: invalid group specifier name');return t(...a)}})})();"
    with Phone(844, 390, old) as b:
        check(b.ev("(()=>{try{new RegExp('(?<=a)b');return false}catch(e){return true}})()"), "the stand-in refuses a lookbehind")
        b.town()
        for subject in ("math", "ela"):
            b.ev(f"window.__done=null;window.__q=SD.Q.next({{subject:'{subject}'}});SD.Q.round({{count:1,question:__q,title:''}}).then(r=>{{window.__done=r||1}});0")
            need(b, "document.querySelectorAll('#qCard.open #qAnswers .ans').length>1", 15, f"a {subject} question"); time.sleep(1.5)
            b.tap("__q.answers.find(a=>a.correct).el", f"the right {subject} answer")
            check(b.wait_for("window.__done", 15), f"a {subject} question opens and is answered by touch")
        b.clean()

def login():
    print("\npicture login (phone sizes, not Safari)", flush=True); Handler.login = True
    word = lambda t: f"[...document.querySelectorAll('button')].filter(e=>e.getClientRects().length&&(e.getAttribute('aria-label')||e.textContent).trim()==={json.dumps(t)})[0]"
    try:
        with Phone(390, 664) as b:
            b.call("POST", "/url", {"url": b.origin.replace("127.0.0.1", "localhost") + "/"})      # the game asks for accounts on any host but 127.0.0.1
            need(b, word("I have a class code"), 20, "the class code button"); b.tap(word("I have a class code"), "the class code button"); need(b, "SD.AccountUI.screen==='code'", 10, "the code pad")
            for c in "CDFHJK": b.tap(word(c), "the key " + c)
            b.tap(word("Go"), "Go"); need(b, "SD.AccountUI.screen==='names'", 15, "the names"); b.tap(word("Ada B."), "a name"); need(b, "SD.AccountUI.screen==='pictures'", 10, "the pictures")
            ids = b.ev("SD.AccountUI.PICTURES.map(p=>p.id)"); shown = "[...document.querySelectorAll('.acct-pic img')].map(i=>i.getAttribute('src').split('/').pop().split('.')[0])"
            for w, h in ((320, 568), (375, 553), (390, 664), (430, 740), (667, 375), (810, 1005)):
                b.size(w, h); got = [b.spot(f"document.querySelectorAll('.acct-pic')[{i}]") for i in range(12)]
                lost = [ids[i] for i, g in enumerate(got) if not g]; small = min([min(g[2:]) for g in got if g] or [0])
                check(not lost and small >= 44, f"{b.at}: all twelve pictures can be reached, the smallest side is {small} px" + (f"; out of reach: {lost}" if lost else ""))
                check(b.ev(shown) == ids, f"{b.at}: the same drawings in the same order"); check(b.spot(word("Go")) and b.spot(word("Undo")), f"{b.at}: Go and Undo can be reached")
                check(b.ev("[...document.querySelectorAll('.acct-slots i')].every(i=>{const r=i.getBoundingClientRect();return r.x>=0&&r.right<=innerWidth})"), f"{b.at}: the four places are on the screen")
                b.shot(f"login-{b.at}.png")
            b.size(320, 568)
            for i in (ids.index("fox"), ids.index("tree")): b.tap(f"document.querySelectorAll('.acct-pic')[{i}]", ids[i])
            check(b.ev("document.querySelectorAll('.acct-slots .on').length") == 2, "a tap on fox and tree counts"); b.clean()
    finally: Handler.login = False

def bakery():
    print("\nCookie Bakery on its side (phone sizes, not Safari)", flush=True)
    with Phone(750, 340) as b:
        b.town(); b.ev("SD.App.startGame('bakery');0"); need(b, "document.querySelector('.bk-bar.open')", 60, "the buttons"); time.sleep(4)
        for w, h in SIDEWAYS:
            b.size(w, h); box = b.spot("document.querySelector('[data-act=box]')", False); check(bool(box) and min(box[2:]) >= 44, f"{b.at}: “Box It!” is on the screen without scrolling {box}")
            all_ = b.ev("[...document.querySelectorAll('.bk-bar button:not(:disabled)')].length"); lost = [i for i in range(all_) if not b.spot(f"document.querySelectorAll('.bk-bar button:not(:disabled)')[{i}]")]
            check(not lost, f"{b.at}: all {all_} buttons can be reached"); b.shot(f"bakery-{b.at}.png")
        b.tap("document.querySelectorAll('.bk-frost')[4]", "a frosting"); check(b.ev("document.querySelectorAll('.bk-frost')[4].getAttribute('aria-pressed')") == "true", "a frosting is picked by touch")
        b.tap("document.querySelectorAll('.bk-top')[0]", "a topping"); b.tap("document.querySelector('[data-act=box]')", "Box It!")
        check(b.wait_for("/Order 2/.test((document.querySelector('.bk-order-pill')||{}).textContent||'')", 40), "the first cookie is boxed by touch, and the second order comes"); b.clean()

def studio():
    print("\nBeat Studio on its side (phone sizes, not Safari)", flush=True)
    with Phone(750, 340) as b:
        b.town(); b.ev("SD.App.startGame('studio');0"); need(b, "document.querySelectorAll('.bs-cell').length", 60, "the note squares"); time.sleep(3)
        cells = "[...document.querySelectorAll('.bs-cell')].filter(e=>e.getClientRects().length)"   # with 8 steps the other 8 are not shown
        for w, h in SIDEWAYS:
            b.size(w, h); n = b.ev(cells + ".length"); got = [b.spot(f"{cells}[{i}]") for i in range(n)]
            small = min([min(g[2:]) for g in got if g] or [0]); check(all(got) and small >= 38, f"{b.at}: all {n} note squares can be reached, the smallest side is {small} px")
            rows = b.ev("(()=>{const w=document.querySelector('.bs-grid-wrap').getBoundingClientRect();return w.height})()"); check(rows >= 100, f"{b.at}: {round(rows)} px of the notes are in sight at once")
            check(all(b.spot(f"document.querySelectorAll('.bs-dock .bs-pill,.bs-dock .btn')[{i}]") for i in range(b.ev("document.querySelectorAll('.bs-dock .bs-pill,.bs-dock .btn').length"))), f"{b.at}: every voice and button can be reached"); b.shot(f"studio-{b.at}.png")
        last = cells + ".pop()"; was = b.ev(last + ".getAttribute('aria-pressed')"); b.tap(last, "the last square")
        check(b.ev(last + ".getAttribute('aria-pressed')") != was, "a tap on the last square counts")
        b.tap("document.querySelector('.bs-save')", "Save"); check(b.wait_for("!document.getElementById('results').hidden", 40), "the jingle is saved by touch, and the results come"); b.clean()

PARTS = {"card": card, "login": login, "bakery": bakery, "studio": studio}
def main():
    want = sys.argv[1:] or list(PARTS)
    if any(w not in PARTS for w in want): sys.exit(__doc__)
    for w in want:
        try: PARTS[w]()
        except Stop as e: check(False, str(e))      # the other parts still run
    print("\n" + (f"FAIL: {len(fails)}" if fails else "ok: phone layouts by touch")); sys.exit(1 if fails else 0)

if __name__ == "__main__": driver.main(main)
