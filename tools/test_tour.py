#!/usr/bin/env python3
"""The guided tour of the dashboard (teach/tour/), driven in a real browser against the local server.

Usage:  export SNOWDAY_DEV_NAME=p-50
        python3 server/dev.py up && python3 server/dev.py seed
        python3 tools/test_tour.py                 all checks, screenshots in shots/review/P-50-for-owner/
        python3 tools/test_tour.py walk seen       only these parts (sample walk keys safe seen waiting budget)
        python3 tools/test_tour.py write-sample    take the list of settings and skills of the server into teach/tour/sample-settings.js
        python3 server/dev.py down

"walk" goes through every step for a teacher and a parent, on a Chromebook and on a phone, and fails when the control a step points
at is gone, hidden, off the screen, under something else, or under the card. So whoever changes a page of the dashboard keeps the
data-tour="..." names, or changes teach/tour/steps.js with it. It makes its own accounts (seed-p50-...) and removes them. Exit 1
when a check fails."""
import atexit, json, os, re, subprocess, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import test_teach as T
from test_teach import SITE, ROOT, Person, ok, sql

OUT = T.OUT = os.path.join(ROOT, "shots/review/P-50-for-owner")
DATA = os.path.join(ROOT, "teach/tour/sample-settings.js")
WHO = "seed-p50-"
CHROMEBOOK, PHONE = (1366, 768), (390, 844)

def clean():
    mine = f"(SELECT id FROM users WHERE google_sub LIKE '{WHO}%')"
    sql(f"DELETE FROM classes WHERE owner_user_id IN {mine}; DELETE FROM users WHERE google_sub LIKE '{WHO}%'; DELETE FROM rate_limits;")
def person(who, role="teacher", approval="approved", name="Robin T."):
    sql(f"""INSERT INTO users (public_id, google_sub, role, role_source, approval, email, email_domain, display_name, created_at) VALUES
        (LEFT(MD5('{WHO}{who}'), 12), '{WHO}{who}', '{role}', 'question', '{approval}', '{who}@school.example', 'school.example', '{name}', UTC_TIMESTAMP());""")
    return WHO + who
def flag(name, value):
    subprocess.run(["php", os.path.join(ROOT, "server/bin/flags.php"), name, value], env=dict(os.environ, SNOWDAY_CONFIG=os.path.join(T.HOME, "config.php")), check=True, stdout=subprocess.DEVNULL)
def table(text):
    return sql(text)

# Every call to the server, from the first moment of every page
EARS = "(function(){var f=window.fetch;window.__calls=[];window.fetch=function(u,o){if(String(u).includes('/api/'))__calls.push(((o&&o.method)||'GET')+' '+String(u).split('/api/v1')[1]);return f(u,o)}})()"
# What stands on the screen now: the card, the light, and whether the control can really be seen
LOOK = """(function(){var c=document.querySelector('.tour-card');if(!c)return null;
 var box=function(e){var r=e.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom]},hit=function(a,b){return Math.min(a[2],b[2])-Math.max(a[0],b[0])>1&&Math.min(a[3],b[3])-Math.max(a[1],b[1])>1};
 var o={at:c.querySelector('.small').textContent,title:c.querySelector('h2').textContent,text:c.querySelector('#tour-text').textContent,focus:c.contains(document.activeElement),card:box(c),W:innerWidth,H:innerHeight};
 o.cut=c.scrollHeight>c.clientHeight+1;o.wide=document.documentElement.scrollWidth>innerWidth;return o})()"""
