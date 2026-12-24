#!/usr/bin/env python3
"""F-19 security review 1, part 1: the shared Chromebook. Real browser, real local server, the builder's relay (tools/test_sync.py).
Run: F19_ROOT=<clone> SNOWDAY_DEV_NAME=<name> python3 shared_device.py [s1 s2 s3 s4]
Prints ok / FAIL / NOTE. NOTE = a fact the review states; FAIL = something of child A reached child B."""
import atexit, json, os, re, sys, time
ROOT = os.environ.get("F19_ROOT") or sys.exit("set F19_ROOT")
sys.path.insert(0, os.path.join(ROOT, "tools"))
import test_sync as T
from test_sync import Page, R, sql, value, flags, server, child, clean, ok

def note(what, info=""): print("NOTE  " + what + (f"   {info}" if info != "" else ""), flush=True)
DUMP = """(async()=>{const out={ls:Object.entries(localStorage),ss:Object.entries(sessionStorage),cookie:document.cookie,href:location.href,hist:history.length,idb:{},caches:[]};
try{out.caches=await caches.keys()}catch(e){}
try{for(const d of await indexedDB.databases()){const db=await new Promise((ok,no)=>{const r=indexedDB.open(d.name);r.onsuccess=()=>ok(r.result);r.onerror=no});
 for(const n of db.objectStoreNames){out.idb[d.name+'/'+n]=await new Promise(ok=>{const r=db.transaction(n).objectStore(n).getAll();r.onsuccess=()=>ok(r.result)})}db.close()}}catch(e){out.idbErr=String(e)}
out.mem={players:SD.save.players.map(p=>p.id+':'+p.name),account:SD.save.account,user:SD.Account.user&&SD.Account.user.name,alerts:(SD.save.settings.teacherAlerts||[]).length,off:SD.save.settings.off,
 netId:window.SD.Net?SD.Net.id:null,csrf:window.SD.Net?!!SD.Net.csrf:null,title:document.getElementById('title').innerText.slice(0,300)};
return JSON.stringify(out)})()"""
def dump(p): return json.loads(p.ev(DUMP))
def has(d, *words, part=None):
    text = json.dumps(d if part is None else d[part]); return [w for w in words if w in text]
def keys(d): return sorted(k for k, _ in d["ls"])
WRONG = """(()=>{for(let i=0;i<6;i++)SD.Q.record({skill:'m4_mult',grade:4,standard:'4.CA.1',title:'%s 7 x 8 = ?',answers:[{text:'54'},{text:'56',correct:true}],picked:{text:'54'},tries:1},false,1500);SD.save.flush();return 0})()"""
def uid(who): return value(f"SELECT public_id FROM users WHERE google_sub = 'seed-f19-{who}'")
def sessions(who): return int(value(f"SELECT COUNT(*) FROM sessions WHERE user_id = (SELECT id FROM users WHERE google_sub = 'seed-f19-{who}')"))
GUEST = {"players": [{"id": "g1", "name": "Guesty", "grade": 3, "coins": 40, "look": {"type": "girl"}}], "settings": {"v": 3}}
OUT = "window.SD&&SD.App&&SD.App.mode==='title'&&SD.Account&&!SD.Account.user&&SD.Account.state==='out'"

def s1():
    print("\n== S1: A plays, signs out online; B sits down ==")
    child("a", "Zinnia Q."); child("b", "Bram T."); a, b = uid("a"), uid("b")
    with Page(seed=GUEST) as p:
        p.go(); p.sign_in("a"); p.play()
        p.ev("SD.save.addCoins(40);0"); p.ev(WRONG % "SECRETQ1"); ok(p.ev("SD.save.buy('ride:skates',30)"), "A buys skates")
        d = dump(p); acct = dict(d["ls"]).get("snowDay.acct." + a, "")
        note("signed in, on the device: keys", keys(d))
        note("signed in: readable in the account's save", {w: acct.count(w) for w in ("Zinnia", "m4_mult", "4.CA.1", '"grade":4', "SECRETQ1", "pendingRemediation", "teacherAlerts", '"qs"')})
        m = re.search(r'"pendingRemediation":\{[^}]*\}', acct); note("the waiting refresher as stored", m and m.group(0))
        m = re.search(r'"teacherAlerts":\[\{[^]]{0,400}', acct); note("the teacher alert as stored", m and m.group(0)[:400])
        note("cookies the page can read", d["cookie"]); ok("join" not in d["href"] and a not in d["href"], "nothing of the child in the address", d["href"])
        ok(not has(d, "csrf", part="ls") and not re.search(r"[0-9a-f]{40,}", json.dumps([v for k, v in d["ls"] if "acct" not in k and k != "snowDay.v1"])), "no session token or proof in localStorage")
        p.sync()
        p.ev("SD.Account.signOut();0"); time.sleep(2); p.need(OUT, 40, "signed out"); time.sleep(1); R.bodies.clear()
        d = dump(p); left = has(d, "Zinnia", a, "SECRETQ1", "m4_mult", "4.CA.1")
        ok(not left, "after an online sign-out nothing of A is on the device (name, id, questions, skills)", (left, keys(d), list(d["idb"])))
        note("left on the device after sign-out", {"keys": keys(d), "idb": {k: len(v) for k, v in d["idb"].items()}, "cookie": d["cookie"], "caches": d["caches"]})
        ok("Guesty" in d["mem"]["title"] and "Zinnia" not in d["mem"]["title"], "the title offers the guest only", d["mem"]["title"][:120])
        ok(p.ev("fetch('/api/v1/me').then(r=>r.status)") == 401, "A's session is ended at the server")
        g = json.loads(dict(d["ls"])["snowDay.v1"]); ok([x["id"] for x in g["players"]] == ["g1"] and g["players"][0]["coins"] == 40 and not g["settings"].get("teacherAlerts"), "the guests' file: the guest alone, untouched, no alert of A", json.dumps(g)[:200])
        p.sign_in("b"); m = p.me(); ok(m is None or (m["coins"] == 0 and m["owned"] == []), "B signs in: nothing of A", m)
        p.play(); p.ev("SD.save.addCoins(3);0"); p.sync()
        ok(all(json.loads(x)["account"] == b for x in R.bodies) and not has(R.bodies, "g1", "Guesty", "Zinnia", "Bram"), "every sync after that is B's own, no guest and no name in it", [json.loads(x)["account"] for x in R.bodies][:5])
        ok(server("a")["balance"] == 10 and server("b")["balance"] == 3, "server: A 10, B 3", (server("a"), server("b")))

