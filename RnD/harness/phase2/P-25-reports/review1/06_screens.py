#!/usr/bin/env python3
"""The report pages in a real browser: markup in the address and in names, what the projector view puts into the page, and what
stays in memory after leaving. Uses the page driver of tools/test_teach.py. Screenshots go to $MYTMP/shots (not into the repo).
    export CHROME=$HOME/.cache/snowday-tools/chrome-gpu SNOWDAY_DEV_NAME=<name> SNOWDAY_REPO=<clone> MYTMP=<folder>"""
import urllib.parse
from common import *
sys.path.insert(0, os.path.join(REPO, "tools"))
import test_teach as TT
from test_teach import Page

OUT = TT.OUT = os.path.join(os.environ.get("MYTMP") or sys.exit("Set MYTMP."), "shots")
os.makedirs(OUT, exist_ok=True)
READY = "!document.querySelector('.rp-ghost,.rp-frame.busy,.loading')&&!!document.querySelector('.rp-about,.reports .empty,.rp-calm')"
ROOMS = {r[1]: (int(r[0]), r[2]) for r in sql("SELECT c.id, c.name, c.public_id FROM classes c")}
A_ID, A = ROOMS["Aurora Room"]; B_ID, B = ROOMS["Blizzard Room"]
kids = sql(f"SELECT u.id, u.public_id, u.display_name FROM users u JOIN enrollments e ON e.user_id = u.id AND e.status = 'active' WHERE e.class_id = {A_ID} ORDER BY u.display_name")
NAMES = [k[2] for k in kids]; PIDS = [k[1] for k in kids]
K1 = sql("SELECT id, public_id, display_name FROM users WHERE google_sub = 'seed-report-001'")[0]
forget_limits()


def to(p, hash_, wait=READY, secs=20):
    p.ev(f"location.hash={json.dumps(hash_)}"); time.sleep(.5)
    good = p.wait_for(wait, secs); time.sleep(.4)
    return good


def maps(p):
    """Every live Map with a key that is a report address (the page's own store of replies), and every plain object named like a child."""
    proto = p.cdp("Runtime.evaluate", {"expression": "Map.prototype"})["result"]["objectId"]
    objs = p.cdp("Runtime.queryObjects", {"prototypeObjectId": proto, "objectGroup": "rv"})["objects"]["objectId"]
    r1 = p.cdp("Runtime.callFunctionOn", {"objectId": objs, "returnByValue": True, "functionDeclaration":
        "function(){var n=0,keys=[];for(var i=0;i<this.length;i++){try{this[i].forEach(function(v,k){if(typeof k==='string'&&k.indexOf('/reports/')>=0){n++;keys.push(k.slice(-60))}})}catch(e){}}return JSON.stringify({n:n,keys:keys.slice(0,4)})}"})
    proto = p.cdp("Runtime.evaluate", {"expression": "Object.prototype"})["result"]["objectId"]
    objs = p.cdp("Runtime.queryObjects", {"prototypeObjectId": proto, "objectGroup": "rv"})["objects"]["objectId"]
    r2 = p.cdp("Runtime.callFunctionOn", {"objectId": objs, "returnByValue": True, "arguments": [{"value": NAMES}], "functionDeclaration":
        "function(names){var n=0;for(var i=0;i<this.length;i++){try{var o=this[i];if(o&&typeof o.name==='string'&&names.indexOf(o.name)>=0)n++}catch(e){}}return n}"})
    # Review 2: let go of both lists, or they keep alive everything they list and the next count finds it again.
    p.cdp("Runtime.releaseObjectGroup", {"objectGroup": "rv"})
    return json.loads(r1["result"]["value"]), r2["result"]["value"]


def scan(p, what, levels=True):
    """Names, ids and question levels anywhere in the page: text, attributes, title, address."""
    html = p.ev("document.documentElement.outerHTML"); title = p.ev("document.title"); href = p.ev("location.href")
    whole = html + "\n" + title
    hit_n = sorted({n for n in NAMES if n in whole}); hit_i = sorted({i for i in PIDS if i in whole})
    lv = sorted(set(re.findall(r"Level\s+(?:K|\d)\b|level\s+(?:K|\d)\b|>L(?:K|\d)<|\b[K1-5]\.[A-Z]{1,4}\.\d", re.sub(r"<script[\s\S]*?</script>", "", whole))))
    ok(not hit_n and not hit_i, f"{what}: no student name and no student id in the page, its attributes or its title" + (f"  FOUND {hit_n[:3]} {hit_i[:3]}" if hit_n or hit_i else ""))
    if levels:
        ok(not lv, f"{what}: no question level or standard code in the page" + (f"  FOUND {lv[:6]}" if lv else ""))
    return html, href


