"""Accounts with no class: an approved teacher who tries the game, and a child whose class is gone. Do their answers,
plays and coins get stored (class number 0), or do they come back 'held: try_later' for ever?
Also: the reply's size with 200 flagged events, and the time of one full batch.
Run: SD_PORT=<port> SD_NAME=<instance> python3 r8_noclass.py"""
import time, json
from lib import *
set_flag('accounts_mode', 'optional'); set_flag('answers_upload', 'on')
forget_limits()
def full(u, tag):
    return [u.coins(2), u.answer(), u.answer({"skill": "deadbeef"}), u.ev("game_end", {"sid": uuid7(), "game": "sled", "secs": 30, "score": 3}), u.ev("purchase", {"item": "ride:skates", "price": 30}),
            u.ev("collect", {"key": "flake1", "coins": 1}), u.ev("collect", {"key": "ach:first_coin"}), u.ev("santa", {"flyby": "nc-" + tag, "coins": 5}), u.ev("session", {"kind": "beat", "place": "town", "secs": 30})]
g = rows("SELECT u.google_sub FROM users u WHERE u.role = 'teacher' AND u.approval = 'approved' ORDER BY u.id LIMIT 1;")
T = User(g[0]["google_sub"]); ut = T.uid()
st, js, *_ = T.sync(full(T, "t")); print("teacher (no class):", st, said(js) if st == 200 else js)
print("  rows:", {k: v for k, v in totals(ut).items()}, rows(f"SELECT class_id, COUNT(*) AS n FROM answer_events WHERE user_id = {ut} GROUP BY class_id;"), rows(f"SELECT sandbox FROM wallets WHERE user_id = {ut};"))
S = User("seed-student-051"); us = S.uid()
print("child's class before:", rows(f"SELECT class_id, status FROM enrollments WHERE user_id = {us};"))
sql(f"UPDATE enrollments SET status = 'removed', ended_at = UTC_TIMESTAMP() WHERE user_id = {us};")
st, js, *_ = S.sync(full(S, "s")); print("child with no class (enrollment ended behind the session's back):", st, said(js) if st == 200 else js)
if st == 200: print("  rows:", rows(f"SELECT class_id, COUNT(*) AS n FROM answer_events WHERE user_id = {us} AND received_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 MINUTE) GROUP BY class_id;"), "once.day", js["once"]["day"])
sql(f"UPDATE enrollments SET status = 'active', ended_at = NULL WHERE user_id = {us};")
# sizes and time
forget_limits()
B = User("seed-student-052"); ub = B.uid(); sql(f"DELETE FROM sync_days WHERE user_id = {ub};")
evs = []
for i in range(100):
    evs.append(B.ev("santa", {"flyby": f"sz{i}", "present": 1, "coins": 500}, t=now_ms() + 400000))
    evs.append(B.ev("santa", {"flyby": f"sz{i}", "present": 1, "coins": 500}, t=now_ms() + 400000))
t = time.time(); st, js, hd, data = B.sync(evs, more={"config_version": "none"}); dt = time.time() - t
print(f"200 Santa events with every flag: {st} in {dt:.2f}s, reply {len(data)} B; longest result: {max(len(json.dumps(r)) for r in js['results'])} B; e.g. {js['results'][-1]}")
evs = [B.answer({"q": "W" * 200, "choices": ["c" * 40] * 6, "picked": "p" * 40, "right": "r" * 40}) for _ in range(200)]
body = json.dumps({"account": B.id, "client_time": now_ms(), "events": evs}); t = time.time(); st, js, hd, data = B.post("/sync", body)
print(f"200 answers, body {len(body)} B: {st} in {time.time() - t:.2f}s, reply {len(data)} B")
t = time.time(); st, js, hd, data = B.post("/sync", body); print(f"the same again (all dup): {st} in {time.time() - t:.2f}s")
for i in range(12): B.get("/me/save")
t = time.time(); codes = [B.get("/me/save")[0] for _ in range(60)]; print("72 GET /me/save in a row:", sorted(set(codes)), f"{time.time() - t:.2f}s for the last 60 (no limit on this call)")
