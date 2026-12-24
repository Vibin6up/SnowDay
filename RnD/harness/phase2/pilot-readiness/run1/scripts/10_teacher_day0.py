"""Teacher, day zero: a new Google account; waiting; the owner approves; the tour; the first class."""
from lib import *
GOOGLE.on()
with Page("laptop", "/teach/", inject=GIS) as b:
    run(b, """
    wait 2
    google g-teach-new1 newteacher@school.example Robin Teacher school.example
    wait 1
    press I'm a teacher
    wait 1
    ev document.querySelector('input[type=checkbox]').click()
    press Make my account
    wait 2
    dump
    pic teach-waiting
    labels
    """)
    owner = Person("seed-owner")
    pend = owner("GET", "/owner/pending")
    print("PENDING", json.dumps(pend)[:600])
    uid = pend["pending"][0]["id"]
    print("APPROVE", json.dumps(owner("POST", f"/owner/pending/{uid}/approve", {}))[:300])
    t0 = time.time()
    ok = b.maybe("!/wait/i.test(document.body.innerText)||/My classes/.test(document.body.innerText)", 90)
    print("the waiting page moved on by itself after %.0f s: %s" % (time.time() - t0, ok))
    run(b, """
    wait 2
    dump
    pic teach-first
    labels
    """)