SPOT = """(function(name){var d=[].slice.call(document.querySelectorAll('dialog[open]')).pop(),all=[].slice.call(document.querySelectorAll('[data-tour="'+name+'"]'));
 if(!all.length)return 'is gone';var e=all.find(function(x){return x.getClientRects().length&&getComputedStyle(x).visibility!=='hidden'&&(!d||d.contains(x))});if(!e)return 'is hidden';
 var r=e.getBoundingClientRect(),c=document.querySelector('.tour-card').getBoundingClientRect(),g=document.querySelector('.tour-ring').getBoundingClientRect();
 if(r.width<8||r.height<8)return 'is too small to see';
 if(r.left<-1||r.top<-1||r.right>innerWidth+1||r.bottom>innerHeight+1)return 'is off the screen '+[r.left,r.top,r.right,r.bottom].map(Math.round);
 if(Math.min(r.right,c.right)-Math.max(r.left,c.left)>1&&Math.min(r.bottom,c.bottom)-Math.max(r.top,c.top)>1)return 'is under the card';
 if(Math.abs(g.left+g.width/2-r.left-r.width/2)>8||Math.abs(g.top+g.height/2-r.top-r.height/2)>8)return 'is not where the light is';
 var root=document.getElementById('tour');root.style.display='none';var t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);root.style.display='';
 if(!t||!(e.contains(t)||t.contains(e)&&!t.matches('header,.strip,.toast')))return 'is covered by '+(t&&(t.className||t.localName));return ''})"""

class Page(T.Page):
    def __init__(self, size=CHROMEBOOK, who=None, path="/teach/?tour=1#/tour"):
        super().__init__(*size, "/teach/?blank")
        self.cdp("Page.addScriptToEvaluateOnNewDocument", {"source": EARS}); self.open(path)
        if who: self.sign_in(who)
    def open(self, path): self.call("POST", "/url", {"url": "about:blank"}); self.call("POST", "/url", {"url": SITE + path})
    def plan(self): return self.ev("Promise.all([import('/teach/tour/steps.js'),import('/teach/tour/backend.js')]).then(([s,b])=>s.chaptersFor(b.who))")
    def card(self, title, what="", secs=20):
        good = self.wait("(function(){var c=document.querySelector('.tour-card h2');return c&&c.textContent===%s&&document.querySelector('.tour-card').contains(document.activeElement)})()" % json.dumps(title), secs, f"the card “{title}” {what}")
        return good and self.ev(LOOK)
    def go(self, key=None):
        if key: self.key(key)
        else: self.ev("document.querySelector('.tour-card .btn.main').click()")
    def real_click(self, name):
        js = f"[].find.call(document.querySelectorAll('[data-tour=\"{name}\"]'),e=>e.getClientRects().length)"
        x, y = self.ev(f"(function(){{var e={js};if(!e.matches('button,a'))e=(e.querySelector('input:not(:checked)')||e).closest('label')||e;var r=e.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]}})()")
        self.click(x, y)
    def sick(self): return [e for e in self.errors() if "401" not in e]

# ---------- the parts ----------
def server_list():
    """The settings and skills as the server has them, in the form of sample-settings.js."""
    who = person("list"); api = Person(who); c = api("POST", "/teacher/classes", {"name": "List Room", "grade": 3}); got = api("GET", f"/teacher/classes/{c['id']}/settings")
    codes = {}
    for x in json.load(open(os.path.join(ROOT, "server/catalog.json"), encoding="utf-8"))["skill_standards"]: codes.setdefault(x["skill_id"], {})[str(x["question_grade"])] = x["standard_code"]
    line = lambda x: "  " + json.dumps(x, ensure_ascii=False, separators=(",", ":"))
    items = [i for i in got["list"] if i.get("allowed")]
    skills = [{"id": k["id"], "subject": k["subject"], "name": k["name"], "strand": k["strand"], "codes": codes.get(k["id"], {})} for k in got["skills"]]
    return ("/* Made by  python3 tools/test_tour.py write-sample : the settings and skills of the server, for the made-up classes of the tour. */\n"
            "export const LIST = [\n" + ",\n".join(map(line, items)) + "\n];\nexport const SKILLS = [\n" + ",\n".join(map(line, skills)) + "\n];\n")

