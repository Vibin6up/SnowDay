#!/usr/bin/env python3
"""First start, through the real calls the teacher page makes (env local: the test sign-in stands in for Google).
Usage: 09-first-start.py PORT OUT.json PHPPORT API-INDEX-FILE     Writes the cards it made to OUT.json for the later steps."""
import sys, json, os, subprocess
sys.path.insert(0, os.path.dirname(__file__))
from sdapi import Client
port, out, php_port, sim = int(sys.argv[1]), sys.argv[2], int(sys.argv[3]), sys.argv[4]; origin = f"http://127.0.0.1:{php_port}"
def who(sub):
    c = Client("127.0.0.1", php_port, origin, sim_file=sim); s, r, _ = c.call("POST", "/auth/test", {"google_id": sub}); assert s == 200, (sub, s, r); return c
def show(what, s, r): print(f"{s}  {what}: {json.dumps(r)[:330]}", flush=True)
def sql(q): return subprocess.run(["mariadb", "--no-defaults", f"--socket={os.environ['DBSOCK']}", f"--user={os.environ['USER']}", "-N", "-B", "u000_upg", "-e", q], capture_output=True, text=True).stdout.strip()

o = who("seed-owner")
s, r, _ = o.call("GET", "/owner/flags"); show("owner switches as they are", s, r.get("flags", r))
s, r, _ = o.call("PUT", "/owner/flags", {"ledger_enforce": "on"}); show("owner tries a switch that is not his (ledger_enforce)", s, r)
s, r, _ = o.call("GET", "/owner/domain-rules"); show("domain rules at the start", s, r)
print("teacher hd / email_domain in the seed:", sql("select google_sub, hd, email_domain from users where role='teacher'").replace("\n", " | "))

def make_class(t, name):
    s, r, _ = t.call("POST", "/teacher/classes", {"name": name, "grade": 3}); show(f"make class {name}", s, {k: r.get(k) for k in ("id", "code", "name", "login_mode", "kind")} if s < 300 else r)
    cid = r["id"]; s, r, _ = t.call("PATCH", f"/teacher/classes/{cid}", {"login_mode": "roster"}); show("  sign-in: picture cards", s, r.get("login_mode", r) if isinstance(r, dict) else r)
    return cid
def paste(t, cid, names):
    s, r, _ = t.call("POST", f"/teacher/classes/{cid}/roster/paste", {"names": names, "dry_run": True}); show("  Add students, Next (preview)", s, [n.get("display_name") for n in r.get("names", [])] or r)
    if s != 200: return s
    s, r, _ = t.call("POST", f"/teacher/classes/{cid}/roster/paste", {"names": names, "students": r["students"]}); show("  Add N students", s, r)
    return s

three = "Acorn Adams\nBirch Baker\nCedar Cole"
print("\n--- A. the sheet's day 1, teacher of a school with NO student rule yet, student_signup = pilot")
sql("update users set hd='school.example', email_domain='school.example' where google_sub='seed-teacher-1'")
t1 = who("seed-teacher-1"); c1 = make_class(t1, "Mitten Room"); a = paste(t1, c1, three)
print("\n--- B. the sheet's 'second account of your own' when that is a personal mail account (no school domain)")
sql("update users set hd=NULL, email_domain='gmail.com' where google_sub='seed-teacher-2'")
t2 = who("seed-teacher-2"); c2 = make_class(t2, "Scarf Room"); b = paste(t2, c2, "Dove Dale\nElm Eddy")
print("\n--- C. the owner enters the school's student addresses and a staff ending (RUNBOOK first time setup, step 8)")
dom = sql("select hd from users where google_sub='seed-teacher-1'") or "example.test"
s, r, _ = o.call("POST", "/owner/domain-rules", {"domain": dom, "outcome": "student"}); show(f"student rule for {dom}", s, r)
if s == 409 and "fields" in r.get("error", {}):
    s, r, _ = o.call("POST", "/owner/domain-rules", {"domain": dom, "outcome": "student", "confirm": True}); show("  confirmed", s, r)
s, r, _ = o.call("POST", "/owner/domain-rules", {"domain": "staff.school.example", "outcome": "staff_approved"}); show("staff ending staff.school.example", s, r)
if s == 409 and "fields" in r.get("error", {}):
    s, r, _ = o.call("POST", "/owner/domain-rules", {"domain": "staff.school.example", "outcome": "staff_approved", "confirm": True}); show("  confirmed", s, r)
print("\n--- D. again as in A and B")
a2 = paste(t1, c1, three); b2 = paste(t2, c2, "Dove Dale\nElm Eddy")
print("\n--- E. the owner makes the class himself (the fence lets the site's owner through)")
c3 = make_class(o, "Owner Room"); e = paste(o, c3, "Fir Ford\nGale Green")
cards = {}
for t, cid, name in ((t1, c1, "Mitten Room"), (t2, c2, "Scarf Room"), (o, c3, "Owner Room")):
    s, r, _ = t.call("GET", f"/teacher/classes/{cid}/roster/cards"); show(f"cards of {name}", s, {"code": r.get("code"), "n": len(r.get("cards", []))} if s == 200 else r)
    if s == 200: cards[name] = {"cid": cid, "code": r["code"], "cards": r["cards"]}
json.dump(cards, open(out, "w"), indent=1)
print("\n--- F. a child signs in with a card")
for name, c in cards.items():
    if not c["cards"]: continue
    k = Client("127.0.0.1", php_port, origin, sim_file=sim); s, r, _ = k.call("POST", "/auth/roster/names", {"code": c["code"]}); show(f"{name}: names for the code", s, r)
    if s != 200: continue
    card = c["cards"][0]; h = next(n["handle"] for n in r["names"] if n["display_name"] == card["display_name"])
    s, r, _ = k.call("POST", "/auth/roster/sign-in", {"code": c["code"], "handle": h, "pictures": card["pictures"]}); show(f"{name}: {card['display_name']} taps the pictures", s, (r.get("me") or r).get("user", r) if isinstance(r, dict) else r)
    break
