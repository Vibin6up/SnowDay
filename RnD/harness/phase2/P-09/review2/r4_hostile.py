"""D and E: hostile text in every field, unknown fields, boundaries of every number, broken JSON, sizes.
Then: where did the marker land? (a full dump of the private database and the logs are searched for it)
Run: SD_PORT=<port> python3 r4_hostile.py"""
import json, subprocess, os, glob, getpass, time
from lib import *
forget_limits()
A = User("seed-student-021"); ua = A.uid()
sql(f"DELETE FROM sync_days WHERE user_id = {ua};")
MARK = "ZQXMARK"
def show(name, r, cut=260):
    st, js, hd, data = r
    if st == 200 and js and "results" in js: print(f"  {name}: 200 {said(js)}"[:cut + 200])
    else: print(f"  {name}: {st} {data[:cut]!r}")
    return r

print("== D1. boundaries of every number: nothing may come back 'held: try_later' (that is a database error)")
skill = fnv("m3_mult:3")
big = [A.ev("game_end", {"sid": uuid7(), "game": "sled", "secs": 14400, "score": 2_000_000_000, "right": 999, "total": 999, "coins": 65535, "quit": True}),
       A.ev("game_end", {"sid": uuid7(), "game": "sled", "secs": 10**9, "score": -2_000_000_000, "right": 10**6, "total": 10**6, "coins": 10**9}),
       A.answer({"tries": 50, "ms": 600000, "wms": 600000, "hints": 50, "picked2": "x" * 40, "final_ok": True, "item": "A" * 40, "err": "e" * 24, "err2": "f" * 24, "sid": uuid7(),
                 "q": "\U0001F600" * 200, "choices": ["\U0001F600" * 10] * 12, "picked": "\U0001F600" * 40, "right": "\U0001F600" * 40}),
       A.answer({"tries": 10**9, "ms": 10**12, "wms": 10**12, "hints": 10**6}),
       A.ev("session", {"kind": "beat", "place": "game", "game": "sled", "secs": 600, "tier": "high", "fps": 255}),
       A.ev("session", {"kind": "beat", "secs": 10**9, "fps": 10**9}),
       A.ev("purchase", {"item": "ride:skates", "price": 100000}), A.ev("purchase", {"item": "ride:skis", "price": 100001}),
       A.ev("santa", {"flyby": "z" * 24, "present": 2, "coins": 500}), A.ev("santa", {"flyby": "z" * 24, "present": 2, "part": "bonus", "coins": 500}),
       A.ev("collect", {"key": "flake1", "coins": 500}), A.coins(500, reason="bonus", place="town")]
big[0]["seq"] = 9_000_000_000_000_000; big[1]["t"] = 9_000_000_000_000_000
show("max values", A.sync(big), 900)
print("== D2. the wallet cap at its edge")
sql(f"UPDATE wallets SET balance = 999400 WHERE user_id = {ua}; ") if False else None
b0 = totals(ua)["balance"]
print("  (the ledger guard forbids setting a balance by hand; filling by events instead is 2000 events a day: the edge is tested in p3_cap.php)")

print("== D3. hostile text in every text field; unknown fields everywhere")
evil = ["<script>alert('" + MARK + "1')</script>", "<img src=x onerror=" + MARK + "2>", MARK + "3\u202Egnp.exe", MARK + "4\u0000nul", MARK + "5\r\nX-Injected: 1", MARK + "6\u200B\u200D\uFEFF", "' OR 1=1 -- " + MARK + "7",
        MARK + "8 " + "\u0301" * 30, "${jndi:" + MARK + "9}", MARK + "A\x1b[31mred", "{{" + MARK + "B}}", "=HYPERLINK(\"http://x\",\"" + MARK + "C\")"]
evs = []
for i, x in enumerate(evil):
    evs.append(A.answer({"q": x, "choices": [x[:40], "b"], "picked": x[:60], "picked2": x, "right": x, "note": MARK + "_unknown_d", "name": MARK}))
