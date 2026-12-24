#!/usr/bin/env python3
"""F-19 security review 2: the new seal (me.seal, a keyed check on what waits), the question "Are you ...?" and the sign-out that is
only over when the server says so. Real browser, real local server, the builder's relay (tools/test_sync.py).
Run: F19_ROOT=<clone> SNOWDAY_DEV_NAME=<name> python3 seal.py [key ended old file replay who tour teacher]
ok / FAIL / NOTE. A FAIL is something the review reports; a NOTE is a fact it states."""
import atexit, json, os, sys, time
ROOT = os.environ.get("F19_ROOT") or sys.exit("set F19_ROOT")
sys.path.insert(0, os.path.join(ROOT, "tools")); sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import test_sync as T
from test_sync import Page, R, sql, value, flags, server, child, clean, ok
from shared_device import dump, has, keys, note, uid, GUEST
was = dict(line.split(None, 1) for line in flags().splitlines())
def back():
    clean()
    for f in ("accounts_mode", "answers_upload", "ledger_enforce"): flags(f, was[f].strip())
atexit.register(back); flags("accounts_mode", "optional"); flags("answers_upload", "on"); flags("ledger_enforce", "off")
class Real(Page):
    """A page as a child gets it: with the first-time tour."""
    def arm(self): self.start = self.start.replace("window.SD_TOWN_TEST={noIntro:true};", ""); super().arm()
ME = "fetch('/api/v1/me').then(r=>r.json()).then(j=>JSON.stringify(j.user||j.code||j.error))"
TITLE = "document.getElementById('title').innerText.slice(0,%d)"
ROWS = """(async()=>{const db=await new Promise(ok=>{const r=indexedDB.open('snowDay.sync');r.onsuccess=()=>ok(r.result)});
const rows=await new Promise(ok=>{const r=db.transaction('q').objectStore('q').getAll();r.onsuccess=()=>ok(r.result)});
const t=db.transaction('q','readwrite'),q=t.objectStore('q');%s
await new Promise(ok=>{t.oncomplete=ok});db.close();return JSON.stringify(rows.map(r=>[r.a,r.type,r.seq,(r.m||'').length]))})()"""

def key():
    print("\n== where the key of the seals lives, and whether it outlives a sign-out ==")
    clean(); child("a", "Zinnia Q."); a = uid("a")
    with Page(seed=GUEST) as p:
        p.go(); p.sign_in("a"); p.play(); p.ev("SD.save.addCoins(3);0"); p.sync(); d = dump(p)
        k = dict(d["ls"]).get(f"snowDay.acct.{a}.key", ""); note("signed in: keys in localStorage", keys(d)); note("the key is readable by any script or person at this browser while A's save is open", f"{len(k)} hex digits")
        seal1 = p.ev("fetch('/api/v1/me').then(r=>r.json()).then(j=>j.seal)")
        R.mode = "down"; p.ev("SD.save.addCoins(2);0"); p.ev("SD.App.goTitle(true);0"); time.sleep(1); p.ev("SD.Account.signOut().then(()=>0)"); time.sleep(1); d = dump(p)
        ok(not has(d, k), "after a sign-out without a network the key is nowhere on the computer (storage, IndexedDB, cookies, memory dump)", has(d, k))
        note("after the offline sign-out: keys", keys(d)); note("the waiting rows [account, type, seq, length of seal]", p.ev(ROWS % ""))
        note("the title says", p.ev(TITLE % 200).replace("\n", " | "))
        R.mode = ""; p.go(); time.sleep(1); p.sign_in("a"); time.sleep(1)
        seal2 = p.ev("fetch('/api/v1/me').then(r=>r.json()).then(j=>j.seal)"); ok(seal1 == seal2 == k, "the key is the same at each sign-in (it never changes: whoever read it once can seal for this account for good)")
        p.play(); p.sync(); ok(server("a")["balance"] == 5, "the two coins that waited arrived", server("a"))

