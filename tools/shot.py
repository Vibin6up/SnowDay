#!/usr/bin/env python3
"""Browser driver for Linux: headless Chrome (chromedriver) or headless Firefox (geckodriver), WebDriver over HTTP.
Same steps format as tools/shot.mjs (which needs Node 22 + Edge on Windows). Needs only python3 + requests.

Browser: "browser": "chrome" (default when Chrome for Testing is in ~/.cache/snowday-browsers, the engine Chromebooks
run) or "firefox" (second-browser check). Or set SD_BROWSER=firefox. Chrome paths: env CHROME / CHROMEDRIVER.
Chrome only: {"cdp": ["Emulation.setCPUThrottlingRate", {"rate": 4}]} sends any DevTools command (slow-CPU and
touch emulation, network throttling, Performance.getMetrics ...); "args": ["--flag"] adds launch flags.

Usage:  python3 tools/shot.py steps.json
        python3 tools/shot.py - < steps.json

steps.json = { "w": 1920, "h": 1080, "outDir": "shots/review/x", "seed": {...optional save object...},
  "url": "http://127.0.0.1:8123/"   (optional: leave it out and this script serves the project itself on a free
                                     port, with a console-error collector added to index.html),
  "path": "index.html"              (optional path + query on the built-in server),
  "root": "dist/snowday"            (optional: serve this folder instead of the source tree, e.g. the built copy),
  "inject": "window.x = 1",        (optional JavaScript that runs before the game's scripts; built-in server only)
  "loadWait": 2500,
  "steps": [ {"wait": 1500}, {"eval": "SD.App.startGame('sled')", "print": true}, {"shot": "sled.png"},
             {"click": [960, 540]}, {"drag": [[900,600],[1100,600]], "steps": 12, "stepMs": 30},
             {"key": "ArrowLeft", "hold": 300}, {"down":[x,y]}, {"move":[x,y]}, {"up":[x,y]},
             {"waitFor": "SD.App && SD.App.mode==='hub'", "timeout": 8000}, {"log": "SD.E.fps"},
             {"touch": [x, y]} (a touch tap), {"size": [1366, 768]} (resize the viewport mid-run),
             {"assert": "SD.App.mode==='hub'", "say": "in town"} (must be true now),
             {"scene": "the town"} (the 3D picture must be there and not be one single colour),
             {"key": "Shift+Tab"}, {"key": "Control+z"}, {"reload": true}, {"offline": true} / {"offline": false},
             {"tab": "new"} (the same address in a second tab), {"tab": 0} (back to the first),
             {"fingers": [[[300,300],[500,300]], [[200,300],[600,300]]]} (two or more fingers: where from, where to),
             {"pen": [[300,300],[340,320],[400,300]]} (a stroke with a pen) ] }
More fields: "random": 7 (Math.random gives the same row every time), "now": "2026-12-24T15:00:00" (the date stands still),
  "reducedMotion": true, "contrast": true (what the browser says the child prefers), "seed" may also be the path of a .json file,
  "expect": [["part of the message", "why it is right that it happens"]] (errors this run asks for; a regular expression).

"eval"/"log"/"waitFor" take a JavaScript expression; a Promise result is awaited. Screenshots: .png or .jpg.
Prints console errors/warnings and every {"log"} result. The last line is "RESULT pass|fail <checks> <failed>". Exit code 1 on any
page error, console.error, missing file of ours, lost 3D picture, single-colour picture in a {"shot"}, waitFor that ran out,
false assert or step error (tools/qa/driver.py decides), unless "expect" names it. What is printed is capped at about 150 lines; all of it is in
test-results/driver/<name of the steps file>.log, and the outcome in the .json beside it.
SD_GPU=1 draws with the graphics card (Linux). The browser's profile and downloads stay in TMPDIR, or on disk when that is memory.
Headless Firefox here renders WebGL in software: fps numbers are NOT real. Judge cost by
SD.E.renderer.info.render.calls / .triangles, not by fps.

From Python: use driver.Browser of tools/qa/driver.py, which cannot pass a broken run. shot.Browser below is only the
machinery under it: it reports nothing by itself.
"""
import atexit, base64, ctypes, functools, http.server, io, json, os, shutil, signal, socket, stat, subprocess, sys, tempfile, threading, time, uuid, weakref

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def born(pid):
    """When a process started, to tell it from a later one with the same number. None = not there (or dead and not yet cleared away)."""
    try:
        with open(f"/proc/{pid}/stat") as fh: f = fh.read().rsplit(")", 1)[1].split()
        return None if f[0] in "ZX" else f[19]
    except (OSError, IndexError): return None

