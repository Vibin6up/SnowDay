#!/usr/bin/env python3
"""The guided tour of the dashboard (teach/tour/), driven in a real browser against the local server.

Usage:  export SNOWDAY_DEV_NAME=p-50
        python3 server/dev.py up && python3 server/dev.py seed
        python3 tools/test_tour.py                 all checks, screenshots in shots/review/P-50-for-owner/
        python3 tools/test_tour.py walk first      only these parts (names sample panels walk keys safe apart first unsaved waiting budget)
        python3 tools/test_tour.py write-sample    take the list of settings and skills of the server into teach/tour/sample-settings.js
        python3 server/dev.py down

"walk" goes through every step for a teacher and a parent, on a Chromebook, on a phone and in small windows, and fails when the control a step points
at is gone, hidden, off the screen, under something else, or under the card. So whoever changes a page of the dashboard keeps the
data-tour="..." names, or changes teach/tour/steps.js with it. "names" checks the same without a browser. It makes its own accounts (seed-p50-...) and removes them. Exit 1
when a check fails."""
import atexit, json, os, re, subprocess, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import test_teach as T
from test_teach import SITE, ROOT, Person, ok, sql
from qa import driver

OUT = T.OUT = os.path.join(ROOT, "shots/review/P-50-for-owner")
DATA = os.path.join(ROOT, "teach/tour/sample-settings.js")
WHO = "seed-p50-"
CHROMEBOOK, PHONE = (1366, 768), (390, 844)
SMALL = [(1366, 600), (683, 384), (320, 640)]        # a low window, the Chromebook at 200%, a narrow phone

def clean():
    mine = f"(SELECT id FROM users WHERE google_sub LIKE '{WHO}%')"
    sql(f"DELETE FROM classes WHERE owner_user_id IN {mine}; DELETE FROM users WHERE google_sub LIKE '{WHO}%'; DELETE FROM rate_limits;")
def person(who, role="teacher", approval="approved", name="Robin T.", home=True):
    sql(f"""INSERT INTO users (public_id, google_sub, role, role_source, approval, email, email_domain, display_name, created_at) VALUES
        (LEFT(MD5('{WHO}{who}'), 12), '{WHO}{who}', '{role}', 'question', '{approval}', '{who}@school.example', 'school.example', '{name}', UTC_TIMESTAMP());""")
    if role == "parent" and home: sql(f"INSERT INTO home_openings (user_id, opened_at) SELECT id, UTC_TIMESTAMP() FROM users WHERE google_sub = '{WHO}{who}';")      # the owner opened classes at home for this one (D108)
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
SPOT = """(function(name,part){var d=[].slice.call(document.querySelectorAll('dialog[open]')).pop(),all=[].slice.call(document.querySelectorAll('[data-tour="'+name+'"]'));
 if(!all.length)return 'is gone';var e=all.find(function(x){return x.getClientRects().length&&getComputedStyle(x).visibility!=='hidden'&&(!d||d.contains(x))});if(!e)return 'is hidden';
 var f=e.getBoundingClientRect(),r={left:f.left,top:f.top,right:f.right,bottom:f.bottom,width:f.width,height:f.height},c=document.querySelector('.tour-card').getBoundingClientRect(),g=document.querySelector('.tour-ring').getBoundingClientRect();
 if(part&&g.bottom<r.bottom){if(g.bottom-r.top<Math.min(110,r.height/2))return 'is lit too little to read: '+Math.round(g.bottom-r.top)+' px';r.bottom=g.bottom;r.height=r.bottom-r.top}
 if(r.width<8||r.height<8)return 'is too small to see';
 if(r.left<-1||r.top<-1||r.right>innerWidth+1||r.bottom>innerHeight+1)return 'is off the screen '+[r.left,r.top,r.right,r.bottom].map(Math.round);
 if(Math.min(r.right,c.right)-Math.max(r.left,c.left)>1&&Math.min(r.bottom,c.bottom)-Math.max(r.top,c.top)>1)return 'is under the card';
 if(Math.abs(g.left+g.width/2-r.left-r.width/2)>8||Math.abs(g.top+g.height/2-r.top-r.height/2)>8)return 'is not where the light is';
 var root=document.getElementById('tour');root.style.visibility='hidden';var t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);root.style.visibility='';
 if(!t||!(e.contains(t)||t.contains(e)&&!t.matches('header,.strip,.toast')))return 'is covered by '+(t&&(t.className||t.localName));return ''})"""