def sample():
    print("\n== the made-up classes know what the server knows ==")
    ok(server_list() == open(DATA, encoding="utf-8").read(), "settings and skills are those of the server (if not: python3 tools/test_tour.py write-sample)")
    php = open(os.path.join(ROOT, "server/src/Tour/TourCalls.php"), encoding="utf-8").read(); want = re.findall(r"'(\w+)'", re.search(r"CHAPTERS = \[(.*?)\]", php)[1])
    got = re.findall(r'\{ id: "(\w+)"', open(os.path.join(ROOT, "teach/tour/steps.js"), encoding="utf-8").read()); ok(got == want, f"the chapters of the page are those of the server: {got}")
    letters = re.search(r"'([A-Z0-9]{15,})'", open(os.path.join(ROOT, "server/src/Classes/Codes.php"), encoding="utf-8").read())
    made = set(re.findall(r'"(SAM-\w+)"', open(os.path.join(ROOT, "teach/tour/backend.js"), encoding="utf-8").read()))
    ok(letters and made and all(set(c[:3]) - set(letters[1]) for c in made), f"no made-up class code can be a real one: {sorted(made)}")

SHOTS = {"teacher": {"class-card", "big-code", "add-students", "set-q_grade_math", "set-all", "hide-names"}, "parent": {"class-card", "class-code", "set-appearance_grade"}}
def walk_all(p, role, size, press):
    """Every step of every chapter. press: use the real control where a step asks for it."""
    plan, where = p.plan(), f"{role} {size[0]}x{size[1]}"; shots = 0
    for n, c in enumerate(plan):
        faults = []
        for i, s in enumerate(c["steps"]):
            look = p.card(s["title"], f"({where}, {c['id']} {i + 1})")
            if not look: faults.append(f"{s['on']}: no card"); break
            wrong = p.ev(f"{SPOT}({json.dumps(s['on'])})")
            if wrong: faults.append(f"“{s['title']}”: the control “{s['on']}” {wrong}"); p.shot(f"trouble-{role}-{size[0]}-{s['on']}.png")
            b = look["card"]
            if b[0] < 0 or b[1] < 0 or b[2] > look["W"] + 1 or b[3] > look["H"] + 1 or look["cut"]: faults.append(f"“{s['title']}”: the card does not fit")
            if look["wide"]: faults.append(f"“{s['title']}”: the page is too wide")
            if s["text"] not in look["text"] or f"{i + 1} of {len(c['steps'])}" not in look["at"]: faults.append(f"“{s['title']}”: other words or number")
            if size == CHROMEBOOK and s["on"] in SHOTS[role] and s["on"] not in p.taken: p.taken.add(s["on"]); shots += 1; time.sleep(.3); p.shot(f"{role}-{len(p.taken)}-{s['on']}.png")
            if size == PHONE and i == 0 and n < 4: p.shot(f"phone-{role}-{c['id']}.png")
            if s.get("act") and press: p.real_click(s["on"])
            else: p.go()
        last = n == len(plan) - 1; end = p.card("That is the whole tour" if last else "That is this chapter", f"({where}, end of {c['id']})")
        ok(not faults and end, f"{where}: {c['title']}, {len(c['steps'])} steps, {c['seconds']} s {faults or ''}")
        if not end: return
        if not last: p.go()

