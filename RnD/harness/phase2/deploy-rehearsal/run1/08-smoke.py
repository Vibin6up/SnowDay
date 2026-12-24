#!/usr/bin/env python3
"""Does the live release answer the calls a lesson needs? Needs env local (test sign-in) and the fake school.
Usage: 08-smoke.py PORT"""
import sys, time, uuid, json
sys.path.insert(0, __import__("os").path.dirname(__file__))
from sdapi import Client
port = int(sys.argv[1]); origin = f"http://127.0.0.1:{port}"
def show(what, status, reply): print(f"{status}  {what}  {json.dumps(reply)[:150]}")
print("bootstrap:", Client("127.0.0.1", port, origin).call("GET", "/bootstrap")[1])
t = Client("127.0.0.1", port, origin); s, r, _ = t.call("POST", "/auth/test", {"google_id": "seed-teacher-1"}); show("teacher sign-in", s, r.get("me", r))
s, r, _ = t.call("GET", "/teacher/classes"); show("teacher classes", s, [c.get("name") for c in r.get("classes", [])] or r)
cid = r["classes"][0]["id"] if s == 200 else None
if cid:
    s, r, _ = t.call("GET", f"/teacher/classes/{cid}/students"); show("students", s, len(r.get("students", [])) if s == 200 else r)
    s, r, _ = t.call("GET", f"/teacher/classes/{cid}/live"); show("live", s, len(r.get("students", [])) if s == 200 else r)
k = Client("127.0.0.1", port, origin); s, r, _ = k.call("POST", "/auth/test", {"google_id": "seed-student-003"}); show("student sign-in", s, (r.get("me") or r).get("user", r))
s, r, _ = k.call("GET", "/me/config"); show("me/config", s, list(r)[:6] if s == 200 else r)
skills = [x["t"] for v in r.get("skills", {}).values() for x in v] if s == 200 else []
now = int(time.time() * 1000)
ev = [{"id": str(uuid.uuid4()), "t": now - 1000, "type": "session", "d": {"kind": "beat", "place": "game", "game": "sled", "secs": 30, "tier": "low"}}]
if skills: ev += [{"id": str(uuid.uuid4()), "t": now - 900, "type": "answer", "d": {"skill": skills[0], "q": "7 x 8 = ?", "choices": ["54", "56", "63"], "picked": "56", "right": "56", "ok": True, "tries": 1, "ms": 5000, "game": "sled", "ctx": "card"}},
                  {"id": str(uuid.uuid4()), "t": now - 800, "type": "coins", "d": {"amount": 2, "reason": "answer", "place": "sled"}}]
s, r, _ = k.call("POST", "/sync", {"account": k.me["user"]["id"] if k.me else "", "client_time": now, "build": "2027.01.1", "events": ev}); show("sync", s, {a: r[a] for a in list(r)[:5]} if isinstance(r, dict) else r)
s, r, _ = k.call("GET", "/me/save"); show("me/save", s, r.get("wallet", r))
o = Client("127.0.0.1", port, origin); s, r, _ = o.call("POST", "/auth/test", {"google_id": "seed-owner"}); show("owner sign-in", s, (r.get("me") or r).get("user", r))
s, r, _ = o.call("GET", "/owner/flags"); show("owner flags", s, r)
