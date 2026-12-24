#!/usr/bin/env python3
"""Does the test driver (driver.py) notice a broken run? Feeds it pages and runs that are broken on purpose. Each one is a run of its own
that must end with "RESULT fail", an exit code that is not 0, and the right words. A few healthy ones must pass.

Usage:  python3 tools/qa/selftest.py [case ...]      (python3 tools/qa/run.py selftest does the same)   About half a minute."""
import concurrent.futures, json, os, shutil, signal, subprocess, sys, tempfile, time
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import shot
from qa import driver

GL = """var c=document.createElement('canvas');c.id='view';c.width=640;c.height=360;c.style.cssText='position:fixed;inset:0;width:100%;height:100%';document.body.prepend(c);
var gl=c.getContext('webgl');function part(x,r,g,b){gl.enable(gl.SCISSOR_TEST);gl.scissor(x,0,320,360);gl.clearColor(r,g,b,1);gl.clear(gl.COLOR_BUFFER_BIT)}"""
LOOP = "(function draw(){if(gl){%s}requestAnimationFrame(draw)})();window.ready=true;"
SCENE = GL + LOOP % "part(0,.2,.5,.9);part(320,.9,.9,1)"
CARD = "<div style='position:fixed;left:40%;top:40%;padding:30px;background:#c33;color:#fff'>a card</div><button autofocus>Go</button>"
PAGES = {
    "good": f"<p>hello</p>{CARD}<script>{SCENE}</script>",
    "throws": "<script>window.ready=true;throw new Error('broken on load')</script>",
    "rejects": "<script>window.ready=true;Promise.reject(new Error('nobody caught me'))</script>",
    "says": "<script>window.ready=true;console.error('something is wrong',{code:7})</script>",
    "script404": "<script src='js/nowhere.js'></script><script>window.ready=true</script>",
    "outside": "<img src='http://nowhere.invalid/x.png'><script>window.ready=true</script>",
    "black": f"{CARD}<script>{GL}{LOOP % 'part(0,0,0,0);part(320,0,0,0)'}</script>",
    "empty": f"{CARD}<script>window.ready=true</script>",
    "lost": f"<script>{SCENE}setTimeout(function(){{gl.getExtension('WEBGL_lose_context').loseContext()}},300)</script>",
    "freed": f"<script>{SCENE}var t=document.createElement('canvas').getContext('webgl');t.getExtension('WEBGL_lose_context').loseContext()</script>",
    "nogl": f"<script>{SCENE}</script>",
    "never": "<p>still loading</p><script>console.log('waiting for the snow');window.hung=new Promise(function(){})</script>",
}
def page(name, **more):
    """A browser on one of the pages above, with our own small site around it."""
    d = more.pop("root", None) or tempfile.mkdtemp(prefix="sd-self-", dir=os.environ["SD_SELF"])
    for n, body in PAGES.items():
        with open(os.path.join(d, n + ".html"), "w", encoding="utf-8") as fh: fh.write(f"<!doctype html><meta charset=utf-8><link rel=icon href=data:,><title>{n}</title><body>{body}")
    with open(os.path.join(d, "index.html"), "w", encoding="utf-8") as fh: fh.write("<!doctype html><head></head><link rel=icon href=data:,><title>first</title><body>first")
    return driver.Browser({"w": 800, "h": 450, "root": d, "path": name + ".html", **more})
# Times here are only limits for a computer that is very busy: a healthy step ends as soon as it is done, and nothing is judged by how long it took.
def ready(b): return b.wait_for("window.ready", 90)
def heard(b, secs=30):
    """Until the driver has something to report (it ends at once then)."""
    until(lambda: (b.listen(), b.told)[1], secs)
def simple(name, scene=0, broken=True, **more):
    """Opens a page. scene: the seconds in which a 3D picture must be there. broken: the page has a fault to wait for."""
    with page(name, **more) as b:
        ready(b)
        if scene: b.scene("the hill", scene)
        heard(b) if broken else time.sleep(.6)