def family(roots):
    """{process id: when it started} of these processes and everything that came from them. roots has the same form: a number that
    belongs to another process by now does not count. This is the only way we find processes: never by name, port or folder."""
    up = {}
    for d in os.listdir("/proc") if os.path.isdir("/proc") else []:
        if d.isdigit():
            try:
                with open(f"/proc/{d}/stat") as fh: up.setdefault(int(fh.read().rsplit(")", 1)[1].split()[1]), []).append(int(d))
            except (OSError, ValueError, IndexError): pass
    out, todo = {}, [p for p, b in roots.items() if b and born(p) == b]
    while todo:
        p = todo.pop()
        if p not in out and (b := born(p)): out[p] = b
        todo += [c for c in up.get(p, []) if c not in out]
    return out

def send(pid, when, sig):
    """Signal this very process. The handle is taken first and the start time checked after, so the number cannot change hands in between."""
    try: fd = os.pidfd_open(pid)
    except OSError: return
    try:
        if born(pid) == when: signal.pidfd_send_signal(fd, sig)
    except OSError: pass
    finally: os.close(fd)

def stop(roots, tmp, spare=()):
    """Stop these processes and all that came from them, but not the ones in spare, and remove the browser's folder."""
    known = dict(roots)
    def ours():
        known.update(family(known))      # a child stays known after its parent has gone
        return {p: b for p, b in known.items() if p not in spare and born(p) == b}
    for sig, pause in ((signal.SIGTERM, 1.5), (signal.SIGKILL, 1), (signal.SIGKILL, 30)):      # on a busy computer even a killed process needs time to go
        for p, b in ours().items(): send(p, b, sig)
        t0 = time.time()
        while (left := ours()) and time.time() - t0 < pause: time.sleep(0.05)
        if not left: break
    for _ in range(5):
        shutil.rmtree(tmp, ignore_errors=True)
        if not os.path.exists(tmp): break
        time.sleep(0.2)

NOTE = "snowday-guard.json"   # in every browser folder of ours: which guard looks after it
def guard(tmp, cmd):
    """Runs as its own small process between us and the browser driver: `shot.py --guard <folder> <driver> <args>`. Its input is a
    pipe we hold. However we end (done, Ctrl-C, even kill -9) the pipe closes, and it then stops the driver and every browser
    process that came from it. It lives in its own session, so it never gets our Ctrl-C itself."""
    try: ctypes.CDLL(None).prctl(36, 1, 0, 0, 0)   # PR_SET_CHILD_SUBREAPER: helpers whose parent ends become our children, not strangers
    except (OSError, AttributeError): pass
    me = {os.getpid(): born(os.getpid())}
    os.makedirs(os.path.join(tmp, "downloads"), mode=0o700)
    with open(os.path.join(tmp, NOTE), "w") as fh: json.dump({"pid": os.getpid(), "born": me[os.getpid()]}, fh)
    driver = subprocess.Popen(cmd, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, env=dict(os.environ, TMPDIR=tmp))
    try: sys.stdin.buffer.read()
    except Exception: pass
    if not me[os.getpid()]: driver.terminate(); driver.wait()      # no /proc (not Linux): the driver ends its own browser
    stop(me, tmp, spare=me)

if __name__ == "__main__" and sys.argv[1:2] == ["--guard"]:
    guard(sys.argv[2], sys.argv[3:]); sys.exit(0)

import requests   # after the guard, which does not need it

