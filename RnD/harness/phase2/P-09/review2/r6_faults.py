"""Crashes and faults in the middle of a batch: the worker is killed (or an error is thrown) after each statement of the
sync's transaction in turn, by hooks in the reviewer's patched copy (srv_fault.sh). After each fault:
  - is every event whole or absent (its seen-id row, its ledger row, its answer row, its play row together)?
  - do the totals agree with the rows (wallet = ledger, the day's counters = the rows of the day)?
Then the device sends the batch again, twice: does everything count exactly once?
Run: SD_PORT=<port of srv_fault.sh> SD_FAULT_FILE=<its fault file> python3 r6_faults.py"""
import os, json, sys
from lib import *
FAULT = os.environ["SD_FAULT_FILE"]
STEPS = ["after:sync_events", "after:sync_flags", "after:wallet_ledger", "after:wallets", "after:inventory", "after:once_claims", "after:game_sessions", "after:answer_events",
         "after:answer_details", "after:skill_state", "after:daily_skill_stats", "after:daily_student_stats", "after:daily_game_stats", "after:game_stats", "after:all", "after:commit", "after:sections"]
MODES = [("kill", 1), ("throw", 1), ("pdo1213", 1), ("pdo1213", 9), ("throw", 999), ("pdo1062", 1)]
A = User(os.environ.get("SD_CHILD", "seed-student-033")); ua = A.uid()      # a child with a fresh day: the day's coin total stops at 65,535 (the top of its column)
sql(f"DELETE FROM sync_days WHERE user_id = {ua};")
SNAP = f"""SELECT (SELECT balance FROM wallets WHERE user_id = {ua}) AS balance, (SELECT COALESCE(SUM(amount),0) FROM wallet_ledger WHERE user_id = {ua}) AS ledger,
 (SELECT COUNT(*) FROM sync_events WHERE user_id = {ua}) AS events, (SELECT COUNT(*) FROM answer_events WHERE user_id = {ua}) AS answers,
 (SELECT COUNT(*) FROM answer_details d JOIN answer_events a ON a.id = d.answer_id WHERE a.user_id = {ua}) AS details, (SELECT COUNT(*) FROM game_sessions WHERE user_id = {ua}) AS games,
 (SELECT COALESCE(SUM(plays),0) FROM game_stats WHERE user_id = {ua}) AS plays, (SELECT COALESCE(SUM(answers),0) FROM daily_student_stats WHERE user_id = {ua}) AS day_answers,
 (SELECT COALESCE(SUM(coins_earned),0) FROM daily_student_stats WHERE user_id = {ua}) AS day_coins, (SELECT COALESCE(SUM(games),0) FROM daily_student_stats WHERE user_id = {ua}) AS day_games,
 (SELECT COALESCE(SUM(total),0) FROM daily_skill_stats WHERE user_id = {ua}) AS skill_total, (SELECT COALESCE(SUM(counted_total),0) FROM skill_state WHERE user_id = {ua}) AS mastery,
 (SELECT COALESCE(SUM(events),0) FROM sync_days WHERE user_id = {ua}) AS day_events, (SELECT COALESCE(SUM(coins),0) FROM sync_days WHERE user_id = {ua}) AS day_arrived,
 (SELECT COUNT(*) FROM sync_flags WHERE user_id = {ua}) AS flags, (SELECT COUNT(*) FROM once_claims WHERE user_id = {ua}) AS claims,
 (SELECT COALESCE(SUM(amount),0) FROM wallet_ledger WHERE user_id = {ua} AND kind = 'earn') AS earned,
 (SELECT COUNT(*) FROM wallet_ledger l LEFT JOIN sync_events e ON e.user_id = l.user_id AND e.eid = UNHEX(REPLACE(SUBSTRING(l.grant_id, 4), '-', '')) WHERE l.user_id = {ua} AND l.grant_id LIKE 'ev:%' AND e.eid IS NULL) AS ledger_without_id,
 (SELECT COUNT(*) FROM answer_events a LEFT JOIN sync_events e ON e.user_id = a.user_id AND e.eid = a.eid WHERE a.user_id = {ua} AND a.received_at > DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 DAY) AND e.eid IS NULL) AS answer_without_id;"""
def snap(): return {k: int(v) for k, v in rows(SNAP)[0].items()}
def held_ids(batch, js):
    return {r["id"] for r in js["results"] if r["r"] == "held"} if js else set()
def stored(batch):
    ids = ",".join("UNHEX('%s')" % e["id"].replace("-", "") for e in batch)
    return int(rows(f"SELECT COUNT(*) AS n FROM sync_events WHERE user_id = {ua} AND eid IN ({ids});")[0]["n"])