# ---------- the cases: a function, and the words the run must say (None = the run must pass) ----------
def good():
    with page("good", expect=[["never seen", "to see the note about it"]]) as b:
        ready(b); b.scene("the hill", 60); driver.check(b.ev("document.activeElement.textContent") == "Go", "the focus stays")
        driver.check(not b.ev("document.querySelector('[data-sd-off],[data-sd-up],#sdAlone')"), "the page is left as it was")
        assert not shot.in_memory(b.tmp) and os.path.dirname(b.tmp) == tempfile.gettempdir() and os.listdir(b.tmp), "the profile is on a disk"
        for w in ("downloads",): assert os.path.isdir(os.path.join(b.tmp, w))
        b.ev("(function(){var a=document.createElement('a');a.href='data:text/plain,hi';a.download='hi.txt';document.body.append(a);a.click();a.remove()})()")
        t0 = time.time()
        while not os.path.exists(os.path.join(b.downloads, "hi.txt")) and time.time() - t0 < 60: time.sleep(.1)
        driver.check(os.path.exists(os.path.join(b.downloads, "hi.txt")), "downloads land in the browser's own folder"); tmp = b.tmp
    driver.check(not os.path.exists(tmp), "the folder is gone afterwards")
def declared():
    with page("says", expect=[["something is wrong", "this page says so on purpose"]]) as b: ready(b)
def other_declared():
    with page("says", expect=[["another thing", "only that one"]]) as b: ready(b)
def leaves():
    with page("good") as b:
        ready(b); b.ev("console.error('last words'),location.href='empty.html',0"); b.wait_for("document.title==='empty'", 60)
def second_tab():
    with page("good") as b:
        ready(b); b.tab("new"); ready(b); b.ev("gl.getExtension('WEBGL_lose_context').loseContext(),0"); heard(b); b.tab(0)
def page404():
    with page("gone") as b: heard(b)
def missed():
    with page("never") as b: b.wait_for("window.ready", 1, "the snow")
def missed_ignored():
    with page("never") as b:
        if not b.wait_for("window.ready", 1): print("never mind")
def promise():
    with page("never") as b: b.wait_for("window.hung", 2, "the promise")
def promise_ev():
    with page("never", evSecs=2) as b: b.ev("window.hung")
def maybe():
    with page("never") as b: driver.check(not b.maybe("window.ready", 1), "no is a fine answer")
def kill_browser(b):
    for p, when in shot.family(b.mine).items():
        if p != b.proc.pid: shot.send(p, when, signal.SIGKILL)      # all but the guard
def killed():
    with page("good") as b: ready(b); kill_browser(b); b.ev("1")
def killed_quietly():
    b = page("good"); ready(b); kill_browser(b)
    try: b.ev("1")
    except Exception: b.close()
    simple("good", broken=False)      # a new browser, as if nothing had happened
def killed_at_end():
    with page("good") as b: ready(b); kill_browser(b)
def crash():
    with page("good") as b:
        ready(b); first = b.call("GET", "/window"); b.tab("new"); b.crash_tab(); b.call("POST", "/window", {"handle": first}); driver.check(b.ev("window.ready"), "the other tab lives")
def early_exit(): simple("says"); sys.exit(0)
def with_reason(): sys.exit("I give up")
def breaks(): simple("good", broken=False); raise ValueError("a mistake in the test")
def nothing(): pass
def hold():
    """Waits to be killed; says first where its things are, and which of them stay for as long as the browser does (Chrome ends and starts
    its helpers as it likes). With the word "stdin" it ends when whoever started it is gone."""
    b = page("good"); ready(b); trunk = {b.proc.pid, b.browser_pid} | {p for p in b.mine if parent(p) == b.proc.pid and b"chromedriver" in args_of(p)}
    print("HOLD " + json.dumps([shot.family(b.mine), b.tmp, {p: shot.born(p) for p in trunk if p}]), flush=True); sys.stdin.read() if "stdin" in sys.argv else time.sleep(600)
def args_of(pid):
    try:
        with open(f"/proc/{pid}/cmdline", "rb") as fh: return fh.read()
    except OSError: return b""
def parent(pid):
    try:
        with open(f"/proc/{pid}/stat") as fh: return int(fh.read().rsplit(")", 1)[1].split()[1])
    except OSError: return 0