if os.environ.pop("SD_STOP_WITH_STDIN", None):
    # tests/verify.mjs started us as the head of our own process group and holds our input open: when it goes, we all go
    def _follow():
        try: os.read(0, 1)
        except OSError: pass
        os.killpg(0, signal.SIGKILL) if os.getpgrp() == os.getpid() else os._exit(137)   # never a group that somebody else heads
    threading.Thread(target=_follow, daemon=True).start()
GECKO = os.environ.get("GECKODRIVER", "geckodriver")

def in_memory(path):
    """Is this folder kept in memory (as /tmp is on many computers) and not on a disk?"""
    path, best = os.path.realpath(path), ("", "")
    try:
        with open("/proc/mounts", encoding="utf-8") as fh:
            for line in fh:
                at, kind = line.split()[1:3]
                if (path == at or path.startswith(at.rstrip("/") + "/")) and len(at) >= len(best[0]): best = (at, kind)
    except OSError: pass
    return best[1] in ("tmpfs", "ramfs")

def use_disk():
    """Temporary files go to a disk. Browser profiles left in a /tmp that is memory once took 14 GB of it."""
    if not in_memory(tempfile.gettempdir()): return
    d = f"/var/tmp/sd-qa{os.getuid()}"   # short: the browser makes a socket below it, and a socket's path may have 108 letters
    os.makedirs(d, mode=0o700, exist_ok=True)
    st = os.lstat(d)
    if not stat.S_ISDIR(st.st_mode) or st.st_uid != os.getuid(): sys.exit(f"shot.py: {d} is not our own folder. Set TMPDIR to a folder on a disk, with a short path.")
    os.environ["TMPDIR"] = tempfile.tempdir = d
use_disk()

def sweep(minutes=30):
    """Remove browser folders of runs whose guard was killed too. Only folders with our note in them, whose guard is gone, and that no process still uses."""
    top, old = tempfile.gettempdir(), []
    for f in os.listdir(top):
        d = os.path.join(top, f)
        try:
            if not f.startswith("snowday-browser-") or os.lstat(d).st_uid != os.getuid() or time.time() - os.path.getmtime(d) < minutes * 60: continue
            with open(os.path.join(d, NOTE)) as fh: n = json.load(fh)
            if born(n["pid"]) != n["born"]: old.append(d)
        except (OSError, ValueError, KeyError): pass
    if not old: return []
    used = b""
    for p in os.listdir("/proc"):
        for f in ("cmdline", "environ") if p.isdigit() else ():
            try:
                with open(f"/proc/{p}/{f}", "rb") as fh: used += fh.read() + b"\0"
            except OSError: pass
    gone = [d for d in old if d.encode() not in used]
    for d in gone: shutil.rmtree(d, ignore_errors=True)
    return gone
HOOK_JS = ("(function(){if(window.__sdlog)return;var L=window.__sdlog=[],M=window.__sdall=[];function p(t,a){try{M.length<500&&M.push(L[L.push('['+t+'] '+Array.prototype.map.call(a,"
        "function(x){return x&&x.stack?x.stack:(typeof x==='object'?JSON.stringify(x):String(x))}).join(' ').slice(0,400))-1])}catch(e){}}"
        "['error','warn'].forEach(function(k){var o=console[k];console[k]=function(){p('console.'+k,arguments);return o.apply(console,arguments)}});"
        "window.addEventListener('error',function(e){p('PAGE ERROR',[(e.message||'')+' @'+(e.filename||'')+':'+(e.lineno||'')])});"
        "window.addEventListener('unhandledrejection',function(e){p('PAGE ERROR',['unhandled rejection: '+(e.reason&&e.reason.stack||e.reason)])});"
        "})();")
HOOK = "<script>" + HOOK_JS + "</script>"   # what the built-in server puts at the top of index.html; other tools add to it