def s2():
    print("\n== S2: A signs out with no network; B signs in on the same page; A comes back later ==")
    child("a", "Zinnia Q."); child("b", "Bram T."); a, b = uid("a"), uid("b")
    with Page(seed=GUEST) as p:
        p.go(); p.sign_in("a"); p.play(); p.ev("SD.save.addCoins(40);0"); p.sync()
        p.ev("SD.save.addTeacherAlert({playerId:SD.save.player.id,playerName:'Zinnia Q.',message:'ALERTX',skillId:'m4_mult',grade:4,standard:'4.CA.1'});SD.save.settings.off=['deadbeef'];SD.save.persist();0")
        R.mode = "down"; p.ev("SD.save.addCoins(25);0"); p.ev(WRONG % "SECRETQ2"); ok(p.ev("SD.save.buy('ride:skates',30)"), "A, offline: +25, six answers, skates for 30")
        p.ev("SD.App.goTitle(true);0"); time.sleep(1); p.ev("SD.Account.signOut().then(()=>0)"); time.sleep(1)
        d = dump(p); left = has(d, "Zinnia", "ALERTX", "4.CA.1", '"grade":4')
        ok(not left, "offline sign-out: no name, alert, grade or standard left on the device", left)
        note("offline sign-out leaves, readable by the next child with the browser's tools", {"keys": keys(d), "idb": {k: len(v) for k, v in d["idb"].items()}, "question text": has(d, "SECRETQ2"), "account id": has(d, a), "skill ids": has(d, "m4_mult"), "mark": dict(d["ls"]).get("snowDay.account.v1")})
        note("in the page's memory after an offline sign-out (no reload)", d["mem"])
        ok(d["mem"]["alerts"] == 0 and not d["mem"].get("off"), "A's teacher alert and switched-off skills are not in the next player's settings", (d["mem"]["alerts"], d["mem"].get("off")))
        R.mode = ""; R.bodies.clear(); note("A's session at the server after the offline sign-out", f"{sessions('a')} live session(s); the cookie is still in the browser")
        st = p.ev("fetch('/api/v1/me').then(r=>r.status)"); note("GET /me from the signed-out page, network back, before any reload", st)
        p.sign_in("b"); time.sleep(1); m = p.me(); ok(p.ev("SD.Account.user.id") == b and (m is None or m["coins"] == 0), "B signs in on the same page: B, with nothing of A", (p.ev("SD.Account.user.id"), m))
        p.play(); p.ev("SD.save.addCoins(3);0"); p.sync(); time.sleep(1)
        ok(R.bodies and all(json.loads(x)["account"] == b for x in R.bodies) and not has(R.bodies, "SECRETQ2", a), "B's syncs carry nothing of A's waiting events", [json.loads(x)["account"] for x in R.bodies][:6])
        ok(server("a")["balance"] == 40 and server("b")["balance"] == 3, "server: A still 40 (25 and the skates wait), B 3", (server("a"), server("b")))
        bf = dict(dump(p)["ls"]).get("snowDay.acct." + b, ""); ok("ALERTX" not in bf and "deadbeef" not in bf and "Zinnia" not in bf, "B's save file has no alert, setting or name of A")
        note("A's live sessions at the server after B signed in", sessions("a"))
        p.ev("SD.App.goTitle(true);0"); time.sleep(1); p.ev("SD.Account.signOut();0"); time.sleep(2); p.need(OUT, 40, "B signed out")
        p.sign_in("a"); time.sleep(1); m = p.me(); ok(m and m["coins"] == 35 and "ride:skates" in m["owned"], "A signs in again here: 40 + 25 - 30 = 35 and the skates", m)
        p.play(); p.sync(); s = server("a"); ok(s["balance"] == 35 and "ride:skates" in s["items"], "and the server has it now", s)
        n = int(value("SELECT COUNT(*) FROM answer_events WHERE user_id = (SELECT id FROM users WHERE google_sub = 'seed-f19-a')")); ok(n == 6, "A's six offline answers arrived under A", n)

