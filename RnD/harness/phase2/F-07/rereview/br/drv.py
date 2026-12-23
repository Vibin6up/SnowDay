"""Review driver: real headless Chrome tabs (chromedriver window/new type=tab) on a served clone."""
import sys, json, time, subprocess, threading, functools, os, importlib.util, requests, base64

H = os.path.expanduser("~/.cache/snowday-browsers")

class Sess:
    def __init__(self, root, extra_args=()):
        self.root = os.path.abspath(root)
        sp = importlib.util.spec_from_file_location("shot", self.root + "/tools/shot.py")
        shot = importlib.util.module_from_spec(sp); sp.loader.exec_module(shot)
        self.port = shot.free_port()
        self.srv = shot.Server(("127.0.0.1", self.port), functools.partial(shot.Handler, directory=self.root))
        # shot.Handler reads ROOT from the module for index.html: it is this clone's root
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.O = f"http://127.0.0.1:{self.port}"
        gp = shot.free_port()
        self.drv = subprocess.Popen([H + "/chromedriver-linux64/chromedriver", f"--port={gp}"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        time.sleep(1.5)
        self.B = f"http://127.0.0.1:{gp}/session"
        args = ["--headless=new", "--window-size=1366,600", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--mute-audio",
                "--no-first-run", "--no-sandbox", "--disable-dev-shm-usage"] + list(extra_args)
        r = requests.post(self.B, json={"capabilities": {"alwaysMatch": {"browserName": "chrome", "pageLoadStrategy": "eager",
              "goog:chromeOptions": {"binary": H + "/chrome-linux64/chrome", "args": args}}}}).json()
        self.sid = r["value"]["sessionId"]
        self.call("POST", "/timeouts", {"script": 120000, "pageLoad": 60000})
        self.A = self.call("GET", "/window")
        self.fails = 0
        self.LOG = []

    def call(self, m, p, b=None):
        j = requests.request(m, f"{self.B}/{self.sid}{p}", json=b if b is not None else ({} if m == "POST" else None), timeout=180).json()["value"]
        if isinstance(j, dict) and "error" in j: raise RuntimeError(j["message"][:400])
        return j
    def ev(self, x):
        r = self.call("POST", "/execute/async", {"script": "var d=arguments[arguments.length-1];Promise.resolve().then(()=>(0,eval)(arguments[0])).then(v=>d({v:v===undefined?null:v}),e=>d({e:String(e&&e.stack||e)}))", "args": [x]})
        if "e" in r: raise RuntimeError(r["e"][:600])
        return r["v"]
    def tab(self): return self.call("POST", "/window/new", {"type": "tab"})["handle"]
    def win(self): return self.call("POST", "/window/new", {"type": "window"})["handle"]
    def to(self, h): self.call("POST", "/window", {"handle": h})
    def close(self): self.call("DELETE", "/window")
    def go(self, p="/index.html", w=2.5):
        self.call("POST", "/url", {"url": self.O + p})
        if "blank" in p: time.sleep(w); return
        t0 = time.time()
        while time.time() - t0 < 90:   # the machine is shared and busy: wait for the game, not for a fixed time
            try:
                if self.ev("!!(window.SD&&SD.save&&SD.App&&SD.UI&&document.readyState==='complete')"): break
            except Exception: pass
            time.sleep(.3)
        time.sleep(min(w, 1.0))
    def cdp(self, cmd, params=None): return self.call("POST", "/goog/cdp/execute", {"cmd": cmd, "params": params or {}})
    def shot(self, path):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        open(path, "wb").write(base64.b64decode(self.call("GET", "/screenshot")))
    def errs(self):
        e = self.ev("(window.__sdlog||[]).filter(x=>/PAGE ERROR|console.error/.test(x))"); self.LOG.extend(e); return e
    def store(self, d, extra={}, clear=True):
        self.go("/__blank", .2)
        if clear: self.ev("localStorage.clear()")
        for k, v in dict({"snowDay.v1": d if isinstance(d, str) else json.dumps(d)}, **extra).items():
            self.ev("localStorage.setItem(%s,%s)" % (json.dumps(k), json.dumps(v)))
    def ok(self, n, c, info=""):
        self.fails += not c; print("PASS" if c else "FAIL", n, info, flush=True); return c
    def pick(self, i=0): self.ev(f"SD.save.player=SD.save.players[{i}];1")
    def disk(self): return self.ev("JSON.parse(localStorage.getItem('snowDay.v1'))")
    def end(self):
        try: requests.delete(f"{self.B}/{self.sid}", timeout=20)
        except Exception: pass
        self.drv.terminate(); self.srv.shutdown()

def pl(i, c=100, **k):
    return dict({"id": "p%d" % i, "name": "Kid%d" % i, "grade": 3, "coins": c, "created": 1}, **k)