class Page(T.Page):
    def __init__(self, size=CHROMEBOOK, who=None, path="/teach/?tour=1#/tour", first_visit=False):
        self.first_visit = first_visit
        super().__init__(*size, "/teach/?blank")
        self.cdp("Page.addScriptToEvaluateOnNewDocument", {"source": EARS}); self.open(path)
        if who: self.sign_in(who)
    def open(self, path): self.call("POST", "/url", {"url": "about:blank"}); self.call("POST", "/url", {"url": SITE + path})
    def kept(self): return self.ev("JSON.stringify([Object.entries(localStorage).sort(),Object.entries(sessionStorage).sort()])")
    def plan(self): return self.ev("Promise.all([import('/teach/tour/steps.js'),import('/teach/tour/backend.js')]).then(([s,b])=>s.chaptersFor(b.who))")
    def card(self, title, what="", secs=20):
        good = self.wait("(function(){var c=document.querySelector('.tour-card h2');return c&&c.textContent===%s&&document.querySelector('.tour-card').contains(document.activeElement)})()" % json.dumps(title), secs, f"the card “{title}” {what}")
        return good and self.ev(LOOK)
    def spot(self, s): return self.ev(f"{SPOT}({json.dumps(s['on'])},{json.dumps(bool(s.get('part')))})")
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
    # The ten of level K (0) are not in the catalogue: the server adds them, always with their code.
    skills = [{"id": k["id"], "subject": k["subject"], "name": k["name"], "strand": k["strand"], "codes": codes.get(k["id"]) or {"0": k["standard_code"]}} for k in got["skills"]]
    return ("/* Made by  python3 tools/test_tour.py write-sample : the settings and skills of the server, for the made-up classes of the tour. */\n"
            "export const LIST = [\n" + ",\n".join(map(line, items)) + "\n];\nexport const SKILLS = [\n" + ",\n".join(map(line, skills)) + "\n];\n")

def differs(new):
    """What is not the same in the sample and on the server, one line each."""
    rows = lambda text: {(m[1]): line for line in text.splitlines() if (m := re.match(r'  \{"(?:key|id)":"(\w+)"', line))}
    old = rows(open(DATA, encoding="utf-8").read()) if os.path.exists(DATA) else {}; now = rows(new)
    return [f"{'new' if k not in old else 'gone' if k not in now else 'changed'} on the server: {k}" for k in sorted(old.keys() | now.keys()) if old.get(k, "").rstrip(",") != now.get(k, "").rstrip(",")]

def names():
    """Without a browser: does any page still have the control a step names?"""
    print("\n== the names the steps point at ==")
    code = "import('./teach/tour/steps.js').then(m=>console.log(JSON.stringify(m.CHAPTERS)))"
    chapters = json.loads(subprocess.run(["node", "--no-warnings", "--input-type=module", "-e", code], cwd=ROOT, capture_output=True, text=True, check=True).stdout)
    pages = "".join(open(os.path.join(d, f), encoding="utf-8").read() for d in (os.path.join(ROOT, "teach/js"), os.path.join(ROOT, "teach/tour")) for f in sorted(os.listdir(d)) if f.endswith(".js") and f != "steps.js")
    there = set(re.findall(r'data-tour="([\w-]+)"', pages)) | {"skills-math", "skills-ela"} | {"set-" + k for k in re.findall(r'"key":"(\w+)"', open(DATA, encoding="utf-8").read())}
    lost = [f"chapter {c['id']}, step {i + 1} “{s['title'] if isinstance(s['title'], str) else s['title'][0]}” points at data-tour=\"{s[what]}\"" for c in chapters for i, s in enumerate(c["steps"]) for what in ("on", "first") if s.get(what) and s[what] not in there]
    ok(not lost, f"every step names a control that some page has" if not lost else "no page has this control any more. Put the name back on it, or change teach/tour/steps.js:\n      " + "\n      ".join(lost))