CASES = {
    "good": (good, None), "declared": (declared, None), "maybe": (maybe, None), "outside": (lambda: simple("outside", broken=False), None), "crash_tab": (crash, None), "freed": (lambda: simple("freed", 60, broken=False), None),
    "throws": (lambda: simple("throws"), "broken on load"), "rejects": (lambda: simple("rejects"), "nobody caught me"), "console": (lambda: simple("says"), "something is wrong"),
    "other_declared": (other_declared, "something is wrong"), "script404": (lambda: simple("script404"), "[request] 404"), "page404": (page404, "[request] 404"),
    "leaves": (leaves, "last words"), "black": (lambda: simple("black", 2), "one single colour"), "empty": (lambda: simple("empty", 2), "no 3D picture on the page"),
    "lost": (lambda: simple("lost"), "3D picture was lost"), "nogl": (lambda: simple("nogl", args=["--disable-3d-apis"]), "gave no 3D picture"), "second_tab": (second_tab, "3D picture was lost"),
    "missed": (missed, "in vain for the snow"), "missed_ignored": (missed_ignored, "waiting for the snow"), "promise": (promise, "in vain for the promise"), "promise_ev": (promise_ev, "script timeout"),
    "killed": (killed, "the browser stopped working"), "killed_quietly": (killed_quietly, "the browser stopped working"), "killed_at_end": (killed_at_end, "the browser stopped working"),
    "early_exit": (early_exit, "something is wrong"), "with_reason": (with_reason, "I give up"), "breaks": (breaks, "a mistake in the test"), "nothing": (nothing, "nothing was checked"),
}

# ---------- the run of all cases ----------
def ran(cmd, env, **k):
    r = subprocess.run(cmd, capture_output=True, text=True, env=env, timeout=600, **k); return r.returncode, r.stdout + r.stderr, (r.stdout.strip().split("\n") or [""])[-1]
def case(name, env):
    words = CASES[name][1]; code, said, last = ran([sys.executable, os.path.abspath(__file__), "--case", name], env)
    good = (code == 0 and last.startswith("RESULT pass ")) if words is None else (code == 1 and last.startswith("RESULT fail ") and words in said)
    return good, f"{name}: " + ("passes" if words is None else f"fails, and says “{words}”"), said
def until(f, secs=90):
    t0 = time.time()
    while not (yes := f()) and time.time() - t0 < secs: time.sleep(.1)
    return yes
alive = lambda mine: [p for p, b in mine.items() if shot.born(p) == b]
def cut_off(env):
    """kill -9 on a run: nothing of it stays. And when its guard is killed as well: the browser's own end removes everything."""
    p = subprocess.Popen([sys.executable, os.path.abspath(__file__), "--case", "hold"], stdout=subprocess.PIPE, text=True, env=env)
    for line in p.stdout:
        if line.startswith("HOLD "): break
    mine, tmp, _ = json.loads(line[5:]); mine = {int(k): v for k, v in mine.items()}; p.kill(); p.wait(); p.stdout.close()
    return len(mine) > 3 and until(lambda: not alive(mine) and not os.path.exists(tmp)), f"killed run: its {len(mine)} processes and its folder are gone", ""
def guard_gone(env):
    b = shot.Browser({"root": env["SD_SELF"], "path": "nothing.html"}); mine, tmp = shot.family(b.mine), b.tmp; b.proc.kill(); b.close()
    return len(mine) > 3 and not alive(mine) and not os.path.exists(tmp), "a killed guard: close() cleans up in its place", ""
def decoys(env):
    """Processes of others that look like ours stay alive (decoys.py; with a database only when that is run by itself)."""
    code, said, last = ran([sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), "decoys.py"), "--no-db"], env)
    return code == 0 and last.startswith("RESULT pass"), "nobody else's process is stopped (decoys.py --no-db)", said
