"""Helpers of the pilot readiness audit (run 1). Drives the game and the teacher pages of a server/dev.py copy with tools/qa/driver.py.
Needs: SNOWDAY_DEV_NAME (the copy), CLONE (the checkout), TMPDIR short, CHROME optional."""
import json, os, sys, time, re
CLONE = os.environ.get("CLONE", "/run/media/superinodez/SSD1/snow-day/agent-tmp/pilotaud/clone")
sys.path.insert(0, os.path.join(CLONE, "tools"))
import requests
from qa import driver
NAME = os.environ["SNOWDAY_DEV_NAME"]
HOME = os.path.join(os.path.expanduser("~/.local/share/snowday-dev"), NAME)
SITE = "http://localhost:%d" % json.load(open(os.path.join(HOME, "state.json")))["web_port"]
SHOTS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "shots")
SIZES = {"laptop": (1366, 768, False), "tablet": (1024, 768, True), "phone": (390, 844, True), "phoneland": (844, 390, True)}
# every console line and everything spoken
EARS = """window.__con=[];['warn','error'].forEach(function(k){var o=console[k];console[k]=function(){__con.push(k+': '+[].map.call(arguments,String).join(' ').slice(0,300));return o.apply(console,arguments)}});
window.addEventListener('error',function(e){__con.push('uncaught: '+e.message+' '+(e.filename||'')+':'+e.lineno)});
window.__said=[];document.addEventListener('DOMContentLoaded',function(){if(!window.SD||!SD.A||!SD.A.say)return;var s=SD.A.say;SD.A.say=function(p,f){try{__said.push([].concat(p).map(function(x){return x&&x.pause?'':String(x)}).join(' '))}catch(e){}return s.apply(this,arguments)}});"""
VIS = """(function(sel){var out=[];[].forEach.call(document.querySelectorAll(sel),function(e){var r=e.getBoundingClientRect(),s=getComputedStyle(e);if(r.width<2||r.height<2||s.visibility==='hidden'||s.display==='none'||+s.opacity<0.05)return;
 if(r.bottom<0||r.top>innerHeight||r.right<0||r.left>innerWidth)return;var t=(e.getAttribute('aria-label')||e.innerText||e.value||e.title||'').replace(/\\s+/g,' ').trim().slice(0,70);
 out.push([e.tagName.toLowerCase()+(e.id?'#'+e.id:''),t,Math.round(r.left),Math.round(r.top),Math.round(r.width),Math.round(r.height),e.disabled?'off':''])});return out})"""