n = 0; problems = []; RUN = "%x" % (now_ms() // 1000 % 0xffffff)      # fly-by names of this run only: an old name would meet its old ledger row
s_base = snap()
for step in STEPS:
    for mode, count in MODES:
        n += 1
        sql(f"DELETE FROM rate_limits WHERE bucket LIKE 'sync%'; DELETE FROM once_claims WHERE user_id = {ua} AND claim_key LIKE 's:%'; DELETE FROM sync_days WHERE user_id = {ua};")
        fly = f"r{RUN}-{n}"
        batch = [A.coins(2) for _ in range(6)] + [A.answer() for _ in range(4)] + [A.ev("game_end", {"sid": uuid7(), "game": "sled", "secs": 30, "score": 3}),
                 A.ev("santa", {"flyby": fly, "present": 1, "coins": 5}), A.ev("santa", {"flyby": fly, "part": "bonus", "coins": 20}), A.coins(400, reason="bonus", place="town"),
                 A.ev("session", {"kind": "beat", "place": "town", "secs": 30})]
        want = {"balance": 437, "ledger": 437, "events": 15, "answers": 4, "details": 4, "games": 1, "plays": 1, "day_answers": 4, "day_coins": 437, "day_games": 1, "skill_total": 4, "mastery": 4, "earned": 437, "claims": 2}
        s0 = snap()
        open(FAULT, "w").write(f"{mode} {step} {count}")
        try:
            st, js, hd, data = A.sync(batch); first = f"{st} " + (",".join(sorted(set(r['r'] + (':' + r['code'] if 'code' in r else '') for r in js['results']))) if st == 200 else (js or {}).get("error", {}).get("code", "?"))
        except Exception as e:
            st, js, first = None, None, "no reply"
        os.remove(FAULT)
        s1 = snap(); d1 = {k: s1[k] - s0[k] for k in want}
        k_stored = stored(batch)
        state = "nothing" if k_stored == 0 else ("all" if k_stored == 15 else f"{k_stored} of 15 events")
        # whole or absent, and totals agree with rows
        torn = []
        if s1["balance"] != s1["ledger"]: torn.append("wallet != ledger")
        if s1["ledger_without_id"] != s_base["ledger_without_id"] or s1["answer_without_id"] != s_base["answer_without_id"]: torn.append("a ledger or answer row without its seen id")   # the seed's own old rows have none: compared with the start
        if s1["day_events"] != k_stored: torn.append(f"day counter {s1['day_events']} != stored {k_stored}")
        if d1["day_coins"] != d1["earned"] or s1["day_arrived"] != d1["earned"]: torn.append(f"daily coins {d1['day_coins']} / arrived {s1['day_arrived']} != ledger {d1['earned']}")
        if d1["answers"] != d1["day_answers"] or d1["answers"] != d1["skill_total"] or d1["answers"] != d1["mastery"] or d1["answers"] != d1["details"]: torn.append("answer totals != answer rows")
        if d1["games"] != d1["plays"] or d1["games"] != d1["day_games"]: torn.append("play totals != play rows")
        if k_stored in (0, 15) and any(d1[k] != (0 if k_stored == 0 else want[k]) for k in want): torn.append("totals do not match all-or-nothing: " + json.dumps({k: d1[k] for k in want if d1[k] != (0 if k_stored == 0 else want[k])}))
        # what the device was told versus what is stored
        told_done = sum(1 for r in (js or {}).get("results", []) if r["r"] in ("ok", "dup", "refused")) if st == 200 else 0
        if st == 200 and told_done != k_stored: torn.append(f"the device was told {told_done} are done, {k_stored} are stored")
        forget_limits(); st2, js2, *_ = A.sync(batch); forget_limits(); st3, js3, *_ = A.sync(list(reversed(batch)))
        s2 = snap(); d2 = {k: s2[k] - s0[k] for k in want}
        once = d2 == want
        v2 = ",".join(sorted(set(r["r"] for r in js2["results"]))) if st2 == 200 else str(st2)
        bad = bool(torn) or not once
        if bad: problems.append((step, mode, count, first, torn, {k: (d2[k], want[k]) for k in want if d2[k] != want[k]}))
        print(f"{step:26s} {mode:8s}x{count:<3d} first: {first[:44]:44s} stored after it: {state:16s} torn: {torn or 'no'}; sent again: {v2[:14]:14s} exactly once: {once}{'   <-- PROBLEM' if bad else ''}", flush=True)
print("\nproblems:", len(problems)); [print("  ", p) for p in problems]
print("all wallets consistent:", consistency() == [])
