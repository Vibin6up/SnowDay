#!/usr/bin/env python3
"""Clean-up stops only what the driver itself started. This starts other programs of the same user that look like ours, lets driver runs
fail in several ways beside them, and then looks whether every one of the others is still the same living process.

Usage:  python3 tools/qa/decoys.py            all decoys (a database of its own takes a minute: server/dev.py with a name of its own)
        python3 tools/qa/decoys.py --no-db    without the database (part of tools/qa/selftest.py, so of every "npm run verify")

Decoys
  stand-ins   small programs called "chrome" and "php", with command lines like ours. They never end by themselves, and write down who
              sent them a signal: the surest witnesses
  real ones   "php -S" in our own process group and in a group of its own; Chrome through the same launcher, with a profile folder named
              like ours; a driver run of "somebody else"; a MariaDB of another SNOWDAY_DEV_NAME. The computer's own MariaDB is only looked at
Only processes that live as long as the program does are watched, by number AND start time, written down at the start: PHP and its
workers, the browser itself, its driver and its guard. Chrome ends and starts its helpers (an idle page's renderer after some 20 seconds)
as it likes; those are counted in a note and prove nothing. A real decoy that crashed by itself is a note too. The first failure ends the test.
selftest.py runs this once more with a driver that stops programs by name: that must fail here."""
import ctypes, json, os, shutil, signal, socket, subprocess, sys, tempfile, time
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import shot
from qa import driver
from qa.selftest import until

HERE, QUIET = os.path.dirname(os.path.abspath(__file__)), {"stdin": subprocess.DEVNULL, "stdout": subprocess.DEVNULL, "stderr": subprocess.DEVNULL}
class Enough(Exception): pass
def say(yes, what):
    driver.check(yes, what); print(("ok    " if yes else "FAIL  ") + what, flush=True)
    if not yes: raise Enough
def one(pid): return {pid: shot.born(pid)}
LIBC = ctypes.CDLL(None)
def with_us(sig=signal.SIGTERM):
    """However this test ends, its decoys end too (PR_SET_PDEATHSIG)."""
    return lambda: LIBC.prctl(1, int(sig), 0, 0, 0)
STAND_IN = """import os, signal, sys
all_ = {signal.SIGTERM, signal.SIGINT, signal.SIGHUP, signal.SIGQUIT, signal.SIGUSR1, signal.SIGUSR2}
signal.pthread_sigmask(signal.SIG_BLOCK, all_); open(sys.argv[1] + ".up", "w").close()
s = signal.sigwaitinfo(all_)
try: who = open(f"/proc/{s.si_pid}/cmdline", "rb").read().replace(b"\\0", b" ").decode("utf-8", "replace")[:150]
except OSError: who = "gone by now"
open(sys.argv[1], "w").write(f"signal {s.si_signo} from process {s.si_pid} ({who})")"""
# A real program that ends on one of these has crashed: nobody sends them to stop something.
CRASH = {-s for s in (signal.SIGSEGV, signal.SIGABRT, signal.SIGTRAP, signal.SIGBUS, signal.SIGILL, signal.SIGFPE)}

def databases():
    """Every MariaDB or MySQL server of another user (the computer's own)."""
    out = {}
    for d in os.listdir("/proc"):
        try:
            if d.isdigit() and os.stat(f"/proc/{d}").st_uid != os.getuid() and open(f"/proc/{d}/comm").read().strip() in ("mariadbd", "mysqld"): out[int(d)] = shot.born(int(d))
        except OSError: pass
    return out
def answers(port):
    try: socket.create_connection(("127.0.0.1", port), 2).close(); return True
    except OSError: return False