class Page(driver.Browser):
    def __init__(self, size="laptop", path="/", seed=None, inject="", **more):
        w, h, touch = SIZES[size] if isinstance(size, str) else size
        self.touch = touch
        super().__init__({"w": w, "h": h, "url": SITE + "/legal/none", "outDir": SHOTS, "args": ["--lang=en-US"] + (["--touch-events=enabled"] if touch else []), **more})
        self.expect(r"\[request\] 404 .*/legal/none$", "an empty page to begin on")
        self.expect(r"\[request\] 401 .*/api/v1/me", "nobody is signed in yet")
        if touch:
            self.cdp("Emulation.setTouchEmulationEnabled", {"enabled": True, "maxTouchPoints": 5})
            self.cdp("Emulation.setDeviceMetricsOverride", {"width": w, "height": h, "deviceScaleFactor": 2, "mobile": True})
        pre = EARS + inject
        if seed is not None: pre += "try{localStorage.setItem('snowday_save_v1',%s)}catch(e){}" % json.dumps(json.dumps(seed))
        self.cdp("Page.addScriptToEvaluateOnNewDocument", {"source": pre})
        if path is not None: self.go(path)
    def go(self, path="/"):
        self.call("POST", "/url", {"url": SITE + path}); time.sleep(1.5)
    def tap(self, x, y): self.click(x, y, "touch" if self.touch else "mouse")
    def vis(self, sel="button,a,input,select,[role=button]"): return self.ev(VIS + "(%s)" % json.dumps(sel))
    def text(self, sel="body"): return self.ev("(function(){var e=document.querySelector(%s);return e?e.innerText:''})()" % json.dumps(sel))
    def press(self, label, exact=False, sel="button,a,label,[role=button],summary,[role=tab],[role=menuitem]"):
        """Tap the first control (scrolled into view) whose words are, or begin with, label. Returns its words, or None."""
        r = self.ev("""(function(sel,t,exact){var x=function(e){return (e.getAttribute('aria-label')||e.innerText||e.value||e.title||'').replace(/\\s+/g,' ').trim()},
          v=function(e){var r=e.getBoundingClientRect(),s=getComputedStyle(e);return r.width>1&&r.height>1&&s.visibility!=='hidden'&&!e.disabled},all=[].filter.call(document.querySelectorAll(sel),v),
          top=all.filter(function(e){return e.closest('[role=dialog],dialog,.modal,.tour-card')}),pick=function(l){return l.filter(function(e){return x(e)===t})[0]||(exact?null:l.filter(function(e){return x(e).toLowerCase().indexOf(t.toLowerCase())===0})[0])},
          e=pick(top)||pick(all);if(!e)return null;e.scrollIntoView({block:'center'});var r=e.getBoundingClientRect();return [x(e).slice(0,70),r.left+r.width/2,r.top+r.height/2]})(%s,%s,%s)""" % (json.dumps(sel), json.dumps(label), "true" if exact else "false"))
        if not r:
            print("   !! no control “%s”. On screen: %s" % (label, [v[1][:18] for v in self.vis(sel)][:10]), flush=True); return None
        time.sleep(.15); self.tap(r[1], r[2]); time.sleep(.6); return r[0]
    def dump(self, what="", sel="body", n=1500):
        t = re.sub(r"\n\s*\n+", "\n", self.text(sel) or "").strip()
        print("---- %s\n%s" % (what, t[:n]), flush=True)
    def said(self): return self.ev("window.__said||[]")
    def con(self): return self.ev("window.__con||[]")
    def pic(self, name, q=60): return self.shot(name if name.endswith((".png", ".jpg")) else name + ".jpg", q)
class Person:
    """Somebody of the fake school, signed in through the API beside the browser."""
    def __init__(self, who, keep=False):
        self.s, self.csrf = requests.Session(), ""
        me = self("POST", "/auth/test", {"google_id": who, "keep": keep}); self.me = me; self.csrf = me["me"]["csrf"]
    def __call__(self, method, path, body=None, raw=False):
        r = self.s.request(method, SITE + "/api/v1" + path, json=None if method == "GET" else body or {}, headers={"Origin": SITE, "X-SD-CSRF": self.csrf}, timeout=30)
        if raw: return r
        data = r.json() if r.text else None
        if r.status_code >= 400: raise RuntimeError(f"{method} {path}: {r.status_code} {data}")
        return data
def cookies_into(b, person):
    """Give the browser the session of a Person (the browser must be on the site)."""
    for c in person.s.cookies: b.call("POST", "/cookie", {"cookie": {"name": c.name, "value": c.value, "path": "/"}})

# ---------- a pretend Google (as tools/test_account.py does it): the copy's config gets a key made here ----------
import atexit, base64, subprocess, tempfile, shutil
CONFIG = os.path.join(HOME, "config.php")
GIS = """window.google={accounts:{id:{initialize:function(o){window.__gis=o},disableAutoSelect:function(){},prompt:function(){},cancel:function(){},renderButton:function(el,o){
  var b=document.createElement('button');b.id='fakeGoogle';b.type='button';b.textContent='G Sign in with Google';b.style.cssText='width:'+(o.width||240)+'px;height:40px;border:1px solid #747775;border-radius:20px;background:#fff;font:500 14px Arial';
  b.onclick=function(){o.click_listener&&o.click_listener()};el.appendChild(b)}}}};"""
