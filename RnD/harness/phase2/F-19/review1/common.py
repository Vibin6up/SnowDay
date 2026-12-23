"""F-19 security review 1: shared helpers. Needs SNOWDAY_DEV_NAME and a running dev instance (server/dev.py up, seed).
ROOT is the clone under review: export F19_ROOT=<path of the clone>."""
import json, os, subprocess, sys, time, uuid
import requests

ROOT = os.environ.get("F19_ROOT") or sys.exit("set F19_ROOT to the clone")
NAME = os.environ.get("SNOWDAY_DEV_NAME") or sys.exit("set SNOWDAY_DEV_NAME")
HOME = os.path.join(os.path.expanduser("~/.local/share/snowday-dev"), NAME)
CONFIG = os.path.join(HOME, "config.php")
WEB = json.load(open(os.path.join(HOME, "state.json"), encoding="utf-8"))["web_port"]
SITE = f"http://localhost:{WEB}"
API = SITE + "/api/v1"
PRE = "seed-f19r-"
MINE = f"(SELECT id FROM users WHERE google_sub LIKE '{PRE}%')"

def sql(text): return subprocess.run([sys.executable, os.path.join(ROOT, "server/dev.py"), "sql"], input=text, capture_output=True, text=True, check=True).stdout.strip()
def value(text): return sql(text).split("\n")[-1]
def flags(*a): return subprocess.run(["php", os.path.join(ROOT, "server/bin/flags.php"), *a], env=dict(os.environ, SNOWDAY_CONFIG=CONFIG), check=True, capture_output=True, text=True).stdout
def clean():
    sql("".join(f"DELETE FROM {t} WHERE user_id IN {MINE};" for t in ("answer_events", "daily_student_stats", "daily_skill_stats", "daily_game_stats", "game_sessions"))
        + f"DELETE FROM enrollments WHERE user_id IN {MINE}; DELETE FROM classes WHERE owner_user_id IN {MINE}; DELETE FROM users WHERE google_sub LIKE '{PRE}%'; DELETE FROM rate_limits;")
def child(who, name, role="student"):
    sql(f"""INSERT INTO users (public_id, google_sub, role, role_source, approval, email_domain, display_name, self_grade, created_at)
    VALUES (LEFT(MD5('f19r{who}'), 12), '{PRE}{who}', '{role}', 'domain', '{'approved' if role != 'student' else 'none'}', 'school.example', '{name}', 3, UTC_TIMESTAMP())""")
def wallet(who):
    u = f"(SELECT id FROM users WHERE google_sub = '{PRE}{who}')"
    n = value(f"SELECT IFNULL((SELECT balance FROM wallets WHERE user_id = {u}), 0), COUNT(*), IFNULL(SUM(amount), 0) FROM wallet_ledger WHERE user_id = {u}").split()
    items = [x for x in sql(f"SELECT item_id FROM inventory WHERE user_id = {u} ORDER BY item_id").split("\n") if ":" in x]
    return {"balance": int(n[0]), "rows": int(n[1]), "sum": int(n[2]), "items": items}

class Kid:
    """One signed-in child over plain HTTP: what a browser console can send."""
    def __init__(self, who):
        self.s = requests.Session(); self.who = who
        r = self.s.post(API + "/auth/test", json={"google_id": PRE + who}, headers={"Origin": SITE}); r.raise_for_status()
        self.signin = r; me = r.json()["me"]; self.id = me["user"]["id"]; self.csrf = me["csrf"]
    def call(self, method, path, body=None, csrf=True, headers=None, raw=None):
        h = {"Origin": SITE}; h.update(headers or {})
        if csrf: h["X-SD-CSRF"] = self.csrf
        if raw is not None: h["Content-Type"] = "application/json"; return self.s.request(method, API + path, data=raw, headers=h)
        return self.s.request(method, API + path, json=body, headers=h)
    def sync(self, events=(), sections=None, account=None, **more):
        sql("DELETE FROM rate_limits")
        b = {"account": account or self.id, "client_time": int(time.time() * 1000), "build": "0-dev", "events": list(events)}
        if sections: b["sections"] = sections
        b.update(more)
        return self.call("POST", "/sync", b)

def ev(type_, d, t=None, id_=None, seq=0): return {"id": id_ or str(uuid.uuid4()), "seq": seq, "t": t or int(time.time() * 1000), "type": type_, "d": d}
def token(id_, grade):
    h = 0x811c9dc5
    for c in f"{id_}:{grade}": h = ((h ^ ord(c)) * 0x01000193) & 0xffffffff
    return f"{h:08x}"

bad, notes = [], []
def ok(yes, what, info=""):
    print(("ok    " if yes else "FAIL  ") + what + (f"   {info}" if info != "" else ""), flush=True)
    if not yes: bad.append(what)
    return yes
def note(what, info=""): print("NOTE  " + what + (f"   {info}" if info != "" else ""), flush=True); notes.append(what)