def sample():
    print("\n== the made-up classes know what the server knows ==")
    ok(not (d := differs(server_list())), "settings and skills are those of the server" + ("" if not d else ". Run: python3 tools/test_tour.py write-sample\n      " + "\n      ".join(d)))
    php = open(os.path.join(ROOT, "server/src/Tour/TourCalls.php"), encoding="utf-8").read(); want = re.findall(r"'(\w+)'", re.search(r"CHAPTERS = \[(.*?)\]", php)[1])
    got = re.findall(r'\{ id: "(\w+)"', open(os.path.join(ROOT, "teach/tour/steps.js"), encoding="utf-8").read()); ok(got == want, f"the chapters of the page are those of the server: {got}")
    letters = re.search(r"'([A-Z0-9]{15,})'", open(os.path.join(ROOT, "server/src/Classes/Codes.php"), encoding="utf-8").read())
    made = set(re.findall(r'"(SAM-\w+)"', open(os.path.join(ROOT, "teach/tour/backend.js"), encoding="utf-8").read()))
    ok(letters and made and all(set(c[:3]) - set(letters[1]) for c in made), f"no made-up class code can be a real one: {sorted(made)}")

def panels():
    print("\n== what a class page asks for is answered in the tour ==")
    who = person("panels"); flag("picture_login", "on")
    try:
        with Page(who=who) as p:
            p.sees("Sample class"); p.ev("location.hash='#/c/sample',1"); p.sees("Birch C.", 20)
            p.ev("(function(){var t=document.getElementById('tour');if(t)t.style.display='none';[].find.call(document.querySelectorAll('.roster .who'),e=>e.textContent.includes('Birch C.')).click()})(),1"); ok(p.sees("Birch C. joined with Google and signs in with it, or with pictures"), "the private panel ends with a true line about Google"); ok("did not load" not in p.ev("document.body.innerText"), "and nothing is missing")
            asked = p.ev("""Promise.all([import('/teach/js/state.js')]).then(([s])=>s.api.more(c=>Promise.all([c('POST','/teacher/classes/sample/roster/reset-all',{}),c('POST','/teacher/classes/sample/students/sample-1/roster/reset',{}),c('POST','/teacher/classes/sample/roster/give-all',{})])).then(a=>[a[0].linked,a[1].linked,a[2].made]))"""); ok(asked == [[], None, []], f"new pictures and first cards answer as the server does: {asked}")
    finally: flag("picture_login", "off")