def walk():
    print("\n== every step points at something that is really there ==")
    flag("picture_login", "on")
    for role in ("teacher", "parent"):
        who = person("walk-" + role, role, name="Robin T." if role == "teacher" else "Dana P.")
        for size, press in ((CHROMEBOOK, True), (PHONE, False)):
            with Page(size, who) as p:
                p.taken = set(); p.press("Start the tour" if size == CHROMEBOOK else "Start again"); walk_all(p, role, size, press)
                if size == CHROMEBOOK:
                    plan = p.plan(); total = sum(c["seconds"] for c in plan); ok(150 < total < 660, f"{role}: {len(plan)} chapters, {sum(len(c['steps']) for c in plan)} steps, about {total / 60:.1f} minutes for a calm reader")
                    words = " ".join(f"{s['title']} {s['text']} {s.get('act') or ''}" for c in plan for s in c["steps"]); ok(role == "teacher" or not re.search(r"(?i)\bstudents\b(?! is)|classmate|on the board", words), "a parent reads about children, not about students")
                    ok(len(p.taken) == len(SHOTS[role]), f"screenshots of {len(p.taken)} steps")
                    p.go(); ok(p.wait("location.search===''&&!document.getElementById('tour')"), "“Go to my classes” leaves the tour"); ok(p.sees("Let's set up your first class") and "sample class" not in p.text().lower(), "and the sample is gone")
                    p.ev("location.hash='#/tour'"); p.sees("Take one chapter"); ok(p.wait(f"document.querySelectorAll('.tour-num.done').length==={len(plan)}"), "every chapter has its tick"); p.shot(f"{role}-list.png")
                ok(not (e := p.sick()), f"{role} {size[0]}: no console errors {e or ''}")
    flag("picture_login", "off")
    with Page(CHROMEBOOK, person("nocards")) as p:
        p.sees("Take one chapter"); c = next(c for c in p.plan() if c["id"] == "students"); ok("add-students" not in [s["on"] for s in c["steps"]], "picture cards switched off for the site: no steps about them")
        p.press("Start: Students, picture"); p.taken = set()
        for s in c["steps"]: p.card(s["title"]); w = p.ev(f"{SPOT}({json.dumps(s['on'])})"); ok(not w, f"   without cards: “{s['title']}” {w}"); p.go()

def keys():
    print("\n== with the keyboard only ==")
    with Page(CHROMEBOOK, person("keys")) as p:
        at = "(function(){var e=document.activeElement;return (e.getAttribute('aria-label')||e.textContent||'').replace(/\\s+/g,' ').trim()})()"
        def to(words):
            for _ in range(60):
                if p.ev(at).startswith(words): return
                p.key("Tab")
            ok(False, f"“{words}” cannot be reached, stopped at “{p.ev(at)[:60]}”"); raise RuntimeError("keyboard")
        p.cdp("Emulation.setEmulatedMedia", {"features": [{"name": "prefers-reduced-motion", "value": "reduce"}]})
        p.sees("Take one chapter"); to("Start the tour"); p.key("Enter"); plan = p.plan(); first = plan[0]["steps"]
        p.card(first[0]["title"]); p.key("ArrowRight"); ok(p.card(first[1]["title"]), "the right arrow goes on"); p.key("ArrowLeft"); ok(p.card(first[0]["title"]), "the left arrow goes back")
        ok(p.ev("parseFloat(getComputedStyle(document.querySelector('.tour-ring')).animationDuration)<.001||getComputedStyle(document.querySelector('.tour-ring')).animationName==='none'"), "reduced motion is respected")
        said = [n for n in p.cdp("Accessibility.getFullAXTree")["nodes"] if n.get("role", {}).get("value") == "dialog"]; ok(said and said[0]["name"]["value"] == first[0]["title"] and "The light is on:" in said[0].get("description", {}).get("value", ""), "a screen reader hears the title, the words and what is lit")
        names = set()
        for _ in range(8): p.key("Tab"); names.add(p.ev(at))
        ok(names == {"Skip for now", "Next"}, f"Tab stays in the card: {sorted(names)}")
        for n, c in enumerate(plan):
            stuck = []
            for s in c["steps"]:
                if not p.card(s["title"], f"(keys, {c['id']})"): stuck.append(s["title"]); break
                if s.get("act"):
                    for _ in range(12):
                        p.key("Tab")
                        if p.ev(f"[].some.call(document.querySelectorAll('[data-tour=\"{s['on']}\"]'),e=>e.contains(document.activeElement))"): break
                    else: stuck.append(s["title"])
                    if s["on"] == "set-qCount": p.key("ArrowLeft"); continue
                    p.key("Enter")
                else: p.key("ArrowRight")
            p.wait("/^That is/.test((document.querySelector('.tour-card h2')||{}).textContent)"); ok(not stuck, f"{c['title']}, “Try it” steps too {stuck or ''}")
            if n < len(plan) - 1: to("Next chapter"); p.key("Enter")
        p.key("Escape"); ok(p.wait("location.search===''"), "Escape leaves the tour"); ok(not (e := p.sick()), f"no console errors {e or ''}")
        p.open("/teach/?tour=class"); p.card(plan[1]["steps"][0]["title"]); p.key("ArrowRight"); p.card(plan[1]["steps"][1]["title"]); p.ev("document.querySelector('.tour-card .link').click()"); ok(p.wait("location.search===''"), "“Skip for now” too, in the middle of a chapter")

