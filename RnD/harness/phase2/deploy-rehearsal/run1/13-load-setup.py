#!/usr/bin/env python3
"""Before the load runs (env local): every seeded class gets picture cards, and the three teachers stay signed in.
Rehearsal aid: the seeded teachers get a school domain by SQL so that the pilot fence lets them add cards.
Usage: 13-load-setup.py PHPPORT API-INDEX-FILE OUT.json"""
import sys, json, os, subprocess
sys.path.insert(0, os.path.dirname(__file__))
from sdapi import Client
php_port, sim, out = int(sys.argv[1]), sys.argv[2], sys.argv[3]; origin = f"http://127.0.0.1:{php_port}"
def sql(q): return subprocess.run(["mariadb", "--no-defaults", f"--socket={os.environ['DBSOCK']}", f"--user={os.environ['USER']}", "-N", "-B", "u000_upg", "-e", q], capture_output=True, text=True).stdout.strip()
sql("update users set hd='school.example', email_domain='school.example' where google_sub like 'seed-teacher-%'")
kids, teachers = [], []
for i in (1, 2, 3):
    t = Client("127.0.0.1", php_port, origin, sim_file=sim); s, r, _ = t.call("POST", "/auth/test", {"google_id": f"seed-teacher-{i}", "keep": True}); assert s == 200, r
    classes = [c for c in t.call("GET", "/teacher/classes")[1]["classes"] if c["name"].endswith("Room") and "Mitten" not in c["name"] and "Scarf" not in c["name"]]
    for c in classes:
        s, r, _ = t.call("PATCH", f"/teacher/classes/{c['id']}", {"login_mode": "both"}); assert s == 200, r
        s, r, _ = t.call("POST", f"/teacher/classes/{c['id']}/roster/give-all", {}); assert s == 200, (s, r)
        print(f"{c['name']}: code {r['code']}, {len(r['cards'])} cards ({len(r['made'])} new)")
        kids += [{"code": r["code"], "name": k["display_name"], "pictures": k["pictures"], "class": c["name"]} for k in r["cards"] if k["pictures"]]
    teachers.append({"cookies": t.cookies, "csrf": t.csrf, "cids": [c["id"] for c in classes]})
json.dump({"kids": kids, "teachers": teachers}, open(out, "w"))
print(len(kids), "children with cards;", len(teachers), "teachers signed in")