SHOTS = {"teacher": {"class-card", "big-code", "add-students", "set-q_grade_math", "set-all", "hide-names"}, "parent": {"class-card", "class-code", "set-appearance_grade"}}
def step(c, i): return f"chapter {c['id']}, step {i + 1} “{c['steps'][i]['title']}”"
def walk_all(p, role, size, press):
    """Every step of every chapter. press: use the real control where a step asks for it."""
    plan, where = p.plan(), f"{role} {size[0]}x{size[1]}"; shots = 0
    for n, c in enumerate(plan):
        faults = []
        for i, s in enumerate(c["steps"]):
            look = p.card(s["title"], f"({where}, {c['id']} {i + 1})")
            if not look: faults.append(f"{step(c, i)}: its card did not come (it points at data-tour=\"{s['on']}\")"); break
            wrong = p.spot(s)
            if wrong: faults.append(f"{step(c, i)}: the control data-tour=\"{s['on']}\" {wrong}"); p.shot(f"trouble-{role}-{size[0]}-{s['on']}.png")
            b = look["card"]
            if b[0] < 0 or b[1] < 0 or b[2] > look["W"] + 1 or b[3] > look["H"] + 1 or look["cut"]: faults.append(f"“{s['title']}”: the card does not fit")
            if s["on"] == "undo" and p.ev("document.querySelector('[data-tour=undo]').disabled"): faults.append("“Undo” is grey")
            if look["wide"] and size not in SMALL: faults.append(f"“{s['title']}”: the page is too wide")
            if s["text"] not in look["text"] or f"{i + 1} of {len(c['steps'])}" not in look["at"]: faults.append(f"“{s['title']}”: other words or number")
            if size == CHROMEBOOK and s["on"] in SHOTS[role] and s["on"] not in p.taken: p.taken.add(s["on"]); shots += 1; time.sleep(.3); p.shot(f"{role}-{len(p.taken)}-{s['on']}.png")
            if size == SMALL[1]: p.shot(f"../P-50-zoom/{role}-{c['id']}-{i + 1}.png")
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
        for size, press in ((CHROMEBOOK, True), (PHONE, False), *((x, False) for x in SMALL)):
            with Page(size, who) as p:
                p.taken = set(); p.press("Start the tour" if size == CHROMEBOOK else "Start again"); walk_all(p, role, size, press)
                if size == CHROMEBOOK:
                    plan = p.plan(); total = sum(c["seconds"] for c in plan); ok(150 < total < 660, f"{role}: {len(plan)} chapters, {sum(len(c['steps']) for c in plan)} steps, about {total / 60:.1f} minutes for a calm reader")
                    words = " ".join(f"{s['title']} {s['text']} {s.get('act') or ''}" for c in plan for s in c["steps"]); ok(role == "teacher" or not re.search(r"(?i)\bstudents\b(?! is)|classmate|on the board", words), "a parent reads about children, not about students")
                    ok(len(p.taken) == len(SHOTS[role]), f"screenshots of {len(p.taken)} steps")
                    p.go(); ok(p.wait("location.search===''&&!document.getElementById('tour')"), "“Go to my classes” leaves the tour"); ok(p.sees("Have a look around" if role == "parent" else "Let's set up your first class") and "sample class" not in p.text().lower(), "and the sample is gone")
                    p.ev("location.hash='#/tour'"); p.sees("Take one chapter"); ok(p.wait(f"document.querySelectorAll('.tour-num.done').length==={len(plan)}"), "every chapter has its tick"); p.shot(f"{role}-list.png")
                ok(not (e := p.sick()), f"{role} {size[0]}: no console errors {e or ''}")
    flag("picture_login", "off")
    with Page(CHROMEBOOK, person("nocards")) as p:
        p.sees("Take one chapter"); c = next(c for c in p.plan() if c["id"] == "students"); ok("add-students" not in [s["on"] for s in c["steps"]], "picture cards switched off for the site: no steps about them")
        p.press("Start: Students, picture"); p.taken = set()
        for s in c["steps"]: p.card(s["title"]); w = p.spot(s); ok(not w, f"   without cards: “{s['title']}” {w}"); p.go()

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
        said = [n for n in p.cdp("Accessibility.getFullAXTree")["nodes"] if n.get("role", {}).get("value") == "dialog"]; ok(said and said[0]["name"]["value"] == first[0]["title"] and "The light is on: Grade 3 · Room 12 Sample class 8 students" in said[0].get("description", {}).get("value", ""), "a screen reader hears the title, the words and what is lit")
        names = set()
        for _ in range(8): p.key("Tab"); names.add(p.ev(at))
        ok(names == {"Leave the tour", "Skip chapter", "Next"}, f"Tab stays in the card: {sorted(names)}")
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
        p.open("/teach/?tour=class"); p.card(plan[1]["steps"][0]["title"]); p.key("ArrowRight"); p.card(plan[1]["steps"][1]["title"]); p.press("Skip chapter"); ok(p.card(plan[2]["steps"][0]["title"]), "“Skip chapter” goes to the next one"); p.key("ArrowRight"); p.card(plan[2]["steps"][1]["title"]); p.call("POST", "/refresh"); ok(p.card(plan[2]["steps"][1]["title"]), "a reload opens the same card again")
        ok(plan[1]["id"] in Person(WHO + "keys")("GET", "/me/tour")["done"], "earlier ticks stay"); p.press("Leave the tour"); ok(p.wait("location.search===''"), "“Leave the tour” leaves at once"); p.ev("history.back()"); ok(p.card(plan[2]["steps"][1]["title"]), "the browser's Back finds that card again")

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
        p.press("Alder B."); p.sees("Private: close"); p.wait("document.querySelector('.three')"); p.pick("Math question level", "K"); p.press("Math skills and standards"); p.wait("document.querySelector('.skill')"); ok(p.sees("Level K: every question is spoken") and "Adding within 5" in p.text(), "level K brings its own skills"); p.press("Same as the class again"); p.press("Close"); time.sleep(.4)
        p.ev("location.hash='#/c/sample/settings'"); p.sees("Questions in a break"); p.pick("Questions in a break", "3"); p.press("Set all"); ok(p.sees("The game changes for"), "Set all"); p.ev("location.hash='#/c/sample/setup'"); p.sees("Who can join"); p.press("Nobody new"); p.press("New code"); p.press("Make a new code"); p.sees("The class has a new code")
        p.press("Archive this class"); p.press("Archive"); p.sees("Archived classes"); p.press("More for Sample class"); p.press("Delete for good"); p.fill("To be sure", "Sample class"); p.press("Delete for good"); p.sees("was deleted"); p.press("New class"); p.fill("Class name", "Pretend Room"); p.pick("Grade", "4"); p.press("Make the class"); ok(p.sees("Pretend Room is ready"), "a class made, archived and deleted")
        p.ev("import('/teach/js/state.js').then(m=>m.api.archive('%s').catch(e=>e.code))" % c["id"]); said = p.ev("import('/teach/js/state.js').then(m=>m.api.archive('%s').then(()=>'done',e=>e.code))" % c["id"]); ok(said == "not_found", f"the real class by its own id, from inside the tour: {said}")
        calls = p.ev("__calls"); foreign = sorted(set(x for x in calls if x not in ("GET /bootstrap", "GET /me", "GET /me/tour", "PUT /me/tour", "POST /auth/test"))); ok(not foreign and calls, f"the server was asked only about the adult: {sorted(set(calls))} {foreign or ''}")
        p.press("Leave the tour"); ok(p.sees("Real Room"), "one press, and the real classes are back"); html = p.ev("document.documentElement.outerHTML"); ok(not re.search("SAM-PL|Acorn|Alder|Pretend|sample class", html, re.I), "nothing made up is left on the page")
        ok(p.ev("Object.keys(localStorage).length+Object.keys(sessionStorage).length") == 0, "or in the browser")
        got = api("GET", "/teacher/classes"); ok([x["name"] for x in got["classes"]] == ["Real Room"] and got["used"] == 1, "the server counts one class")
        p.open("/teach/?tour=start"); p.sees("Welcome to Snow Day"); p.ev("window.__n=Date.now,Date.now=function(){return __n()+31*60000},1"); ok(p.wait("location.search===''", 25), "after 30 minutes without use the sample goes by itself")
    n, after = prints(); ok(before == after and people == table("SELECT COUNT(*) FROM users;"), f"{n} tables of the database are the same, to the byte")

