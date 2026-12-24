#!/usr/bin/env python3
"""A lesson against the stand-in: N children sign in with their PICTURE cards within a minute, then play: one sync about every
30 seconds (three answers, their coins, "still here"), /me/config with its ETag as the game asks, while three teachers keep the
"here now" view of a class open (one call every 5 seconds each). Straight to PHP behind the Apache stand-in, as the site's own
address (Origin https://upgrade.example, env staging).

Usage: 13-load.py PHPPORT API-INDEX-FILE PEOPLE.json OUT.json --children 75 --minutes 4 --burst 60 --label "1 worker"
Measures: every call's time, errors, calls a second; the database's connections, lock waits and statements; CPU seconds used by
PHP and by the database (so that a slower, one-core host can be estimated); memory of both at the end."""
import argparse, json, os, random, subprocess, sys, threading, time, uuid
sys.path.insert(0, os.path.dirname(__file__))
from sdapi import Client
ap = argparse.ArgumentParser(); ap.add_argument("php_port", type=int); ap.add_argument("sim"); ap.add_argument("people"); ap.add_argument("out")
ap.add_argument("--children", type=int, default=75); ap.add_argument("--minutes", type=float, default=4); ap.add_argument("--burst", type=float, default=60)
ap.add_argument("--label", default=""); ap.add_argument("--origin", default="https://upgrade.example"); ap.add_argument("--skip", type=int, default=0)
a = ap.parse_args()
people = json.load(open(a.people)); kids = people["kids"][a.skip:a.skip + a.children]
lock, seen, errors, hi = threading.Lock(), {}, {}, []
def note(name, status, ms, reply):
    with lock:
        seen.setdefault(name, []).append(ms)
        if not 200 <= status < 400: errors.setdefault(name, {}).setdefault(f"{status} {(reply.get('error') or {}).get('code', '') if isinstance(reply, dict) else ''}".strip(), []).append(round(ms))
def new(): return Client("127.0.0.1", a.php_port, a.origin, sim_file=a.sim, timeout=60)
def sql(q): return subprocess.run(["mariadb", "--no-defaults", f"--socket={os.environ['DBSOCK']}", f"--user={os.environ['USER']}", "-N", "-B", "-e", q], capture_output=True, text=True).stdout
def status():
    want = ("Questions", "Com_select", "Com_insert", "Com_update", "Com_delete", "Com_replace", "Innodb_row_lock_waits", "Innodb_row_lock_time", "Innodb_row_lock_time_max", "Innodb_deadlocks",
            "Max_used_connections", "Connections", "Aborted_connects", "Connection_errors_max_connections", "Slow_queries", "Table_locks_waited", "Threads_connected")
    return {l.split("\t")[0]: int(l.split("\t")[1]) for l in sql("SHOW GLOBAL STATUS").splitlines() if l.split("\t")[0] in want}
def procs():
    """{pid: (name, cpu seconds, rss MB)} of the PHP workers of this port and of our database."""
    out = {}
    for line in subprocess.run(["ps", "-ww", "-eo", "pid=,rss=,args="], capture_output=True, text=True).stdout.splitlines():
        pid, rss, args = line.split(None, 2)
        kind = "php" if f"127.0.0.1:{a.php_port}" in args and args.startswith("php") else "db" if "mariadbd" in args and os.environ["DBDIR"] in args else None
        if kind:
            try: f = open(f"/proc/{pid}/stat").read().rsplit(")", 1)[1].split(); out[pid] = (kind, (int(f[11]) + int(f[12])) / os.sysconf("SC_CLK_TCK"), int(rss) / 1024)
            except OSError: pass
    return out
def sync_body(k, skills):
    now = int(time.time() * 1000)
    def ev(what, **d): return {"id": str(uuid.uuid4()), "t": now - random.randint(0, 25000), "type": what, "d": d}
    events = [ev("session", kind="beat", place="game", game="sled", secs=30, tier="low")]
    for _ in range(3 if skills else 0):
        events += [ev("answer", skill=random.choice(skills), q="7 x 8 = ?", choices=["54", "56", "63"], picked="56", right="56", ok=True, tries=1, ms=random.randint(4000, 15000), game="sled", ctx="card"),
                   ev("coins", amount=2, reason="answer", place="sled")]
    body = {"account": k.me["user"]["id"], "client_time": now, "build": "2027.01.1", "events": events}
    if random.random() < 0.1: body["sections"] = {"porch": {"rev": 0}}
    return body
