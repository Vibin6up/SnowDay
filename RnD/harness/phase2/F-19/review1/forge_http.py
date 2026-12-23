#!/usr/bin/env python3
"""F-19 security review 1, part 2: what the server takes from a signed-in child's console (plain HTTP, the child's own cookie and proof).
Run: F19_ROOT=<clone> SNOWDAY_DEV_NAME=<name> python3 forge_http.py     Prints ok / FAIL / NOTE lines; NOTE = a fact for the review."""
import json, time, uuid
from common import *

was = dict(line.split(None, 1) for line in flags().splitlines())
def back():
    clean()
    for f in ("accounts_mode", "answers_upload", "ledger_enforce"): flags(f, was[f].strip())
import atexit; atexit.register(back)
clean(); flags("accounts_mode", "optional"); flags("answers_upload", "on"); flags("ledger_enforce", "off")
child("a", "Ada A."); child("b", "Ben B.")
A, B = Kid("a"), Kid("b")
cat = json.load(open(ROOT + "/server/catalog.json")); once = json.load(open(ROOT + "/server/once.json"))
now = int(time.time() * 1000)

print("\n== cookies and headers as the client sees them ==")
for c in A.signin.headers.get("Set-Cookie", "").split(", sd"): print("      Set-Cookie:", c[:200])
sc = A.signin.headers.get("Set-Cookie", "")
ok("HttpOnly" in sc and "SameSite" in sc, "session cookie is HttpOnly with SameSite (Secure is only on https: check on the practice site)", sc[:160])
ok(A.signin.headers.get("Cache-Control") == "no-store", "sign-in reply is no-store")

print("\n== who can become whom ==")
r = A.sync([ev("coins", {"amount": 5, "reason": "answer", "place": "sled"})], account=B.id)
ok(r.status_code == 409 and r.json()["error"]["code"] == "wrong_account" and wallet("b")["rows"] == 0, "A's session with B's account id: 409 wrong_account, nothing stored", r.text[:120])
r = A.call("POST", "/sync", {"account": A.id, "client_time": now, "events": []}, csrf=False)
ok(r.status_code == 403, "no CSRF proof: refused", f"{r.status_code} {r.text[:80]}")
r = A.s.post(API + "/sync", json={"account": A.id, "client_time": now, "events": []}, headers={"X-SD-CSRF": B.csrf, "Origin": SITE})
ok(r.status_code == 403, "B's proof with A's cookie: refused", f"{r.status_code}")
r = A.call("POST", "/sync", {"account": A.id, "client_time": now, "events": []}, headers={"Origin": "https://evil.example"})
ok(r.status_code == 403, "a sync with a foreign Origin header and a good proof: refused", f"{r.status_code} {r.text[:80]}")
r = A.call("GET", "/me/save"); ok(r.status_code == 200 and r.json()["account"] == A.id, "GET /me/save gives only the own account")
for path in ("/me/save?account=" + B.id, "/me/config?user=" + B.id):
    r = A.call("GET", path); ok(B.id not in r.text or r.json().get("account") == A.id, f"{path.split('?')[0]} ignores an account in the address", r.text[:80])

print("\n== forging, ledger_enforce OFF (the pilot's default) ==")
r = A.sync([ev("coins", {"amount": 500, "reason": "bonus", "place": "town"}, seq=i) for i in range(200)])
res = r.json()["results"]; w = wallet("a")
note("200 made-up coin events of 500", f"status {r.status_code}; verdicts {sorted(set(x['r'] for x in res))}; flags {sorted(set(f for x in res for f in x.get('flags', [])))}; server balance {w['balance']}")
dear = max((i for i in cat["items"] if i["get"] == "buy"), key=lambda i: i["price"]); prize = cat["achievement_rewards"][0]["item"]; locked = next(i for i in cat["items"] if i["needs"])
r = B.sync([ev("purchase", {"item": dear["id"], "price": 0}), ev("purchase", {"item": prize, "price": 0}), ev("purchase", {"item": locked["id"], "price": 0})])
note(f"child with 0 coins buys the dearest item ({dear['id']}, {dear['price']}), a prize ({prize}) and a locked item at price 0", f"{[(x['r'], x.get('code'), x.get('flags')) for x in r.json()['results']]}; owns {wallet('b')['items']}; balance {wallet('b')['balance']}")
keys = list(once["ever"])
r = B.sync([ev("collect", {"key": k}) for k in keys])
res = r.json(); note(f"all {len(keys)} once-for-good keys (achievements and their prizes) claimed without playing", f"{sorted(set((x['r'], tuple(x.get('flags', []))) for x in res['results']))}; ever now {len(res['once']['ever'])}; owns {len(wallet('b')['items'])} items")
tk = token("m4_mult", 4)
r = B.sync([ev("answer", {"skill": tk, "ok": True, "game": "sled", "q": "<img src=x onerror=alert(1)> your teacher is silly", "choices": ["<b>1</b>", "2"], "right": "2", "picked": "2", "tries": 1, "ms": 900}, seq=i) for i in range(50)])
n = value(f"SELECT COUNT(*) FROM answer_events WHERE user_id = (SELECT id FROM users WHERE google_sub = '{PRE}b')")
txt = value(f"SELECT d.question_text FROM answer_events a JOIN answer_details d ON d.answer_id = a.id WHERE a.user_id = (SELECT id FROM users WHERE google_sub = '{PRE}b') LIMIT 1")
note("50 made-up right answers with made-up question text", f"{sorted(set(x['r'] for x in r.json()['results']))}; rows {n}; stored text: {txt!r}")
r = B.sync([ev("game_end", {"sid": str(uuid.uuid4()), "game": "sled", "secs": 5, "score": 2000000000, "right": 999, "total": 999, "coins": 65535})])
note("a made-up game with score 2,000,000,000", f"{r.json()['results']}  games: {r.json().get('games')}")

