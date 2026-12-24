#!/usr/bin/env python3
"""Q-04 review probes. Usage: SDROOT=<clone> python3 probe.py case[,case]  (env MYOUT = folder for pictures)"""
import gzip, os, sys, time, json, types
R = os.environ["SDROOT"]; sys.path.insert(0, R + "/tools")
import shot, test_boot as T
OUT = os.environ["MYOUT"]; os.makedirs(OUT, exist_ok=True)
A = lambda root="": types.SimpleNamespace(root=root, browser="chrome")
Site, Tab, UP = T.Site, T.Tab, T.UP
GZ = {"on": False}; TRUNC = {}
_get = Site.do_GET
def do_GET(self):
    p = self.path.split("?")[0]
    for part, (body, once) in TRUNC.items():
        if part in p: Site.asked.append(p); return self.send(body, "text/javascript", more=[("Cache-Control", "no-store")])
    f = os.path.join(self.directory, p.lstrip("/"))
    if GZ["on"] and p.endswith((".js", ".css")) and os.path.isfile(f) and not any(x in p for x in Site.rules):
        Site.asked.append(p); b = gzip.compress(open(f, "rb").read(), 6)
        return self.send(b, "text/css" if p.endswith("css") else "text/javascript", more=[("Content-Encoding", "gzip"), ("Cache-Control", "max-age=600")])
    try: return _get(self)
    except (BrokenPipeError, ConnectionResetError): pass
Site.do_GET = do_GET
CODE = "(document.getElementById('bootCard')?document.getElementById('bootCard').getAttribute('data-code')||'loading':'none')"
def follow(t, secs, stop=True):
    """prints each change of [loads, card code, title up]"""
    t0, was = time.time(), None
    while time.time() - t0 < secs:
        try: s = [t.loads(), t.ev(CODE), t.ev(UP)]
        except Exception as e: s = ["?", repr(e)[:80]]
        if s != was: print(f"    {time.time()-t0:6.1f}s loads={s[0]} card={s[1]} title={s[-1]}", flush=True); was = s
        if stop and s[-1] is True: return time.time() - t0
        time.sleep(.25)
def net(kbit, lat=100): return {"offline": False, "latency": lat, "downloadThroughput": kbit * 125, "uploadThroughput": kbit * 125}
def shotto(t, n):
    f = t.b.shot(n); os.replace(f, os.path.join(OUT, n))

def slowload():
    GZ["on"] = True
    for k in [int(x) for x in os.environ.get("KBIT", "3000,400,150,80").split(",")]:
        print(f"  -- {k} kbit/s, gzip", flush=True)
        with Tab(A(R + "/dist/snowday" if 0 else "dist/snowday"), go=False) as t:
            t.b.cdp("Network.enable"); t.b.cdp("Network.emulateNetworkConditions", net(k)); Site.asked.clear()
            t.b.call("POST", "/url", {"url": t.b.origin + "/"}); follow(t, 420)
            print("    longest gap ms", t.ev("(()=>{const e=performance.getEntriesByType('resource').map(e=>e.responseEnd).sort((a,b)=>a-b);let m=0,p=0;e.forEach(x=>{m=Math.max(m,x-p);p=x});return [Math.round(m),e.length]})()"))
    GZ["on"] = False
def onefile():
    for f in os.environ.get("FILES", "js/games/bakery.js,js/core/voice.js,js/core/whiteboard.js,js/core/achievements.js,css/access.css").split(","):
        print("  -- 404:", f, flush=True)
        with Tab(A(), rules={f: "missing"}) as t:
            follow(t, 25)
            if t.ev(UP):
                t.ev("document.querySelector('.pcard')&&document.querySelector('.pcard').click()"); print("    hub:", t.wait("SD.App.mode==='hub'", 40), t.ev("__bad"))