evs.append(A.answer({"skill": "deadbeef", "q": MARK + "_unknown_skill_q", "picked": MARK + "_usp", "extra": {"deep": [MARK] * 5}}))          # flagged unknown_skill -> sync_flags.payload
e = A.coins(500, place="zqxmark_place"); e["note"] = MARK + "_event_level"; e["d"]["memo"] = MARK + "_d_level"; evs.append(e)             # flagged -> payload
for fld, typ, d in [("game", "answer", None), ("ctx", "answer", None), ("rt", "answer", None), ("err", "answer", None), ("item", "answer", None), ("reason", "coins", None), ("place", "coins", None),
                    ("item", "purchase", None), ("key", "collect", None), ("item", "collect", None), ("flyby", "santa", None), ("part", "santa", None), ("game", "game_end", None), ("kind", "session", None),
                    ("place", "session", None), ("game", "session", None), ("tier", "session", None), ("gift", "gift_received", None), ("skill", "answer", None), ("sid", "answer", None)]:
    base = {"answer": A.answer(), "coins": A.coins(1), "purchase": A.ev("purchase", {"item": "ride:skates", "price": 30}), "collect": A.ev("collect", {"key": "flake2", "coins": 1}),
            "santa": A.ev("santa", {"flyby": "h1", "coins": 5}), "game_end": A.ev("game_end", {"sid": uuid7(), "game": "sled", "secs": 5}), "session": A.ev("session", {"kind": "beat", "place": "town"}),
            "gift_received": A.ev("gift_received", {"gift": "g0123456789abcdef"})}[typ]
    base["d"][fld] = "<b>" + MARK + "_" + typ + "_" + fld + "</b>"; evs.append(base)
    b2 = json.loads(json.dumps(base)); b2["id"] = uuid7(); b2["d"][fld] = "zqxmark_" + fld[:6]; evs.append(b2)          # a well-formed word of the child's own
x = A.coins(1); x["type"] = MARK + "_type"; evs.append(x)
x = A.coins(1); x["id"] = MARK + "_id"; evs.append(x)
st, js, hd, data = A.sync(evs[:100], more={"build": "1.2.3-zqxmrk", "note": MARK + "_batch_level", "config_version": MARK + "_cfgver"})
print("  batch 1:", st, said(js) if st == 200 else data[:300]); reply_text = data.decode("utf-8", "replace")
print("  echoed back to the child:", MARK in reply_text or "zqxmark" in reply_text, [m for m in set(__import__("re").findall(r"(?i)zqxmark\w*", reply_text))][:10])
st, js, hd, data = A.sync([], more={"build": "<" + MARK + ">"}); print("  build with html:", st, data[:200])
st, js, hd, data = A.sync([], sections={"look": {"rev": 0, "value": {"hair": "zqxmark_i_hate_you_sam", "ZQXMARK.key.I.am.a.sentence": 1, "note": "has space " + MARK}},
                                      "porch": {"rev": 0, "value": {"sign": "zqxmark.you.are.a.poo.head.signed.the.class"}}, "prefs": {"rev": 0, "value": {"level": 5, "mathLevel": "K", "lvl": "g5"}},
                                      MARK + "<section>": {"rev": 0, "value": {}}})
print("  sections:", st, json.dumps(js.get("sections")) if js else data[:300])

print("== D4. broken JSON and encodings (the whole batch: what does the device get?)")
good = json.dumps(A.coins(1))
def rawsync(name, events_json, more=""):
    body = '{"account": "%s", "client_time": %d, "events": [%s]%s}' % (A.id, now_ms(), events_json, more)
    return show(name, A.post("/sync", body.encode("utf-8", "surrogatepass") if isinstance(body, str) else body))
lone = json.loads(good); lone["id"] = uuid7()
rawsync("lone surrogate ESCAPE in one answer's text (what JSON.stringify makes of half an emoji)", good + "," + json.dumps(A.answer()).replace('"7 x 8 = ?"', '"half \\ud83d emoji"'))
rawsync("the same batch without that event", good)
b = ('{"account": "%s", "client_time": %d, "events": [' % (A.id, now_ms())).encode() + json.dumps(A.answer()).encode().replace(b"7 x 8 = ?", b"bad \xff\xfe utf8 \xc3\x28") + b"]}"
show("invalid UTF-8 bytes in a text", A.post("/sync", b))
rawsync("NUL escape in a key and an empty key", json.dumps(A.coins(1))[:-2] + ', "\\u0000k": 1, "": 2}}')
rawsync("duplicate keys: amount 1 then 400; type twice", '{"id": "%s", "seq": 1, "t": %d, "type": "answer", "type": "coins", "d": {"amount": 1, "reason": "bonus", "place": "town", "amount": 400}}' % (uuid7(), now_ms()))
rawsync("32 levels deep inside d", json.dumps(A.coins(1))[:-2] + ', "x": ' + "[" * 40 + "]" * 40 + "}}")
rawsync("numbers: 1e400, -0, 1E2, 0x10 as t", '{"id": "%s", "t": 1e400, "type": "coins", "d": {"amount": 1, "reason": "bonus", "place": "town"}}' % uuid7())
rawsync("sections with a NUL key", "", ', "sections": {"look": {"rev": 0, "value": {"\\u0000a": 1}}, "\\u0000sec": {"rev": 0}}')
rawsync("sections 40 deep", "", ', "sections": {"look": {"rev": 0, "value": ' + '{"a":' * 20 + "1" + "}" * 20 + "}}")
show("body is a list", A.post("/sync", "[1,2,3]")); show("body is a string", A.post("/sync", '"x"')); show("empty body", A.post("/sync", ""))
show("events is an object", A.sync(more={"events": {"0": A.coins(1)}})); show("account a list", A.sync(account=[A.id])); show("client_time text", A.sync(client_time="now"))
show("client_time 0 / negative", A.post("/sync", json.dumps({"account": A.id, "client_time": -5, "events": []})))

