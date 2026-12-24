#!/usr/bin/env python3
"""Before the backup: a waiting adult (signed up 40 days ago, never approved) and a parent with a class at home and one agreed child.
Rehearsal aid: the two accounts are put in by SQL because no Google is at hand; everything after that goes through the real calls.
Usage: 11-delete-a.py PHPPORT API-INDEX-FILE CARDS.json"""
import sys, json, os, subprocess
sys.path.insert(0, os.path.dirname(__file__))
from sdapi import Client
php_port, sim, cards_file = int(sys.argv[1]), sys.argv[2], sys.argv[3]; origin = f"http://127.0.0.1:{php_port}"
def sql(q):
    r = subprocess.run(["mariadb", "--no-defaults", f"--socket={os.environ['DBSOCK']}", f"--user={os.environ['USER']}", "-N", "-B", "u000_upg", "-e", q], capture_output=True, text=True)
    if r.returncode: print("SQL:", r.stderr.strip())
    return r.stdout.strip()
def show(what, s, r): print(f"{s}  {what}: {json.dumps(r)[:300]}", flush=True)
cols = "public_id, auth_type, google_sub, email, role, role_source, approval, approved_via, approved_at, class_limit, status, display_name, name_source, needs_code, created_at"
sql(f"""INSERT IGNORE INTO users ({cols}) VALUES
 ('waitadult001', 'google', 'seed-waiting-1', 'waiting1@example.test', 'teacher', 'question', 'pending', NULL, NULL, 10, 'active', 'Waiting W.', 'google', 0, UTC_TIMESTAMP() - INTERVAL 40 DAY),
 ('parentseed01', 'google', 'seed-parent-1', 'parent1@example.test', 'parent', 'question', 'approved', 'owner', UTC_TIMESTAMP() - INTERVAL 2 DAY, 10, 'active', 'Parent P.', 'google', 0, UTC_TIMESTAMP() - INTERVAL 3 DAY)""")
print("accounts put in:", sql("select google_sub, role, approval, created_at from users where google_sub in ('seed-waiting-1','seed-parent-1')").replace("\n", " | "))
p = Client("127.0.0.1", php_port, origin, sim_file=sim); s, r, _ = p.call("POST", "/auth/test", {"google_id": "seed-parent-1"}); show("parent signs in", s, (r.get("me") or r).get("user", r))
s, r, _ = p.call("POST", "/teacher/classes", {"name": "Home Room", "grade": 2}); show("parent makes a class", s, {k: r.get(k) for k in ("id", "code", "name", "kind", "login_mode")} if s < 300 else r)
cid = r.get("id")
if cid:
    s, r, _ = p.call("PATCH", f"/teacher/classes/{cid}", {"login_mode": "roster"}); show("  picture cards", s, r.get("login_mode", r) if isinstance(r, dict) else r)
    s, ag, _ = p.call("GET", f"/teacher/classes/{cid}/agreements"); show("  agreements page", s, {k: ag.get(k) for k in ("needed", "open", "can_agree", "can_add", "version")} if s == 200 else ag)
    s, r, _ = p.call("POST", f"/teacher/classes/{cid}/roster/paste", {"names": "Hazel Hill", "dry_run": True}); show("  add child, preview", s, r)
    if s == 200:
        s, r, _ = p.call("POST", f"/teacher/classes/{cid}/roster/paste", {"names": "Hazel Hill", "students": r["students"], "agreement": {"version": ag.get("version"), "guardian": True, "lines": [1]}}); show("  add child with the agreement", s, r)
    s, r, _ = p.call("GET", f"/teacher/classes/{cid}/agreements"); show("  agreements now", s, r.get("students", r))
    s, r, _ = p.call("GET", f"/teacher/classes/{cid}/roster/cards")
    c = json.load(open(cards_file)); 
    if s == 200: c["Home Room"] = {"cid": cid, "code": r["code"], "cards": r["cards"]}
    json.dump(c, open(cards_file, "w"), indent=1)