def ended():
    print("\n== A closed the tab without signing out and the sign-in ran out; before the game runs, somebody edits A's save ==")
    clean(); child("a", "Zinnia Q."); a = uid("a")
    with Page(seed=GUEST) as p:
        p.go(); p.sign_in("a"); p.play(); p.ev("SD.save.addCoins(3);0"); p.sync(); before = server("a"); p.ev("SD.save.flush();0")
        p.crash(); sql("DELETE FROM sessions WHERE user_id = (SELECT id FROM users WHERE google_sub = 'seed-f19-a')")
        p.call("POST", "/url", {"url": T.SITE + "/api/v1/bootstrap"})       # any address of the site where the game does not run
        r = p.ev("""(()=>{const k=Object.keys(localStorage).find(x=>/^snowDay\\.acct\\.[0-9a-f]+$/.test(x));if(!k)return 'no save';const d=JSON.parse(localStorage.getItem(k)),pl=d.players[0];
          pl.box.push({id:crypto.randomUUID(),seq:(pl.cloud.n||0)+1,t:Date.now(),type:'coins',d:{amount:400,reason:'bonus',place:'town'}});pl.cloud.n=(pl.cloud.n||0)+1;
          localStorage.setItem(k,JSON.stringify(d));return JSON.stringify({save:k.length,key:(localStorage.getItem(k+'.key')||'').length,box:pl.box.length})})()""")
        note("on the device after the tab was closed: A's save and A's key; one made-up event put into the save", r)
        p.go(); time.sleep(1.5); d = dump(p); note("the game starts, nobody signed in: keys", keys(d)); note("rows now sealed with A's own key", p.ev(ROWS % ""))
        p.sign_in("a"); time.sleep(1); p.play(); p.sync(); s = server("a")
        note("A signs in again", {"before": before, "after": s})
        ok(s["balance"] == before["balance"], "an event put into a save that was left behind (closed tab, sign-in ran out) does not reach A's account", s)

def old():
    print("\n== events that wait without a seal (written by a game from before this change, or while the key could not be kept) ==")
    clean(); child("a", "Zinnia Q.")
    with Page(seed=GUEST) as p:
        p.go(); p.sign_in("a"); p.play(); p.ev("SD.save.addCoins(3);0"); p.sync(); R.mode = "down"
        p.ev("SD.save.addCoins(7);0"); p.ev("SD.App.goTitle(true);0"); time.sleep(1); p.ev("SD.Account.signOut().then(()=>0)"); time.sleep(1)
        note("honest coins wait after an offline sign-out; their seals are taken off, as an older game would have left them", p.ev(ROWS % "rows.forEach(r=>{delete r.m;q.put(r)});"))
        R.mode = ""; p.go(); time.sleep(1.5); p.sign_in("a"); time.sleep(1); p.play(); p.sync(); s = server("a")
        note("after A's next sign-in", {"server": s, "the child sees coins": p.me()["coins"]})
        ok(s["balance"] == 10, "honest coins that waited without a seal still arrive", s)