def prints():
    """A fingerprint of every table but those that any visit changes."""
    names = [t for t in re.findall(r"\w+", table("SELECT table_name FROM information_schema.tables WHERE table_schema = DATABASE();")) if t not in ("table_name", "staff_tour", "sessions", "rate_limits", "users", "client_errors")]
    return len(names), table("CHECKSUM TABLE " + ", ".join(names) + ";")
def safe():
    print("\n== nothing of the sample reaches the server ==")
    flag("picture_login", "on"); who = person("safe"); api = Person(who); c = api("POST", "/teacher/classes", {"name": "Real Room", "grade": 2}); T.sql("DELETE FROM audit_log WHERE action = 'x';")
    sql(f"INSERT INTO users (public_id, google_sub, role, role_source, approval, email_domain, display_name, created_at) VALUES ('p50realchild', '{WHO}kid', 'student', 'domain', 'none', 'school.example', 'Zanzibar Q.', UTC_TIMESTAMP());"); Person(WHO + "kid")("POST", "/me/class/join", {"code": c["code"]})
    count, before = prints(); people = table("SELECT COUNT(*) FROM users;")
    with Page(CHROMEBOOK, who) as p:
        p.sees("Take one chapter"); ok("Real Room" not in p.ev("document.documentElement.outerHTML"), "the real class is nowhere in the tour")
        p.ev("location.hash='#/c/sample'"); p.sees("Acorn B."); p.sees("Nothing here is saved")
        p.press("More for Acorn B."); p.press("Change the name"); p.fill("Name other students see", "Alder B."); p.press("Save"); ok(p.sees("Alder B."), "looking around: a name can be changed")
        p.press("More for Birch C."); p.press("Take out of the class"); p.press("Take out"); p.sees("is out of the class"); p.press("More for Comet A."); p.press("Move to another class"); p.press("Move"); p.sees("is now in Second sample class")
        p.press("Add students"); p.wait("document.querySelector('[data-tour=paste-names]')"); p.ev("document.querySelector('[data-tour=paste-names]').focus()"); p.type("Rivera, Maya\nSam Okafor"); p.press("Next"); p.sees("Maya R."); p.press("Add 2 students"); ok(p.sees("2 students are in the class"), "a pasted list"); p.press("Print the cards"); p.press("Show the"); ok(p.sees("SAM-PLE"), "made-up cards"); p.press("Close"); time.sleep(.4)
        p.press("Alder B."); p.sees("Private: close"); p.wait("document.querySelector('.three')"); p.pick("Math question level", "5"); p.press("Math skills and standards"); p.wait("document.querySelector('.skill')"); p.press("Same as the class again"); p.press("Close"); time.sleep(.4)
        p.ev("location.hash='#/c/sample/settings'"); p.sees("Questions in a break"); p.pick("Questions in a break", "3"); p.press("Set all"); ok(p.sees("The game changes for"), "Set all"); p.ev("location.hash='#/c/sample/setup'"); p.sees("Who can join"); p.press("Nobody new"); p.press("New code"); p.press("Make a new code"); p.sees("The class has a new code")
        p.press("Archive this class"); p.press("Archive"); p.sees("Archived classes"); p.press("More for Sample class"); p.press("Delete for good"); p.fill("To be sure", "Sample class"); p.press("Delete for good"); p.sees("was deleted"); p.press("New class"); p.fill("Class name", "Pretend Room"); p.pick("Grade", "4"); p.press("Make the class"); ok(p.sees("Pretend Room is ready"), "a class made, archived and deleted")
        p.ev("import('/teach/js/state.js').then(m=>m.api.archive('%s').catch(e=>e.code))" % c["id"]); said = p.ev("import('/teach/js/state.js').then(m=>m.api.archive('%s').then(()=>'done',e=>e.code))" % c["id"]); ok(said == "not_found", f"the real class by its own id, from inside the tour: {said}")
        calls = p.ev("__calls"); foreign = sorted(set(x for x in calls if x not in ("GET /bootstrap", "GET /me", "GET /me/tour", "PUT /me/tour", "POST /auth/test"))); ok(not foreign and calls, f"the server was asked only about the adult: {sorted(set(calls))} {foreign or ''}")
        p.press("Leave the tour"); ok(p.sees("Real Room"), "one press, and the real classes are back"); html = p.ev("document.documentElement.outerHTML"); ok(not re.search("SAM-PL|Acorn|Alder|Pretend|sample class", html, re.I), "nothing made up is left on the page")
        ok(p.ev("Object.keys(localStorage).length+Object.keys(sessionStorage).length") == 0, "or in the browser")
        got = api("GET", "/teacher/classes"); ok([x["name"] for x in got["classes"]] == ["Real Room"] and got["used"] == 1, "the server counts one class")
        p.open("/teach/?tour=start"); p.sees("Welcome to Snow Day"); p.ev("window.__n=Date.now,Date.now=function(){return __n()+31*60000},1"); ok(p.wait("location.search===''", 25), "after 30 minutes without use the sample goes by itself")
    n, after = prints(); ok(before == after and people == table("SELECT COUNT(*) FROM users;"), f"{n} tables of the database are the same, to the byte")