def syntax():
    full = open(R + "/js/games/sled.js", "rb").read()
    for n, b in (("cut in half, no length", full[:len(full)//2]), ("text page", b"Access denied by policy"), ("json", b'{"blocked":true}'), ("html", b"<!doctype html><h1>x</h1>")):
        TRUNC.clear(); TRUNC["js/games/sled.js"] = (b, 0); print("  --", n, flush=True)
        with Tab(A()) as t: follow(t, 14); print("    ", t.ev(CODE), "button:", t.ev("!!document.getElementById('bootAgain')"), t.ev("(document.getElementById('bootAdult')||{}).textContent"))
    TRUNC.clear()
def lid():
    print("  clock jumps 60 s while loading (lid shut), slow link", flush=True)
    j = "var OD=Date,off=0;window.Date=class extends OD{constructor(...a){a.length?super(...a):super(OD.now()+off)}static now(){return OD.now()+off}};setTimeout(function(){off=60000},3000);"
    with Tab(A(), inject=j, rules={"js/core/town.js": "hangs"}) as t: follow(t, 9)
def hangcheck():
    with Tab(A(), rules={"js/boot/check.js": "hangs"}) as t:
        time.sleep(16); print("   body text:", t.ev("document.body&&document.body.innerText.slice(0,80)"), "blank:", not t.painted("tmp.png"))
def motion():
    for w in ("reduce", "calm"):
        with Tab(A(), rules={"js/core/town.js": "hangs"}, go=False) as t:
            if w == "reduce": t.b.cdp("Emulation.setEmulatedMedia", {"features": [{"name": "prefers-reduced-motion", "value": "reduce"}]})
            t.b.call("POST", "/url", {"url": t.b.origin + "/"}); time.sleep(.8)
            print("  ", w, "bootPlain", t.ev("document.getElementById('bootPlain')&&getComputedStyle(document.getElementById('bootPlain')).visibility"))
def cpu():
    seed = dict(T.SEED, settings=dict(T.SEED["settings"], quality="auto"))
    for r in [float(x) for x in os.environ.get("RATES", "4,6,10,20").split(",")]:
        print("  -- cpu", r, flush=True)
        with Tab(A(), seed=seed, go=False) as t:
            t.b.cdp("Emulation.setCPUThrottlingRate", {"rate": r}); t.b.call("POST", "/url", {"url": t.b.origin + "/"}); follow(t, 120)
            q = "[SD.E.quality,Math.round(SD.E.fps),SD.Diag.read().map(x=>x.where)]"
            time.sleep(14); print("    title:", t.ev(q)); t.ev("document.querySelector('.pcard').click()"); t.wait("SD.App.mode==='hub'", 90); time.sleep(20); print("    hub:", t.ev(q), flush=True)
def hiccup():
    seed = dict(T.SEED, settings=dict(T.SEED["settings"], quality="auto"))
    with Tab(A(), seed=seed) as t:
        t.wait(UP, 60); time.sleep(3); q = "[SD.E.quality,SD.E.fx,Math.round(SD.E.fps),SD.save.settings.quality]"
        print("   start", t.ev(q)); t.ev("window.__j=setInterval(()=>{const e=performance.now()+110;while(performance.now()<e);},10);0"); time.sleep(13)
        print("   10 s of a busy computer", t.ev(q)); t.ev("clearInterval(__j);0"); time.sleep(25); print("   25 s after", t.ev(q))
        t.ev("SD.E.applyQuality('auto');0"); time.sleep(3); print("   teacher picks Automatic", t.ev(q), t.ev("document.getElementById('bootNote').textContent"))
def offplay():
    with Tab(A()) as t:
        t.wait(UP, 60); time.sleep(2); t.b.cdp("Network.enable"); t.b.cdp("Network.emulateNetworkConditions", dict(net(0), offline=True)); t.ev("document.querySelector('.pcard').click()")
        print("   hub offline:", t.wait("SD.App.mode==='hub'", 40)); time.sleep(5); print("   card", t.ev(CODE), "loads", t.loads(), t.ev("__bad"))
def sound():
    hold = "['AudioContext','webkitAudioContext'].forEach(function(n){var C=window[n];if(!C)return;C.prototype.resume=function(){return Promise.reject(new Error('no'))};Object.defineProperty(C.prototype,'state',{configurable:true,get:function(){return 'suspended'}})});"
    for w, h, n in ((1366, 600, "wide"), (390, 664, "phone"), (768, 1024, "ipad")):
        with Tab(A(), inject=hold, w=w, h=h) as t:
            t.wait(UP, 60); t.b.key("Shift"); time.sleep(4); print("  ", n, "after Shift key only:", t.ev("!!document.getElementById('tapSound')")); shotto(t, f"sound-title-{n}.png")
            t.ev("document.querySelector('.pcard').click()"); t.wait("SD.App.mode==='hub'", 60); time.sleep(6); shotto(t, f"sound-hub-{n}.png")
            print("   covers:", t.ev("(()=>{const p=document.getElementById('tapSound').getBoundingClientRect();return [[p.left,p.top,p.right,p.bottom].map(Math.round),[...document.querySelectorAll('button,[role=button],.chip')].filter(b=>b.id!=='tapSound'&&b.getClientRects().length&&getComputedStyle(b).visibility==='visible').filter(b=>{const r=b.getBoundingClientRect();return r.left<p.right&&r.right>p.left&&r.top<p.bottom&&r.bottom>p.top}).map(b=>b.id||b.className)]})()"))
def realkey():
    with Tab(A()) as t:
        t.wait(UP, 60); t.b.key("Shift"); time.sleep(4); print("   real sound, Shift only:", t.ev("[!!document.getElementById('tapSound')&&!document.getElementById('tapSound').hidden,SD.A.ctx&&SD.A.ctx.state,(document.getElementById('bootNote')||{}).textContent]"))
def rtl():
    for code, rules, inj in (("load", {"js/games/sled.js": "missing"}, ""), ("3d", {}, "HTMLCanvasElement.prototype.getContext=function(){return null};")):
        with Tab(A(), rules=rules, inject=inj, w=390, h=664) as t:
            t.wait(T.CARD, 30); t.ev("document.documentElement.dir='rtl';document.documentElement.style.fontSize='200%';0"); time.sleep(.3); shotto(t, f"rtl-200-{code}.png")
            print("  ", code, t.ev("(c=>[c.scrollWidth,c.clientWidth])(document.getElementById('bootCard'))"))
            n = len(Site.asked); time.sleep(4); print("   requests after the screen:", Site.asked[n:])
for c in sys.argv[1].split(","):
    print(c, flush=True)
    try: globals()[c]()
    except Exception as e: print("   STOPPED", repr(e)[:300], flush=True)
print("PROBE DONE")
