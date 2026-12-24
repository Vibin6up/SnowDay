#!/usr/bin/env python3
"""Clean-up stops only what the driver itself started. This starts other programs of the same user that look like ours, lets driver runs
fail in several ways beside them, and then looks whether every one of the others is still the same living process.

Usage:  python3 tools/qa/decoys.py            all decoys (a database of its own takes a minute: server/dev.py with a name of its own)
        python3 tools/qa/decoys.py --no-db    without the database (part of tools/qa/selftest.py, so of every "npm run verify")

Decoys: "php -S" in our own process group and in a group of its own; Chrome through the same launcher, with a profile folder named like
ours; a driver run of "somebody else"; a MariaDB of another SNOWDAY_DEV_NAME. The computer's own MariaDB is only looked at.
Processes are compared by number AND start time. A decoy that this computer cannot start is named as not tested."""
import json, os, shutil, signal, subprocess, sys, tempfile, time
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import shot
from qa import driver
from qa.selftest import until

HERE, QUIET = os.path.dirname(os.path.abspath(__file__)), {"stdin": subprocess.DEVNULL, "stdout": subprocess.DEVNULL, "stderr": subprocess.DEVNULL}
def say(yes, what): driver.check(yes, what); print(("ok    " if yes else "FAIL  ") + what, flush=True)
def one(pid): return {pid: shot.born(pid)}
def databases():
    """Every MariaDB or MySQL server of another user (the computer's own)."""
    out = {}
    for d in os.listdir("/proc"):
        try:
            if d.isdigit() and os.stat(f"/proc/{d}").st_uid != os.getuid() and open(f"/proc/{d}/comm").read().strip() in ("mariadbd", "mysqld"): out[int(d)] = shot.born(int(d))
        except OSError: pass
    return out

