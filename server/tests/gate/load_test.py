#!/usr/bin/env python3
"""A lesson: 60 children sign in within a minute, play for ten, and three teachers keep their class open.

  SNOWDAY_DEV_NAME=<name> python3 server/tests/gate/load_test.py [--minutes 10] [--students 60] [--burst 60] [--out numbers.json]

Needs "dev.py up" and "seed" for <name>, and the local test sign-in, so it cannot run against the real site. This computer is
not the host: the numbers say whether the code is lean (queries, no slow call, no errors), not how fast the host will be. Run it
again on staging from a second computer before the first lesson, with a test sign-in switched on there for that hour only.

Budgets (PLAT-16): half of all calls under 60 ms, 95 of 100 under 250 ms, 8 queries at most for one sync. Exits 1 when one is
broken or more than 1 call in 1,000 fails.

A new call: add it to STUDENT or TEACHER below: (method, path, function that makes the body or None, seconds between calls).
A call the server does not have yet is left out and said so.
"""
import argparse, http.client, json, os, random, subprocess, sys, threading, time, uuid

SERVER = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
NAME = os.environ.get("SNOWDAY_DEV_NAME") or sys.exit("SNOWDAY_DEV_NAME=<name> is needed")
HOME = os.path.expanduser(f"~/.local/share/snowday-dev/{NAME}")
P50_MS, P95_MS, SYNC_QUERIES = 60, 250, 8

def sync_body(who):
    """What the game sends in one sync (server/INTERFACE.md, "Sync"): half a minute of play: three answers, their coins, "still here", and now and then a new look."""
    now = int(time.time() * 1000)
    def event(what, **d): return {"id": str(uuid.uuid4()), "t": now - random.randint(0, 25000), "type": what, "d": d}
    events = [event("session", kind="beat", place="game", game="sled", secs=30, tier="low")]
    for _ in range(3 if who.skills else 0):
        events += [event("answer", skill=random.choice(who.skills), q="7 x 8 = ?", choices=["54", "56", "63"], picked="56", right="56", ok=True, tries=1, ms=random.randint(4000, 15000), game="sled", ctx="card"),
                   event("coins", amount=2, reason="answer", place="sled")]
    body = {"account": who.id, "client_time": now, "build": "2027.01.3", "events": events}
    if random.random() < 0.1: body["sections"] = {"porch": {"rev": 0}}
    return body

# While /sync does not exist its place is taken by the two calls a playing browser makes instead, at the same pace.
STUDENT = [("POST", "/sync", sync_body, 30), ("GET", "/me", None, 30), ("GET", "/me/config", None, 30)]
TEACHER = [("GET", "/teacher/classes", None, 60), ("GET", "/teacher/classes/{cid}/students", None, 60), ("GET", "/teacher/classes/{cid}", None, 60),
           ("GET", "/teacher/classes/{cid}/live", None, 60)]

lock, seen, errors = threading.Lock(), {}, {}

class Person:
    def __init__(self, port, sub):
        self.port, self.sub, self.cookie, self.csrf, self.etag, self.cid, self.code, self.id, self.skills = port, sub, "", "", "", "", "", "", []

    def call(self, method, path, body=None, note=True):
        shown = path.replace(self.cid, "{cid}") if self.cid else path
        headers = {"Cookie": self.cookie, "X-SD-CSRF": self.csrf, "Origin": f"http://127.0.0.1:{self.port}"}
        if path == "/me/config" and self.etag: headers["If-None-Match"] = self.etag
        data = None
        if body is not None: data, headers["Content-Type"] = json.dumps(body), "application/json"
        start = time.perf_counter()
        try:
            c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=30)      # PHP's own server closes after each answer
            c.request(method, "/api/v1" + path, data, headers)
            r = c.getresponse(); text = r.read(); status = r.status
            for line in r.headers.get_all("Set-Cookie") or []:
                if line.startswith("sd="): self.cookie = line.split(";")[0]
            if path == "/me/config" and status == 200: self.etag = r.headers["ETag"]
            c.close()
        except OSError as e: status, text = 0, str(e).encode()
        ms = (time.perf_counter() - start) * 1000
        try: reply = json.loads(text) if text else {}
        except ValueError: reply = {}
        self.id = ((reply.get("me") or {}).get("user") or {}).get("id") or self.id
        if path == "/me/config" and status == 200: self.skills = [k["t"] for v in reply["skills"].values() for k in v]
        self.csrf = reply.get("csrf") or (reply.get("me") or {}).get("csrf") or self.csrf
        if note:
            with lock:
                seen.setdefault(f"{method} {shown}", []).append(ms)
                if not 200 <= status < 400: errors.setdefault(f"{method} {shown}", []).append(status)
        return status, reply

    def sign_in(self, note=True):
        status, reply = self.call("POST", "/auth/test", {"google_id": self.sub}, note)
        if status == 200 and reply["me"]["user"]["role"] != "student":
            classes = self.call("GET", "/teacher/classes", None, note)[1].get("classes") or [{}]
            self.cid, self.code = classes[0].get("id", ""), classes[0].get("code", "")
        return status == 200