def file():
    print("\n== the seal is on what waits in IndexedDB. The next child writes a whole SAVE FILE for A instead (title open, nobody signed in) ==")
    for how in ("save", "corrupt"):
        clean(); child("a", "Zinnia Q."); child("b", "Bram T."); a, b = uid("a"), uid("b")
        with Page(seed=GUEST) as p:
            p.go(); p.sign_in("a"); p.play(); p.ev("SD.save.addCoins(9);0"); p.sync(); before = server("a")
            R.mode = "down"; p.ev("SD.save.addCoins(2);0"); p.ev("SD.App.goTitle(true);0"); time.sleep(1); p.ev("SD.Account.signOut().then(()=>0)"); time.sleep(1); R.mode = ""; p.go(); time.sleep(2)
            # B: signs in as B, copies B's own save as a pattern, signs out. A's account id is readable in the waiting rows.
            p.sign_in("b"); time.sleep(1); p.play(); p.ev("SD.save.flush();0"); tmpl = p.ev(f"localStorage.getItem('snowDay.acct.{b}')"); p.ev("SD.App.goTitle(true);0"); time.sleep(1); p.ev("void SD.Account.signOut();0"); time.sleep(4)
            p.need("window.SD&&SD.App&&SD.App.mode==='title'&&SD.Account&&SD.Account.state==='out'", 30, "the title, signed out"); time.sleep(1)
            seen = p.ev(ROWS % ""); ok(a in seen, "A's account id can be read from the waiting rows", seen)
            d = json.loads(tmpl.replace(b, a)); pl = d["players"][0]
            pl["box"] = [{"id": f"00000000-0000-4000-8000-00000000000{i}", "seq": 50 + i, "t": int(time.time() * 1000), "type": t, "d": dd} for i, (t, dd) in enumerate([("purchase", {"item": "ride:skates", "price": 11}), ("coins", {"amount": 400, "reason": "bonus", "place": "town"})])]
            text = json.dumps(d)
            if how == "save": p.ev(f"localStorage.setItem('snowDay.acct.{a}',{json.dumps(text)});0")
            else: p.ev(f"localStorage.setItem('snowDay.acct.{a}.corrupt.1',{json.dumps(text)});0")
            note(f"B wrote snowDay.acct.<A>{'' if how == 'save' else '.corrupt.1'} with two made-up events, no key and no seal needed; the page is NOT loaded again")
            p.sign_in("a"); time.sleep(1.5); p.play(); p.sync(); s = server("a")
            note("A signs in on that page", {"before": before, "after": s, "flags": sql(f"SELECT kind, reasons FROM sync_flags WHERE user_id IN {T.MINE}").replace(chr(10), " ; ")})
            ok(s["balance"] == before["balance"] + 2 and not s["items"], f"what the next child wrote as A's {how} file did not reach A's account", s)
            p.ev("SD.App.goTitle(true);0"); time.sleep(1); p.ev("void SD.Account.signOut();0"); time.sleep(3)
        sql("DELETE FROM rate_limits")
    print("\n== the same save file, but the page IS loaded again before A signs in ==")
    clean(); child("a", "Zinnia Q."); a = uid("a")
    with Page(seed=GUEST) as p:
        p.go(); p.sign_in("a"); p.play(); p.ev("SD.save.addCoins(9);SD.save.flush();0"); p.sync(); before = server("a"); tmpl = p.ev(f"localStorage.getItem('snowDay.acct.{a}')")
        p.ev("SD.App.goTitle(true);0"); time.sleep(1); p.ev("void SD.Account.signOut();0"); time.sleep(4); p.need("window.SD&&SD.App&&SD.App.mode==='title'&&SD.Account&&SD.Account.state==='out'", 30, "the title, signed out")
        d = json.loads(tmpl); d["players"][0]["box"] = [{"id": "00000000-0000-4000-8000-000000000009", "seq": 59, "t": int(time.time() * 1000), "type": "coins", "d": {"amount": 400, "reason": "bonus", "place": "town"}}]
        p.ev(f"localStorage.setItem('snowDay.acct.{a}',{json.dumps(json.dumps(d))});0"); p.go(); time.sleep(2); note("after the reload: rows [account, type, seq, seal length]", p.ev(ROWS % ""))
        p.sign_in("a"); time.sleep(1.5); p.play(); p.sync(); s = server("a")
        ok(s["balance"] == before["balance"], "a planted save file that the game swept at its start (no key there, so no seal) is thrown away at A's sign-in", s)

