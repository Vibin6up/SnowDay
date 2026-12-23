"""Coins under real concurrency: several OS processes send at the same moment to a server with many workers.
Run: SD_PORT=<port of srv.sh> python3 r3_concurrent.py"""
import json, copy, multiprocessing as mp, random, sys
from lib import *

def send(args):
    cookie, csrf, body, path = args
    st, js, hd, data = raw("POST", path, body, {"Origin": BASE, "Cookie": cookie, "X-SD-CSRF": csrf})
    return st, js

def wave(pool, calls):
    forget_limits()
    return pool.map(send, calls, chunksize=1)

def body(u, events, sections=None):
    b = {"account": u.id, "client_time": now_ms(), "events": events}
    if sections is not None: b["sections"] = sections
    return json.dumps(b)

def chain_ok(uid):
    """Every ledger row's balance_after is the running sum, in id order; the last equals the wallet."""
    rs = rows(f"SELECT id, amount, balance_after FROM wallet_ledger WHERE user_id = {uid} ORDER BY id;")
    run = 0; bad = 0
    for r in rs:
        run += int(r["amount"]); bad += int(run != int(r["balance_after"]))
    w = int(rows(f"SELECT balance FROM wallets WHERE user_id = {uid};")[0]["balance"])
    return {"rows": len(rs), "broken_links": bad, "sum": run, "wallet": w, "equal": run == w}

