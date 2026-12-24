#!/usr/bin/env python3
r"""The test driver that cannot pass a broken run. Every browser test uses this; tools/shot.py is the machinery below it.

    sys.path.insert(0, <the folder tools/>)
    from qa import driver

    def main():
        with driver.Browser({"w": 1366, "h": 600, "seed": {...}}) as b:       # the fields of shot.py's steps.json
            b.wait_for("SD.App.mode === 'title'", 60, "the title")
            b.scene("the snow behind the title")
            driver.check(b.ev("1 + 1") == 2, "sums work")
    if __name__ == "__main__": driver.main(main)

A run fails, whatever the test itself makes of it, on
  - an uncaught error or console.error in any tab, also one just before the page goes away
  - a request to our own address that fails or is answered with 400 or more (other hosts are not judged)
  - a WebGL picture that is lost, or that the page asks for and does not get
  - wait_for() that runs out. The page's state, its last console lines and a screenshot go to test-results/driver/
  - scene() when there is no 3D picture or it is one single colour
  - a browser that dies or stops answering, also when the test starts another one
  - an exception, sys.exit("a reason"), or a run in which nothing was checked at all
A test that opens its pages through a module that uses this, but does not start with driver.main, runs as it always did: faults are only printed.
The last line is always "RESULT pass|fail <checks> <failed>", and the exit code is 0 only for a pass.

An error that is meant to happen is declared, with the reason, as exactly as possible:
    b.expect(r"\[request\] 404 .*/pictures\.js", "the file is taken away to see what the child is told")
or "expect": [[pattern, reason], ...] in the fields. It holds for that browser from then on. Asking whether something comes at all, where
"no" is a fine answer: b.maybe(expression, seconds).

A check that fails because of a fault that somebody else has to mend: driver.known(result, what, where to look). Every run repeats it.

Firefox has no log for us to read: there, errors are seen only while their page is still open, and only in the current tab.
"""
import atexit, base64, io, json, os, re, sys, threading, time, traceback
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import requests
import shot

OUT = os.path.join(shot.ROOT, "test-results", "driver")
TOOL = os.path.splitext(os.path.basename(sys.argv[0] or "python"))[0]

# ---------- the count of this run ----------
class Run:
    def __init__(self): self.checks, self.failed, self.browsers, self.lock, self.led = 0, [], 0, threading.Lock(), False   # led: main() below makes the result
    def check(self, yes, what=""):
        """Count one check. Prints nothing: the test says it in its own way."""
        with self.lock:
            self.checks += 1
            if not yes: self.failed.append(str(what))
        return bool(yes)
    def fail(self, what): return self.check(False, what)
RUN = Run()
check = RUN.check
def known(yes, what, pointer):
    """A check that is known to fail: it does not turn the run red, but every run says so, with where to look. Passes again? Make it a check()."""
    RUN.check(True, what)
    print(f"ok    {what} (was marked as a known fault, and holds again: make it a normal check)" if yes else f"KNOWN {what}: {pointer}", flush=True)
def fault(text):
    RUN.fail(text); line = ("  FAIL browser: " if RUN.led else "  browser, not counted (this test does not use driver.main): ") + text
    shot.out(line) if shot.FULL else print(line, flush=True)

def stop_dev_web(home):
    """Stop the web server (never the database) of the server/dev.py copy whose folder this is. dev.py wrote the number down; by now it may belong
    to somebody else, so the process must also be a PHP server that writes its log into this very folder."""
    with open(os.path.join(home, "state.json"), encoding="utf-8") as fh: pid = json.load(fh).get("web_pid")
    when = shot.born(pid) if pid else None
    try:
        with open(f"/proc/{pid}/cmdline", "rb") as fh: args = fh.read().decode("utf-8", "replace").split("\0")
    except OSError: args = []
    if not when or f"error_log={home}/php-error.log" not in args: print(f"      the web server of {home} is not running", flush=True); return
    all_ = shot.family({pid: when}); t0 = time.time()      # with PHP's own helper processes
    for p, b in all_.items(): shot.send(p, b, 15)
    while any(shot.born(p) == b for p, b in all_.items()) and time.time() - t0 < 30: time.sleep(.1)

