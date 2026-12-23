#!/usr/bin/env python3
"""F-19 security review 1, parts 2 to 4 in the real game: forging from the console, markup in names, the teacher who signs out with no network,
another child signing in from the "sign in again" card, a sealed purchase after play on a second device, a clock that was behind when signing out.
Run: F19_ROOT=<clone> SNOWDAY_DEV_NAME=<name> python3 probes.py [forge xss teacher again devices clock]"""
import atexit, json, os, re, sys, time
ROOT = os.environ.get("F19_ROOT") or sys.exit("set F19_ROOT")
sys.path.insert(0, os.path.join(ROOT, "tools")); sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import test_sync as T
from test_sync import Page, R, sql, value, flags, server, child, clean, ok
from shared_device import dump, has, keys, note, uid, WRONG, OUT, GUEST

def forge():
    print("\n== a signed-in child with the browser's console ==")
    child("a", "Zinnia Q."); a = uid("a")
    with Page() as p:
        p.go(); p.sign_in("a"); p.play(); p.ev("SD.save.addCoins(12);0"); p.sync()
        p.ev(f"(()=>{{SD.save.flush();const k='snowDay.acct.{a}',d=JSON.parse(localStorage.getItem(k));d.players[0].coins=99999;d.players[0].owned.push('ride:reindeer');localStorage.setItem(k,JSON.stringify(d));return 0}})()")
        p.go(); time.sleep(1); note("edited the stored save to 99999 coins and a reindeer, reloaded", p.me())
        p.play(); p.sync(); note("after the next sync the game shows", (p.me()["coins"], p.me()["owned"])); ok(server("a")["balance"] == 12, "the server was not moved by the edited save", server("a"))
        p.ev("SD.save.addCoins(100000);0"); p.sync(120); s = server("a")
        note("ONE LINE in the console, SD.save.addCoins(100000), ledger_enforce off", {"game": p.me()["coins"], "server": s["balance"], "ledger rows": s["rows"]})
        r = p.ev("SD.save.buy('ride:reindeer',0)"); p.sync(); note("SD.save.buy('ride:reindeer', 0)", {"bought": r, "server items": server("a")["items"]})
        note("flag rows for the owner's list", value(f"SELECT CONCAT(COUNT(*), ' rows, enforced ', IFNULL(SUM(enforced), 0)) FROM sync_flags WHERE user_id IN {T.MINE}"))
        lv = p.ev("(()=>{const q=SD.save.player.qs||{},out={};['math','ela'].forEach(s=>{out[s]=['K',1,2,3,4,5].find(l=>SD.Q.code(s,l)===q[s])});return JSON.stringify({stored:q,read:out})})()")
        note("the child's own question level, read back from the stored code with the game's own function", lv)
        p.ev("SD.Q.setLevels({math:1,ela:1});SD.save.updateAccess({untimed:true});SD.save.flush();0"); b4 = p.ev("JSON.stringify([SD.save.player.qs,SD.save.player.access.untimed])")
        p.ev("(async()=>{for(let i=0;i<5;i++)await SD.Account.beat();return 0})()"); time.sleep(1); af = p.ev("JSON.stringify([SD.save.player.qs,SD.save.player.access.untimed])")
        note("level and a support changed from the console, then after the game's next check with the server", {"changed to": b4, "after": af})

def xss():
    print("\n== markup in a name from the server, and in a tampered save ==")
    pay = '<svg onload=1>'
    sql(f"""INSERT INTO users (public_id, google_sub, role, role_source, approval, email_domain, display_name, self_grade, created_at)
        VALUES (LEFT(MD5('f19x'), 12), 'seed-f19-x', 'student', 'domain', 'none', 'school.example', '{pay}', 3, UTC_TIMESTAMP())""")
    found = "JSON.stringify([...document.querySelectorAll('svg[onload],img[onerror],[onload],[onerror]')].map(e=>e.outerHTML.slice(0,80)))"
    with Page() as p:
        p.go(); p.sign_in("x"); time.sleep(1); ok(p.ev(found) == "[]", "title, signed in with a name that is markup: shown as text", p.ev(found)); note("title text", p.ev("document.getElementById('acctBox').innerText.slice(0,80)"))
        p.play(); time.sleep(1)
        p.ev("(()=>{SD.save.player.equip.petMeta={cat:{name:'<svg onload=1>'}};SD.save.player.name='<svg onload=1>';SD.save.persist();return 0})()")
        for b in ("soundBtn", "goalsBtn", "mapBtn", "settingsBtn", "bagBtn", "homeBtn"):
            p.ev(f"(()=>{{const e=document.getElementById('{b}');if(e&&e.getClientRects().length)e.click();return 0}})()"); time.sleep(.7)
            r = p.ev(found); ok(r == "[]", f"after pressing {b}: no markup of the name became an element", r)
        p.ev("SD.App.goTitle&&SD.App.goTitle(true);0"); time.sleep(2); r = p.ev(found); ok(r == "[]", "title again", r)
        ok(not [e for e in p.errors() if "Content Security" in str(e)], "no content-policy complaints in the console", str(p.errors())[:300])
        note("requests that left the site during all of this", p.ev("JSON.stringify(performance.getEntriesByType('resource').map(e=>e.name).filter(n=>!n.startsWith(location.origin)))"))