class Google:
    CLIENT = "test-client.apps.googleusercontent.com"
    KEYDIR = os.path.join(os.environ.get("MYTMP", "/run/media/superinodez/SSD1/snow-day/agent-tmp/pilotaud"), "gkey")
    def __init__(self):
        os.makedirs(self.KEYDIR, exist_ok=True); self.key = os.path.join(self.KEYDIR, "k.pem")
        if not os.path.exists(self.key): subprocess.run(["openssl", "genrsa", "-out", self.key, "2048"], check=True, capture_output=True)
        n = subprocess.run(["openssl", "rsa", "-in", self.key, "-noout", "-modulus"], check=True, capture_output=True, text=True).stdout.split("=")[1].strip()
        self.n = self.b64(bytes.fromhex(n))
    @staticmethod
    def b64(raw): return base64.urlsafe_b64encode(raw).rstrip(b"=").decode()
    def on(self):
        text = open(CONFIG, encoding="utf-8").read()
        if self.CLIENT in text: return
        keys = f"['keys' => [['kid' => 'k1', 'kty' => 'RSA', 'alg' => 'RS256', 'use' => 'sig', 'n' => '{self.n}', 'e' => 'AQAB']]]"
        text = re.sub(r"'google_client_id' => '[^']*'", f"'google_client_id' => '{self.CLIENT}', 'google_keys' => {keys}", text)
        fd = os.open(CONFIG, os.O_WRONLY | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as fh: fh.write(text)
        time.sleep(2.3)
    def token(self, nonce, sub, email, given, family, hd=None):
        now = int(time.time())
        claims = {"iss": "https://accounts.google.com", "aud": self.CLIENT, "sub": sub, "email": email, "email_verified": True, "given_name": given,
                  "family_name": family, "nonce": nonce, "iat": now, "exp": now + 3600, **({"hd": hd} if hd else {})}
        text = self.b64(b'{"alg":"RS256","kid":"k1","typ":"JWT"}') + "." + self.b64(json.dumps(claims).encode())
        return text + "." + self.b64(subprocess.run(["openssl", "dgst", "-sha256", "-sign", self.key], input=text.encode(), check=True, capture_output=True).stdout)
GOOGLE = Google()
def google(b, sub, email, given, family, hd=None):
    """Press pretend Google's button if it is there, and let Google answer the page."""
    for i in range(40):
        if b.ev("!!(document.getElementById('fakeGoogle')&&window.__gis)"): break
        time.sleep(.25)
    else: print("   !! no Google button on the page"); return False
    nonce = b.ev("__gis.nonce"); b.ev("__gis.callback({credential:%s});0" % json.dumps(GOOGLE.token(nonce, sub, email, given, family, hd))); time.sleep(1.5); return True
def sql(text):
    return subprocess.run([sys.executable, os.path.join(CLONE, "server/dev.py"), "sql"], input=text, capture_output=True, text=True, check=True).stdout
def flag(name, v):
    subprocess.run(["php", os.path.join(CLONE, "server/bin/flags.php"), name, v], env=dict(os.environ, SNOWDAY_CONFIG=CONFIG), check=True, capture_output=True)

import shlex
def run(b, steps):
    """A small step language, one step a line:  go PATH | press WORDS | pressx WORDS (exact) | type CSS :: TEXT | dump [CSS] | vis [CSS] | pic NAME | wait SECS |
    ev JS | until JS | google SUB EMAIL GIVEN FAMILY [HD] | said | con | key NAME | tap X Y | size W H | reload | # note"""
    for line in steps.strip().split("\n"):
        line = line.strip()
        if not line: continue
        cmd, _, arg = line.partition(" "); arg = arg.strip()
        try:
            if cmd == "#": print("#### " + arg, flush=True)
            elif cmd == "go": b.go(arg)
            elif cmd == "press": b.press(arg)
            elif cmd == "pressx": b.press(arg, exact=True)
            elif cmd == "type":
                css, _, text = arg.partition(" :: ")
                b.ev("(function(){var e=document.querySelector(%s);if(!e)return 'none';e.focus();var d=Object.getOwnPropertyDescriptor(e.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:e.tagName==='SELECT'?HTMLSelectElement.prototype:HTMLInputElement.prototype,'value');d.set.call(e,%s);e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));return 0})()" % (json.dumps(css), json.dumps(text.replace("\\n", "\n"))))
            elif cmd == "dump": b.dump(arg or "page", arg or "body")
            elif cmd == "vis": print(b.vis(arg) if arg else b.vis(), flush=True)
            elif cmd == "labels": print([v[1] for v in (b.vis(arg) if arg else b.vis())], flush=True)
            elif cmd == "pic": b.pic(arg)
            elif cmd == "wait": time.sleep(float(arg))
            elif cmd == "ev": print("   ev:", json.dumps(b.ev(arg))[:1500], flush=True)
            elif cmd == "until":
                if not b.maybe(arg, 30): print("   !! waited in vain for " + arg, flush=True)
            elif cmd == "google": google(b, *shlex.split(arg))
            elif cmd == "said": print("   said:", b.said()[-12:], flush=True)
            elif cmd == "con": print("   console:", b.con()[-12:], flush=True)
            elif cmd == "key": b.key(arg)
            elif cmd == "tap": x, y = arg.split(); b.tap(float(x), float(y)); time.sleep(.5)
            elif cmd == "size": w, h = arg.split(); b.fit(int(w), int(h)); time.sleep(.5)
            elif cmd == "reload": b.call("POST", "/refresh", {}); time.sleep(2)
            else: print("   !! unknown step " + line)
        except Exception as e: print("   !! %s -> %s" % (line, str(e)[:300]), flush=True)

def inpage(b, method, path, body=None):
    """A call to the API with the session the page has (an adult or a child signed in there)."""
    return b.ev("""(async function(m,p,body){var me=await (await fetch('/api/v1/me',{credentials:'same-origin'})).json();var h={'X-SD-CSRF':me.csrf||''};if(body)h['Content-Type']='application/json';
      var r=await fetch('/api/v1'+p,{method:m,headers:h,credentials:'same-origin',body:body?JSON.stringify(body):undefined});var t=await r.text();try{t=JSON.parse(t)}catch(e){};return {status:r.status,body:t}})(%s,%s,%s)""" % (json.dumps(method), json.dumps(path), json.dumps(body)))

HERE = os.path.dirname(os.path.abspath(__file__))
WORD = {"cocoa": "cup of cocoa", "gift": "shovel"}
def card_signin(b, who, say=False):
    """Title -> class code -> name -> pictures -> Go. Ends on the "Hi" card."""
    K = json.load(open(os.path.join(HERE, "class.json"))); cards = {c["display_name"]: c for c in json.load(open(os.path.join(HERE, "cards.json")))["cards"]}
    b.wait_for("window.SD&&SD.App&&SD.App.mode==='title'", 60, "title"); time.sleep(1.5)
    b.press("I have a class code"); time.sleep(1.5)
    for ch in K["code"].replace("-", ""): b.press(ch, exact=True, sel="#acctScreen button")
    time.sleep(.5); b.press("Go", sel="#acctScreen button"); time.sleep(2)
    b.press(who, sel="#acctScreen button"); time.sleep(1.5)
    for p in cards[who]["pictures"]: b.press(WORD.get(p, p), sel="#acctScreen button"); time.sleep(.3)
    b.press("Go", sel="#acctScreen button"); time.sleep(2.5)
    if say: b.dump("after the pictures", ".acct-card")
def dress(b):
    """Play -> through the look pages -> the town."""
    b.press("Play"); time.sleep(2)
    for i in range(8):
        if b.ev("SD.App.mode") != "create": break
        b.ev("document.getElementById('createGo').click();0"); time.sleep(.8)
    ok = b.maybe("SD.App.mode==='hub'&&!document.getElementById('fade').classList.contains('on')", 60); time.sleep(1); return ok
def state(b):
    return b.ev("""({mode:SD.App.mode,game:SD.Games&&SD.Games.current&&SD.Games.current.id||null,tour:window.SD_TOUR||null,coins:SD.save.player&&SD.save.player.coins,
      q:!!(document.getElementById('question')&&!document.getElementById('question').hidden)})""")

HOOK = {"sled": "SD_SLED_TEST", "delivery": "SD_DELIVERY_TEST", "skating": "SD_SKATE_TEST", "snowball": "SD_SNOW_TEST", "cocoa": "SD_COCOA_TEST", "bakery": "SD_BAKERY_TEST", "studio": "SD_STUDIO_TEST", "fishing": "SD_FISH_TEST", "snowman": "SD_SNOWMAN_TEST"}
QCARD = """(function(){var c=document.getElementById('qCard');if(!c||!c.classList.contains('open'))return null;var vis=function(e){return e&&!e.hidden&&e.getClientRects().length>0};
 var txt=function(id){var e=document.getElementById(id);return vis(e)?e.innerText.replace(/\\s+/g,' ').trim():''};
 var ans=[].map.call(document.querySelectorAll('#qAnswers .ans'),function(a){var r=a.getBoundingClientRect();return {t:a.innerText.replace(/\\s+/g,' ').trim(),label:a.getAttribute('aria-label')||'',pic:!!a.querySelector('svg,img,canvas'),off:a.disabled,cls:a.className,x:r.left+r.width/2,y:r.top+r.height/2,w:Math.round(r.width),h:Math.round(r.height)}});
 var nx=document.getElementById('qNext'),r=c.getBoundingClientRect(),cur=window.__curQ||null;
 return {title:txt('qTitle'),text:txt('qText')||txt('qPrompt'),all:c.innerText.replace(/\\s+/g,' ').trim().slice(0,400),ans:ans,next:vis(nx)&&!nx.disabled,box:[Math.round(r.left),Math.round(r.top),Math.round(r.right),Math.round(r.bottom)],
  inputs:[].map.call(c.querySelectorAll('input,button:not(.ans)'),function(e){return vis(e)?(e.getAttribute('aria-label')||e.innerText||e.id||e.type).trim().slice(0,30):null}).filter(Boolean),
  skill:cur&&cur.skill,grade:cur&&cur.grade,kind:cur&&cur.type,correct:cur&&cur.answers&&cur.answers.findIndex(function(a){return a.correct})}})()"""
SPY = """document.addEventListener('DOMContentLoaded',function(){var t=setInterval(function(){if(!window.SD||!SD.Q||!SD.Q.record||!SD.Whiteboard)return;clearInterval(t);
  var w=SD.Whiteboard.setQuestion;SD.Whiteboard.setQuestion=function(q){window.__curQ=q;return w.apply(this,arguments)};var r=SD.Q.record;SD.Q.record=function(q,ok){window.__curQ=q;(window.__rec=window.__rec||[]).push([q&&q.skill,q&&q.grade,ok]);return r.apply(this,arguments)}},200)});"""
def play(b, game, secs=240, wrong=(), tag="", pics=2, hook=True, gamepics=()):
    """Start a game from the town, let its own test hook play it, and answer the question cards by hand: wrong for the card numbers in `wrong`. Prints every card."""
    if hook: b.ev("window.%s={auto:true,time:1,tier:'bunny',steer:'right'};0" % HOOK[game])
    b.ev("SD.App.startGame(%s);0" % json.dumps(game)); t0 = time.time(); n = 0; seenq = None; shots = 0; log = []; done_marks = set(); covered = False; quiet = 0; seen_lesson = None
    while time.time() - t0 < secs:
        st = state(b); q = b.ev(QCARD)
        res = b.ev("(function(){var r=document.getElementById('results');return r&&!r.hidden?r.innerText.replace(/\\s+/g,' ').slice(0,300):null})()")
        if res:
            print("   RESULTS:", res, "| coins", st["coins"], "| said:", [x[:160] for x in b.said()[-2:]], flush=True); b.pic("%sresults-%s" % (tag, game), 50); b.ev("document.getElementById('resGo').click();0"); time.sleep(2); break
        if q and (q["all"], [a["cls"] for a in q["ans"]]) != seenq:
            seenq = (q["all"], [a["cls"] for a in q["ans"]]); said0 = b.said()[-2:]
            new = not any(("right" in a["cls"] or "wrong" in a["cls"]) for a in q["ans"]) and not q["next"]
            if new:
                n += 1; print("   Q%d [%s g%s %s] %s" % (n, q.get("skill"), q.get("grade"), q.get("kind"), q["all"][:230]), "\n      answers:", [(a["t"] or a["label"], "pic" if a["pic"] else "", "%dx%d" % (a["w"], a["h"])) for a in q["ans"]], "extra:", q["inputs"], "\n      said:", said0, flush=True)
                if shots < pics: shots += 1; b.pic("%sq-%s-%d" % (tag, game, n), 50)
                log.append(q)
        cover = b.ev("(function(){var t=document.querySelector('#qCard.open .q-tap');if(!t||!t.getClientRects().length)return null;var r=t.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()") if q else None
        if cover:
            if not covered: covered = True; print("      (a big speaker covers the answers: 'Tap to hear the question')", flush=True); b.pic("%scover-%s" % (tag, game), 50)
            b.tap(cover[0], cover[1]); time.sleep(1.5); continue
        if q:
            if q["next"]: b.ev("document.getElementById('qNext').click();0")
            else:
                live = [a for a in q["ans"] if not a["off"]]
                if live:
                    c = q.get("correct"); want = None
                    if c is not None and c >= 0 and c < len(q["ans"]): want = q["ans"][c]
                    pick = ([a for a in live if a is not want] or live)[0] if n in wrong else (want if want in live else live[0])
                    time.sleep(1.2); b.tap(pick["x"], pick["y"]); time.sleep(1.0)
                    after = b.ev(QCARD)
                    quiet += 1
                    if after and quiet <= 40: print("      -> tapped %r: feed=%r classes=%s next=%s | said: %s" % (pick["t"] or pick["label"], b.ev("document.getElementById('qFeed').innerText")[:160], [a["cls"].replace("ans", "").strip() for a in after["ans"]], after["next"], [x[:140] for x in b.said()[-1:]]), flush=True)
        if st["mode"] == "hub" and time.time() - t0 > 8 and not q: break
        lesson = b.ev("(function(){var m=document.getElementById('remediationModal');return m&&!m.hidden?m.innerText.replace(/\\s+/g,' ').slice(0,500):null})()")
        if lesson and lesson[:80] != seen_lesson:
            seen_lesson = lesson[:80]; print("   REFRESHER:", lesson, "| buttons:", [v[1] for v in b.vis('#remediationModal button')], "| said:", [x[:200] for x in b.said()[-1:]], flush=True); b.pic("%srefresher-%s-%d" % (tag, game, int(time.time() - t0)), 50)
        el = time.time() - t0
        for mark in gamepics:
            if el > mark and mark not in done_marks:
                done_marks.add(mark); b.pic("%sgame-%s-%ds" % (tag, game, mark), 50)
                print("   at %ds: text on screen: %s | said: %s" % (mark, re.sub(r"\s+", " ", b.text("body"))[:260], b.said()[-3:]), flush=True)
        time.sleep(.8)
    print("   after %s: %.0fs, %d cards, state %s, console %s" % (game, time.time() - t0, n, state(b), b.con()[-5:]), flush=True)
    return log