if __name__ == "__main__":
    pool = mp.Pool(12)
    A = User("seed-student-011"); ua = A.uid()
    A2 = User("seed-student-011")
    sql(f"DELETE FROM sync_days WHERE user_id = {ua};")
    t0 = totals(ua); print("start", t0)
    # C1: one mixed batch of 60, 12 senders at once, three waves
    sid = [uuid7() for _ in range(5)]
    batch = [A.coins(2) for _ in range(30)] + [A.answer() for _ in range(15)] + [A.ev("game_end", {"sid": s, "game": "sled", "secs": 60, "score": 5}) for s in sid] \
        + [A.ev("purchase", {"item": "ride:skates", "price": 30}), A.ev("collect", {"key": "flake1", "coins": 1}), A.ev("collect", {"key": "ach:first_coin"}),
           A.ev("santa", {"flyby": "rr-c1", "present": 1, "coins": 5}), A.ev("santa", {"flyby": "rr-c1", "part": "bonus", "coins": 20})] \
        + [A.ev("session", {"kind": "beat", "place": "town", "secs": 30}) for _ in range(5)]
    for w in range(3):
        res = wave(pool, [((A if i % 2 else A2).cookie, (A if i % 2 else A2).csrf, body(A, batch if i % 3 else list(reversed(batch))), "/sync") for i in range(12)])
        codes = [r[0] for r in res]
        oks = [sum(1 for x in r[1]["results"] if x["r"] == "ok") for r in res if r[0] == 200]
        print(f"C1 wave {w}: status {sorted(set(codes))} 'ok' verdicts per reply {oks}")
    t1 = totals(ua); d = {k: t1[k] - t0[k] for k in t0}
    print("C1 delta", d, "expected balance +", 60 + 1 + 5 + 20 - 30, "events 60")
    print("C1 chain", chain_ok(ua), "sync_days", rows(f"SELECT * FROM sync_days WHERE user_id = {ua};"))
    # C2: 12 different batches at once (two devices and more): the sum of all
    t1 = totals(ua)
    batches = [[A.coins(1 + i % 3) for _ in range(40)] + [A.answer() for _ in range(10)] for i in range(12)]
    exp = sum(e["d"]["amount"] for b in batches for e in b if e["type"] == "coins")
    res = wave(pool, [((A if i % 2 else A2).cookie, (A if i % 2 else A2).csrf, body(A, b), "/sync") for i, b in enumerate(batches)])
    print("C2 status", [r[0] for r in res])
    res = wave(pool, [((A if i % 2 else A2).cookie, (A if i % 2 else A2).csrf, body(A, b), "/sync") for i, b in enumerate(batches)])     # and all again
    t2 = totals(ua); print("C2 delta balance", t2["balance"] - t1["balance"], "expected", exp, "events", t2["events"] - t1["events"], "expected", 12 * 50, "chain", chain_ok(ua))
    # C3: overlapping halves, shuffled, in pieces
    t2 = totals(ua)
    evs = [A.coins(2) for _ in range(120)]
    calls = []
    for i in range(12):
        part = random.sample(evs, 70)
        calls.append((A.cookie, A.csrf, body(A, part), "/sync"))
    res = wave(pool, calls); res2 = wave(pool, [(A.cookie, A.csrf, body(A, evs), "/sync")])
    t3 = totals(ua); print("C3 delta balance", t3["balance"] - t2["balance"], "expected 240; events", t3["events"] - t2["events"], "expected 120", [r[0] for r in res], "chain", chain_ok(ua))
    # C4: one id, twelve different amounts, at once: exactly one counts
    t3 = totals(ua)
    e = A.coins(1); calls = []
    for i in range(12):
        x = copy.deepcopy(e); x["d"]["amount"] = 10 + i; calls.append((A.cookie, A.csrf, body(A, [x]), "/sync"))
    res = wave(pool, calls)
    t4 = totals(ua); print("C4 one id, 12 amounts at once: delta", t4["balance"] - t3["balance"], "(one of 10..21) events", t4["events"] - t3["events"], [r[1]["results"][0]["r"] for r in res if r[0] == 200], [r[0] for r in res])
    # C5: the same item bought by 12 devices at once with 12 ids: paid once
    t4 = totals(ua)
    res = wave(pool, [(A.cookie, A.csrf, body(A, [A.ev("purchase", {"item": "pet:yeti", "price": 150})]), "/sync") for i in range(12)])
    t5 = totals(ua); print("C5 12 purchases of one item at once: delta balance", t5["balance"] - t4["balance"], "items +", t5["items"] - t4["items"], [(r[1]["results"][0]["r"], r[1]["results"][0].get("code")) for r in res if r[0] == 200])
    # C6: sections, the same revision from 12 at once: one ok, the rest conflict
    cur = A.get("/me/save")[1]["sections"]["look"]["rev"]
    res = wave(pool, [(A.cookie, A.csrf, body(A, [], {"look": {"rev": cur, "value": {"hair": f"c{i}"}}}), "/sync") for i in range(12)])
    print("C6 sections", sorted([r[1]["sections"]["look"]["r"] for r in res if r[0] == 200]), "now", A.get("/me/save")[1]["sections"]["look"])
    # C7: an adult with no wallet yet: first syncs at once
    T = User("seed-teacher-01") if rows("SELECT 1 AS x FROM users WHERE google_sub = 'seed-teacher-01';") else None
    if T is None:
        g = rows("SELECT u.google_sub FROM users u LEFT JOIN wallets w ON w.user_id = u.id WHERE u.role = 'teacher' AND u.approval = 'approved' AND w.user_id IS NULL LIMIT 1;")
        T = User(g[0]["google_sub"]) if g else None
    if T:
        ut = T.uid(); sql(f"DELETE FROM wallets WHERE user_id = {ut};") if False else None
        print("C7 teacher", T.id, "wallet before", rows(f"SELECT * FROM wallets WHERE user_id = {ut};"))
        tb = [T.coins(2) for _ in range(20)]
        res = wave(pool, [(T.cookie, T.csrf, body(T, tb), "/sync") for i in range(12)])
        print("C7 first syncs at once:", [r[0] for r in res], rows(f"SELECT balance, sandbox FROM wallets WHERE user_id = {ut};"), "chain", chain_ok(ut))
    print("all wallets consistent:", consistency() == [], "| orphans: ledger rows 'ev:' without a seen id:",
          rows("SELECT COUNT(*) AS n FROM wallet_ledger l LEFT JOIN sync_events e ON e.user_id = l.user_id AND e.eid = UNHEX(REPLACE(SUBSTRING(l.grant_id, 4), '-', '')) WHERE l.grant_id LIKE 'ev:%' AND e.eid IS NULL;")[0]["n"])
    pool.close()