def apart():
    print("\n== the tour and the real page keep out of each other's way ==")
    who = person("apart"); Person(who)("POST", "/teacher/classes", {"name": "Real Room", "grade": 2}); T.no_tour()
    with Page(who=who, path="/teach/") as p:
        p.sees("Real Room"); p.press("Hide names"); p.sees("Show names"); before = p.kept(); ok("true" in before, f"names are hidden on the real page: {before}")
        real = lambda: json.dumps([Person(who)("GET", "/teacher/classes"), table(f"SELECT COUNT(*) FROM audit_log a JOIN users u ON u.id = a.actor_id WHERE u.google_sub = '{who}' AND a.action NOT LIKE '%sign%';")]); had = real()
        p.press("Tour"); p.press("Start the tour"); p.taken = set(SHOTS["teacher"]); walk_all(p, "teacher", CHROMEBOOK, True)
        ok(p.kept() == before, "after the whole tour nothing the browser keeps is different"); p.press("Chapters"); p.sees("Take one chapter"); p.ev("location.hash='#/c/sample'"); ok(p.sees("Acorn B."), "the made-up names are shown, whatever the real page hides")
        p.press("Hide names"); p.sees("Student 1"); p.press("Show names"); p.sees("Acorn B."); ok(p.kept() == before, "hiding and showing them in the tour is not kept")
        p.press("Leave the tour"); p.sees("Real Room"); ok(p.sees("Show names") and p.kept() == before, "the real page still hides its names"); ok(real() == had, "and the real classes and their log are the same")

