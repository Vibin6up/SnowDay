#!/usr/bin/env python3
"""F-19 security review 2: Santa's rule with the strict ledger (ledger_enforce on). What a forger can get past it, and the most coins
of any kind one account can make up in an hour. Plain HTTP, as a browser console can send.
Run: F19_ROOT=<clone> SNOWDAY_DEV_NAME=<name> python3 santa.py"""
import atexit, sys, time, datetime
from common import *
was = dict(line.split(None, 1) for line in flags().splitlines())
def back():
    clean()
    for f in ("accounts_mode", "answers_upload", "ledger_enforce"): flags(f, was[f].strip())
atexit.register(back); clean(); flags("accounts_mode", "optional"); flags("answers_upload", "on"); flags("ledger_enforce", "on")
now = int(time.time() * 1000); day = datetime.date.today().strftime("%Y%m%d"); M = 60000
def catch(n, t, coins=5, part="catch"): return ev("santa", {"flyby": f"d{day}-{n}", "present": 0, "part": part, "coins": coins}, t=t)
def res(r): return [(x["r"], x.get("code", "")) for x in r.json()["results"]]

print("== the honest shapes =="); child("h", "Hana H."); H = Kid("h"); t0 = now - 50 * M
r = H.sync([catch(1, t0), catch(2, t0 + 20 * 1000), catch(3, t0 + 7 * M), catch(4, t0 + 17 * M)])
ok(all(x[0] == "ok" for x in res(r)), "door present and the one beside it 20 s apart, the next 7 and 17 minutes later: all four paid", res(r))
child("i", "Ida I."); I = Kid("i")
r = I.sync([catch(1, t0), catch(2, t0 + 3 * M), catch(3, t0 + 6 * M - 1000)]); note("door present, one at 3 min (the end of a fly-by's 180 s), the next fly-by's 1 s under 6 min after the first: the third is", res(r)[2])
child("j", "Jo J."); J = Kid("j"); r = J.sync([catch(5, t0 + 30 * M), catch(6, t0 + 30 * M + 1000), catch(7, t0 + 36 * M)]); note("three with exactly 6 minutes from first to last", res(r))

print("\n== the forger, strict ledger =="); child("f", "Finn F."); F = Kid("f"); t0 = now - 30 * M
r = F.sync([catch(n, t0 + n * 1000) for n in range(1, 13)]); note("12 paid catches in 12 seconds", res(r))
r = F.sync([catch(20, t0 + 6 * M + 13000), catch(21, t0 + 6 * M + 14000), catch(22, t0 + 12 * M + 30000)]); note("more, each pair 6 minutes after the last", res(r))
r = F.sync([catch(n, t0 + n * 1000 if n < 3 else t0 + 6 * M + 13000 + n, 20, "bonus") for n in (1, 2, 20, 21, 22, 3)]); note("the bonus questions of those fly-bys, 20 coins each", res(r))
r = F.sync([catch(30, t0, 10), catch(1, t0, 5), catch(31, now - 3 * 86400000 if False else t0 + 20 * M, 5)]); note("a 10-coin present, a present taken twice, a fifth paid one", res(r))
w = wallet("f"); note("the forger's Santa coins of the day", w)
ok(w["balance"] <= 100, "Santa cannot be farmed past four paid presents and their four questions a day (100 coins)", w)
yest = now - 86400000; yd = (datetime.date.today() - datetime.timedelta(days=1)).strftime("%Y%m%d")
r = F.sync([ev("santa", {"flyby": f"d{yd}-{n}", "present": 0, "part": "catch", "coins": 5}, t=yest + n * 7 * M) for n in range(1, 5)]); note("four more, dated yesterday", res(r))
ok(wallet("f")["balance"] == w["balance"], "a made-up date finds no fifth paid present", wallet("f"))

print("\n== everything else in one hour, strict ledger =="); child("g", "Gus G."); G = Kid("g"); total = 0; t0 = now - 59 * M
for k in range(60):
    r = G.sync([ev("coins", {"amount": 3, "reason": "answer", "place": "sled"}, t=t0 + k * M + i * 2000, seq=k * 30 + i) for i in range(20)])
    if r.status_code != 200: note("stopped", (k, r.status_code, r.text[:120])); break
    if k in (0, 16, 17, 59): note(f"minute {k}: verdicts, and the balance", (sorted(set(res(r))), wallet("g")["balance"]))
w = wallet("g"); note("made-up answer coins that the strict ledger took in one hour (and so in one day)", w)
flagrows = sql(f"SELECT kind, reasons, COUNT(*) FROM sync_flags WHERE user_id IN {MINE} GROUP BY 1,2").replace("\n", " ; "); note("on the owner's list", flagrows)
print(f"\n{len(bad)} failed" if bad else "\nall good"); sys.exit(1 if bad else 0)