with Page(1366, 768) as p:
    p.sign_in("seed-report-teacher"); p.sees("Blizzard Room")

    # ---------- 1. markup in the address ----------
    print("== markup in the address ==")
    EVIL = ['"><img src=x onerror=window.__rv=1>', "<svg onload=window.__rv=1>", "javascript:window.__rv=1", "'-window.__rv=1-'", "</title><script>window.__rv=1</script>", "{{constructor.constructor('window.__rv=1')()}}"]
    p.ev("window.__rv=0")
    tried = 0
    for e in EVIL:
        q = urllib.parse.quote(e, safe="")
        for h in [f"#/c/{A}/reports/{q}", f"#/c/{A}/reports/student/{q}", f"#/c/{q}/reports/class", f"#/c/{A}/reports/class?days={q}", f"#/c/{A}/reports/class?from={q}&to={q}", f"#/c/{A}/reports/skills?subject={q}&skills={q},{q}",
                  f"#/c/{A}/reports/map?levels={q}&students={q}&sort={q}", f"#/c/{A}/reports/class?game={q}&split={q}&big={q}", f"#/c/{A}/reports/class?skills={q}&big=1", f"#/c/{A}/reports/students?students={q}",
                  f"#/c/{A}/reports/class?{q}={q}", f"#/c/{A}/reports/{e}", f"#/c/{A}/reports/class?skills={e}&game={e}"]:
            tried += 1
            if tried % 20 == 0: forget_limits()
            p.ev(f"location.hash={json.dumps(h)}"); time.sleep(.45)
    time.sleep(1.5)
    ok(p.ev("window.__rv") == 0 and p.ev("document.querySelectorAll('img[src=x],svg[onload],script:not([src]):not([type])').length") == 0, f"{tried} crafted addresses: no markup of the address became part of the page, nothing ran")
    to(p, f"#/c/{A}/reports/skills?skills=" + urllib.parse.quote("<b>bold</b>") + "&game=" + urllib.parse.quote("<i>x</i>"))
    shown = p.ev("document.querySelector('.reports').innerText")
    print("note  with a skill filter of <b>bold</b>:", shown[-220:].replace("\n", " / "))
    paper = p.ev("(document.querySelector('.rp-paper')||{}).innerHTML||''")
    ok("<b>bold</b>" not in paper and p.ev("document.querySelectorAll('.reports b').length") is not None and "<i>x</i>" not in paper, "the printed heading shows such a filter as text, not as markup")
    errs = [e for e in p.errors() if "422" not in e and "404" not in e and "Failed to load resource" not in e]
    ok(not errs, f"no script error in the console during all this {errs[:3] if errs else ''}")

    # ---------- 2. markup in names, skills, questions ----------
    print("\n== markup in what the database holds ==")
    sk = sql(f"SELECT s.skill_key, s.name FROM skills s JOIN daily_skill_stats d ON d.skill_key = s.skill_key WHERE d.class_id = {A_ID} AND d.user_id = {K1[0]} GROUP BY 1, 2 ORDER BY SUM(d.total) DESC LIMIT 1")[0]
    ans = sql(f"SELECT a.id FROM answer_events a WHERE a.user_id = {K1[0]} AND a.class_id = {A_ID} ORDER BY a.eid DESC LIMIT 3")
    old_q = sql(f"SELECT answer_id, HEX(question_text), HEX(choices), HEX(COALESCE(right_answer, '')) FROM answer_details WHERE answer_id IN ({','.join(a[0] for a in ans)})")
    old_p = sql(f"SELECT id, HEX(COALESCE(picked, '')), HEX(COALESCE(error_tag, '')) FROM answer_events WHERE id IN ({','.join(a[0] for a in ans)})")
    try:
        sql(f"""UPDATE users SET display_name = '<svg onload=__rv=1>' WHERE id = {K1[0]};
                UPDATE skills SET name = '<svg onload=window.__rv=2>"><img src=x onerror=window.__rv=2>' WHERE skill_key = {sk[0]};
                UPDATE answer_details SET question_text = '<svg onload=window.__rv=3></p><script>window.__rv=3</script>', choices = '["<svg onload=window.__rv=4>","b"]', right_answer = '<svg onload=window.__rv=5>' WHERE answer_id IN ({','.join(a[0] for a in ans)});
                UPDATE answer_events SET picked = '<svg onload=window.__rv=6>', second_picked = '<img src=x onerror=window.__rv=7>', error_tag = '<svg onload=__rv=8>' WHERE id IN ({','.join(a[0] for a in ans)});""")
        forget_limits()
        p.ev("window.__rv=0")
        for view in ("class", "skills", "map", "students", f"student/{K1[1]}", "class?big=1", "skills?big=1", "map?big=1"):
            good = to(p, f"#/c/{A}/reports/{view}?days=90")
            if view.startswith("student/"):
                p.wait_for("document.querySelectorAll('.rp-answers li').length>0", 10)
            if view == "map":
                p.ev("(function(){var t=document.querySelector('.rp-map td[data-r]');if(t){t.focus();t.dispatchEvent(new PointerEvent('pointerover',{bubbles:true}))}})()"); time.sleep(.3)
        to(p, f"#/c/{A}/reports/student/{K1[1]}?days=90"); p.wait_for("document.querySelectorAll('.rp-answers li').length>0", 10)
        txt = p.ev("document.querySelector('.reports').innerText")
        ok(p.ev("window.__rv") == 0 and p.ev("document.querySelectorAll('svg[onload],img[src=x]').length") == 0, f"a name, a skill, a question, its choices and the child's pick that are markup: shown as text on every view, nothing ran (__rv = {p.ev('window.__rv')})")
        ok("<svg onload=__rv=1>" in txt and "<svg onload=window.__rv=3>" in txt and "<svg onload=window.__rv=6>" in txt, "and the text itself is there to read")
        p.shot("markup-student.png")
        p.cdp("Emulation.setEmulatedMedia", {"media": "print"}); time.sleep(.4)
        ok(p.ev("window.__rv") == 0, "also in the print form")
        p.cdp("Emulation.setEmulatedMedia", {"media": ""})
    finally:
        sql(f"UPDATE users SET display_name = '{K1[2]}' WHERE id = {K1[0]}; UPDATE skills SET name = '{sk[1]}' WHERE skill_key = {sk[0]};"
            + "".join(f"UPDATE answer_details SET question_text = UNHEX('{r[1]}'), choices = UNHEX('{r[2]}'), right_answer = NULLIF(UNHEX('{r[3]}'), '') WHERE answer_id = {r[0]};" for r in old_q)
            + "".join(f"UPDATE answer_events SET picked = NULLIF(UNHEX('{r[1]}'), ''), second_picked = NULL, error_tag = NULLIF(UNHEX('{r[2]}'), '') WHERE id = {r[0]};" for r in old_p))
    forget_limits()

    # ---------- 3. the projector view ----------
    print("\n== projector view: what is in the page ==")
    to(p, f"#/c/{A}/reports/class"); time.sleep(.5)
    for view in ("class", "skills", "map", "students", f"student/{K1[1]}"):
        forget_limits()
        to(p, f"#/c/{A}/reports/{view}?days=90&big=1"); time.sleep(.6)
        html, href = scan(p, f"projector, {view}")
        if view == "class":
            p.shot("projector-class.png")
        if view in ("class", "skills"):
            ids = sorted(set(re.findall(r"\b([me]\d_[a-z][a-z0-9_]+)\b", re.sub(r"<script[\s\S]*?</script>", "", html) + href)))
            ok(not ids, f"projector, {view}: nothing in the page or its address is a skill id that begins with its grade" + (f"  FOUND {len(ids)} such as {ids[:4]}" if ids else ""))
        p.cdp("Emulation.setEmulatedMedia", {"media": "print"}); time.sleep(.3)
        seen = p.ev("document.body.innerText")
        ok(not [n for n in NAMES if n in seen] and not re.search(r"Level\s+(K|\d)\b|level\s+(K|\d)\b", seen), f"projector, {view}: the print form shows no name and no level")
        p.cdp("Emulation.setEmulatedMedia", {"media": ""})
    # filters for students and levels chosen first, then the projector
    forget_limits()
    to(p, f"#/c/{A}/reports/class?days=90&levels=K&students={K1[1]}"); time.sleep(.5)
    to(p, f"#/c/{A}/reports/class?days=90&levels=K&students={K1[1]}&big=1"); time.sleep(.8)
    html, href = scan(p, "projector with a student and a level picked before", levels=True)
    ok(K1[1] not in href and "levels=" not in href, f"projector: the address shows no student id and no level  GOT {href.split('#')[1]}")
    shown = p.ev("document.querySelector('.reports').innerText")
    print("note  the projector page then says:", re.sub(r"\s+", " ", shown)[:260])
    reqs = p.ev("performance.getEntriesByType('resource').map(e=>e.name).filter(n=>n.indexOf('/reports/')>=0).slice(-8)")
    print("note  its last report calls:", [r.split("/reports/")[1][:90] for r in reqs])
    # one skill picked on the projector: the address
    to(p, f"#/c/{A}/reports/class?days=90&skills=e0_letters&big=1"); time.sleep(.8)
    href = p.ev("location.href"); shown = re.sub(r"\s+", " ", p.ev("document.querySelector('.reports').innerText"))
    p.shot("projector-one-skill.png")
    ok("e0_" not in href, f"projector, one K skill picked: the address does not say K  GOT ...{href.split('?')[1]}")
    one = re.search(r"Questions answered\s*([\d,]+)", shown)
    ok(not one or one.group(1) == "0", f"projector, a skill only one student has: no totals of that one student on the screen  GOT “{shown[shown.find('Questions answered'):][:150]}”")

    # "Hide names"
    forget_limits()
    to(p, f"#/c/{A}/reports/students?days=90"); time.sleep(.4)
    try:
        p.press("Hide names"); time.sleep(.8)
        for view in ("students", "map", "class", f"student/{K1[1]}"):
            to(p, f"#/c/{A}/reports/{view}?days=90"); time.sleep(.6)
            scan(p, f"names hidden, {view}")
        m, named = maps(p)
        print(f"note  names hidden: the page's store still holds {m['n']} replies, and {named} objects in memory are named like a student (not on screen)")
        p.press("Show names"); time.sleep(.8)
    except Exception as e:
        note(f"could not drive 'Hide names': {e}")

    # ---------- 4. memory: switching class, leaving, signing out ----------
    print("\n== what stays ==")
    forget_limits()
    to(p, f"#/c/{A}/reports/students?days=90"); time.sleep(.5)
    to(p, f"#/c/{A}/reports/student/{K1[1]}?days=90"); time.sleep(.8)
    m, named = maps(p)
    print(f"note  on a student's report: {m['n']} replies kept in the page's memory, {named} objects named like a student")
    # straight to the other class's reports by the address
    only_a = [n for n in NAMES if n.endswith(" R.")]
    p.ev(f"""window.__seen=0;window.__t=setInterval(function(){{var t=document.body.innerText;var h=(document.querySelector('h1,.crumbs,.class-head')||document.body).innerText;if(t.indexOf('Blizzard Room')>=0&&{json.dumps(only_a)}.some(function(n){{return t.indexOf(n)>=0}}))window.__seen++}},20)""")
    p.ev(f"location.hash='#/c/{B}/reports/students?days=90'"); time.sleep(2.5)
    seen = p.ev("clearInterval(window.__t),window.__seen")
    ok(seen == 0, f"going straight from one class's reports to another's: the first class's names never stand under the second class's name ({seen} looks of 20 ms did)")
    m, named = maps(p)
    old = [k for k in m["keys"] if A in k]
    print(f"note  after the switch: {m['n']} replies kept, of the first class: {len(old)}")
    p.ev("location.hash='#/'"); time.sleep(1.2)
    m, named = maps(p)
    ok(m["n"] == 0, f"back on 'My classes': the reports' store is empty ({m['n']} replies, {named} objects named like a student of Aurora)")
    to(p, f"#/c/{A}/reports/student/{K1[1]}?days=90"); time.sleep(.8)
    # sign out
    p.ev("(function(){var b=[].slice.call(document.querySelectorAll('button')).filter(function(e){return /account/i.test(e.getAttribute('aria-label')||e.textContent)})[0];if(b)b.click()})()"); time.sleep(.4)
    try:
        p.press("Sign out"); time.sleep(1.5)
    except Exception as e:
        note(f"no Sign out control found: {e}")
    signed_out = p.ev("!!document.querySelector('.test-in')")
    ok(signed_out, "signed out: the sign-in page stands")
    html = p.ev("document.documentElement.outerHTML")
    ok(not [n for n in NAMES if n in html] and K1[1] not in p.ev("location.href"), f"after signing out: no student name in the page, no student id in the address ({p.ev('location.hash')!r})")
    m, named = maps(p)
    ok(m["n"] == 0 and named == 0, f"after signing out: nothing of the reports is left in the page's memory ({m['n']} replies, {named} objects named like a student)")
    stores = p.ev(TT.STORES)
    ok(stores == {"local": {}, "session": {}, "caches": [], "idb": [], "sw": 0}, f"after signing out: nothing in the browser's stores {json.dumps(stores)[:200]}")
    p.ev("history.back()"); time.sleep(1.5)
    html = p.ev("document.documentElement.outerHTML")
    ok(not [n for n in NAMES if n in html], f"Back after signing out shows no report ({p.ev('location.hash')!r})")
    r = p.ev(f"fetch('/api/v1/teacher/classes/{A}/reports/students', {{cache:'force-cache', credentials:'same-origin'}}).then(function(r){{return r.status}})")
    ok(r == 401, f"and the browser has no kept copy of a report to give without the server (a force-cache fetch gives {r})")
    r = p.ev(f"fetch('/api/v1/teacher/classes/{A}/reports/students', {{cache:'only-if-cached', mode:'same-origin'}}).then(function(r){{return r.status}}, function(e){{return 'none'}})")
    ok(r in ("none", 504), f"only-if-cached finds nothing ({r})")
forget_limits()
done()