BY_NAME = """
def by_name(roots):
    # BROKEN ON PURPOSE: also everything that is called chrome or php. Fenced in: only processes that carry this one test's folder in their
    # environment, so that nothing outside the test can be hit.
    out = family(roots)
    for d in os.listdir("/proc"):
        try:
            if not d.isdigit() or int(d) == os.getpid(): continue
            with open(f"/proc/{d}/environ", "rb") as fh: ours = b"SD_SELF=" + os.environ["SD_SELF"].encode() + b"\\0" in fh.read()
            with open(f"/proc/{d}/cmdline", "rb") as fh: name = os.path.basename(fh.read().split(b"\\0")[0])
            if ours and name in (b"chrome", b"php"): out[int(d)] = born(int(d))
        except OSError: pass
    return out
"""
def by_name(env):
    """The decoys must notice a driver that stops programs by their name: a copy of the driver, broken in that way."""
    d = tempfile.mkdtemp(prefix="broken-", dir=env["SD_SELF"]); here = os.path.dirname(os.path.abspath(__file__)); os.makedirs(os.path.join(d, "tools", "qa"))
    for f in ("driver.py", "selftest.py", "decoys.py"): shutil.copy(os.path.join(here, f), os.path.join(d, "tools", "qa", f))
    with open(os.path.join(shot.ROOT, "tools", "shot.py"), encoding="utf-8") as fh: code = fh.read()
    at, right = code.index("def send(pid, when, sig):"), "known.update(family(known))"
    if right not in code[at:]: return False, "the place in shot.py where stop() finds its processes has changed: mend by_name() in selftest.py", ""
    broken = code[at:].replace(right, "known.update(by_name(known))")
    with open(os.path.join(d, "tools", "shot.py"), "w", encoding="utf-8") as fh: fh.write(code[:at] + BY_NAME.lstrip() + "\n" + broken)
    code, said, last = ran([sys.executable, os.path.join(d, "tools", "qa", "decoys.py"), "--no-db"], env)
    return code == 1 and last.startswith("RESULT fail") and "Stopped from outside: stand-in chrome, process" in said and "signal 15 from process" in said, "a driver that stops programs by name is found out by the decoys", said
def swept(env):
    """Old folders: only ours, only without a living guard, only older than 30 minutes."""
    top = tempfile.gettempdir(); want = {}
    for name, note, minutes in (("old", {"pid": 2 ** 22 + 1, "born": "1"}, 31), ("new", {"pid": 2 ** 22 + 1, "born": "1"}, 5), ("alive", {"pid": os.getpid(), "born": shot.born(os.getpid())}, 31), ("strange", None, 31), ("used", {"pid": 2 ** 22 + 1, "born": "1"}, 31)):
        d = tempfile.mkdtemp(prefix=f"snowday-browser-{name}", dir=top); want[name] = d
        if note:
            with open(os.path.join(d, shot.NOTE), "w") as fh: json.dump(note, fh)
        # its user first: the browsers of the other cases sweep too, in this same folder
        if name == "used": user = subprocess.Popen(["sleep", "600"], env={**os.environ, "HERE": d}); until(lambda: d.encode() in open(f"/proc/{user.pid}/environ", "rb").read())
        os.utime(d, (time.time() - minutes * 60,) * 2)
    try: until(lambda: want["used"].encode() in open(f"/proc/{user.pid}/environ", "rb").read()); shot.sweep(); left = [n for n, d in want.items() if os.path.isdir(d)]
    finally:
        user.kill(); user.wait()
        for d in want.values(): shutil.rmtree(d, ignore_errors=True)
    return left == ["new", "alive", "strange", "used"], f"the sweep removes only what is surely ours and dead (left: {', '.join(left)})", ""
def steps(env, name, steps, code, words, **cfg):
    """tools/shot.py on the command line."""
    d = tempfile.mkdtemp(dir=env["SD_SELF"])
    with open(os.path.join(d, "index.html"), "w", encoding="utf-8") as fh: fh.write(f"<!doctype html><head></head><link rel=icon href=data:,><body>{PAGES['good']}")
    f = os.path.join(d, f"self-{name}.json")
    with open(f, "w", encoding="utf-8") as fh: json.dump({"w": 800, "h": 450, "root": d, "outDir": d, "loadWait": 300, "steps": steps, **cfg}, fh)
    got, said, last = ran([sys.executable, os.path.join(shot.ROOT, "tools", "shot.py"), f], env)
    with open(os.path.join(driver.OUT, f"self-{name}.json"), encoding="utf-8") as fh: ok = json.load(fh)["ok"]
    return got == code and last.startswith("RESULT " + ("fail" if code else "pass")) and words in said and ok == (not code), f"shot.py, {name}: exit {code}", said