def main(fn):
    """Runs a test and ends the process: 0 only when something was checked and nothing failed."""
    RUN.led = True; helped = any(a in ("-h", "--help") for a in sys.argv[1:])
    try: fn()
    except SystemExit as e:
        if e.code not in (None, 0):
            if not isinstance(e.code, int): print(e.code, file=sys.stderr, flush=True)
            if not isinstance(e.code, int) or not RUN.failed: RUN.fail(f"stopped: {e.code}")
        elif helped: raise
    except KeyboardInterrupt: RUN.fail("stopped by hand")
    except BaseException: traceback.print_exc(); RUN.fail("the test itself broke")
    shot.close_all()   # what a browser still had to tell is counted before the result
    if not RUN.checks: print("nothing was checked", flush=True)
    good = RUN.checks > 0 and not RUN.failed
    sys.stderr.flush(); print(f"RESULT {'pass' if good else 'fail'} {RUN.checks} {len(RUN.failed)}", flush=True)
    sys.exit(0 if good else 1)

# ---------- the browser ----------
# Tells us, through console.debug, about every WebGL picture that is lost or refused. It keeps the browser's own functions, so that tests that
# change the clock, count listeners or listen to the console do not notice it, and holds no canvas in memory. A page that tries whether there is
# 3D at all and gives that picture back, on a canvas that was never shown, has lost nothing.
WATCH_GL = """(function(){if(window.__sdgl)return;var say=console.debug.bind(console),add=EventTarget.prototype.addEventListener,later=window.setTimeout.bind(window),
 known=new WeakSet(),made=[],P=HTMLCanvasElement.prototype,get=P.getContext;
 Object.defineProperty(window,'__sdgl',{value:function(){return made.map(function(r){return r.deref()}).filter(function(c){return c&&c.isConnected})}});
 P.getContext=function(kind){var c=get.apply(this,arguments),me=this;if(/webgl/.test(kind)){
  if(c&&!known.has(me)){known.add(me);made.push(new WeakRef(me));var ask=c.getExtension,given=false;
   c.getExtension=function(n){var x=ask.apply(this,arguments);if(x&&n==='WEBGL_lose_context'&&!x.sdSeen){var lose=x.loseContext;Object.defineProperty(x,'sdSeen',{value:1});x.loseContext=function(){given=!me.isConnected;return lose.apply(x,arguments)}}return x};
   add.call(me,'webglcontextlost',function(){if(given)return;say('[sd-gl] the 3D picture was lost ('+(me.id||'canvas')+' '+me.width+'x'+me.height+')')})}
  if(!c){var ref=new WeakRef(me);later(function(){var e=ref.deref();if(!e||!known.has(e))say('[sd-gl] the browser gave no 3D picture ('+kind+')')},0)}}
 return c}})();"""
# The biggest 3D picture on the page, and a way to see it without what lies over it. Opacity and not visibility: a hidden button loses the focus.
ALONE = """(function(){var c=(window.__sdgl?__sdgl():[]).map(function(e){return [e,e.getBoundingClientRect()]}).filter(function(x){return x[1].width>1&&x[1].height>1&&getComputedStyle(x[0]).visibility!=='hidden'&&getComputedStyle(x[0]).display!=='none'})
  .sort(function(a,b){return b[1].width*b[1].height-a[1].width*a[1].height})[0];if(!c)return null;
 var s=document.createElement('style');s.id='sdAlone';s.textContent='[data-sd-off]{opacity:0!important;transition:none!important}[data-sd-up]{background:none!important}[data-sd-up]::before,[data-sd-up]::after{opacity:0!important}';document.head.appendChild(s);
 for(var e=c[0];e;e=e.parentElement){e.setAttribute('data-sd-up','');if(e.parentElement&&e!==document.body)[].forEach.call(e.parentElement.children,function(k){if(k!==e)k.setAttribute('data-sd-off','')})}
 var r=c[1];return {box:[Math.max(0,r.left),Math.max(0,r.top),Math.min(innerWidth,r.right),Math.min(innerHeight,r.bottom)],w:innerWidth}})()"""