def s3():
    print("\n== S3: A closes the tab without signing out; B opens the game ==")
    child("a", "Zinnia Q."); a = uid("a")
    with Page(seed=GUEST) as p:
        p.go(); p.sign_in("a"); p.play(); p.ev("SD.save.addCoins(40);0"); p.sync(); p.crash(); p.go(); time.sleep(1)
        t = dump(p)["mem"]; note("new tab, online: the title says", t["title"][:160].replace("\n", " | "))
        note("so the next child can press Play and is A", {"user": t["user"], "players": t["players"]})
        p.crash(); R.mode = "down"; p.go(); time.sleep(2); t = dump(p)["mem"]
        note("new tab, NO network: the title says", t["title"][:160].replace("\n", " | ")); note("offline the next child is A too, from the device's memory", {"user": t["user"], "players": t["players"]}); R.mode = ""
        note("a student's session at the server lasts", value("SELECT CONCAT('ends in ', TIMESTAMPDIFF(MINUTE, UTC_TIMESTAMP(), abs_expires_at), ' min; without use it ends in ', TIMESTAMPDIFF(MINUTE, UTC_TIMESTAMP(), idle_expires_at), ' min') FROM sessions WHERE user_id = (SELECT id FROM users WHERE google_sub = 'seed-f19-a') ORDER BY id DESC LIMIT 1"))

def s4():
    print("\n== S4: A's sign-in runs out ==")
    child("a", "Zinnia Q."); child("b", "Bram T."); a, b = uid("a"), uid("b")
    kill = "DELETE FROM sessions WHERE user_id = (SELECT id FROM users WHERE google_sub = 'seed-f19-a')"
    with Page(seed=GUEST) as p:
        p.go(); p.sign_in("a"); p.play(); p.ev("SD.save.addCoins(40);0"); p.sync(); sql(kill)
        p.ev("(async()=>{for(let i=0;i<5;i++)await SD.Account.beat();return 0})()"); ok(p.ev("SD.Account.expired"), "the game notices that the sign-in ran out")
        p.ev("SD.save.addCoins(7);0"); p.ev(WRONG % "SECRETQ4"); time.sleep(1)
        d = dump(p); note("ran out, still playing: on the device", {"name": has(d, "Zinnia"), "mark": dict(d["ls"]).get("snowDay.account.v1")})
        p.ev("document.querySelectorAll('#acctScreen button').forEach(b=>{if(/Keep playing/.test(b.textContent))b.click()});SD.App.goTitle(true);0"); time.sleep(3)
        d = dump(p); left = has(d, "Zinnia", "4.CA.1"); ok(not left and not d["mem"]["user"], "back at the title after it ran out: A is put away, nobody is signed in", (left, d["mem"]))
        note("what waits for A on the device", {"keys": keys(d), "idb": {k: len(v) for k, v in d["idb"].items()}, "question text": has(d, "SECRETQ4")})
        R.bodies.clear(); p.sign_in("b"); time.sleep(1); p.play(); p.ev("SD.save.addCoins(3);0"); p.sync()
        ok(all(json.loads(x)["account"] == b for x in R.bodies) and server("a")["balance"] == 40, "B plays: nothing of A is sent", server("a"))
        p.ev("SD.App.goTitle(true);0"); time.sleep(1); p.ev("SD.Account.signOut();0"); time.sleep(2); p.need(OUT, 40, "B out")
        p.sign_in("a"); time.sleep(1); p.play(); p.sync(); ok(server("a")["balance"] == 47, "A signs in again: the 7 coins earned after the sign-in ran out arrive", server("a"))
    print("   -- ran out while the tab was closed, then opened with no network --")
    clean(); child("a", "Zinnia Q.")
    with Page(seed=GUEST) as p:
        p.go(); p.sign_in("a"); p.play(); p.ev("SD.save.addCoins(40);0"); p.sync()
        p.ev("(()=>{const m=JSON.parse(localStorage.getItem('snowDay.account.v1'));m.until=Date.now()-1000;localStorage.setItem('snowDay.account.v1',JSON.stringify(m));return 0})()")
        p.crash(); R.mode = "down"; p.go(); time.sleep(2); t = dump(p); R.mode = ""
        ok(not t["mem"]["user"] and "Zinnia" not in t["mem"]["title"], "a sign-in whose time is over is not offered offline", t["mem"]["title"][:100])
        note("but A's save stays readable on the device until the game next reaches the server", {"name": has(t, "Zinnia"), "keys": keys(t)})

PARTS = {"s1": s1, "s2": s2, "s3": s3, "s4": s4}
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
