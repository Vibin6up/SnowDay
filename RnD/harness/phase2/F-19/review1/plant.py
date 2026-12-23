#!/usr/bin/env python3
"""F-19 security review 1: child A signed out with no network, so A's unsent events wait on the shared computer. The next child opens the
browser's tools and changes them. What does A's account get at A's next sign-in there?  (ledger_enforce off, then on.)
Run: F19_ROOT=<clone> SNOWDAY_DEV_NAME=<name> python3 plant.py"""
import atexit, json, os, sys, time
ROOT = os.environ.get("F19_ROOT") or sys.exit("set F19_ROOT")
sys.path.insert(0, os.path.join(ROOT, "tools")); sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import test_sync as T
from test_sync import Page, R, sql, value, flags, server, child, clean, ok
from shared_device import dump, has, keys, note, uid, GUEST, WRONG
was = dict(line.split(None, 1) for line in flags().splitlines())
def back():
    clean()
    for f in ("accounts_mode", "answers_upload", "ledger_enforce"): flags(f, was[f].strip())
atexit.register(back); flags("accounts_mode", "optional"); flags("answers_upload", "on")
PLANT = """(async()=>{const db=await new Promise(ok=>{const r=indexedDB.open('snowDay.sync');r.onsuccess=()=>ok(r.result)});
const rows=await new Promise(ok=>{const r=db.transaction('q').objectStore('q').getAll();r.onsuccess=()=>ok(r.result)});const a=rows[0].a;let n=Math.max(...rows.map(r=>r.n));
const t=db.transaction('q','readwrite'),q=t.objectStore('q');
q.put({a,n:++n,id:crypto.randomUUID(),seq:900,t:Date.now(),type:'purchase',d:{item:'ride:skates',price:30}});
q.put({a,n:++n,id:crypto.randomUUID(),seq:901,t:Date.now(),type:'purchase',d:{item:'hat:beanie',price:%d}});
rows.filter(r=>r.type==='answer').forEach(r=>{r.d.ok=false;r.d.picked='0';q.put(r)});
await new Promise(ok=>{t.oncomplete=ok});db.close();return JSON.stringify({account:a,rows:rows.length})})()"""
RIGHT = "(()=>{for(let i=0;i<4;i++)SD.Q.record({skill:'m3_mult',grade:3,title:'6 x 7 = ?',answers:[{text:'41'},{text:'42',correct:true}],picked:{text:'42'},tries:1},true,2500);SD.save.flush();return 0})()"
for mode, price in (("off", 100000), ("on", 0)):
    print(f"\n== ledger_enforce {mode} =="); clean(); flags("ledger_enforce", mode); child("a", "Zinnia Q.")
    cost = next(i["price"] for i in json.load(open(ROOT + "/server/catalog.json"))["items"] if i["id"] == "hat:beanie") if mode == "on" else price
    with Page(seed=GUEST) as p:
        p.go(); p.sign_in("a"); p.play(); p.ev("SD.save.addCoins(3);SD.save.addCoins(3);SD.save.addCoins(3);0"); p.sync(); before = server("a")
        R.mode = "down"; p.ev("SD.save.addCoins(2);0"); p.ev(RIGHT); p.ev("SD.App.goTitle(true);0"); time.sleep(1); p.ev("SD.Account.signOut().then(()=>0)"); time.sleep(1)
        note("A had at the server, and 2 coins and 4 RIGHT answers wait on the computer", before)
        note("the next child, signed in as nobody, edits A's waiting events", p.ev(PLANT % cost)); R.mode = ""
        p.go(); time.sleep(1); p.sign_in("a"); time.sleep(1); p.play(); p.sync(); s = server("a")
        ans = value("SELECT CONCAT(COUNT(*), ' answers, right at first try: ', IFNULL(SUM(correct_first), 0)) FROM answer_events WHERE user_id = (SELECT id FROM users WHERE google_sub = 'seed-f19-a')")
        note("A signs in again: A's account now", {"server": s, "answers": ans, "flags": sql(f"SELECT kind, reasons, enforced FROM sync_flags WHERE user_id IN {T.MINE}").replace("\n", " ; ")})
        ok(s["balance"] == before["balance"] + 2 and not s["items"], "what another child planted in A's waiting events did not reach A's account", s)
flags("ledger_enforce", "off")
print(f"\n{len(T.bad)} failed" if T.bad else "\nall good"); sys.exit(1 if T.bad else 0)