BACK = """(function(){var s=document.getElementById('sdAlone');if(s)s.remove();[].forEach.call(document.querySelectorAll('[data-sd-off],[data-sd-up]'),function(e){e.removeAttribute('data-sd-off');e.removeAttribute('data-sd-up')});return 0})()"""
STATE = """({url:location.href,title:document.title,ready:document.readyState,hidden:document.hidden,
 game:window.SD&&SD.App?{mode:SD.App.mode,playing:!!(SD.Games&&SD.Games.running&&SD.Games.running())}:null,text:(document.body?document.body.innerText:'').replace(/\\s+/g,' ').slice(0,600)})"""
GONE = re.compile(r"invalid session id|session deleted|disconnected|not reachable|tab crashed|session not created|target frame detached", re.I)
LEFT = re.compile(r"document unloaded while waiting|aborted by navigation|Execution context was destroyed", re.I)   # the page is just changing
HOME = {"localhost", "127.0.0.1", "[::1]"}
host = lambda url: re.sub(r":\d+$", "", url.split("/")[2]) if url.count("/") > 1 else ""

def flat(png, box=None):
    """The share of the picture that has one single colour, 0 to 1."""
    from PIL import Image
    im = Image.open(io.BytesIO(png)).convert("RGB")
    if box: im = im.crop(box)
    if im.width < 1 or im.height < 1: return 1
    im = im.resize((min(im.width, 320), min(im.height, 180)), Image.NEAREST)
    most = max(im.getcolors(im.width * im.height))[1]
    data = im.tobytes(); near = sum(all(abs(a - b) <= 3 for a, b in zip(data[i:i + 3], most)) for i in range(0, len(data), 3))
    return near / (im.width * im.height)

