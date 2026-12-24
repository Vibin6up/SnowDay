#!/usr/bin/env python3
"""F-19 security review 2: "Let's wait a minute" (429 slow_down). Can a classroom of 25 children behind ONE school address get it for
doing nothing wrong? Plain HTTP from one address, as a class would be.
Run: F19_ROOT=<clone> SNOWDAY_DEV_NAME=<name> python3 rate.py"""
import atexit, sys, time
import requests
from common import *
was = dict(line.split(None, 1) for line in flags().splitlines())
def back():
    clean(); sql("DELETE FROM domain_rules WHERE note = 'f19 review 2'")
    for f in ("accounts_mode", "picture_login"): flags(f, was[f].strip())
atexit.register(back); clean(); flags("accounts_mode", "optional"); flags("picture_login", "on")
sql("INSERT INTO domain_rules (domain, outcome, priority, note, created_at) VALUES ('school.example', 'student', 0, 'f19 review 2', UTC_TIMESTAMP())")
child("t", "Tess T.", "teacher"); sql(f"UPDATE users SET hd='school.example' WHERE google_sub='{PRE}t'"); t = Kid("t")
def made(name, **more):
    r = t.call("POST", "/teacher/classes", dict({"name": name, "grade": 2, "domain_lock": "any"}, **more)); r.raise_for_status(); return r.json()
p1, p2 = (made(f"Picture Room {n}", login_mode="roster", pin_length=3) for n in (1, 2)); plain = made("Typing Room")
for c in (p1, p2):
    r = t.call("POST", f"/teacher/classes/{c['id']}/roster/paste", {"names": "Rivera, Maya\nBo Chan", "students": 0}); r.raise_for_status()
def names(code):
    r = requests.post(API + "/auth/roster/names", json={"code": code}, headers={"Origin": SITE}, timeout=20)
    return "names" if r.status_code == 200 else r.json()["error"]["code"]
def typo(i): return "BCD-" + "".join("BCDFGHJKLM"[int(d)] for d in f"{i:03d}")
def tally(xs): return {k: xs.count(k) for k in dict.fromkeys(xs)}

print("== picture login, 25 children of one class type the right code, one address =="); sql("DELETE FROM rate_limits")
r = [names(p1["code"]) for _ in range(25)]; ok(set(r) == {"names"}, "all 25 get the names", tally(r))
r = [names(p1["code"]) for _ in range(75)]; ok(set(r) == {"names"}, "and three more tries each (100 requests in all, under 300 a minute)", tally(r))

print("\n== the first morning: the building mistypes 25 codes in ten minutes BEFORE anybody of the class got in =="); sql("DELETE FROM rate_limits")
r = [names(typo(i)) for i in range(25)]; note("25 codes that do not work", tally(r))
a = names(p1["code"]); note("then the RIGHT code of a class that is new to this address", a)
ok(a == "names", "a class new to the address is not held up by other people's typing mistakes", a)

print("\n== the same, but one child of the class got in first (or the teacher opened the class page at school) =="); sql("DELETE FROM rate_limits")
first = names(p1["code"]); r = [names(typo(100 + i)) for i in range(25)]; note("first the right code once, then 25 that do not work", (first, tally(r)))
a, b, c = names(p1["code"]), names(p2["code"]), names(typo(999))
ok(a == "names", "the class that was used at this address goes on", a); note("another class, new to the address, and one more typing mistake", (b, c))

print("\n== class codes typed by signed-in children (Google sign-in), 25 accounts, one address =="); sql("DELETE FROM rate_limits")
kids = []
for i in range(25): child(f"k{i}", f"Kid {i}"); kids.append(Kid(f"k{i}"))
def look(k, code):
    r = k.call("POST", "/me/class/look", {"code": code, "i_am_student": True}); return "found" if r.status_code == 200 else r.json()["error"]["code"] + (f" retry {r.json()['error'].get('retry_after')}" if r.status_code == 429 else "")
r = []
for k in kids: r += [look(k, typo(500)), look(k, typo(501)), look(k, plain["code"])]
ok(r.count("found") == 25, "each of 25 children types two wrong codes and then the right one: all 25 find the class", tally(r))
sql("DELETE FROM rate_limits"); one = [look(kids[0], typo(600 + i)) for i in range(7)]; note("counters emptied. ONE child, seven wrong codes", one)
note("that child then types the right code", look(kids[0], plain["code"])); ok(look(kids[1], plain["code"]) == "found", "the child beside is not held up by it")
slot = int(time.time()) % 900; note("seconds into the quarter-hour of the clock now (the counter of wrong codes starts new at 0, 900 ...)", slot)
print(f"\n{len(bad)} failed" if bad else "\nall good"); sys.exit(1 if bad else 0)