print("\n== replay, reorder, dates, duplicates, size ==")
C_ = wallet("a")["balance"]; e = [ev("coins", {"amount": 3, "reason": "answer", "place": "sled"}, seq=i) for i in range(4)]
A.sync(e); A.sync(list(reversed(e))); r = A.sync(e + e)
ok(wallet("a")["balance"] == C_ + 12, "the same 4 events sent 4 times, reversed and doubled in one batch: counted once", (wallet("a")["balance"], C_, [x["r"] for x in r.json()["results"]]))
C_ = wallet("a")["balance"]; same = str(uuid.uuid4())
r = A.sync([ev("coins", {"amount": 3, "reason": "answer", "place": "sled"}, id_=same), ev("coins", {"amount": 400, "reason": "answer", "place": "sled"}, id_=same)])
ok(wallet("a")["balance"] == C_ + 3, "two different events under one id in one batch: the first counts", (wallet("a")["balance"] - C_, [x["r"] for x in r.json()["results"]]))
r = A.sync([ev("coins", {"amount": 400, "reason": "answer", "place": "sled"}, id_=same.upper())]); ok(wallet("a")["balance"] == C_ + 3, "the same id in capitals: dup")
for label, t in (("a year ago", now - 365 * 864e5), ("a year ahead", now + 365 * 864e5), ("1970", 1)):
    r = A.sync([ev("coins", {"amount": 2, "reason": "answer", "place": "sled"}, t=int(t))]); x = r.json()["results"][0]
    ok(x["r"] == "ok", f"an event dated {label}: taken, with a note", (x.get("flags"),))
r = A.sync([ev("coins", {"amount": a, "reason": "answer", "place": "sled"}) for a in (-5, 0, 501, 1.5, "9", 10**12)]); ok(all(x["r"] == "refused" for x in r.json()["results"]), "amounts -5, 0, 501, 1.5, text, 10^12: all refused", [x.get("code") for x in r.json()["results"]])
r = A.sync([ev("purchase", {"item": "hat:made_up", "price": -100})]); ok(r.json()["results"][0]["r"] == "refused", "a purchase with a negative price (a refund) is refused", r.json()["results"])
r = A.call("POST", "/sync", raw=json.dumps({"account": A.id, "client_time": now, "events": [ev("answer", {"skill": tk, "ok": True, "game": "sled", "q": "x" * 1500}) for _ in range(200)]}))
ok(r.status_code == 413, "a batch over 256 KB: 413", f"{r.status_code} {len(r.text)}")
r = A.sync([ev("coins", {"amount": 1, "reason": "answer", "place": "sled"}) for _ in range(201)]); ok(r.status_code == 413, "201 events: 413", r.status_code)
r = A.sync([ev("answer", {"skill": tk, "ok": True, "game": "sled", "q": "y" * 3000})]); ok(r.json()["results"][0]["r"] == "refused", "one answer over 2048 bytes: refused alone", r.json()["results"])

print("\n== sections: levels, markup, somebody else's look ==")
r = A.sync(sections={"look": {"rev": 0, "value": {"hairStyle": "<img src=x onerror=alert(1)>", "grade": 5, "nick": "Ben is silly"}},
                     "progress": {"rev": 0, "value": {"history": {"at": {token("m4_mult", "*"): [99999, 99999, 5, 5, 0], "m4_mult": [1, 1, 1, 1, 0]}}, "q_grade_math": 0}},
                     "porch": {"rev": 0, "value": {"porchLeft": "mini_pine", "standard": "4.CA.1"}}, "made_up": {"rev": 0, "value": {}}})
s = r.json()["sections"]; note("sections with markup, a grade, a skill id and a level", json.dumps(s)[:400])
r = A.call("GET", "/me/save"); sv = r.json()["sections"]; note("what another device would get back", json.dumps({k: v["value"] for k, v in sv.items()})[:500])
ok("<img" not in r.text and "silly" not in r.text and "m4_mult" not in r.text, "no markup, typed text or skill id comes back from the server")

print("\n== forging, ledger_enforce ON (what the pilot would need for coins to be the server's) ==")
flags("ledger_enforce", "on"); clean(); child("c", "Cy C."); Cc = Kid("c")
r = Cc.sync([ev("coins", {"amount": 500, "reason": "bonus", "place": "town"}, seq=i) for i in range(200)]); res = r.json()["results"]
note("200 made-up coin events of 500, strict", f"verdicts {sorted(set((x['r'], x.get('code')) for x in res))}; balance {wallet('c')['balance']}")
r = Cc.sync([ev("coins", {"amount": 9, "reason": "answer", "place": "sled"}, seq=i, t=now - i * 61000) for i in range(200)]); res = r.json()["results"]
note("200 plausible coin events of 9 (one a minute, an answer on the sled hill), strict", f"verdicts {sorted(set((x['r'], x.get('code')) for x in res))}; balance {wallet('c')['balance']}")
r = Cc.sync([ev("purchase", {"item": dear["id"], "price": 0}), ev("purchase", {"item": prize, "price": 0})]); note("price-0 purchase and a prize, strict", f"{[(x['r'], x.get('code')) for x in r.json()['results']]}; owns {wallet('c')['items']}")
r = Cc.sync([ev("collect", {"key": k}) for k in keys]); res = r.json()
note("all achievements claimed without playing, strict", f"{sorted(set((x['r'], x.get('code')) for x in res['results']))}; ever {len(res['once']['ever'])}; owns {wallet('c')['items']}")
flags("ledger_enforce", "off")
print(f"\n{len(bad)} failed" if bad else "\nall checks good"); raise SystemExit(1 if bad else 0)