_lines, FULL = 0, []   # FULL: a file that gets every line whole
def out(s):
    global _lines
    s = str(s)
    for fh in FULL: fh.write(s + "\n"); fh.flush()
    if len(s) > 400: s = s[:397] + "..."
    _lines += 1
    if _lines <= 150: print(s, flush=True)
    elif _lines == 151: print("[output capped at 150 lines]", flush=True)

def free_port():
    s = socket.socket(); s.bind(("127.0.0.1", 0)); p = s.getsockname()[1]; s.close(); return p

class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store"); super().end_headers()
    def log_message(self, *a): pass
    def send_error(self, code, *a, **k):
        missing = getattr(self.server, "missing", None)
        if code == 404 and missing is not None and not self.path.startswith("/favicon"): missing.append(self.path)
        super().send_error(code, *a, **k)
    def do_GET(self):
        p = self.path.split("?")[0]
        if p == "/__blank":
            b = b"<!doctype html><title>blank</title>"
        elif p in ("/", "/index.html"):
            with open(os.path.join(self.directory, "index.html"), encoding="utf-8") as fh: s = fh.read()
            i = s.lower().find("<head>")
            top = HOOK + getattr(self.server, "inject", "")
            s = s[:i + 6] + top + s[i + 6:] if i >= 0 else top + s
            b = s.encode("utf-8")
        else:
            return super().do_GET()
        self.send_response(200); self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)

class Server(http.server.ThreadingHTTPServer):
    request_queue_size = 256; daemon_threads = True; allow_reuse_address = True
    def __init__(self, *a, **k):
        self.missing = []   # files the page asked for that do not exist
        super().__init__(*a, **k)

MV = lambda x, y, d=0: {"type": "pointerMove", "duration": d, "x": int(round(x)), "y": int(round(y)), "origin": "viewport"}
DN, UP = {"type": "pointerDown", "button": 0}, {"type": "pointerUp", "button": 0}
KEYS = {"ArrowLeft": "\ue012", "ArrowUp": "\ue013", "ArrowRight": "\ue014", "ArrowDown": "\ue015", "Enter": "\ue007",
        "Escape": "\ue00c", "Tab": "\ue004", "Backspace": "\ue003", "Shift": "\ue008", " ": " ", "Space": " ", "Control": "\ue009", "Alt": "\ue00a", "Delete": "\ue017",
        "Home": "\ue011", "End": "\ue010", "PageUp": "\ue00e", "PageDown": "\ue00f"}
OPEN = weakref.WeakSet()   # browsers not closed yet
SWEPT = []
@atexit.register
def close_all():
    for b in list(OPEN): b.close()