def seen():
    print("\n== offered once, and remembered with the account ==")
    who = person("seen"); other = person("seen2", "parent", name="Dana P.")
    with Page(who=who, path="/teach/") as p:
        ok(p.sees("New here?"), "the first visit offers the tour"); ok(p.ev("!document.querySelector('dialog[open]')"), "without standing in the way"); p.shot("offer.png"); p.call("POST", "/refresh"); ok(p.sees("New here?"), "no answer yet: it is still there")
        p.press("Show me around"); p.card("Welcome to Snow Day"); plan = p.plan()
        for s in plan[0]["steps"]: p.card(s["title"]); p.go()
        p.card("That is this chapter"); time.sleep(.5); p.press("Stop here"); p.wait("location.search===''"); p.sees("My classes"); time.sleep(.6); ok("New here?" not in p.text(), "afterwards it is not offered again")
        ok(p.ev(f"!!{T.FIND}('Tour')"), "but “Tour” is in the menu")
    with Page(who=who, path="/teach/") as p:
        p.sees("My classes"); time.sleep(.8); ok("New here?" not in p.text(), "a second computer does not offer it"); p.press("Tour"); ok(p.wait("document.querySelectorAll('.tour-num.done').length===1"), "and shows the tick of the first")
        p.press("Go on"); ok(p.card(plan[1]["steps"][0]["title"]), "“Go on” takes the next chapter"); p.press("Skip for now"); p.wait("location.search===''"); p.press("Tour"); p.press("Start again"); ok(p.card("Welcome to Snow Day"), "“Start again” begins at the start"); ok(Person(who)("GET", "/me/tour") == {"offered": True, "done": []}, "with no ticks")
    with Page(who=other, path="/teach/") as p:
        p.sees("New here?"); p.press("Not now"); p.wait("!document.body.innerText.includes('New here?')"); time.sleep(.4); p.call("POST", "/refresh"); p.sees("My classes"); time.sleep(.8); ok("New here?" not in p.text(), "“Not now” is an answer for good"); ok(Person(other)("GET", "/me/tour") == {"offered": True, "done": []}, "kept on the server")
    with Page(PHONE, other, "/teach/") as p:
        p.sees("My classes"); p.press("Your account"); p.press("Tour"); ok(p.sees("Take one chapter"), "on a phone it is in the menu of the account")

