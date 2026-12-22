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
  "loadWait": 2500,
  "steps": [ {"wait": 1500}, {"eval": "SD.App.startGame('sled')", "print": true}, {"shot": "sled.png"},
             {"click": [960, 540]}, {"drag": [[900,600],[1100,600]], "steps": 12, "stepMs": 30},
             {"key": "ArrowLeft", "hold": 300}, {"down":[x,y]}, {"move":[x,y]}, {"up":[x,y]},
             {"waitFor": "SD.App && SD.App.mode==='hub'", "timeout": 8000}, {"log": "SD.E.fps"},
             {"touch": [x, y]} (a touch tap), {"size": [1366, 768]} (resize the viewport mid-run) ] }

"eval"/"log"/"waitFor" take a JavaScript expression; a Promise result is awaited. Screenshots: .png or .jpg.
Prints console errors/warnings (collected by the injected hook) and every {"log"} result. Exit code 1 if a page
error or a step error happened. Output is capped at about 150 lines.
Headless Firefox here renders WebGL in software: fps numbers are NOT real. Judge cost by
SD.E.renderer.info.render.calls / .triangles, not by fps.
"""
import base64, functools, http.server, io, json, os, shutil, socket, subprocess, sys, threading, time
import requests

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GECKO = os.environ.get("GECKODRIVER", "geckodriver")
HOOK = ("<script>(function(){var L=window.__sdlog=[];function p(t,a){try{L.push('['+t+'] '+Array.prototype.map.call(a,"
        "function(x){return x&&x.stack?x.stack:(typeof x==='object'?JSON.stringify(x):String(x))}).join(' ').slice(0,400))}catch(e){}}"
        "['error','warn'].forEach(function(k){var o=console[k];console[k]=function(){p('console.'+k,arguments);return o.apply(console,arguments)}});"
        "window.addEventListener('error',function(e){p('PAGE ERROR',[(e.message||'')+' @'+(e.filename||'')+':'+(e.lineno||'')])});"
        "window.addEventListener('unhandledrejection',function(e){p('PAGE ERROR',['unhandled rejection: '+(e.reason&&e.reason.stack||e.reason)])});"
        "})();</script>")

_lines = 0
def out(s):
    global _lines
    s = str(s)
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
    def do_GET(self):
        p = self.path.split("?")[0]
        if p == "/__blank":
            b = b"<!doctype html><title>blank</title>"
        elif p in ("/", "/index.html"):
            with open(os.path.join(ROOT, "index.html"), encoding="utf-8") as fh: s = fh.read()
            i = s.lower().find("<head>")
            s = s[:i + 6] + HOOK + s[i + 6:] if i >= 0 else HOOK + s
            b = s.encode("utf-8")
        else:
            return super().do_GET()
        self.send_response(200); self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)

class Server(http.server.ThreadingHTTPServer):
    request_queue_size = 256; daemon_threads = True; allow_reuse_address = True

def main():
    arg = sys.argv[1] if len(sys.argv) > 1 else "-"
    cfg = json.load(sys.stdin if arg == "-" else open(arg, encoding="utf-8"))
    W, H = cfg.get("w", 1920), cfg.get("h", 1080)
    out_dir = cfg.get("outDir", "shots"); os.makedirs(out_dir, exist_ok=True)
    srv = None
    if cfg.get("url"):
        url = cfg["url"]; origin = "/".join(url.split("/")[:3])
    else:
        sp = free_port()
        srv = Server(("127.0.0.1", sp), functools.partial(Handler, directory=ROOT))
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        origin = f"http://127.0.0.1:{sp}"; url = origin + "/" + cfg.get("path", "").lstrip("/")
    gp = free_port()
    home = os.path.expanduser("~/.cache/snowday-browsers")
    chrome_bin = os.environ.get("CHROME", os.path.join(home, "chrome-linux64", "chrome"))
    chrome_drv = os.environ.get("CHROMEDRIVER", os.path.join(home, "chromedriver-linux64", "chromedriver"))
    browser = (cfg.get("browser") or os.environ.get("SD_BROWSER") or ("chrome" if os.path.exists(chrome_bin) else "firefox")).lower()
    is_chrome = browser == "chrome"
    env = dict(os.environ, MOZ_HEADLESS_WIDTH=str(max(W, 1920) + 200), MOZ_HEADLESS_HEIGHT=str(max(H, 1080) + 300))
    if is_chrome:
        gecko = subprocess.Popen([chrome_drv, f"--port={gp}"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, env=env)
    elif (shutil.which(GECKO) or GECKO).startswith("/snap/"):
        # geckodriver from the Firefox snap runs under its own AppArmor profile and refuses signals from outside it, so
        # it is started through a shell inside the snap that stops it as soon as this script closes the pipe (or dies).
        gecko = subprocess.Popen(["snap", "run", "--shell", "firefox.geckodriver", "-c",
                                  f"/snap/firefox/current/usr/lib/firefox/geckodriver --port {gp} >/dev/null 2>&1 & G=$!; read x; kill $G"],
                                 stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, env=env)
    else:
        gecko = subprocess.Popen([GECKO, "--port", str(gp)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, env=env)
    base = f"http://127.0.0.1:{gp}"; sid = None; bad = False
    def call(method, path, body=None, timeout=120):
        r = requests.request(method, f"{base}/session/{sid}{path}", json=body if body is not None else ({} if method == "POST" else None), timeout=timeout)
        j = r.json()
        if r.status_code >= 400: raise RuntimeError(j.get("value", {}).get("message", r.text)[:300])
        return j.get("value")
    def ev(expr):
        script = ("var done=arguments[arguments.length-1];try{Promise.resolve((0,eval)(arguments[0])).then(function(v){"
                  "try{done({v:v===undefined?null:JSON.parse(JSON.stringify(v))})}catch(e){done({v:String(v)})}},"
                  "function(e){done({e:String(e&&e.stack||e)})})}catch(e){done({e:String(e&&e.stack||e)})}")
        r = call("POST", "/execute/async", {"script": script, "args": [expr]})
        if r and "e" in r: raise RuntimeError(r["e"][:300])
        return r.get("v") if r else None
    def pointer(actions, kind="mouse"):
        call("POST", "/actions", {"actions": [{"type": "pointer", "id": "p_" + kind, "parameters": {"pointerType": kind}, "actions": actions}]})
    mv = lambda x, y, d=0: {"type": "pointerMove", "duration": d, "x": int(round(x)), "y": int(round(y)), "origin": "viewport"}
    dn, up = {"type": "pointerDown", "button": 0}, {"type": "pointerUp", "button": 0}
    def cdp(cmd, params=None):
        return call("POST", "/goog/cdp/execute", {"cmd": cmd, "params": params or {}})
    def fit(w, h):
        if is_chrome:
            cdp("Emulation.setDeviceMetricsOverride", {"width": w, "height": h, "deviceScaleFactor": cfg.get("dpr", 1), "mobile": False}); return
        ww, wh = w, h
        for _ in range(4):
            call("POST", "/window/rect", {"width": ww, "height": wh})
            time.sleep(0.25)
            iw, ih = ev("[innerWidth, innerHeight]")
            if (iw, ih) == (w, h): return
            ww += w - iw; wh += h - ih
    def drain():
        nonlocal bad
        try:
            for line in ev("(window.__sdlog||[]).splice(0)") or []:
                if line.startswith("[PAGE ERROR]"): bad = True
                out(line)
        except Exception: pass
    try:
        for _ in range(80):
            try:
                if requests.get(base + "/status", timeout=1).ok: break
            except Exception: time.sleep(0.25)
        if is_chrome:
            caps = {"capabilities": {"alwaysMatch": {"browserName": "chrome", "pageLoadStrategy": "eager", "goog:chromeOptions": {
                "binary": chrome_bin,
                "args": ["--headless=new", f"--window-size={W},{H}", "--use-angle=swiftshader", "--enable-unsafe-swiftshader",
                         "--autoplay-policy=no-user-gesture-required", "--mute-audio", "--no-first-run", "--no-sandbox",
                         "--disable-dev-shm-usage", "--hide-scrollbars"] + list(cfg.get("args", []))}}}}
        else:
            caps = {"capabilities": {"alwaysMatch": {"browserName": "firefox", "pageLoadStrategy": "eager", "moz:firefoxOptions": {
                "args": ["-headless", f"--width={W}", f"--height={H}"],
                "prefs": {"webgl.force-enabled": True, "media.autoplay.default": 0, "media.autoplay.blocking_policy": 0,
                          "media.volume_scale": "0.0", "browser.cache.disk.enable": False, "dom.w3c_touch_events.enabled": 1,
                          "layout.css.devPixelsPerPx": "1.0", "ui.prefersReducedMotion": 0}}}}}
        r = requests.post(base + "/session", json=caps, timeout=120).json()
        if "sessionId" not in r.get("value", {}): raise RuntimeError("browser did not start: " + json.dumps(r)[:400])
        sid = r["value"]["sessionId"]
        call("POST", "/timeouts", {"script": 60000, "pageLoad": 60000})
        if cfg.get("seed") is not None:
            call("POST", "/url", {"url": origin + ("/__blank" if srv else "/css/style.css")})
            ev("localStorage.setItem('snowDay.v1', %s)" % json.dumps(json.dumps(cfg["seed"])))
        call("POST", "/url", {"url": url})
        fit(W, H)
        time.sleep(cfg.get("loadWait", 2500) / 1000)
        drain()
        for s in cfg.get("steps", []):
            try:
                if "wait" in s: time.sleep(s["wait"] / 1000)
                if "size" in s: fit(s["size"][0], s["size"][1])
                if "cdp" in s:
                    v = cdp(s["cdp"][0], s["cdp"][1] if len(s["cdp"]) > 1 else {})
                    if s.get("print"): out("cdp: " + json.dumps(v))
                if "eval" in s:
                    v = ev(s["eval"])
                    if s.get("print"): out("eval: " + json.dumps(v))
                if "log" in s: out(f'{s["log"]} = {json.dumps(ev(s["log"]))}')
                if "waitFor" in s:
                    t0 = time.time()
                    while not ev("!!(%s)" % s["waitFor"]):
                        if time.time() - t0 > s.get("timeout", 10000) / 1000: out("waitFor TIMEOUT: " + s["waitFor"]); break
                        time.sleep(0.2)
                if "click" in s: x, y = s["click"]; pointer([mv(x, y), dn, {"type": "pause", "duration": 60}, up])
                if "touch" in s: x, y = s["touch"]; pointer([mv(x, y), dn, {"type": "pause", "duration": 60}, up], "touch")
                if "drag" in s:
                    (x1, y1), (x2, y2) = s["drag"]; n = s.get("steps", 12); a = [mv(x1, y1), dn]
                    for i in range(1, n + 1): a.append(mv(x1 + (x2 - x1) * i / n, y1 + (y2 - y1) * i / n, s.get("stepMs", 30)))
                    pointer(a + [up])
                if "down" in s: pointer([mv(*s["down"]), dn])
                if "move" in s: pointer([mv(*s["move"])])
                if "up" in s: pointer([mv(*s["up"]), up])
                if "key" in s:
                    K = {"ArrowLeft": "\ue012", "ArrowUp": "\ue013", "ArrowRight": "\ue014", "ArrowDown": "\ue015", "Enter": "\ue007",
                         "Escape": "\ue00c", "Tab": "\ue004", "Backspace": "\ue003", "Shift": "\ue008", " ": " ", "Space": " "}
                    k = K.get(s["key"], s["key"])
                    call("POST", "/actions", {"actions": [{"type": "key", "id": "kb", "actions": [
                        {"type": "keyDown", "value": k}, {"type": "pause", "duration": s.get("hold", 40)}, {"type": "keyUp", "value": k}]}]})
                if "shot" in s:
                    data = base64.b64decode(call("GET", "/screenshot"))
                    f = os.path.join(out_dir, s["shot"])
                    if s["shot"].lower().endswith((".jpg", ".jpeg")):
                        from PIL import Image
                        Image.open(io.BytesIO(data)).convert("RGB").save(f, quality=s.get("quality", 82))
                    else:
                        with open(f, "wb") as fh: fh.write(data)
                    out("shot: " + f)
            except Exception as e:
                out(f"[STEP ERROR] {json.dumps(s)[:80]}: {e}"); bad = True
            drain()
    finally:
        try:
            if sid: requests.delete(f"{base}/session/{sid}", timeout=20)
        except Exception: pass
        try:
            if gecko.stdin: gecko.stdin.close()
            else: gecko.terminate()
            gecko.wait(8)
        except Exception: pass
        if srv: srv.shutdown()
    sys.exit(1 if bad else 0)

if __name__ == "__main__":
    main()