IN = "var L=window.L=[];['pointerdown','keydown','touchmove'].forEach(function(k){addEventListener(k,function(e){L.push(k+' '+(e.pointerType||e.key||e.touches.length)+(e.shiftKey?' shift':'')+(e.ctrlKey?' ctrl':''))},true)});"
SHOT = [("steps", [{"waitFor": "window.ready", "timeout": 90000}, {"shot": "a.png"}, {"scene": "the hill"}, {"key": "Shift+Tab"}, {"key": "Control+z"}, {"pen": [[200, 200], [240, 220]]}, {"fingers": [[[100, 200], [200, 200]], [[80, 200], [260, 200]]], "steps": 3},
            {"assert": "['pointerdown pen','keydown Tab shift','keydown z ctrl','touchmove 2'].every(x=>L.includes(x))", "say": "every kind of input arrived"}, {"assert": "Math.abs(Math.random()-0.01170582)<1e-6||window.R===undefined"},
            {"assert": "new Date().getFullYear()===2026&&Date.now()===Date.now()&&matchMedia('(prefers-reduced-motion:reduce)').matches&&matchMedia('(prefers-contrast:more)').matches"},
            {"eval": "fetch('/index.html').then(()=>1)"}, {"offline": True}, {"eval": "fetch('/index.html?2').then(()=>{throw 'online'},()=>1)"}, {"offline": False}, {"reload": True}, {"waitFor": "window.ready", "timeout": 90000}, {"tab": "new"}, {"waitFor": "window.ready", "timeout": 90000}, {"tab": 0}, {"assert": "window.ready"}],
         0, "", {"inject": IN, "random": 7, "now": "2026-12-24T15:00:00", "reducedMotion": True, "contrast": True, "expect": [["ERR_INTERNET_DISCONNECTED", "offline for a moment"]]}),
        ("console-error", [{"eval": "console.error('on purpose'),0"}], 1, "on purpose", {}), ("wait-for", [{"waitFor": "false", "timeout": 500}], 1, "waitFor TIMEOUT: false", {}),
        ("thrown", [{"eval": "setTimeout(()=>{window.gone=1;throw new Error('thrown later')}),0"}, {"waitFor": "window.gone", "timeout": 60000}], 1, "thrown later", {}), ("assert", [{"assert": "1===2", "say": "sums"}], 1, "not true: sums", {}),
        ("black-picture", [{"eval": "window.part=function(){gl.disable(gl.SCISSOR_TEST);gl.clearColor(0,0,0,1);gl.clear(gl.COLOR_BUFFER_BIT)},new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(1)))))"}, {"shot": "b.png"}], 1, "one single colour", {})]

def main():
    want = sys.argv[1:]
    with tempfile.TemporaryDirectory(prefix="sd-self-") as d:
        env = dict(os.environ, SD_SELF=d); env.pop("SD_STOP_WITH_STDIN", None)
        jobs = {n: (lambda n=n: case(n, env)) for n in CASES}
        jobs.update(killed_run=lambda: cut_off(env), killed_guard=lambda: guard_gone(env), sweep=lambda: swept(env), decoys=lambda: decoys(env), by_name=lambda: by_name(env))
        jobs.update({"shot-" + n: (lambda n=n, s=s, c=c, w=w, m=m: steps(env, n, s, c, w, **m)) for n, s, c, w, m in SHOT})
        if shot.in_memory("/tmp"): jobs["tmp"] = lambda: (lambda r: (r[0], "with TMPDIR=/tmp in memory: " + r[1], r[2]))(case("good", {**env, "TMPDIR": "/tmp"}))
        if any(w not in jobs for w in want): sys.exit(f"{__doc__}\nCases: {', '.join(jobs)}")
        t0 = time.time()
        with concurrent.futures.ThreadPoolExecutor(max(2, min(4, (os.cpu_count() or 2) // 4))) as pool:      # that many browsers at a time
            for f in [pool.submit(j) for n, j in jobs.items() if not want or n in want]:
                good, what, said = f.result(); driver.check(good, what); print(("ok    " if good else "FAIL  ") + what + ("" if good else "\n" + "\n".join("      | " + x[:300] for x in said.strip().split("\n")[-12:])), flush=True)
        print(f"{time.time() - t0:.0f} s")

if __name__ == "__main__":
    if sys.argv[1:2] == ["--case"]: driver.main({"hold": hold, **{n: c[0] for n, c in CASES.items()}}[sys.argv[2]])
    else: driver.main(main)