def waiting():
    print("\n== an adult who waits for approval ==")
    for role in ("teacher", "parent"):
        who = person("wait-" + role, role, "pending")
        with Page(who=who, path="/teach/") as p:
            p.sees("Try the game"); p.press("Tour"); ok(p.sees("Your account is waiting for approval"), f"{role}: the list opens from the waiting page"); p.press("Start the tour"); plan = p.plan()
            first = plan[0]["steps"][0]; ok(first["on"] == "tour-wait" and p.card(first["title"]), "the first card is about the wait"); ok(not (w := p.ev(f"{SPOT}('tour-wait')")), f"and points at the note {w}"); ok(("teacher code" in first["text"]) == (role == "teacher"), "in the right words"); p.shot(f"waiting-{role}.png")
            p.go(); ok(p.card("Welcome to Snow Day"), "then the tour as for everybody"); p.key("Escape"); p.wait("location.search===''"); ok(p.sees("Try the game"), "leaving it leads back to the waiting page")
            ok(Person(who)("GET", "/teacher/approval")["approval"] == "pending", "and they still wait")

def budget():
    print("\n== what is loaded, and when ==")
    with Page(who="seed-teacher-1", path="/teach/") as p:
        p.sees("Pinecone Room"); time.sleep(.8); p.press("Pinecone Room"); p.sees("Acorn A.")
        got = [u for u in p.ev("performance.getEntriesByType('resource').map(e=>e.name)") if "/teach/tour/" in u]; ok(not got, f"nothing of the tour before it is asked for {got or ''}")
        p.press("Tour"); p.sees("Take one chapter"); got = sorted(u.split("/tour/")[1] for u in p.ev("performance.getEntriesByType('resource').map(e=>e.name)") if "/teach/tour/" in u); ok("engine.js" not in got and "sample-settings.js" not in got, f"the list of chapters brings its words only: {got}")
        size = {f: os.path.getsize(os.path.join(ROOT, "teach/tour", f)) for f in sorted(os.listdir(os.path.join(ROOT, "teach/tour")))}; print(f"      teach/tour: {size}, {sum(size.values()):,} bytes")

PARTS = {"sample": sample, "walk": walk, "keys": keys, "safe": safe, "seen": seen, "waiting": waiting, "budget": budget}
def main():
    want = sys.argv[1:] or list(PARTS)
    flag("accounts_mode", "optional"); clean()
    if want == ["write-sample"]: open(DATA, "w", encoding="utf-8").write(server_list()); clean(); print("written: " + DATA); return
    if any(w not in PARTS for w in want): sys.exit(__doc__)
    os.makedirs(OUT, exist_ok=True); atexit.register(lambda: (clean(), flag("picture_login", "off")))
    for w in want:
        try: PARTS[w]()
        except Exception as e: ok(False, f"{w} stopped: {type(e).__name__}: {e}")
    others = [u for u in T.urls if not u.startswith((SITE + "/", "about:", "data:", "blob:"))]; ok(not others, f"nothing was asked of another host {others or ''}")
    print(f"\n{len(T.bad)} failed" if T.bad else "\nall good"); sys.exit(1 if T.bad else 0)

if __name__ == "__main__": main()