class Browser(shot.Browser):
    """shot.Browser that reports by itself. cfg also takes "on_fault": who is told of a fault, in place of the count of this run."""
    def __init__(self, cfg):
        self.tell = cfg.get("on_fault") or fault
        self.expected = [[re.compile(p), why, 0] for p, why in cfg.get("expect", [])]
        self.lines, self.told, self.dead, self.meant, self.tabs, self.n = [], set(), False, False, set(), 0
        RUN.browsers += 1
        super().__init__(cfg)
    def _early(self): return WATCH_GL + super()._early()

    # ---------- faults ----------
    def expect(self, pattern, why): self.expected.append([re.compile(pattern), why, 0])
    def fault(self, text):
        for e in self.expected:
            if e[0].search(text): e[2] += 1; return
        if text in self.told: return      # the same line every frame is one fault
        self.told.add(text); self.tell(text)
    def listen(self):
        """Read what the browser wrote down since the last time, in all tabs, and report what is wrong."""
        if not self.sid or self.dead: return
        if self.is_chrome:
            for e in self.call("POST", "/se/log", {"type": "browser"}) or []: self.heard(e.get("level"), e.get("source"), e["message"])
        else:
            for line in self.ev("(window.__sdall||[]).splice(0)") or []: self.keep(line); line.startswith(("[PAGE ERROR]", "[console.error]")) and self.fault(line[:400])
            missing = getattr(self.srv, "missing", [])
            for f in missing: self.fault("[request] 404 " + f)
    def keep(self, line): self.lines = self.lines[-199:] + [line]; self.note(line)
    def note(self, line): pass
    def heard(self, level, source, text):
        if "[sd-gl]" in text: text = re.sub(r'^.*?(\[sd-gl\][^"]*)"?$', r"\1", text); self.keep(text); self.fault(text); return
        if level != "SEVERE":
            if source != "console-api" or level == "WARNING": self.keep(f"[{str(level).lower()}] {text[:400]}")
            else: self.keep("[log] " + text[:400])
            return
        m = re.match(r"(\S+) - Failed to load resource: (?:the server responded with a status of (\d+)|(\S+))", text)
        if source == "network" and m:
            line = f"[request] {m[2] or m[3]} {m[1]}"; self.keep(line)
            if not m[1].endswith("/favicon.ico") and host(m[1]) in HOME | {host(self.url)}: self.fault(line)
            return
        line = f"[{'console.error' if source == 'console-api' else 'page error'}] {text[:400]}"
        self.keep(line); self.fault(line)

    # ---------- the calls below everything ----------
    def call(self, method, path, body=None, **k):
        if self.sid and not self.dead and path != "/se/log" and (path == "/refresh" or (path == "/window" and method == "DELETE") or (path == "/url" and method == "POST")):
            if not self.is_chrome: self.listen()   # Firefox forgets with the page
        try: r = super().call(method, path, body, **k)
        except (requests.RequestException, ValueError) as e: self.died(f"{type(e).__name__} at {method} {path}"); raise
        except RuntimeError as e:
            if GONE.search(str(e)): self.died(str(e).split("\n")[0])
            raise
        if path == "/window" and method == "POST" and body.get("handle") not in self.tabs: self.tabs.add(body["handle"]); self.new_tab()
        if path == "/window/new": self.tabs.add(self.call("GET", "/window"))   # the tab we come from has it all already
        return r
    def died(self, how):
        if self.meant or self.dead: return
        self.dead = True; self.fault("the browser stopped working: " + how[:200])
    def crash_tab(self):
        """Kill the current tab on purpose, as a browser short of memory does. Go to another tab afterwards."""
        self.meant = True
        try:
            for wait, a in ((6, ("POST", "/goog/cdp/execute", {"cmd": "Page.crash", "params": {}})), (30, ("DELETE", "/window"))):      # the first is never answered
                try: self.call(*a, timeout=wait)
                except Exception: pass
        finally: self.meant = False
    def tab(self, which="new"):
        if which != "new": return super().tab(which)
        h = self.call("POST", "/window/new", {"type": "tab"})["handle"]; self.call("POST", "/window", {"handle": h})
        self.call("POST", "/url", {"url": self.url}); self.fit(self.w, self.h); return h

    # ---------- waiting ----------
    def maybe(self, expr, secs=10):
        """True once expr is true, False when it was not within secs: for a test that has something to say about both."""
        t0, slow = time.time(), max(1, min(60, secs))
        limit = lambda s: shot.Browser.call(self, "POST", "/timeouts", {"script": int(s * 1000)})
        limit(slow)      # a promise that never answers must not hold us longer than we meant to wait
        try:
            while True:
                try:
                    if self.ev("(async()=>!!(await (%s)))()" % expr): return True      # a promise is waited for, not taken for a yes
                except RuntimeError as e:
                    if "script timeout" not in str(e) and not LEFT.search(str(e)): raise
                if time.time() - t0 > secs: return False
                time.sleep(0.2)
        finally:
            if not self.dead: limit(self.cfg.get("evSecs", 60))
    def wait_for(self, expr, secs=10, what=None):
        """As maybe(), but "not within secs" is a fault of the run, with everything that helps to find out why."""
        good = self.maybe(expr, secs); self.listen()
        if good: RUN.check(True)
        else: self.trouble(f"waited {secs:g} s in vain for {what or expr[:200]}")
        return good
    def trouble(self, what):
        """Report a fault and keep what the page looks like."""
        self.n += 1; os.makedirs(OUT, exist_ok=True); f = os.path.join(OUT, f"{TOOL}-{os.getpid()}-{id(self) % 9973}-{self.n}")
        try: state = self.ev(STATE)
        except Exception as e: state = f"the page does not answer: {e}"
        try:
            self.listen(); png = base64.b64decode(self.call("GET", "/screenshot"))
            with open(f + ".png", "wb") as fh: fh.write(png)
        except Exception as e: self.keep(f"[driver] no screenshot: {e}")
        with open(f + ".txt", "w", encoding="utf-8") as fh: fh.write(what + "\n\n" + json.dumps(state, indent=1, ensure_ascii=False) + "\n\nlast lines of the console\n" + "\n".join(self.lines[-40:]) + "\n")
        said = f"{what}. The page: {json.dumps(state, ensure_ascii=False)[:500]}. Last lines: {' | '.join(x[:160] for x in self.lines[-3:]) or 'none'}. More in {os.path.relpath(f, shot.ROOT)}.txt/.png"
        self.fault(said)

    # ---------- pictures ----------
    def blank(self):
        """What is wrong with the 3D picture as it is on the screen now, or ""."""
        try:
            at = self.ev(ALONE)
            if not at: return "there is no 3D picture on the page"
            png = base64.b64decode(self.call("GET", "/screenshot"))
        finally: self.ev(BACK)
        from PIL import Image
        k = Image.open(io.BytesIO(png)).width / at["w"]; share = flat(png, tuple(int(v * k) for v in at["box"]))
        return f"the 3D picture is one single colour ({share:.1%} of it)" if share >= 0.995 else ""
    def scene(self, what="the scene", secs=10):
        """The 3D picture must show something within secs. What lies over it (cards, buttons, a dark fade) does not count."""
        t0 = time.time()
        while (wrong := self.blank()) and time.time() - t0 < secs: time.sleep(0.3)
        if wrong: self.trouble(f"{what}: {wrong}")
        else: RUN.check(True)
        return not wrong
    def shot(self, name, quality=82): f = super().shot(name, quality); self.listen(); return f
    def errors(self):
        """As in shot.py, without the game's note that the picture is slow here (js/boot/notes.js): that is this computer drawing in software."""
        self.listen(); return [e for e in super().errors() if e not in ("[console.warn] Snow Day: start SD-SLOW", "[console.warn] Snow Day: start SD-SOUND")]      # and the sound card of a busy computer that starts late; tools/test_boot.py tests both notices

    def close(self):
        if self.sid and not self.dead:
            try: self.listen(); self.call("GET", "/window/handles")
            except Exception as e: self.died(f"at the end: {e}")
        for p, why, n in self.expected:
            if not n: self.keep(f"[driver] declared, but it did not happen: {p.pattern} ({why})"); print(f"      note: declared, but it did not happen: {p.pattern}", flush=True)
        self.expected = []
        super().close()