def teacher():
    print("\n== an adult signs out of the game while the network is down ==")
    sql("""INSERT INTO users (public_id, google_sub, role, role_source, approval, email_domain, display_name, created_at)
        VALUES (LEFT(MD5('f19t'), 12), 'seed-f19-t', 'teacher', 'owner', 'approved', 'school.example', 'Test Teacher', UTC_TIMESTAMP())""")
    with Page() as p:
        p.go(); p.sign_in("t"); time.sleep(1); note("signed in as", p.ev("JSON.stringify(SD.Account.user)"))
        R.mode = "down"; p.ev("SD.Account.signOut().then(()=>0)"); time.sleep(1); note("the title after the offline sign-out", p.ev("document.getElementById('title').innerText.slice(0,120)").replace("\n", " | "))
        R.mode = ""; time.sleep(8)
        r = p.ev("fetch('/api/v1/me').then(r=>r.json()).then(j=>JSON.stringify(j.user||j.error))"); note("network back, page untouched for 8 s: GET /me says", r[:160])
        ok('"role":"teacher"' not in r, "after an offline sign-out the adult's sign-in is ended once the network is back, without a reload", r[:120])
        p.call("POST", "/url", {"url": T.SITE + "/teach/"}); time.sleep(4)
        r2 = p.ev("fetch('/api/v1/me').then(r=>r.json()).then(j=>JSON.stringify(j.user||j.error))"); note("the next person opens /teach/ in that browser", (r2[:140], p.ev("document.body.innerText.slice(0,160)").replace("\n", " | ")))

def again():
    print("\n== the sign-in runs out in the town, and ANOTHER child signs in from the card ==")
    child("a", "Zinnia Q."); child("b", "Bram T."); a, b = uid("a"), uid("b")
    with Page() as p:
        p.go(); p.sign_in("a"); p.play(); p.ev("SD.save.addCoins(40);0"); p.sync()
        sql("DELETE FROM sessions WHERE user_id = (SELECT id FROM users WHERE google_sub = 'seed-f19-a')")
        p.ev("(async()=>{for(let i=0;i<5;i++)await SD.Account.beat();return 0})()"); p.ev("SD.save.addCoins(7);0"); R.bodies.clear()
        p.ev("window.__t=setInterval(()=>{try{SD.save.addCoins(1)}catch(e){window.__err=(window.__err||0)+1}},20);0")       # the town keeps paying while the other child signs in
        p.sign_in("b"); p.ev("clearInterval(window.__t);0"); time.sleep(2)
        m = p.me(); note("B signed in over A's running town", {"user": p.ev("SD.Account.user.name"), "mode": p.ev("SD.App.mode"), "B has": m, "errors while switching": p.ev("window.__err||0")})
        ok(m is None or m["coins"] == 0, "none of the coins paid during the switch went to B", m)
        if p.ev("SD.App.mode") != "title": p.ev("SD.App.goTitle(true);0"); time.sleep(2)
        if p.me() is None: p.play()
        p.sync(); ok(server("b")["balance"] == (p.me() or {}).get("coins", 0) == 0 and server("a")["balance"] == 40, "server: B 0, A still 40", (server("a"), server("b"), p.me()))
        ok(all(json.loads(x)["account"] == b for x in R.bodies), "only B's account was sent", [json.loads(x)["account"] for x in R.bodies][:5])
        p.ev("SD.App.goTitle(true);0"); time.sleep(1); p.ev("SD.Account.signOut();0"); time.sleep(2); p.need(OUT, 40, "B out")
        p.sign_in("a"); time.sleep(1); p.play(); p.sync(); s = server("a"); note("A again: 40 + 7 + what the town paid before the switch", s["balance"]); ok(s["balance"] >= 47, "A lost nothing", s)