def main():
    others, ended, d = {}, [], tempfile.mkdtemp(prefix="sd-self-")       # others: name -> {process: start time}
    env = dict(os.environ, SD_SELF=d); name = f"decoy{os.getpid()}"
    dev = lambda cmd: subprocess.run([sys.executable, os.path.join(shot.ROOT, "server", "dev.py"), cmd], env=dict(env, SNOWDAY_DEV_NAME=name), capture_output=True, text=True)
    want_db = "--no-db" not in sys.argv; db = False
    try:
        if shutil.which("php"):
            for what, own in (("php -S in our process group", False), ("php -S in a group of its own", True)):
                p = subprocess.Popen(["php", "-S", f"127.0.0.1:{shot.free_port()}", "-t", d], env=dict(env, PHP_CLI_SERVER_WORKERS="2"), start_new_session=own, **QUIET)
                ended.append(p); time.sleep(.5); others[what] = shot.family(one(p.pid))
        else: print("      not tested: php is not installed")
        if want_db:
            db = True; r = dev("up")
            pid = next((int(x) for x in os.listdir("/proc") if x.isdigit() and f"/{name}/data".encode() in read(f"/proc/{x}/cmdline") and b"mariadbd" in read(f"/proc/{x}/cmdline")), None)
            say(r.returncode == 0 and pid, "the database decoy runs" + ("" if r.returncode == 0 else ": " + (r.stdout + r.stderr)[-400:]))
            if pid: others[f"MariaDB of SNOWDAY_DEV_NAME={name}"] = one(pid)
        chrome = os.environ.get("CHROME", os.path.expanduser("~/.cache/snowday-browsers/chrome-linux64/chrome")); profile = os.path.join(d, "snowday-browser-decoy00")
        p = subprocess.Popen([chrome, "--headless=new", "--no-sandbox", "--no-first-run", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--remote-debugging-port=0", f"--user-data-dir={profile}", "about:blank"], env=dict(env, TMPDIR=d), **QUIET)
        ended.append(p); until(lambda: os.path.exists(os.path.join(profile, "DevToolsActivePort"))); others["Chrome, same launcher"] = shot.family(one(p.pid))
        held = subprocess.Popen([sys.executable, os.path.join(HERE, "selftest.py"), "--case", "hold", "600"], stdout=subprocess.PIPE, text=True, env=env)
        ended.append(held); line = next((x for x in held.stdout if x.startswith("HOLD ")), "HOLD [{}, null]"); others["somebody else's driver run"] = {int(k): v for k, v in json.loads(line[5:])[0].items()}
        others["the computer's own database"] = databases()
        if not others["the computer's own database"]: print("      not tested: no database of another user runs here")
        for k, v in others.items(): print(f"      {k}: {len(v)} processes")
        say(len(others["Chrome, same launcher"]) > 2 and len(others["somebody else's driver run"]) > 3, "the browser decoys run")

        run = lambda case: subprocess.run([sys.executable, os.path.join(HERE, "selftest.py"), "--case", case], env=env, capture_output=True, timeout=120).returncode
        still = lambda: [f"{k} ({p})" for k, v in others.items() for p, b in v.items() if shot.born(p) != b]
        for case, what in (("throws", "a run whose page is broken"), ("killed_quietly", "a run whose browser is killed midway"), ("breaks", "a run that breaks in the middle"), ("missed", "a run whose wait runs out")):
            code = run(case); gone = still(); say(code == 1 and not gone, f"{what}: all others live on {gone or ''}")
        mine = subprocess.Popen([sys.executable, os.path.join(HERE, "selftest.py"), "--case", "hold"], stdout=subprocess.PIPE, text=True, env=env)
        for line in mine.stdout:
            if line.startswith("HOLD "): break
        procs = {int(k): v for k, v in json.loads(line[5:])[0].items()}; mine.kill(); mine.wait(); mine.stdout.close()
        say(until(lambda: not any(shot.born(p) == b for p, b in procs.items())) and not still(), f"a run ended with kill -9: its own {len(procs)} processes are gone, all others live on {still() or ''}")
        b = shot.Browser({"root": d, "path": "x.html"}); b.proc.kill(); b.close(); say(not still(), f"a guard that was killed: all others live on {still() or ''}")

        # numbers that belong to somebody else by now
        for k, v in others.items():
            if k.startswith("php"): shot.stop({next(iter(v)): "1"}, os.path.join(d, "none"))
        say(not still(), f"a process number that was handed on to another program is left alone {still() or ''}")
        if "php -S in a group of its own" in others:
            home = os.path.join(d, "dev"); os.mkdir(home)
            with open(os.path.join(home, "state.json"), "w") as fh: json.dump({"web_pid": next(iter(others["php -S in a group of its own"]))}, fh)
            driver.stop_dev_web(home); say(not still(), f"an old state.json of server/dev.py that names somebody else's PHP: left alone {still() or ''}")
    finally:      # our decoys, by the handles we hold
        for p in ended:
            whole = shot.family(one(p.pid))
            if p.stdout: p.terminate(); p.wait(); until(lambda: not any(shot.born(k) == v for k, v in whole.items())); p.stdout.close(); continue      # its own guard clears up
            for pid, when in reversed(shot.family(one(p.pid)).items()): shot.send(pid, when, signal.SIGTERM)
            try: p.wait(15)
            except subprocess.TimeoutExpired: p.kill(); p.wait()
        if db:
            r = dev("down"); pids = [p for k, v in others.items() if k.startswith("MariaDB of") for p, b in v.items() if shot.born(p) == b]
            say(r.returncode == 0 and not pids, "the database decoy is stopped by server/dev.py down")
            if r.returncode == 0 and not pids:      # never a data folder whose server still runs
                for f in (f"/var/tmp/snowday-dev-{os.getuid()}/{name}", os.path.expanduser(f"~/.local/share/snowday-dev/{name}")): shutil.rmtree(f, ignore_errors=True)
        shutil.rmtree(d, ignore_errors=True)

def read(f):
    try:
        with open(f, "rb") as fh: return fh.read()
    except OSError: return b""

if __name__ == "__main__": driver.main(main)