def first():
    print("\n== it opens by itself once, and is remembered with the account ==")
    who = person("first"); other = person("first2", "parent", name="Dana P.")
    with Page(who=who, path="/teach/", first_visit=True) as p:
        ok(p.card("Welcome to Snow Day"), "a teacher's first visit: the tour opens by itself"); p.shot("first-visit.png"); plan = p.plan()
        for s in plan[0]["steps"]: p.card(s["title"]); p.go()
        p.card("That is this chapter"); p.press("Stop here"); p.wait("location.search===''"); p.sees("My classes"); time.sleep(1); p.call("POST", "/refresh"); p.sees("My classes"); time.sleep(1.5); ok(p.ev("location.search===''&&!document.querySelector('.tour-card')"), "left once, it does not come back by itself")
        ok(p.ev(f"!!{T.FIND}('Tour')"), "“Tour” is in the menu")
    with Page(who=who, path="/teach/", first_visit=True) as p:
        p.sees("My classes"); time.sleep(1.5); ok(p.ev("location.search===''"), "nor on a second computer"); p.press("Tour"); ok(p.wait("document.querySelectorAll('.tour-num.done').length===1"), "which shows the tick of the first")
        p.press("Go on"); ok(p.card(plan[1]["steps"][0]["title"]), "“Go on” takes the next chapter"); p.press("Leave the tour"); p.wait("location.search===''"); p.press("Tour"); p.press("Start again"); ok(p.card("Welcome to Snow Day"), "“Start again” begins at the start"); ok(Person(who)("GET", "/me/tour") == {"offered": True, "done": []}, "with no ticks")
    with Page(PHONE, other, "/teach/", first_visit=True) as p:
        ok(p.card("Welcome to Snow Day"), "a parent's first visit, on a phone"); p.key("Escape"); p.wait("location.search===''"); p.sees("Have a look around"); time.sleep(1.5); ok(p.ev("location.search===''"), "Escape is an answer for good"); p.press("Your account"); p.press("Tour"); ok(p.sees("Take one chapter"), "and the way back is in the menu of the account")
    # The mark cannot be kept: rather no tour today than one that comes back for ever.
    bad = person("first3")
    with Page(path="/teach/?blank", first_visit=True) as p:
        p.cdp("Page.addScriptToEvaluateOnNewDocument", {"source": "(function(){var f=window.fetch;window.__put=0;window.fetch=function(u,o){if(/me\\/tour$/.test(u)&&o&&o.method==='PUT'){__put++;return Promise.resolve(new Response('{\"error\":{\"code\":\"server_error\",\"message\":\"x\"}}',{status:500}))}return f(u,o)}})()"})
        p.open("/teach/"); p.sign_in(bad); p.sees("My classes"); time.sleep(2); ok(p.ev("location.search===''&&__put===1"), "the server cannot keep the mark: one try, and the page stays"); ok("Something went wrong" not in p.text(), "without a word about it")

def unsaved():
    print("\n== changes that are not saved yet ==")
    who = person("unsaved"); c = Person(who)("POST", "/teacher/classes", {"name": "Draft Room", "grade": 2})
    with Page(who=who, path=f"/teach/#/c/{c['id']}/settings") as p:
        p.sees("Questions in a break"); p.pick("Questions in a break", "3"); p.sees("Not saved"); p.press("Tour"); p.press("Start the tour"); ok(p.sees("Leave your changes?"), "the tour asks before it drops them"); p.shot("unsaved.png"); p.press("Cancel"); time.sleep(.3)
        p.ev(f"location.hash='#/c/{c['id']}/settings'"); p.sees("Questions in a break"); ok(p.chosen("Questions in a break") == "3" and "Not saved" in p.text(), "“Cancel” keeps them"); p.press("Tour"); p.press("Start the tour"); p.press("Start the tour"); ok(p.card("Welcome to Snow Day"), "and a yes starts the tour")