class Browser:
    """One headless browser with the game open. cfg takes the same fields as steps.json (see the top of this file)."""
    def __init__(self, cfg):
        self.cfg, self.srv, self.proc, self.sid, self.bad = cfg, None, None, None, False
        self.tmp = self.downloads = None; self.mine = {}; OPEN.add(self)   # mine: the processes we started, with their start times
        self.w, self.h, self.out_dir = cfg.get("w", 1920), cfg.get("h", 1080), cfg.get("outDir", "shots")
        try: self._start()
        except BaseException: self.close(); raise
    def __enter__(self): return self
    def __exit__(self, *a): self.close()

    @staticmethod
    def _room(mb=200):
        """A browser without room for its files crashes in ways that look like errors in the game. Say so instead."""
        try:
            with tempfile.TemporaryFile() as fh:
                if hasattr(os, "posix_fallocate"): os.posix_fallocate(fh.fileno(), 0, mb << 20)   # takes the room without writing it
                else: fh.write(b"\1" * (mb << 20)); fh.flush()
        except OSError as e: sys.exit(f"shot.py: no room for the browser's files in {tempfile.gettempdir()} ({e.strerror}). Clear it, or set TMPDIR to another folder with a short path.")
    def _start(self):
        cfg, W, H = self.cfg, self.w, self.h
        self._room()
        if not SWEPT: SWEPT.append(sweep())
        if isinstance(cfg.get("seed"), str):
            with open(os.path.join(ROOT, cfg["seed"]), encoding="utf-8") as fh: cfg = self.cfg = {**cfg, "seed": json.load(fh)}
        if cfg.get("url"):
            self.url = cfg["url"]; self.origin = "/".join(self.url.split("/")[:3])
        else:
            self.srv = Server(("127.0.0.1", 0), functools.partial(Handler, directory=os.path.join(ROOT, cfg.get("root", ""))))
            if cfg.get("inject"): self.srv.inject = "<script>" + cfg["inject"] + "</script>"
            threading.Thread(target=self.srv.serve_forever, daemon=True).start()
            self.origin = f"http://127.0.0.1:{self.srv.server_address[1]}"; self.url = self.origin + "/" + cfg.get("path", "").lstrip("/")
        gp = free_port()
        home = os.path.expanduser("~/.cache/snowday-browsers")
        chrome_bin = os.environ.get("CHROME", os.path.join(home, "chrome-linux64", "chrome"))
        chrome_drv = os.environ.get("CHROMEDRIVER", os.path.join(home, "chromedriver-linux64", "chromedriver"))
        browser = (cfg.get("browser") or os.environ.get("SD_BROWSER") or "chrome").lower()
        self.is_chrome = is_chrome = browser == "chrome"
        if is_chrome:   # never fall back to another browser: a pass there would say nothing about Chrome
            for what, name, f in (("Chrome", "CHROME", chrome_bin), ("chromedriver", "CHROMEDRIVER", chrome_drv)):
                if not os.path.isfile(f): sys.exit(f"shot.py: no {what} at {f}. Set {name} to its path, or SD_BROWSER=firefox to use Firefox.")
        elif browser != "firefox": sys.exit(f"shot.py: unknown browser {browser} (chrome or firefox)")
        elif not shutil.which(GECKO): sys.exit(f"shot.py: no geckodriver ({GECKO}). Set GECKODRIVER to its path.")
        env = dict(os.environ, MOZ_HEADLESS_WIDTH=str(max(W, 1920) + 200), MOZ_HEADLESS_HEIGHT=str(max(H, 1080) + 300))
        if is_chrome:
            self.proc = self._guarded([chrome_drv, f"--port={gp}"], env)
        elif (shutil.which(GECKO) or GECKO).startswith("/snap/"):
            # geckodriver from the Firefox snap runs under its own AppArmor profile and refuses signals from outside it, so
            # it is started through a shell inside the snap that stops it as soon as this script closes the pipe (or dies).
            self.proc = subprocess.Popen(["snap", "run", "--shell", "firefox.geckodriver", "-c",
                                          f"/snap/firefox/current/usr/lib/firefox/geckodriver --port {gp} >/dev/null 2>&1 & G=$!; read x; kill $G"],
                                         stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, env=env, start_new_session=True)
        else:
            self.proc = self._guarded([GECKO, "--port", str(gp)], env)
        self.base = f"http://127.0.0.1:{gp}"
        draw = ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
        # the file gpu-off means that the owner of this computer needs the card
        if os.environ.get("SD_GPU") == "1" and not os.path.exists(os.path.expanduser("~/.cache/snowday-tools/gpu-off")): draw = ["--use-angle=gl-egl", "--ignore-gpu-blocklist"]
        t0 = time.time()
        while time.time() - t0 < 60:
            try:
                if requests.get(self.base + "/status", timeout=1).ok: break
            except Exception: time.sleep(0.25)
        if is_chrome:
            caps = {"capabilities": {"alwaysMatch": {"browserName": "chrome", "pageLoadStrategy": "eager", "goog:loggingPrefs": {"browser": "ALL"}, "goog:chromeOptions": {
                "binary": chrome_bin, "prefs": {"download.default_directory": self.downloads, "download.prompt_for_download": False},
                "args": ["--headless=new", f"--window-size={W},{H}", *draw,
                         "--autoplay-policy=no-user-gesture-required", "--mute-audio", "--no-first-run", "--no-sandbox",
                         "--disable-dev-shm-usage", "--hide-scrollbars"] + list(cfg.get("args", []))}}}}
        else:
            caps = {"capabilities": {"alwaysMatch": {"browserName": "firefox", "pageLoadStrategy": "eager", "moz:firefoxOptions": {
                "args": ["-headless", f"--width={W}", f"--height={H}"],
                "prefs": {"webgl.force-enabled": True, "media.autoplay.default": 0, "media.autoplay.blocking_policy": 0,
                          "media.volume_scale": "0.0", "browser.cache.disk.enable": False, "dom.w3c_touch_events.enabled": 1,
                          "layout.css.devPixelsPerPx": "1.0", "ui.prefersReducedMotion": 0}}}}}
        r = requests.post(self.base + "/session", json=caps, timeout=120).json()
        if "sessionId" not in r.get("value", {}): raise RuntimeError("browser did not start: " + json.dumps(r)[:400])
        self.sid = r["value"]["sessionId"]; self.mine = family(self.mine); self.browser_pid = r["value"].get("capabilities", {}).get("goog:processID")
        self.call("POST", "/timeouts", {"script": int(cfg.get("evSecs", 60) * 1000), "pageLoad": 60000})
        self.early = self._early()
        if is_chrome: self.new_tab()
        elif self.early and self.srv: self.srv.inject = "<script>" + self.early + "</script>" + getattr(self.srv, "inject", "")
        if cfg.get("seed") is not None:
            put = "localStorage.setItem('snowDay.v1', %s)" % json.dumps(json.dumps(cfg["seed"]))
            if self.srv:
                self.call("POST", "/url", {"url": self.origin + "/__blank"}); self.ev(put)
            elif is_chrome:   # an outside site has no blank page: put the save in just before the game's first script, once per tab
                self.cdp("Page.addScriptToEvaluateOnNewDocument", {"source": "try{if(!sessionStorage.sdSeeded){" + put + ";sessionStorage.sdSeeded=1}}catch(e){}"})
            else: raise RuntimeError('"seed" with an outside "url" needs Chrome')
        self.call("POST", "/url", {"url": self.url})
        self.fit(W, H)

    def _early(self):
        """JavaScript that runs before anything of the page, in every tab."""
        cfg, js = self.cfg, ""
        if "random" in cfg: js += "(function(a){Math.random=function(){a=a+0x6D2B79F5|0;var t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}})(%d);" % cfg["random"]
        if "now" in cfg: js += "(function(D){var at=new D(%s).getTime();window.Date=class extends D{constructor(...a){a.length?super(...a):super(at)}static now(){return at}}})(Date);" % json.dumps(cfg["now"])
        off = os.environ.get("SD_CLOCK_SHIFT_MS")      # tools/clocks.py
        if off and int(off): js += "(function(D,S){window.Date=class extends D{constructor(...a){a.length?super(...a):super(D.now()+S)}static now(){return D.now()+S}}})(Date,%d);" % int(off)
        return js + (HOOK_JS if not self.srv else "")
    def new_tab(self):
        """What a tab needs before its first page (Chrome keeps these for each tab)."""
        if self.early: self.cdp("Page.addScriptToEvaluateOnNewDocument", {"source": self.early})
        likes = [{"name": n, "value": v} for f, n, v in (("reducedMotion", "prefers-reduced-motion", "reduce"), ("contrast", "prefers-contrast", "more")) if self.cfg.get(f)]
        if likes: self.cdp("Emulation.setEmulatedMedia", {"features": likes})
    def _guarded(self, cmd, env):
        self.tmp = os.path.join(tempfile.gettempdir(), "snowday-browser-" + uuid.uuid4().hex[:8])
        self.downloads = os.path.join(self.tmp, "downloads")
        p = subprocess.Popen([sys.executable, os.path.abspath(__file__), "--guard", self.tmp, *cmd], stdin=subprocess.PIPE,
                             stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, env=env, start_new_session=True)
        self.mine = {p.pid: born(p.pid)}; return p
    def call(self, method, path, body=None, timeout=120):
        r = requests.request(method, f"{self.base}/session/{self.sid}{path}", json=body if body is not None else ({} if method == "POST" else None), timeout=timeout)
        j = r.json()
        if r.status_code >= 400: raise RuntimeError(j.get("value", {}).get("message", r.text)[:300])
        return j.get("value")
    def ev(self, expr):
        """Value of a JavaScript expression in the page; a Promise is awaited."""
        script = ("var done=arguments[arguments.length-1];try{Promise.resolve((0,eval)(arguments[0])).then(function(v){"
                  "try{done({v:v===undefined?null:JSON.parse(JSON.stringify(v))})}catch(e){done({v:String(v)})}},"
                  "function(e){done({e:String(e&&e.stack||e)})})}catch(e){done({e:String(e&&e.stack||e)})}")
        r = self.call("POST", "/execute/async", {"script": script, "args": [expr]})
        if r and "e" in r: raise RuntimeError(r["e"][:300])
        return r.get("v") if r else None
    def wait_for(self, expr, secs=10):
        """True once expr is true, False when it never was within secs."""
        t0 = time.time()
        while not self.ev("!!(%s)" % expr):
            if time.time() - t0 > secs: return False
            time.sleep(0.2)
        return True
    def pointer(self, actions, kind="mouse"):
        self.call("POST", "/actions", {"actions": [{"type": "pointer", "id": "p_" + kind, "parameters": {"pointerType": kind}, "actions": actions}]})
    def click(self, x, y, kind="mouse"): self.pointer([MV(x, y), DN, {"type": "pause", "duration": 60}, UP], kind)
    def drag(self, a, b, n=12, ms=30):
        (x1, y1), (x2, y2) = a, b
        self.pointer([MV(x1, y1), DN] + [MV(x1 + (x2 - x1) * i / n, y1 + (y2 - y1) * i / n, ms) for i in range(1, n + 1)] + [UP])
    def key(self, name, hold=40):
        """One key, or keys held together: "Tab", "a", "Shift+Tab", "Control+z"."""
        ks = [KEYS.get(k, k) for k in (name.split("+") if len(name) > 1 and "+" in name else [name])]
        self.call("POST", "/actions", {"actions": [{"type": "key", "id": "kb", "actions": [{"type": "keyDown", "value": k} for k in ks]
            + [{"type": "pause", "duration": hold}] + [{"type": "keyUp", "value": k} for k in reversed(ks)]}]})
    def fingers(self, a, b, n=12, ms=30):
        """Two or more fingers go from the points a to the points b together."""
        for i in range(n + 1):
            at = [{"x": p[0] + (q[0] - p[0]) * i / n, "y": p[1] + (q[1] - p[1]) * i / n, "id": k} for k, (p, q) in enumerate(zip(a, b))]
            self.cdp("Input.dispatchTouchEvent", {"type": "touchMove" if i else "touchStart", "touchPoints": at}); time.sleep(ms / 1000)
        self.cdp("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
    def pen(self, points, ms=30):
        for i, (x, y) in enumerate(list(points) + [points[-1]]):
            kind = "mousePressed" if not i else "mouseReleased" if i == len(points) else "mouseMoved"
            self.cdp("Input.dispatchMouseEvent", {"type": kind, "x": x, "y": y, "button": "left", "buttons": int(i < len(points)), "clickCount": 1, "pointerType": "pen", "force": 0.5}); time.sleep(ms / 1000)
    def offline(self, on):
        self.cdp("Network.enable"); self.cdp("Network.emulateNetworkConditions", {"offline": bool(on), "latency": 0, "downloadThroughput": -1, "uploadThroughput": -1})
    def tab(self, which="new"):
        """"new": this address in a second tab. A number: go to that tab, 0 is the first."""
        if which == "new":
            h = self.call("POST", "/window/new", {"type": "tab"})["handle"]; self.call("POST", "/window", {"handle": h}); self.new_tab()
            self.call("POST", "/url", {"url": self.url}); self.fit(self.w, self.h); return h
        self.call("POST", "/window", {"handle": self.call("GET", "/window/handles")[which]})
    def cdp(self, cmd, params=None):
        return self.call("POST", "/goog/cdp/execute", {"cmd": cmd, "params": params or {}})
    def fit(self, w, h):
        if self.is_chrome:
            self.cdp("Emulation.setDeviceMetricsOverride", {"width": w, "height": h, "deviceScaleFactor": self.cfg.get("dpr", 1), "mobile": False}); return
        ww, wh = w, h
        for _ in range(4):
            self.call("POST", "/window/rect", {"width": ww, "height": wh})
            time.sleep(0.25)
            iw, ih = self.ev("[innerWidth, innerHeight]")
            if (iw, ih) == (w, h): return
            ww += w - iw; wh += h - ih
    def errors(self):
        """Console errors, warnings and page errors since the last call, as "[console.error] ...", "[PAGE ERROR] ..."."""
        return self.ev("(window.__sdlog||[]).splice(0)") or []
    def shot(self, name, quality=82):
        os.makedirs(self.out_dir, exist_ok=True)
        data = base64.b64decode(self.call("GET", "/screenshot"))
        f = os.path.join(self.out_dir, name)
        if name.lower().endswith((".jpg", ".jpeg")):
            from PIL import Image
            Image.open(io.BytesIO(data)).convert("RGB").save(f, quality=quality)
        else:
            with open(f, "wb") as fh: fh.write(data)
        return f
    def step(self, s):
        """Run one entry of "steps"."""
        if "wait" in s: time.sleep(s["wait"] / 1000)
        if "size" in s: self.fit(s["size"][0], s["size"][1])
        if "cdp" in s:
            v = self.cdp(s["cdp"][0], s["cdp"][1] if len(s["cdp"]) > 1 else {})
            if s.get("print"): out("cdp: " + json.dumps(v))
        if "eval" in s:
            v = self.ev(s["eval"])
            if s.get("print"): out("eval: " + json.dumps(v))
        if "log" in s: out(f'{s["log"]} = {json.dumps(self.ev(s["log"]))}')
        if "reload" in s: self.call("POST", "/refresh")
        if "offline" in s: self.offline(s["offline"])
        if "tab" in s: self.tab(s["tab"])
        if "waitFor" in s and not self.wait_for(s["waitFor"], s.get("timeout", 10000) / 1000): out("waitFor TIMEOUT: " + s["waitFor"])
        if "assert" in s and not self.ev("(async()=>!!(await (%s)))()" % s["assert"]): raise RuntimeError("not true: " + s.get("say", s["assert"]))
        if "fingers" in s: self.fingers(*s["fingers"], s.get("steps", 12), s.get("stepMs", 30))
        if "pen" in s: self.pen(s["pen"], s.get("stepMs", 30))
        if "click" in s: self.click(*s["click"])
        if "touch" in s: self.click(*s["touch"], "touch")
        if "drag" in s: self.drag(*s["drag"], s.get("steps", 12), s.get("stepMs", 30))
        if "down" in s: self.pointer([MV(*s["down"]), DN])
        if "move" in s: self.pointer([MV(*s["move"])])
        if "up" in s: self.pointer([MV(*s["up"]), UP])
        if "key" in s: self.key(s["key"], s.get("hold", 40))
        if "shot" in s: out("shot: " + self.shot(s["shot"], s.get("quality", 82)))

    def close(self):
        try:
            if self.sid: requests.delete(f"{self.base}/session/{self.sid}", timeout=20)
        except Exception: pass
        self.sid = None
        try:
            if self.proc:
                self.proc.stdin.close()   # the guard (or the snap's shell) stops the browser when this pipe closes
                self.proc.wait(60)
        except Exception: pass
        if self.tmp and os.path.isdir(self.tmp): stop(self.mine, self.tmp)   # the guard itself was killed
        self.proc = self.tmp = None; OPEN.discard(self)
        if self.srv: self.srv.shutdown(); self.srv.server_close(); self.srv = None

if __name__ == "__main__":
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from qa import driver
    driver.main(driver.run_steps)