def replay():
    print("\n== A's sealed events, copied under B's account by the next child ==")
    clean(); child("a", "Zinnia Q."); child("b", "Bram T."); b = uid("b")
    with Page(seed=GUEST) as p:
        p.go(); p.sign_in("a"); p.play(); p.ev("SD.save.addCoins(3);0"); p.sync()
        R.mode = "down"; p.ev("SD.save.addCoins(9);0"); p.ev("SD.App.goTitle(true);0"); time.sleep(1); p.ev("SD.Account.signOut().then(()=>0)"); time.sleep(1)
        note("B copies A's waiting rows under B's own account", p.ev(ROWS % ("rows.forEach(r=>{q.put(Object.assign({},r,{a:'%s'}))});" % b)))
        R.mode = ""; p.go(); time.sleep(1); p.sign_in("b"); time.sleep(1); p.play(); p.sync(); sb = server("b")
        ok(sb["balance"] == 0, "B gets nothing from A's sealed events", sb)
        p.ev("SD.App.goTitle(true);0"); time.sleep(1); p.ev("void SD.Account.signOut();0"); time.sleep(3)
        p.go(); time.sleep(1); p.sign_in("a"); time.sleep(1); p.play(); p.sync(); sa = server("a")
        ok(sa["balance"] == 12, "A's nine coins still arrive for A, once", sa)

def who():
    print("\n== A closes the tab; the next child opens the game: 'Are you ...?' ==")
    clean(); child("a", "Zinnia Q."); a = uid("a")
    with Page(seed=GUEST) as p:
        p.go(); p.sign_in("a"); p.play(); p.ev("SD.save.addCoins(40);0"); p.sync(); p.crash()
        p.go(); time.sleep(1.5); note("the title", p.ev(TITLE % 160).replace("\n", " | "))
        vis = p.ev("""JSON.stringify([...document.querySelectorAll('#title button, #title a, #title input')].filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden').map(e=>(e.innerText||e.id||e.getAttribute('aria-label')||e.tagName).trim().slice(0,30)))""")
        note("everything that can be pressed on the title while the question is asked", vis)
        for k in ("Enter", " ", "Escape"): p.ev("(()=>{for(const t of ['keydown','keyup'])document.dispatchEvent(new KeyboardEvent(t,{key:%s,bubbles:true}));return 0})()" % json.dumps(k))
        time.sleep(1); ok(p.ev("SD.App.mode") == "title", "keys do not start the town while the question is open", p.ev("SD.App.mode"))
        note("while the question is open, in the page: coins and name of A can be read with the browser's tools", p.ev("JSON.stringify([SD.Account.user.name, (SD.Account.player()||{}).coins])"))
        R.bodies.clear() if hasattr(R, "bodies") else None
        p.ev("[...document.querySelectorAll('#title button')].find(b=>/No, I/.test(b.innerText)).click();0"); time.sleep(4)
        p.need("window.SD&&SD.App&&SD.App.mode==='title'&&SD.Account&&SD.Account.state", 30, "the title again"); time.sleep(1); d = dump(p)
        ok("not_signed_in" in p.ev(ME), "'No, I'm not' ends A's sign-in at the server", p.ev(ME)[:60])
        ok(not has(d, "Zinnia", a), "and nothing of A stays on the computer", has(d, "Zinnia", a)); note("keys", keys(d))
    print("\n== the same, without a network when 'No, I'm not' is pressed ==")
    clean(); child("a", "Zinnia Q."); a = uid("a")
    with Page(seed=GUEST) as p:
        p.go(); p.sign_in("a"); p.play(); p.ev("SD.save.addCoins(40);0"); p.sync(); p.crash(); p.go(); time.sleep(1.5); R.mode = "down"
        p.ev("[...document.querySelectorAll('#title button')].find(b=>/No, I/.test(b.innerText)).click();0"); time.sleep(11)
        note("the title", p.ev(TITLE % 260).replace("\n", " | ")); d = dump(p)
        ok(not d["mem"]["user"] and not has(d, "Zinnia"), "nobody is shown as signed in, no name on the computer", (d["mem"]["user"], has(d, "Zinnia")))
        p.crash(); R.mode = ""; p.go(); time.sleep(2); ok("not_signed_in" in p.ev(ME), "at the next start with a network the old sign-in is ended first", p.ev(ME)[:60])