CLOSED = "location.search===''&&!document.querySelector('.tour-card')"
def approve(who): sql(f"UPDATE users SET approval = 'approved', approved_via = 'owner', approved_at = UTC_TIMESTAMP(), class_limit = 10 WHERE google_sub = '{who}';")
def waiting():
    print("\n== an adult who waits for approval ==")
    def stays(p, what): p.sees(words); time.sleep(1.5); ok(words in p.text() and p.ev(CLOSED), what)
    for role in ("parent", "teacher"):                   # the adults after these two are teachers
        # A parent has no box for a code while parents are switched off, so the page does not ask for one.
        words = "Enter teacher code or await approval to unlock class code generation." if role == "teacher" else "Parent accounts are not open yet."
        who = person("wait-" + role, role, "pending")
        with Page(who=who, path="/teach/", first_visit=True) as p:
            stays(p, f"{role}: the waiting page comes first, not the tour"); ok(role == "parent" or p.ev("!!document.querySelector('.code-box input')"), "with the box for the code"); ok(p.ev(f"!!{T.FIND}('Take the tour')") == (role == "teacher") and p.ev(f"!!{T.FIND}('See what your child does')") == (role == "parent"), "and offers the tour; to a parent, what their child does (D115)"); p.shot(f"waiting-page-{role}.png")
            ok(Person(who)("GET", "/me/tour")["offered"] is False, "looking at it counts for nothing yet")
        if role == "parent": continue
        with Page(who=who, path="/teach/", first_visit=True) as p:
            stays(p, "coming back the next day: the same page"); p.press("Take the tour"); ok(p.card("While you wait for a yes"), "one press opens the tour, with a card about the wait"); plan = p.plan(); first = plan[0]["steps"][0]; ok(not (w := p.spot(first)), f"which points at the note {w}"); ok(("teacher code" in first["text"]) == (role == "teacher"), "in the right words"); p.shot(f"waiting-{role}.png")
            p.go(); ok(p.card("Welcome to Snow Day"), "then the tour as for everybody"); p.key("Escape"); p.wait("location.search===''"); stays(p, "leaving it leads back to the waiting page"); ok(Person(who)("GET", "/teacher/approval")["approval"] == "pending", "and they still wait")
            approve(who); p.call("POST", "/refresh"); p.sees("My classes"); time.sleep(1.5); ok(p.ev(CLOSED), "approved later: closed while waiting, so it does not open by itself")
    who = person("wait-yes", "teacher", "pending")
    with Page(who=who, path="/teach/", first_visit=True) as p:
        stays(p, "another one, who does not take the tour"); approve(who); p.call("POST", "/refresh"); ok(p.card("Welcome to Snow Day"), "approved: the first visit after that opens it"); p.key("Escape"); p.wait("location.search===''"); p.sees("My classes"); p.call("POST", "/refresh"); p.sees("My classes"); time.sleep(1.5); ok(p.ev(CLOSED), "once")
    who = person("wait-code", "teacher", "pending"); code = Person("seed-owner")("POST", "/owner/teacher-codes", {"label": "p-50 test", "max_uses": 1})["code"]
    with Page(path="/", first_visit=True) as p:
        # From the game's title: signed in there, then sent to the teacher page.
        ok(p.ev("fetch('/api/v1/auth/test',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({google_id:%s})}).then(r=>r.status)" % json.dumps(who)) == 200, "signed in on the game's page"); p.ev("location.assign('/teach/'),1"); stays(p, "sent on from there: the waiting page")
        p.fill("Teacher code", code); p.press("Unlock"); ok(p.card("Welcome to Snow Day"), "a good code: now the tour opens by itself"); p.press("Leave the tour"); ok(p.sees("Your class is three steps away"), "and behind it are the classes")
    known = Person("seed-teacher-1")("GET", "/me/tour"); ok(known["offered"], "the teachers of the fake school are not new: no tour by itself")
    sql("DELETE FROM teacher_codes WHERE label = 'p-50 test'; DELETE FROM staff_tour WHERE user_id = (SELECT id FROM users WHERE google_sub = 'seed-owner');")
    with Page(who="seed-owner", path="/teach/", first_visit=True) as p:
        p.sees("My classes"); time.sleep(1.5); ok(p.ev(CLOSED), "the owner: never by itself"); ok(p.ev(f"!!{T.FIND}('Tour')"), "but it is in the menu")
    who, boss = person("look-only"), person("boss"); c = Person(boss)("POST", "/teacher/classes", {"name": "Shared Room", "grade": 2})
    sql(f"INSERT INTO class_staff (class_id, user_id, staff_role, added_by, added_at) SELECT c.id, u.id, 'viewer', c.owner_user_id, UTC_TIMESTAMP() FROM classes c JOIN users u ON u.google_sub = '{who}' WHERE c.public_id = '{c['id']}';")
    with Page(who=who, path="/teach/", first_visit=True) as p:
        ok(p.card("Welcome to Snow Day"), "a colleague who may only look: once, like every approved teacher"); p.key("Escape"); p.wait("location.search===''"); p.press("Shared Room"); ok(p.sees("You can look, not change"), "then the shared class"); p.call("POST", "/refresh"); p.sees("You can look, not change"); time.sleep(1.5); ok(p.ev(CLOSED), "and not again")