# ---------- tools/shot.py on the command line ----------
def run_steps():
    arg = sys.argv[1] if len(sys.argv) > 1 else "-"
    cfg = json.load(sys.stdin if arg == "-" else open(arg, encoding="utf-8"))
    os.makedirs(cfg.get("outDir", "shots"), exist_ok=True); os.makedirs(OUT, exist_ok=True)
    name = os.path.join(OUT, "stdin" if arg == "-" else re.sub(r"\W+", "-", os.path.splitext(os.path.basename(arg))[0]))
    log = open(name + ".log", "w", encoding="utf-8"); shot.FULL.append(log)
    def drain(b):
        try:
            for line in b.errors(): shot.out(line)
        except Exception as e: RUN.fail(str(e)); shot.out(f"[STEP ERROR] {e}")
    def ends():      # whatever happens, the outcome is written down
        with open(name + ".json", "w", encoding="utf-8") as fh: json.dump({"ok": RUN.checks > 0 and not RUN.failed, "checks": RUN.checks, "failed": RUN.failed}, fh, indent=1, ensure_ascii=False)
    atexit.register(ends)
    with Browser(cfg) as b:
        time.sleep(cfg.get("loadWait", 2500) / 1000); RUN.check(True); drain(b)
        for s in cfg.get("steps", []):
            try:
                b.step(s); RUN.check(True)
                if "scene" in s: b.scene(s["scene"] if isinstance(s["scene"], str) else "the scene")
                elif "shot" in s and cfg.get("scene", True) and b.ev("(window.__sdgl?__sdgl():[]).some(function(c){var r=c.getBoundingClientRect();return r.width*r.height>innerWidth*innerHeight/4&&getComputedStyle(c).visibility!=='hidden'})"): b.scene("the picture " + s["shot"], 10)
            except Exception as e: RUN.fail(f"{json.dumps(s)[:80]}: {e}"); shot.out(f"[STEP ERROR] {json.dumps(s)[:80]}: {e}")
            drain(b)