def child(kid, until):
    time.sleep(random.uniform(0, a.burst))
    k, t0 = new(), time.perf_counter()
    s, r, ms = k.call("POST", "/auth/roster/names", {"code": kid["code"]}); note("POST /auth/roster/names", s, ms, r)
    if s != 200: return
    handle = next((n["handle"] for n in r["names"] if n["display_name"] == kid["name"]), None)
    s, r, ms = k.call("POST", "/auth/roster/sign-in", {"code": kid["code"], "handle": handle, "pictures": kid["pictures"]}); note("POST /auth/roster/sign-in", s, ms, r)
    if s != 200: return
    s, r, ms = k.call("GET", "/me"); note("GET /me", s, ms, r)
    s, cfg, ms = k.call("GET", "/me/config"); note("GET /me/config", s, ms, cfg); etag = k.last_headers.get("ETag", "")
    skills = [x["t"] for v in cfg.get("skills", {}).values() for x in v] if s == 200 else []
    s, r, ms = k.call("GET", "/me/save"); note("GET /me/save", s, ms, r)
    with lock: hi.append((time.perf_counter() - t0) * 1000)
    due = {"sync": time.time() + random.uniform(2, 30), "config": time.time() + random.uniform(10, 40)}
    while True:
        what = min(due, key=due.get)
        if due[what] > until: return
        time.sleep(max(0, due[what] - time.time()))
        if what == "sync":
            s, r, ms = k.call("POST", "/sync", sync_body(k, skills)); note("POST /sync", s, ms, r)
            bad = [x for x in r.get("results", []) if x.get("r") != "ok"] if isinstance(r, dict) else []
            if bad:
                with lock: errors.setdefault("POST /sync (events refused)", {}).setdefault(str(bad[0].get("r")), []).append(len(bad))
        else:
            s, r, ms = k.call("GET", "/me/config", headers={"If-None-Match": etag}); note("GET /me/config (asked again)", s, ms, r)
        due[what] = time.time() + 30 * random.uniform(0.8, 1.2)
def teacher(t, until):
    c = new(); c.cookies, c.csrf = dict(t["cookies"]), t["csrf"]; cid = t["cids"][0]
    while time.time() < until:
        s, r, ms = c.call("GET", f"/teacher/classes/{cid}/live"); note("GET /teacher/classes/{cid}/live", s, ms, r)
        time.sleep(5 * random.uniform(0.8, 1.2))
sql("FLUSH STATUS"); s0, p0, start = status(), procs(), time.time()
until = start + a.minutes * 60
threads = [threading.Thread(target=child, args=(k, until)) for k in kids] + [threading.Thread(target=teacher, args=(t, until)) for t in people["teachers"]]
peak = {"Threads_connected": 0}
def watch():
    while time.time() < until:
        peak["Threads_connected"] = max(peak["Threads_connected"], status()["Threads_connected"] - 1); time.sleep(1)     # less our own look
for t in threads: t.start()
w = threading.Thread(target=watch); w.start()
for t in threads: t.join()
w.join(); took = time.time() - start; s1, p1 = status(), procs()
def pct(v, p): v = sorted(v); return v[min(len(v) - 1, int(len(v) * p))]
rows = {}
print(f"\n=== {a.label}: {len(kids)} children, 3 teachers, {a.minutes:g} minutes, sign-in within {a.burst:g} s")
print(f"{'call':38}{'calls':>7}{'p50':>8}{'p95':>8}{'p99':>8}{'max':>9}{'errors':>8}")
allms = [m for v in seen.values() for m in v]
for name, v in [*sorted(seen.items()), ("ALL", allms)]:
    bad = sum(len(x) for x in errors.get(name, {}).values()) if name != "ALL" else sum(len(x) for k, e in errors.items() if "refused" not in k for x in e.values())
    rows[name] = dict(calls=len(v), p50=round(pct(v, .5), 1), p95=round(pct(v, .95), 1), p99=round(pct(v, .99), 1), max=round(max(v), 1), errors=bad)
    print(f"{name:38}{len(v):7}{pct(v, .5):8.1f}{pct(v, .95):8.1f}{pct(v, .99):8.1f}{max(v):9.1f}{bad:8}")
if errors: print("errors:", json.dumps({k: {c: len(x) for c, x in e.items()} for k, e in errors.items()}))
cpu = {k: round(sum(v[1] for v in p1.values() if v[0] == k) - sum(v[1] for v in p0.values() if v[0] == k), 2) for k in ("php", "db")}
rss = {k: round(sum(v[2] for v in p1.values() if v[0] == k)) for k in ("php", "db")}; nphp = sum(1 for v in p1.values() if v[0] == "php")
db = {k: s1[k] - s0[k] for k in s1 if k not in ("Max_used_connections", "Threads_connected", "Innodb_row_lock_time_max")}
db.update(Max_used_connections=s1["Max_used_connections"] - 1, peak_connections_seen=peak["Threads_connected"], Innodb_row_lock_time_max_ms=s1["Innodb_row_lock_time_max"])
n = len(allms); busiest = max((sum(1 for name, v in seen.items() for _ in v), ) )
print(f"signed-in children: {len(hi)} of {len(kids)}; class code to ready (5 calls): p50 {pct(hi, .5):.0f} ms, max {max(hi):.0f} ms" if hi else "NOBODY got in")
print(f"calls: {n} in {took:.0f} s = {n / took:.1f} a second on average")
print(f"CPU used: PHP {cpu['php']} s, database {cpu['db']} s -> {1000 * (cpu['php'] + cpu['db']) / n:.2f} ms of one core for each call ({100 * (cpu['php'] + cpu['db']) / took:.1f} % of one core on average)")
print(f"memory at the end: PHP {rss['php']} MB in {nphp} processes, database {rss['db']} MB")
print("database:", json.dumps(db))
json.dump({"label": a.label, "children": len(kids), "minutes": a.minutes, "took_s": round(took), "rows": rows, "errors": {k: {c: len(x) for c, x in e.items()} for k, e in errors.items()},
           "hi_ms": {"n": len(hi), "p50": round(pct(hi, .5)) if hi else None, "max": round(max(hi)) if hi else None}, "calls_per_s": round(n / took, 2), "cpu_s": cpu, "cpu_ms_per_call": round(1000 * (cpu['php'] + cpu['db']) / n, 2),
           "rss_mb": rss, "php_processes": nphp, "db": db}, open(a.out, "w"), indent=1)