def budget():
    print("\n== what is loaded, and when ==")
    with Page(who="seed-teacher-1", path="/teach/") as p:
        p.sees("Pinecone Room"); time.sleep(.8); p.press("Pinecone Room"); p.sees("Acorn A.")
        got = [u for u in p.ev("performance.getEntriesByType('resource').map(e=>e.name)") if "/teach/tour/" in u]; ok(not got, f"nothing of the tour before it is asked for {got or ''}")
        p.press("Tour"); p.sees("Take one chapter"); got = sorted(u.split("/tour/")[1] for u in p.ev("performance.getEntriesByType('resource').map(e=>e.name)") if "/teach/tour/" in u); ok("engine.js" not in got and "sample-settings.js" not in got, f"the list of chapters brings its words only: {got}")
        size = {f: os.path.getsize(os.path.join(ROOT, "teach/tour", f)) for f in sorted(os.listdir(os.path.join(ROOT, "teach/tour")))}; print(f"      teach/tour: {size}, {sum(size.values()):,} bytes")

PARTS = {"names": names, "sample": sample, "panels": panels, "walk": walk, "keys": keys, "safe": safe, "apart": apart, "first": first, "unsaved": unsaved, "waiting": waiting, "budget": budget}
def main():
    want = sys.argv[1:] or list(PARTS)
    flag("accounts_mode", "optional"); clean()
    if want == ["write-sample"]:
        new = server_list(); print(*differs(new), sep="\n"); open(DATA, "w", encoding="utf-8").write(new); clean(); print("written: " + DATA); names(); sys.exit(1 if T.bad else 0)
    if any(w not in PARTS for w in want): sys.exit(__doc__)
    os.makedirs(OUT, exist_ok=True); os.makedirs(os.path.join(ROOT, "shots/review/P-50-zoom"), exist_ok=True); atexit.register(lambda: (clean(), flag("picture_login", "off")))
    for w in want:
        try: PARTS[w]()
        except Exception as e: ok(False, f"{w} stopped: {type(e).__name__}: {e}")
    others = [u for u in T.urls if not u.startswith((SITE + "/", "about:", "data:", "blob:"))]; ok(not others, f"nothing was asked of another host {others or ''}")
    print(f"\n{len(T.bad)} failed" if T.bad else "\nall good"); sys.exit(1 if T.bad else 0)

if __name__ == "__main__": driver.main(main)