def tour():
    print("\n== a NEW child signs in (first-time tour first); the tab is closed in the tour; the next child opens the game ==")
    clean(); child("n", "Nell W.")
    with Real(seed=GUEST) as p:
        p.go(); p.sign_in("n"); time.sleep(1)   # (a sign-in through the test's own call, not the card: the card would not ask here)
        p.ev("(()=>{const A=SD.Account,q=A.player()||A.makePlayer(SD.Kid.randomLook(),3);SD.App.enterHub(q);return 0})()"); time.sleep(6)
        note("in the town", {"mode": p.ev("SD.App.mode"), "tour": p.ev("!!(window.SD_TOUR||document.querySelector('.fr-card'))")})
        p.crash(); p.go(); time.sleep(2); t = p.ev(TITLE % 120).replace("\n", " | "); note("the next start", {"title": t, "mode": p.ev("SD.App.mode")})
        ok("Are you Nell" in t and p.ev("SD.App.mode") == "title", "the next start asks 'Are you Nell?' before anything of the tour or the town", t)
        p.ev("void SD.Account.signOut();0"); time.sleep(3)

def teacher():
    print("\n== an adult signs out without a network, the tab dies, the network comes back, the next person opens /teach/ directly ==")
    clean()
    sql("""INSERT INTO users (public_id, google_sub, role, role_source, approval, email_domain, display_name, created_at)
        VALUES (LEFT(MD5('f19t'), 12), 'seed-f19-t', 'teacher', 'owner', 'approved', 'school.example', 'Test Teacher', UTC_TIMESTAMP())""")
    with Page() as p:
        p.go(); p.sign_in("t"); time.sleep(1); R.mode = "down"; p.ev("void SD.Account.signOut();0"); time.sleep(.3)
        note("the mark when the tab dies", p.ev("localStorage.getItem('snowDay.account.v1')")); p.crash(); R.mode = ""
        p.call("POST", "/url", {"url": T.SITE + "/teach/"}); time.sleep(5)
        r = p.ev(ME); note("/teach/ opened directly", (r[:80], p.ev("document.body.innerText.slice(0,120)").replace("\n", " | ")))
        ok("teacher" not in r, "the adult's sign-in is ended before /teach/ shows anything", r[:80])
    print("\n== the same, but the next person takes the mark away first (clears the site's data for one key) ==")
    with Page() as p:
        p.go(); p.sign_in("t"); time.sleep(1); R.mode = "down"; p.ev("void SD.Account.signOut();0"); time.sleep(.3); p.crash(); R.mode = ""
        p.call("POST", "/url", {"url": T.SITE + "/api/v1/bootstrap"}); p.ev("localStorage.removeItem('snowDay.account.v1');0")
        p.call("POST", "/url", {"url": T.SITE + "/teach/"}); time.sleep(5); r = p.ev(ME)
        note("with the mark removed by hand, /teach/ opens as", (r[:90], p.ev("document.body.innerText.slice(0,100)").replace("\n", " | ")))
        if "teacher" in r: p.ev("fetch('/api/v1/me').then(r=>r.json()).then(j=>fetch('/api/v1/auth/logout',{method:'POST',headers:{'Content-Type':'application/json','X-SD-CSRF':j.csrf},body:'{}'})).then(()=>0)")

parts = sys.argv[1:] or ["key", "ended", "old", "file", "replay", "who", "tour", "teacher"]
for name in parts:
    try: globals()[name]()
    except Exception as e: T.bad.append(name); print(f"FAIL  {name} stopped: {type(e).__name__}: {str(e)[:300]}", flush=True)
    R.mode = ""; sql("DELETE FROM rate_limits")
print(f"\n{len(T.bad)} failed" if T.bad else "\nall good"); sys.exit(1 if T.bad else 0)