print("== E. sizes")
forget_limits()
pad = lambda n: json.dumps({"account": A.id, "client_time": now_ms(), "events": [], "pad": "x" * n})
for n in (262000, 262144, 300000, 10 * 1024 * 1024):
    t = time.time(); st, js, hd, data = A.post("/sync", pad(n)); print(f"  body ~{n} bytes: {st} {(js or {}).get('error', {}).get('code')} in {time.time() - t:.2f}s")
t = time.time(); st, js, hd, data = raw("POST", "/sync", pad(10 * 1024 * 1024), {"Origin": BASE}); print(f"  10 MB, signed out: {st} {(js or {}).get('error', {}).get('code')} in {time.time() - t:.2f}s")
st, js, hd, data = A.sync([A.coins(1) for _ in range(201)]); print("  201 events:", st, js.get("error"))
e = A.answer({"q": "q" * 1990}); st, js, *_ = A.sync([e, A.coins(1, place="town") | {"d": {"amount": 1, "reason": "bonus", "place": "town", "pad": "p" * 480}}, A.coins(1) | {"d": {"amount": 1, "reason": "bonus", "place": "town", "pad": "p" * 420}}]); print("  d over 2048 / over 512 / under:", said(js))
# a 256 KB batch of 200 answers at the largest size each: time and the reply's size
evs = [A.answer({"q": "W" * 200, "choices": ["c" * 40] * 12, "picked": "p" * 40, "right": "r" * 40, "picked2": "s" * 40, "item": "i" * 40, "pad": "x" * 300}) for _ in range(200)]
body = json.dumps({"account": A.id, "client_time": now_ms(), "events": evs}); t = time.time(); st, js, hd, data = A.post("/sync", body)
print(f"  200 largest answers: body {len(body)} B -> {st} in {time.time() - t:.2f}s, reply {len(data)} B, {dict((k, said(js).count(k)) for k in set(said(js))) if st == 200 else data[:200]}")
st, js, hd, data = A.get("/me/save"); print("  /me/save size", len(data)); st, js, hd, data = A.sync([], more={"config_version": js and "x"}); print("  idle sync size with whole config", len(data))
cfgv = js["config"]["version"]; st, js, hd, data = A.sync([], more={"config_version": cfgv}); print("  idle sync size, config known", len(data))

print("== where the marker is now")
sock = f"/var/tmp/snowday-dev-{os.getuid()}/{ENV['SNOWDAY_DEV_NAME']}/db.sock"
dump = subprocess.run(["mariadb-dump", "--no-defaults", f"--socket={sock}", f"--user={getpass.getuser()}", "--skip-extended-insert", "--hex-blob", "snowday_local"], capture_output=True).stdout.decode("utf-8", "replace")
import re
by = {}
for line in dump.split("\n"):
    if re.search("(?i)zqxm", line):
        m = re.match(r"INSERT INTO `(\w+)`", line); t = m.group(1) if m else "?"
        by.setdefault(t, []).append(line)
for t, lines in by.items():
    marks = sorted(set(re.findall(r"(?i)zqxm\w*", " ".join(lines))))
    print(f"  table {t}: {len(lines)} rows hold a marker: {marks[:40]}")
    if t in ("sync_flags", "player_profiles", "wallet_ledger", "student_live", "once_claims", "sync_events", "game_sessions"): print("     e.g.", lines[0][:420])
logs = glob.glob(os.path.expanduser(f"~/.local/share/snowday-dev/{ENV['SNOWDAY_DEV_NAME']}/logs/*")) + glob.glob(os.path.expanduser(f"~/.local/share/snowday-dev/{ENV['SNOWDAY_DEV_NAME']}/*.log")) + [os.path.join(os.path.dirname(CLONE), "srv2.log")]
for f in logs:
    try: txt = open(f, errors="replace").read()
    except Exception: continue
    print(f"  log {os.path.basename(f)}: {len(txt)} B, marker lines: {len([l for l in txt.split(chr(10)) if re.search('(?i)zqxm', l)])}", [l[:200] for l in txt.split("\n") if re.search("(?i)zqxm", l)][:3])
ctl = [l for l in dump.split("\n") if "INSERT INTO `answer" in l and re.search(r"\\0|\\r|\\n|\x1b|\\Z", l) and "ZQXMARK" in l]
print("  control characters kept in answer rows:", len(ctl), [l[:200] for l in ctl[:2]])
print("consistency", consistency())
