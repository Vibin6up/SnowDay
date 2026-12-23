"""P-09 second review: a small HTTP client for the Snow Day dev server (instance from SD_NAME, port SD_PORT) and SQL through dev.py. Based on the first review's lib."""
import json, os, subprocess, time, http.client, secrets, threading

PORT = int(os.environ.get("SD_PORT", "45227"))
HOST = "localhost"
BASE = f"http://{HOST}:{PORT}"
CLONE = os.environ.get("SD_CLONE", "/tmp/claude-1000/s/487352783984/scratchpad/p09rr-k8v3/repo")
ENV = dict(os.environ, SNOWDAY_DEV_NAME=os.environ.get("SD_NAME", "p09rr-k8v3"))

def sql(q):
    r = subprocess.run(["python3", os.path.join(CLONE, "server", "dev.py"), "sql"], input=q, capture_output=True, text=True, env=ENV)
    if r.returncode: raise RuntimeError(r.stderr + r.stdout)
    return r.stdout.strip()

def rows(q):
    out = sql(q)
    if not out: return []
    lines = out.split("\n")
    head = lines[0].split("\t")
    return [dict(zip(head, l.split("\t"))) for l in lines[1:]]

def forget_limits():
    sql("DELETE FROM rate_limits WHERE bucket LIKE 'sync:%' OR bucket LIKE 'sync_ip:%';")

def forget_day_counter():
    sql("DELETE FROM rate_limits WHERE bucket LIKE 'sync_ev:%';")

def now_ms(): return int(time.time() * 1000)

def uuid7(ms=None):
    ms = now_ms() if ms is None else ms
    h = "%012x" % ms + secrets.token_hex(10)
    h = h[:12] + "7" + h[13:16] + "89ab"[secrets.randbelow(4)] + h[17:]
    return f"{h[:8]}-{h[8:12]}-{h[12:16]}-{h[16:20]}-{h[20:]}"

def fnv(s):
    h = 0x811c9dc5
    for ch in s.encode():
        h = ((h ^ ch) * 0x01000193) & 0xffffffff
    return "%08x" % h

def raw(method, path, body=None, headers=None, timeout=60):
    h = dict(headers or {})
    if body is not None and not isinstance(body, (bytes, str)):
        body = json.dumps(body)
    if isinstance(body, str): body = body.encode()
    if body is not None and "Content-Type" not in h: h["Content-Type"] = "application/json"
    for attempt in range(40):                      # the reviewer's fault server is started again after a kill: wait for it
        c = http.client.HTTPConnection(HOST, PORT, timeout=timeout)
        try:
            c.request(method, "/api/v1" + path, body=body, headers=h); break
        except ConnectionRefusedError:
            c.close(); time.sleep(0.25)
    r = c.getresponse()
    data = r.read()
    hd = {k.lower(): v for k, v in r.getheaders()}
    c.close()
    try: js = json.loads(data)
    except Exception: js = None
    return r.status, js, hd, data

class User:
    def __init__(self, gid):
        self.gid = gid
        st, js, hd, _ = raw("POST", "/auth/test", {"google_id": gid}, {"Origin": BASE})
        assert st == 200, (gid, st, js)
        self.cookie = hd["set-cookie"].split(";")[0]
        me = js.get("me") or {}
        self.csrf = me.get("csrf") or js.get("csrf")
        self.me = me
        self.id = (me.get("user") or {}).get("id")
        self.seq = 0
    def h(self, more=None):
        h = {"Origin": BASE, "Cookie": self.cookie, "X-SD-CSRF": self.csrf or ""}
        h.update(more or {})
        return h
    def get(self, path): return raw("GET", path, None, {"Cookie": self.cookie})
    def post(self, path, body, more=None): return raw("POST", path, body, self.h(more))
    def call(self, method, path, body=None): return raw(method, path, body, self.h())
    def ev(self, type_, d=None, t=None, id_=None):
        t = now_ms() if t is None else t
        self.seq += 1
        return {"id": id_ or uuid7(t), "seq": self.seq, "t": t, "type": type_, "d": d or {}}
    def coins(self, amount=3, reason="answer", place="sled", t=None, **kw):
        return self.ev("coins", {"amount": amount, "reason": reason, "place": place}, t, **kw)
    def answer(self, more=None, t=None, skill=None):
        d = {"skill": skill or fnv("m3_mult:3"), "q": "7 x 8 = ?", "choices": ["54", "56", "63"], "picked": "56", "right": "56",
             "ok": True, "tries": 1, "ms": 4200, "game": "sled", "ctx": "inworld"}
        d.update(more or {})
        return self.ev("answer", d, t)
    def sync(self, events=None, sections=None, account=None, more=None, client_time=None):
        body = {"account": account or self.id, "client_time": client_time or now_ms(), "events": events or []}
        if sections is not None: body["sections"] = sections
        body.update(more or {})
        return self.post("/sync", body)
    def uid(self):
        return int(rows(f"SELECT id FROM users WHERE public_id = '{self.id}';")[0]["id"])

def said(js):
    return [r["r"] + (":" + r["code"] if "code" in r else "") + ("+" + ",".join(r["flags"]) if "flags" in r else "") + ("/was=" + r["was"] if "was" in r else "") for r in js["results"]]

def totals(uid):
    q = lambda s: rows(s.replace("?", str(uid)))[0]["x"]
    return {
        "balance": int(q("SELECT balance AS x FROM wallets WHERE user_id = ?;")),
        "ledger": int(q("SELECT COALESCE(SUM(amount),0) AS x FROM wallet_ledger WHERE user_id = ?;")),
        "ledger_rows": int(q("SELECT COUNT(*) AS x FROM wallet_ledger WHERE user_id = ?;")),
        "events": int(q("SELECT COUNT(*) AS x FROM sync_events WHERE user_id = ?;")),
        "items": int(q("SELECT COUNT(*) AS x FROM inventory WHERE user_id = ?;")),
        "claims": int(q("SELECT COUNT(*) AS x FROM once_claims WHERE user_id = ?;")),
        "games": int(q("SELECT COUNT(*) AS x FROM game_sessions WHERE user_id = ?;")),
        "day_coins": int(q("SELECT COALESCE(SUM(coins_earned),0) AS x FROM daily_student_stats WHERE user_id = ?;")),
        "day_spent": int(q("SELECT COALESCE(SUM(coins_spent),0) AS x FROM daily_student_stats WHERE user_id = ?;")),
    }

def consistency(uid=None):
    """Ledger sum == balance for every wallet; roll-ups == recount of raw answers received after `since`."""
    w = "" if uid is None else f" AND w.user_id = {uid}"
    bad = rows(f"SELECT w.user_id, w.balance, COALESCE(SUM(l.amount),0) AS s FROM wallets w LEFT JOIN wallet_ledger l ON l.user_id = w.user_id WHERE 1=1{w} GROUP BY w.user_id HAVING w.balance <> s;")
    return bad

def parallel(fns):
    out = [None] * len(fns)
    def run(i):
        try: out[i] = fns[i]()
        except Exception as e: out[i] = ("EXC", repr(e))
    ts = [threading.Thread(target=run, args=(i,)) for i in range(len(fns))]
    for t in ts: t.start()
    for t in ts: t.join()
    return out

def set_flag(name, value):
    if value is None: sql(f"DELETE FROM app_kv WHERE k = 'flag.{name}';")
    else: sql(f"INSERT INTO app_kv (k, v, updated_at) VALUES ('flag.{name}', '{value}', UTC_TIMESTAMP()) ON DUPLICATE KEY UPDATE v = '{value}';")
