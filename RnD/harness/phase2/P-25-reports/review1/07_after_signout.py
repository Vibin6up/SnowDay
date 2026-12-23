#!/usr/bin/env python3
"""After signing out: are objects named like students still alive in the page's memory, and is that the reports' doing or the
teacher app's own? Counts live plain objects whose .name is a student's name (after a forced garbage collection).
Same environment as 06_screens.py."""
from common import *
sys.path.insert(0, os.path.join(REPO, "tools"))
import test_teach as TT
from test_teach import Page
TT.OUT = os.path.join(os.environ.get("MYTMP") or sys.exit("Set MYTMP."), "shots"); os.makedirs(TT.OUT, exist_ok=True)
A_ID, A = [(int(r[0]), r[1]) for r in sql("SELECT id, public_id FROM classes WHERE name = 'Aurora Room'")][0]
NAMES = [r[0] for r in sql(f"SELECT u.display_name FROM users u JOIN enrollments e ON e.user_id = u.id AND e.status = 'active' WHERE e.class_id = {A_ID}")]
K1 = sql("SELECT public_id FROM users WHERE google_sub = 'seed-report-001'")[0][0]


def named(p):
    proto = p.cdp("Runtime.evaluate", {"expression": "Object.prototype"})["result"]["objectId"]
    objs = p.cdp("Runtime.queryObjects", {"prototypeObjectId": proto, "objectGroup": "rv"})["objects"]["objectId"]
    r = p.cdp("Runtime.callFunctionOn", {"objectId": objs, "returnByValue": True, "arguments": [{"value": NAMES}], "functionDeclaration":
        "function(names){var n=0,kinds={};for(var i=0;i<this.length;i++){try{var o=this[i];if(o&&typeof o.name==='string'&&names.indexOf(o.name)>=0){n++;var k=Object.keys(o).sort().join(',').slice(0,70);kinds[k]=(kinds[k]||0)+1}}catch(e){}}return JSON.stringify({n:n,kinds:kinds})}"})
    p.cdp("Runtime.releaseObjectGroup", {"objectGroup": "rv"})       # review 2: or the list itself keeps every object alive
    return json.loads(r["result"]["value"])


def out(p):
    p.ev("(function(){var b=[].slice.call(document.querySelectorAll('button')).filter(function(e){return /account/i.test(e.getAttribute('aria-label')||e.textContent)})[0];if(b)b.click()})()"); time.sleep(.4)
    p.press("Sign out"); time.sleep(1.5)
    return p.ev("!!document.querySelector('.test-in')")


for what, hashes in (("the class page only (no reports)", [f"#/c/{A}"]), ("the reports", [f"#/c/{A}/reports/students?days=90", f"#/c/{A}/reports/student/{K1}?days=90"])):
    forget_limits()
    with Page(1366, 768) as p:
        p.sign_in("seed-report-teacher"); p.sees("Blizzard Room")
        for h in hashes:
            p.ev(f"location.hash={json.dumps(h)}"); time.sleep(2)
        before = named(p)
        ok(out(p), f"[{what}] signed out")
        a = named(p); time.sleep(12); b = named(p)
        print(f"note  [{what}] objects named like a student: {before['n']} while signed in, {a['n']} right after signing out, {b['n']} twelve seconds later")
        print(f"note  [{what}] what they are (their fields): {b['kinds']}")
        ok(b["n"] == 0, f"[{what}] nothing named like a student is left in memory after signing out ({b['n']})")
done()