def devices():
    print("\n== A signs out offline with a purchase waiting, spends the coins on another computer, comes back ==")
    child("a", "Zinnia Q.")
    with Page() as p, Page() as q:
        p.go(); p.sign_in("a"); p.play(); p.ev("SD.save.addCoins(40);0"); p.sync()
        R.mode = "down"; p.ev("SD.save.addCoins(25);0"); ok(p.ev("SD.save.buy('ride:skates',30)"), "computer 1, offline: +25, skates for 30 (has 35)")
        p.ev("SD.App.goTitle(true);0"); time.sleep(1); p.ev("SD.Account.signOut().then(()=>0)"); R.mode = ""
        q.go(); q.sign_in("a"); q.play(); ok(q.me()["coins"] == 40 and q.ev("SD.save.buy('ride:skis',40)"), "computer 2: 40 coins, spends them", q.me()); q.sync(); s2 = server("a")
        note("server after computer 2", s2)
        p.go(); time.sleep(1); p.sign_in("a"); time.sleep(1); m = p.me(); note("computer 1, signed in again, before the sync", m); p.play(); p.sync(); s = server("a"); m = p.me()
        note("after the sync", {"game": (m["coins"], m["owned"]), "server": s})
        ok(s["balance"] == m["coins"] and s["balance"] >= 0 and set(s["items"]) == set(m["owned"]), "both sides agree, no negative balance", (s, m))
        note("flags", sql(f"SELECT kind, reasons FROM sync_flags WHERE user_id IN {T.MINE}"))

def clock():
    print("\n== the clock was a month behind when A signed out offline; it is right when A signs in again ==")
    child("a", "Zinnia Q."); a = uid("a")
    with Page() as p:
        p.go(); p.sign_in("a"); p.play(); p.ev("SD.save.addCoins(40);0"); p.sync()
        R.mode = "down"; p.ev("SD.save.addCoins(9);0"); p.ev(WRONG % "SECRETQ6"); p.ev("SD.save.equipRide&&SD.save.setYardSpot('porchRight','mini_pine');0")
        p.ev("window.__now=Date.now;Date.now=()=>window.__now()-30*864e5;0"); p.ev("SD.App.goTitle(true);0"); time.sleep(1); p.ev("SD.Account.signOut().then(()=>0)"); p.ev("Date.now=window.__now;0"); time.sleep(1)
        d = dump(p); note("sealed with the wrong clock", {k: len(v) for k, v in d["idb"].items()}); R.mode = ""
        p.go(); time.sleep(1); p.sign_in("a"); time.sleep(1); d = dump(p); p.play(); p.sync()
        n = int(value("SELECT COUNT(*) FROM answer_events WHERE user_id = (SELECT id FROM users WHERE google_sub = 'seed-f19-a')")); s = server("a")
        note("A signs in again on the same computer", {"coins at the server": s["balance"], "answers that arrived (6 were given)": n, "porch at the server": value("SELECT IFNULL((SELECT LEFT(porch, 80) FROM player_profiles WHERE user_id = (SELECT id FROM users WHERE google_sub = 'seed-f19-a')), 'none')") if False else "see answers"})
        ok(s["balance"] == 49, "the coins arrive whatever the clock did", s); ok(n == 6, "the six answers given offline arrive too", n)

PARTS = {"forge": forge, "xss": xss, "teacher": teacher, "again": again, "devices": devices, "clock": clock}
def main():
    want = sys.argv[1:] or list(PARTS)
    was = dict(line.split(None, 1) for line in flags().splitlines())
    def back():
        clean()
        for f in ("accounts_mode", "answers_upload", "ledger_enforce"): flags(f, was[f].strip())
    atexit.register(back); clean(); flags("accounts_mode", "optional"); flags("answers_upload", "on")
    for w in want:
        R.mode = ""; clean(); R.told.clear()
        try: PARTS[w]()
        except Exception as e: ok(False, f"{w} stopped: {type(e).__name__}: {e}")
        note(f"{w}: reports to /client-errors", R.told)
    print(f"\n{len(T.bad)} failed" if T.bad else "\nall good"); sys.exit(1 if T.bad else 0)
if __name__ == "__main__": main()