def php(*args):
    r = subprocess.run(["php", *args], env=dict(os.environ, SNOWDAY_CONFIG=f"{HOME}/config.php"), capture_output=True, text=True)
    if r.returncode: sys.exit(r.stderr)
    return r.stdout

def counted():
    """How many statements the database has run for anybody."""
    out = subprocess.run([sys.executable, f"{SERVER}/dev.py", "sql", "-N", "-B"], input="SHOW GLOBAL STATUS WHERE Variable_name IN ('Com_select','Com_insert','Com_update','Com_delete','Com_replace')",
                         env=dict(os.environ, SNOWDAY_DEV_NAME=NAME), capture_output=True, text=True).stdout
    return sum(int(l.split("\t")[1]) for l in out.splitlines())

def queries_each(who, method, path, make, times=20):
    a = counted()
    for _ in range(times):
        who.etag = ""
        who.call(method, path.replace("{cid}", who.cid), make(who) if make else None, note=False)
    return (counted() - a) / times

def play(who, steps, until, burst, join):
    time.sleep(random.uniform(0, burst))
    if not who.sign_in(): return
    if join: who.call("POST", "/me/class/join", {"code": join})
    if join: who.call("GET", "/me/config", None)
    due = [[time.time() + (i * 0.3), *s] for i, s in enumerate(steps)]
    while True:
        due.sort(key=lambda d: d[0])
        at, method, path, make, every = due[0]
        if at > until: return
        time.sleep(max(0, at - time.time()))
        who.call(method, path.replace("{cid}", who.cid), make(who) if make else None)
        due[0][0] = at + every * random.uniform(0.8, 1.2)       # the same jitter as the game

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--minutes", type=float, default=10); ap.add_argument("--students", type=int, default=60)
    ap.add_argument("--burst", type=float, default=60, help="seconds in which everybody signs in"); ap.add_argument("--out")
    a = ap.parse_args()
    port = json.load(open(f"{HOME}/state.json"))["web_port"]
    before = next(l.split()[1] for l in php(f"{SERVER}/bin/flags.php").splitlines() if l.startswith("accounts_mode"))
    php(f"{SERVER}/bin/flags.php", "accounts_mode", "optional")
    try:
        teachers = [Person(port, f"seed-teacher-{i}") for i in (1, 2, 3)]
        for t in teachers:
            if not t.sign_in(False): sys.exit(f"{t.sub} cannot sign in. Is the fake school loaded (dev.py seed)?")
        # Nobody of the lesson: the sync limits the calls of each account.
        probe = Person(port, "seed-student-125"); probe.sign_in(False)
        def there(who, step):
            status, _ = who.call(step[0], step[1].replace("{cid}", who.cid), {} if step[0] != "GET" else None, note=False)
            return status != 404
        student = [s for s in STUDENT if there(probe, s)]
        teacher = [s for s in TEACHER if there(teachers[0], s)]
        for s in STUDENT + TEACHER:
            if s not in student + teacher: print(f"not on this server yet, left out: {s[0]} {s[1]}")
        probe.call("GET", "/me/config", None, False)
        for s in student:
            if s[2]:
                status, reply = probe.call(s[0], s[1], s[2](probe), False)
                wrong = [r for r in reply.get("results", []) if r["r"] == "refused"]
                if status != 200 or wrong: sys.exit(f"{s[0]} {s[1]} does not take what this tool sends: {status} {wrong or reply}. Bring {s[2].__name__}() up to date")
        queries = {"POST /auth/test": queries_each(probe, "POST", "/auth/test", lambda w: {"google_id": w.sub})}
        for who, steps in ((probe, student), (teachers[0], teacher)):
            for m, p, make, _ in steps: queries[f"{m} {p}"] = queries_each(who, m, p, make)
        queries["POST /me/class/join"] = queries_each(probe, "POST", "/me/class/join", lambda w: {"code": teachers[2].code})   # the class this child is in

        codes = {}                          # the child's own class: children 1-25 are in class 1, and so on
        for t in teachers:
            for c in t.call("GET", "/teacher/classes", None, False)[1]["classes"]:
                for s in t.call("GET", f"/teacher/classes/{c['id']}/students", None, False)[1]["students"]: codes[s["id"]] = c["code"]
        people = [Person(port, f"seed-student-{i + 1:03d}") for i in range(a.students)]
        for p in people:
            _, reply = p.call("POST", "/auth/test", {"google_id": p.sub}, False)
            p.code = codes.get(reply["me"]["user"]["id"], ""); p.cookie = p.csrf = ""
        print(f"{a.students} children and 3 teachers for {a.minutes:g} minutes, all signed in within {a.burst:g} s; load of this computer {os.getloadavg()[0]:.0f}", flush=True)
        start = time.time()
        threads = [threading.Thread(target=play, args=(p, student, start + a.minutes * 60, a.burst, p.code)) for p in people]
        threads += [threading.Thread(target=play, args=(t, teacher, start + a.minutes * 60, 5, None)) for t in teachers]
        for t in threads: t.start()
        for t in threads: t.join()
    finally:
        php(f"{SERVER}/bin/flags.php", "accounts_mode", before)

    def pct(v, p): v = sorted(v); return v[min(len(v) - 1, int(len(v) * p))]
    print(f"\n{'call':44}{'calls':>7}{'p50':>8}{'p95':>8}{'p99':>8}{'max':>8}{'errors':>8}{'queries':>9}")
    everything = [ms for v in seen.values() for ms in v]
    rows = {}
    for name, v in [*sorted(seen.items()), ("ALL", everything)]:
        bad = len(errors.get(name, [])) if name != "ALL" else sum(map(len, errors.values()))
        q = queries.get(name)
        rows[name] = dict(calls=len(v), p50=pct(v, .5), p95=pct(v, .95), p99=pct(v, .99), max=max(v), errors=bad, queries=q)
        print(f"{name:44}{len(v):7}{pct(v, .5):8.1f}{pct(v, .95):8.1f}{pct(v, .99):8.1f}{max(v):8.1f}{bad:8}" + (f"{q:9.1f}" if q is not None else ""))
    if errors: print("errors:", {k: sorted(set(v)) for k, v in errors.items()})
    total = rows["ALL"]
    broken = [w for w, no in ((f"p50 {total['p50']:.0f} ms, budget {P50_MS}", total["p50"] > P50_MS), (f"p95 {total['p95']:.0f} ms, budget {P95_MS}", total["p95"] > P95_MS),
              (f"{total['errors']} errors in {total['calls']} calls", total["errors"] > total["calls"] / 1000),
              (f"{queries.get('POST /sync')} queries for one sync, budget {SYNC_QUERIES}", (queries.get("POST /sync") or 0) > SYNC_QUERIES)) if no]
    print(f"about {total['calls'] / (a.minutes * 60):.1f} calls a second. This computer is not the host: run it again on staging.")
    if a.out: json.dump(rows, open(a.out, "w"), indent=1)
    print("BUDGET BROKEN: " + "; ".join(broken) if broken else "within the budgets")
    sys.exit(1 if broken else 0)

main()
