#!/usr/bin/env python3
"""Usage: 11-delete-b.py PHPPORT API-INDEX-FILE CARDS.json STEP
   STEP parent-add     the parent adds Hazel H. with the agreement (needs parent_approval on and the fence open: rehearsal only)
        play           Birch B. of Mitten Room plays a little (new since the backup: a restore loses it)
        teacher-delete the owner, as the teacher of Owner Room, archives and deletes that class on the class page
        take-back      the parent takes the agreement for Hazel H. back
        look           who is there now"""
import sys, json, os, subprocess, time, uuid
sys.path.insert(0, os.path.dirname(__file__))
from sdapi import Client
php_port, sim, cards_file, step = int(sys.argv[1]), sys.argv[2], sys.argv[3], sys.argv[4]; origin = f"http://127.0.0.1:{php_port}"
cards = json.load(open(cards_file))
def sql(q): return subprocess.run(["mariadb", "--no-defaults", f"--socket={os.environ['DBSOCK']}", f"--user={os.environ['USER']}", "-N", "-B", "u000_upg", "-e", q], capture_output=True, text=True).stdout.strip()
def who(sub):
    c = Client("127.0.0.1", php_port, origin, sim_file=sim); s, r, _ = c.call("POST", "/auth/test", {"google_id": sub}); assert s == 200, (sub, s, r); return c
def show(what, s, r): print(f"{s}  {what}: {json.dumps(r)[:300]}", flush=True)
def home(p): return next(c["id"] for c in p.call("GET", "/teacher/classes")[1]["classes"] if c["name"] == "Home Room")
if step == "parent-add":
    p = who("seed-parent-1"); cid = home(p)
    s, ag, _ = p.call("GET", f"/teacher/classes/{cid}/agreements"); show("agreements page", s, {k: ag.get(k) for k in ("needed", "open", "can_agree", "can_add", "version")})
    s, r, _ = p.call("POST", f"/teacher/classes/{cid}/roster/paste", {"names": "Hazel Hill", "dry_run": True}); show("add child, preview", s, r)
    s, r, _ = p.call("POST", f"/teacher/classes/{cid}/roster/paste", {"names": "Hazel Hill", "students": r.get("students"), "agreement": {"version": ag.get("version"), "guardian": True, "lines": [1]}}); show("add child with the agreement", s, r)
    s, r, _ = p.call("GET", f"/teacher/classes/{cid}/agreements"); show("agreements now", s, r.get("students", r))
    s, r, _ = p.call("GET", f"/teacher/classes/{cid}/roster/cards")
    if s == 200: cards["Home Room"] = {"cid": cid, "code": r["code"], "cards": r["cards"]}; json.dump(cards, open(cards_file, "w"), indent=1)
elif step == "play":
    c = cards["Mitten Room"]; card = next(x for x in c["cards"] if x["display_name"] == "Birch B.")
    k = Client("127.0.0.1", php_port, origin, sim_file=sim); s, r, _ = k.call("POST", "/auth/roster/names", {"code": c["code"]})
    h = next(n["handle"] for n in r["names"] if n["display_name"] == "Birch B.")
    s, r, _ = k.call("POST", "/auth/roster/sign-in", {"code": c["code"], "handle": h, "pictures": card["pictures"]}); show("Birch B. signs in", s, (r.get("me") or r).get("user", r))
    now = int(time.time() * 1000)
    ev = [{"id": str(uuid.uuid4()), "t": now - 500, "type": "coins", "d": {"amount": 7, "reason": "found", "place": "town"}}]
    s, r, _ = k.call("POST", "/sync", {"account": k.me["user"]["id"], "client_time": now, "build": "2027.01.1", "events": ev}); show("Birch B. finds 7 coins", s, r.get("wallet", r))
elif step == "teacher-delete":
    o = who("seed-owner"); cid = cards["Owner Room"]["cid"]
    s, r, _ = o.call("DELETE", f"/teacher/classes/{cid}", {}); show("delete Owner Room without archiving first", s, r)
    s, r, _ = o.call("POST", f"/teacher/classes/{cid}/archive", {}); show("archive Owner Room", s, r.get("status", r) if isinstance(r, dict) else r)
    s, r, _ = o.call("DELETE", f"/teacher/classes/{cid}", {}); show("delete Owner Room", s, r)
    if s == 409 or s == 422: s, r, _ = o.call("DELETE", f"/teacher/classes/{cid}", {"confirm": "Owner Room"}); show("delete Owner Room, name typed", s, r)
elif step == "take-back":
    p = who("seed-parent-1"); cid = home(p)
    s, r, _ = p.call("GET", f"/teacher/classes/{cid}/agreements"); kid = (r.get("students") or [{}])[0]; show("agreements", s, r.get("students", r))
    s, r, _ = p.call("DELETE", f"/teacher/classes/{cid}/students/{kid.get('id')}/agreement", {"confirm": kid.get("display_name")}); show("take the agreement back", s, r)
print("NOW:", sql("""select concat_ws(' ', (select count(*) from users where status<>'deleted'), 'accounts;', (select count(*) from classes where status<>'deleted'), 'classes;',
  'Acorn A.:', (select count(*) from users where display_name='Acorn A.' and auth_type='roster' and status<>'deleted'), 'Birch B.:', (select count(*) from users where display_name='Birch B.' and auth_type='roster' and status<>'deleted'),
  'Fir F.:', (select count(*) from users where display_name='Fir F.' and status<>'deleted'), 'Hazel H.:', (select count(*) from users where display_name='Hazel H.' and status<>'deleted'),
  'Owner Room:', (select count(*) from classes where name='Owner Room' and status<>'deleted'), 'Home Room:', (select count(*) from classes where name='Home Room' and status<>'deleted'),
  'waiting adult:', (select count(*) from users where google_sub='seed-waiting-1' and status<>'deleted'),
  'agreements that count:', (select count(*) from parent_agreements where withdrawn_at is null), 'taken back:', (select count(*) from parent_agreements where withdrawn_at is not null),
  'Birch coins:', (select coalesce(sum(w.balance),0) from wallets w join users u on u.id=w.user_id where u.display_name='Birch B.' and u.auth_type='roster'))"""))