def main():
    others, started, helpers, d = {}, {}, {}, tempfile.mkdtemp(prefix="sd-self-")
    # others: name -> {process: start time}; started: name -> its Popen; helpers: Chrome's own, only for the note at the end
    os.environ["SD_SELF"] = d; env = dict(os.environ); name = f"decoy{os.getpid()}"
    dev = lambda cmd: subprocess.run([sys.executable, os.path.join(shot.ROOT, "server", "dev.py"), cmd], env=dict(env, SNOWDAY_DEV_NAME=name), capture_output=True, text=True)
    want_db = "--no-db" not in sys.argv; db = False
    def ended():
        """What has gone since the start, and must not have. A crash of its own is said and then no longer watched."""
        gone = []
        for k, v in list(others.items()):
            lost = [p for p, b in v.items() if shot.born(p) != b]
            if not lost: continue
            if k == "the computer's own database":      # we may not signal another user's programs at all: its owner restarted it
                print(f"      note: {k} was stopped or restarted by its owner", flush=True); del others[k]; continue
            p = started.get(k); code = p.poll() if p else None; note = os.path.join(d, k.replace(" ", "-"))
            if code is not None and (code in CRASH or 0 < code < 128) and not k.startswith("stand-in"):
                print(f"      note: {k} ended by itself (exit code {code}); it is no longer watched", flush=True); del others[k]; continue
            how = open(note).read() if k.startswith("stand-in") and os.path.exists(note) else f"exit code {code}" if code is not None else "nobody saw how"
            gone.append(f"{k}, process {', '.join(map(str, lost))}: {how}")
        return gone
    def still(what, yes=True):
        gone = ended(); say(yes and not gone, what + ("" if not gone else ". Stopped from outside: " + "; ".join(gone)))
    try:
        for k, args in (("stand-in chrome", ["--headless=new", f"--user-data-dir={d}/snowday-browser-decoy01"]), ("stand-in chromedriver", ["--port=1", f"{d}/snowday-browser-decoy02"]), ("stand-in php", ["-S", "127.0.0.1:1", "dev-router.php"])):
            note = os.path.join(d, k.replace(" ", "-"))
            p = started[k] = subprocess.Popen([k.split()[1], "-c", STAND_IN, note, *args], executable=sys.executable, env=env, preexec_fn=with_us(signal.SIGKILL), **QUIET)
            say(until(lambda: os.path.exists(note + ".up")), f"{k} stands"); others[k] = one(p.pid)
        if shutil.which("php"):
            for k, own in (("php -S in our process group", False), ("php -S in a group of its own", True)):
                port = shot.free_port(); p = started[k] = subprocess.Popen(["php", "-S", f"127.0.0.1:{port}", "-t", d], env=dict(env, PHP_CLI_SERVER_WORKERS="2"), start_new_session=own, preexec_fn=with_us(), **QUIET)
                say(until(lambda: answers(port)), f"{k} answers"); others[k] = shot.family(one(p.pid))
        else: print("      not tested: php is not installed")
        if want_db:
            db = True; r = dev("up")
            pid = next((int(x) for x in os.listdir("/proc") if x.isdigit() and f"/{name}/data".encode() in read(f"/proc/{x}/cmdline") and b"mariadbd" in read(f"/proc/{x}/cmdline")), None)
            if pid: others[f"MariaDB of SNOWDAY_DEV_NAME={name}"] = one(pid)
            say(r.returncode == 0 and pid, "the database decoy runs" + ("" if r.returncode == 0 else ": " + (r.stdout + r.stderr)[-400:]))
        chrome = os.environ.get("CHROME", os.path.expanduser("~/.cache/snowday-browsers/chrome-linux64/chrome")); profile = os.path.join(d, "snowday-browser-decoy00")
        k = "Chrome, same launcher"
        p = started[k] = subprocess.Popen([chrome, "--headless=new", "--no-sandbox", "--no-first-run", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--remote-debugging-port=0", f"--user-data-dir={profile}", "about:blank"], env=dict(env, TMPDIR=d), preexec_fn=with_us(), **QUIET)
        say(until(lambda: os.path.exists(os.path.join(profile, "DevToolsActivePort"))), f"{k} runs"); others[k] = one(p.pid); helpers.update(shot.family(one(p.pid)))
        k = "somebody else's driver run"
        p = started[k] = subprocess.Popen([sys.executable, os.path.join(HERE, "selftest.py"), "--case", "hold", "stdin"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, env=env)
        line = next((x for x in p.stdout if x.startswith("HOLD ")), "HOLD [{}, null, {}]"); whole, _, trunk = json.loads(line[5:])
        others[k] = {**{int(x): b for x, b in trunk.items()}, **one(p.pid)}; helpers.update({int(x): b for x, b in whole.items()})
        say(len(others[k]) == 4, f"{k} runs: itself, its guard, its chromedriver and its browser")
        others["the computer's own database"] = databases()
        if not others["the computer's own database"]: print("      not tested: no database of another user runs here"); del others["the computer's own database"]
        helpers = {p: b for p, b in helpers.items() if not any(p in v for v in others.values())}
        for k, v in others.items(): print(f"      watched: {k}: {len(v)}")
        still("all stand at the start")

        run = lambda case: subprocess.run([sys.executable, os.path.join(HERE, "selftest.py"), "--case", case], env=env, capture_output=True, timeout=600).returncode
        for case, what in (("throws", "a run whose page is broken"), ("killed_quietly", "a run whose browser is killed midway"), ("breaks", "a run that breaks in the middle"), ("missed", "a run whose wait runs out")):
            code = run(case); still(f"{what} ends with 1 (got {code}) and leaves all others alone", code == 1)
        mine = subprocess.Popen([sys.executable, os.path.join(HERE, "selftest.py"), "--case", "hold"], stdout=subprocess.PIPE, text=True, env=env)
        line = next((x for x in mine.stdout if x.startswith("HOLD ")), "HOLD [{}, null, {}]")
        procs = {int(k): v for k, v in json.loads(line[5:])[0].items()}; mine.kill(); mine.wait(); mine.stdout.close()
        still(f"a run ended with kill -9: its own {len(procs)} processes go, all others stay", bool(procs) and until(lambda: not any(shot.born(p) == b for p, b in procs.items())))
        b = shot.Browser({"root": d, "path": "x.html"}); b.proc.kill(); b.close(); still("a guard that was killed: all others stay")

        # numbers that belong to somebody else by now
        for k, v in list(others.items()):
            if k in started: shot.stop({next(iter(v)): "1"}, os.path.join(d, "none"))
        still("a process number that was handed on to another program is left alone")
        own = "php -S in a group of its own"
        if own in others:
            home = os.path.join(d, "dev"); os.mkdir(home)
            with open(os.path.join(home, "state.json"), "w") as fh: json.dump({"web_pid": started[own].pid}, fh)
            driver.stop_dev_web(home); still("an old state.json of server/dev.py that names somebody else's PHP: left alone")
        n = sum(shot.born(p) != b for p, b in helpers.items())
        if n: print(f"      note: {n} of {len(helpers)} helpers of the two decoy browsers have ended meanwhile, as Chrome does with them")
    except Enough: pass
    finally:      # our decoys, by the handles we hold
        for k, p in started.items():
            whole = shot.family(one(p.pid)) if p.poll() is None else {}
            if p.stdin:
                p.stdin.close()      # its own guard clears up after it
                try: p.wait(60)
                except subprocess.TimeoutExpired: p.kill(); p.wait()
                p.stdout.close(); until(lambda: not any(shot.born(x) == b for x, b in whole.items())); continue
            for pid, when in reversed(whole.items()): shot.send(pid, when, signal.SIGTERM)
            try: p.wait(30)
            except subprocess.TimeoutExpired: p.kill(); p.wait()
        if db:
            r = dev("down"); pids = [p for k, v in others.items() if k.startswith("MariaDB of") for p, b in v.items() if shot.born(p) == b]; good = r.returncode == 0 and not pids
            driver.check(good); print(("ok    " if good else "FAIL  ") + "the database decoy is stopped by server/dev.py down", flush=True)
            if good:      # never a data folder whose server still runs
                for f in (f"/var/tmp/snowday-dev-{os.getuid()}/{name}", os.path.expanduser(f"~/.local/share/snowday-dev/{name}")): shutil.rmtree(f, ignore_errors=True)
        shutil.rmtree(d, ignore_errors=True)

def read(f):
    try:
        with open(f, "rb") as fh: return fh.read()
    except OSError: return b""

if __name__ == "__main__": driver.main(main)
