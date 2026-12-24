#!/usr/bin/env python3
"""The teacher app (/teach/), driven in a real browser against the local server.

Usage:  export SNOWDAY_DEV_NAME=p-12
        python3 server/dev.py up && python3 server/dev.py seed
        python3 tools/test_teach.py            all checks, screenshots in shots/review/P-12/
        python3 tools/test_teach.py flow keys  only these parts (role private empty flow klevel keys errors storage budget looks)
        python3 server/dev.py down

It makes its own accounts (seed-p12-...), and removes them at the end. It stops and starts the WEB server of this
SNOWDAY_DEV_NAME (never the database) to see what the page does without a connection. Exit 1 when a check fails."""
import atexit, gzip, json, os, re, subprocess, sys, time
import requests
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import shot
from qa import driver

ROOT = shot.ROOT
NAME = os.environ.get("SNOWDAY_DEV_NAME") or sys.exit("Set SNOWDAY_DEV_NAME first, so that this never touches another copy.")
HOME = os.path.join(os.path.expanduser("~/.local/share/snowday-dev"), NAME)
OUT = os.path.join(ROOT, "shots/review/P-12")
SIZES = [(1366, 768), (1024, 600), (390, 844)]
state = lambda: json.load(open(os.path.join(HOME, "state.json"), encoding="utf-8"))
SITE = f"http://localhost:{state()['web_port']}"
bad, urls = [], set()

def ok(yes, what):
    print(("ok    " if yes else "FAIL  ") + what, flush=True)
    if not driver.check(yes, what): bad.append(what)
    return yes

# ---------- the server side of the test ----------
def dev(*args, **kw):
    return subprocess.run([sys.executable, os.path.join(ROOT, "server/dev.py"), *args], capture_output=True, text=True, check=True, **kw).stdout
sql = lambda text: dev("sql", input=text)

class Person:
    """Somebody signed in through the API."""
    def __init__(self, who):
        self.s, self.csrf = requests.Session(), ""
        self.csrf = self("POST", "/auth/test", {"google_id": who})["me"]["csrf"]
    def __call__(self, method, path, body=None):
        r = self.s.request(method, SITE + "/api/v1" + path, json=None if method == "GET" else body or {}, headers={"Origin": SITE, "X-SD-CSRF": self.csrf}, timeout=30)
        data = r.json() if r.text else None
        if r.status_code >= 400: raise RuntimeError(f"{method} {path}: {r.status_code} {data}")
        return data

def clean():
    mine = "(SELECT id FROM users WHERE google_sub LIKE 'seed-p12-%')"
    sql(f"""DELETE FROM classes WHERE owner_user_id IN {mine};
        DELETE FROM users WHERE google_sub LIKE 'seed-p12-%';
        DELETE FROM teacher_codes WHERE label = 'p-12 test'; DELETE FROM rate_limits;""")

def person(who, name, role="student", approval=None, home=True):
    adult = role != "student"
    sql(f"""INSERT INTO users (public_id, google_sub, role, role_source, approval, email, email_domain, display_name, created_at) VALUES
        (LEFT(MD5('{who}'), 12), 'seed-p12-{who}', '{role}', '{'question' if adult else 'domain'}', '{approval or ('pending' if adult else 'none')}',
         {f"'{who}@school.example'" if adult else 'NULL'}, 'school.example', '{name}', UTC_TIMESTAMP());""")
    if role == "parent" and home: sql(f"INSERT INTO home_openings (user_id, opened_at) SELECT id, UTC_TIMESTAMP() FROM users WHERE google_sub = 'seed-p12-{who}';")      # the owner opened classes at home for this one (D108)
    if adult: no_tour()

def no_tour():
    """The guided tour opens by itself on an adult's first visit (tools/test_tour.py). Here everybody has seen it."""
    sql("INSERT IGNORE INTO staff_tour (user_id, chapter, seen_at) SELECT id, 'offered', UTC_TIMESTAMP() FROM users WHERE role <> 'student';")

def web_stop():
    driver.stop_dev_web(HOME)
def web_start(): dev("up")

# ---------- the browser ----------
FIND = """(function(t,n){var d=[].slice.call(document.querySelectorAll('dialog[open]')).pop()||document,
 q='button,a,summary,label,input,select,[role=menuitem]',v=function(e){var r=e.getBoundingClientRect();return r.width>1&&r.height>1&&getComputedStyle(e).visibility!=='hidden'};
 var all=[].slice.call(d.querySelectorAll(q)).filter(v),x=function(e){return (e.getAttribute('aria-label')||e.textContent||'').replace(/\\s+/g,' ').trim()};
 var h=all.filter(function(e){return x(e)===t});if(!h.length)h=all.filter(function(e){return x(e).indexOf(t)===0});if(!h.length)h=all.filter(function(e){return x(e).indexOf(t)>=0});return h[n||0]||null})"""

class Page(driver.Browser):
    clicks, first_visit = 0, False
    def __init__(self, w=1366, h=768, path="/teach/", **more):
        super().__init__({"w": w, "h": h, "url": SITE + path, "outDir": OUT, "args": ["--lang=en-US"], **more})
        self.refused("401", "me", "the page asks who is signed in, and nobody is yet")
    def refused(self, codes, path, why):
        """The server's answers that this part of the test asks for: only these codes, only on this path below /api/v1/."""
        self.expect(rf"\[request\] ({codes}) {re.escape(SITE)}/api/v1/{path}(\?|$)", why)
    def note_urls(self):
        if "/teach/" not in self.ev("location.pathname"): return        # the game itself is not this test's business
        for u in self.ev("performance.getEntriesByType('resource').map(e=>e.name).concat(location.href)"): urls.add(u.split("#")[0])
    def close(self):
        try:
            if self.sid: self.note_urls()
        except Exception: pass
        super().close()
    def wait(self, js, secs=12, what=None):
        good = self.maybe(js, secs)
        if not good: ok(False, "waited in vain for " + (what or js)); self.shot(f"trouble-{len(bad)}.png"); print("      on screen: " + self.text()[-300:].replace("\n", " / "), self.errors())
        return good
    def text(self): return self.ev("(function(){var d=[].slice.call(document.querySelectorAll('dialog[open]')).pop();return (d||document.body).innerText})()")
    def sees(self, t, secs=12): return self.wait("document.body.innerText.toLowerCase().includes(%s)" % json.dumps(t.lower()), secs, f"“{t}”")
    def still(self, js):
        """Until this control stands still: a panel slides in, and on a busy computer that takes a while."""
        where, was = f"(function(){{var e={js};if(!e)return 0;var r=e.getBoundingClientRect();return [r.left,r.top,document.getAnimations().filter(a=>a.playState==='running'&&a.effect.getComputedTiming().iterations===1).length]}})()", None
        for _ in range(60):
            now = self.ev(where)
            if now and now == was and not now[2]: break
            was = now; time.sleep(.05)
    def press(self, t, n=0):
        """A real mouse click on the control with these words."""
        js = f"{FIND}({json.dumps(t)},{n})"
        if not self.wait(js, 12, f"a control “{t}”"): raise RuntimeError(f"no control “{t}”")
        self.still(js)
        self.ev(f"(function(){{var e={js};var r=e.getBoundingClientRect();if(r.top<70||r.bottom>innerHeight-10)e.scrollIntoView({{block:'center'}})}})()")
        x, y = self.ev(f"(function(){{var r={js}.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]}})()")
        self.click(x, y); self.clicks += 1; time.sleep(.12)
    def fill(self, label, text):
        """Click into the box with this label and type."""
        js = f"[].slice.call(document.querySelectorAll('input,select')).filter(function(e){{var l=e.labels&&e.labels[0];return ((l&&l.textContent)||e.getAttribute('aria-label')||'').indexOf({json.dumps(label)})===0}}).pop()"
        self.wait(js, 12, f"a box “{label}”")
        self.ev(f"(function(){{var e={js};e.focus();e.select()}})()"); self.clicks += 1
        self.key("Backspace"); self.type(text)
    def type(self, text): self.cdp("Input.insertText", {"text": text})
    def pick(self, group, word):
        """One of a row of choices."""
        js = f"[].slice.call(document.querySelectorAll('[role=radiogroup][aria-label={json.dumps(group)}] label')).filter(e=>e.textContent.trim()==={json.dumps(word)}).pop()"
        self.wait(js, 12, f"“{word}” in “{group}”")
        self.ev(js + ".scrollIntoView({block:'center'})")
        self.still(js)
        x, y = self.ev(f"(function(){{var r={js}.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]}})()")
        self.click(x, y); self.clicks += 1; time.sleep(.15)
    def chosen(self, group): return self.ev(f"(function(){{var e=document.querySelector('[role=radiogroup][aria-label={json.dumps(group)}] .on');return e&&e.textContent.trim()}})()")
    def sign_in(self, who):
        if not self.first_visit: no_tour()
        self.wait("document.querySelector('.test-in')"); self.fill("Test account", who); self.press("Sign in")
    def restart(self, who=None, path="/teach/"):
        self.note_urls(); self.ev("localStorage.clear()")
        self.call("POST", "/url", {"url": "about:blank"}); self.cdp("Network.clearBrowserCookies")      # not before: a page still loading would ask without its sign-in
        self.call("POST", "/url", {"url": SITE + path})
        if who: self.sign_in(who)
    def quiet(self, allowed=()):
        """No errors in the console, but for the refusals the test itself asked for."""
        return [e for e in self.errors() if not any(a in e for a in allowed)]

def join(who, code, **more): return Person("seed-p12-" + who)("POST", "/me/class/join", {"code": code, **more})
def new_code():
    owner = Person("seed-owner")
    return owner("POST", "/owner/teacher-codes", {"label": "p-12 test", "max_uses": 5})["code"]

# ---------- the parts ----------
def flow():
    print("\n== a new teacher, from sign-in to a class that plays ==")
    person("new", "Robin T.", "teacher")
    for i, n in enumerate(["Maple A.", "Willow B.", "Cedar C."]): person(f"kid{i}", n)
    code = new_code()
    with Page() as p:
        p.refused("404", r"teacher/redeem-code", "codes that do not exist")
        p.refused("422", r"teacher/classes/\w+/students/\w+", "a rude name")
        t0 = time.time()
        p.sign_in("seed-p12-new")
        ok(p.sees("Enter teacher code or await approval to unlock class code generation."), "a waiting adult sees the owner's words")
        p.shot("waiting-1366.png")
        said = []
        for wrong in ("T-AAAA-AAAA", "hello"):
            p.fill("Teacher code", wrong); p.press("Unlock"); p.wait("document.querySelector('.code-box .error')"); said.append(p.ev("document.querySelector('.code-box .error').textContent"))
        ok(len(set(said)) == 1 and "did not work" in said[0], f"one message for every bad code: {said[0]}")
        p.clicks = 0
        p.fill("Teacher code", code.lower().replace("-", " ")); p.press("Unlock")
        p.sees("Your class is three steps away"); ok("You can now create up to 10 classes" in p.text(), "the page opens in place after a good code")
        p.press("Make a class"); p.fill("Class name", "Mitten Room"); p.pick("Grade", "4"); p.fill("Room number", "12"); p.press("Make the class")
        p.sees("Mitten Room is ready"); p.press("Show big"); p.wait("document.querySelector('.show-big[open]')")
        big = time.time() - t0
        code_now = p.ev("document.querySelector('.big-code').textContent")
        ok(big < 300, f"from the sign-in screen to the code on the projector: {big:.0f} s scripted, {p.clicks} clicks after signing in (boxes to type in count as one)")
        ok("Maple" not in p.text() and re.fullmatch(r"\w{3}-\w{3}", code_now) is not None, f"“Show big” has the code and a count, no names")
        for i in range(3): join(f"kid{i}", code_now)
        ok(p.wait("document.querySelector('.show-big .big-count b').textContent==='3'", 15), "the count on the projector goes to 3 by itself")
        ok(not re.search("Maple|Willow|Cedar", p.ev("document.querySelector('.show-big').outerHTML")), "still no names in “Show big”")
        p.shot("showbig-1366.png"); p.press("Close"); p.sees("Willow B."); ok("3 students are in" in p.text(), "three students appeared by themselves")
        p.shot("start-joined-1366.png")
        p.press("Go to the class"); p.sees("Grade Level"); p.wait("document.querySelectorAll('.roster tbody tr').length===3")

        p.press("More for Willow B."); p.press("Change the name"); p.fill("Name other students see", "poop"); p.press("Save")
        ok(p.sees("no rude words"), "the name filter's own message is shown")
        p.fill("Name other students see", "Cedar C."); p.press("Save"); ok(p.sees("Another student in this class has this name"), "the same name twice: a warning first")
        p.fill("Name other students see", "Willa B."); p.press("Save"); ok(p.sees("Willa B."), "renamed")
        p.press("Undo"); ok(p.sees("Willow B."), "undo brings the old name back")
        p.press("More for Cedar C."); p.press("Take out of the class"); p.press("Take out"); p.wait("document.querySelectorAll('.roster tbody tr').length===2")
        p.press("Undo"); ok(p.wait("document.querySelectorAll('.roster tbody tr').length===3"), "removed, and back with undo")

        p.press("Settings"); p.pick("Questions in a break", "3"); p.press("Santa visits"); ok("2 changes for all 3 students" in p.text(), "changes wait in the bar until “Set all”")
        p.shot("settings-draft-1366.png"); p.press("Set all"); ok(p.sees("The game changes for 3 students"), "“Set all” says how many students it reached")
        p.press("Undo"); ok(p.wait("document.querySelector('[role=radiogroup][aria-label=\"Questions in a break\"] .on').textContent.trim()==='5'"), "undo of “Set all”")

        p.press("Students"); p.press("Maple A."); p.sees("Private: close before projecting")
        p.pick("Grade Level", "5"); p.pick("ELA question level", "2"); p.pick("Math question level", "3"); p.pick("Math question level", "4")
        p.press("Supports"); p.press("No timers"); time.sleep(1.2)
        got = [p.chosen(g) for g in ("Grade Level", "ELA question level", "Math question level")]
        ok(got == ["5", "2", "4"], f"the drawer shows the three grades: {got}")
        p.shot("drawer-support-1366.png"); p.press("Close")
        ok(p.wait("document.querySelector('.roster .own')&&document.querySelector('.roster .own').textContent.trim()==='3'"), "the roster shows only the mark and the number 3")
        html = p.ev("document.getElementById('main').innerHTML").lower()
        leaks = [w for w in ("question level", "no timers", "question grade", "untimed", "skills and standards") if w in html]
        ok(not leaks, f"nothing in the class page's HTML says which settings or grades: {leaks or 'clean'}")
        api = Person("seed-p12-new"); cid = api("GET", "/teacher/classes")["classes"][0]["id"]
        kid = next(s for s in api("GET", f"/teacher/classes/{cid}/students")["students"] if s["display_name"] == "Maple A.")
        v = api("GET", f"/teacher/classes/{cid}/students/{kid['id']}/settings")["settings"]
        ok((v["appearance_grade"]["value"], v["q_grade_ela"]["value"], v["q_grade_math"]["value"]) == (5, 2, 4), "the server holds looks 5, reading 2, math 4")
        p.shot("roster-1366.png")

        p.press("Settings"); p.pick("Subjects", "Both"); p.press("Open the private panel"); p.pick("ELA question level", "3")
        p.pick("Students with their own settings", "Also clear students' own settings"); p.press("Set all"); ok(p.sees("1 student went back to the class setting"), "“Set all” with “also clear” says how many lost their own")
        p.press("Math skills and standards"); p.wait("document.querySelector('.skill')"); fake = p.ev("document.querySelectorAll('.skill').length"); ok(fake > 5, f"{fake} math skills with their codes for the class")
        name = p.ev("document.querySelector('.skill [role=radiogroup]').getAttribute('aria-label')"); p.pick(name, "Focus"); p.shot("class-skills-1366.png"); p.press("Set all"); p.sees("Saved"); p.press("Close")
        over_focus(p, api, cid, kid)

        # The five states of the class itself
        p.press("Code and class"); p.sees("Who can join"); p.press("I say yes to each student"); p.sees("New students wait for your yes")
        person("kid3", "Aspen D."); join("kid3", code_now); p.press("Students"); ok(p.sees("1 student wants to join", 25), "a request shows up"); p.shot("request-1366.png")
        p.press("Let in"); ok(p.sees("Aspen D. is in the class"), "let in")
        api("POST", "/teacher/classes", {"name": "Second Room", "grade": 2}); p.call("POST", "/refresh"); p.sees("Aspen D.")
        p.press("More for Aspen D."); p.press("Move to another class"); p.press("Move"); ok(p.sees("Aspen D. is now in Second Room"), "moved to the other class"); p.press("Undo"); ok(p.wait("document.querySelectorAll('.roster tbody tr').length===4"), "and back")
        p.press("Code and class"); old = p.ev("document.querySelector('.code-tile .code').textContent"); p.press("New code"); p.press("Make a new code"); ok(p.wait(f"document.querySelector('.code-tile .code').textContent!=={json.dumps(old)}"), "a new code")
        p.fill("Class name", "Second Room"); p.press("Save"); ok(p.sees("You already have a class with this name"), "the same class name twice is stopped")
        p.fill("Class name", "Mitten Room"); p.press("Archive this class"); p.press("Archive"); p.sees("Archived classes"); p.shot("archived-1366.png")
        p.press("Bring back"); ok(p.sees("is back, with a new class code"), "archived and restored")
        p.press("Second Room"); p.sees("No students yet"); p.press("Code and class"); p.press("Archive this class"); p.press("Archive"); p.sees("Archived classes"); p.press("More for Second Room"); p.press("Delete for good")
        ok(p.ev(f"{FIND}('Delete for good').disabled"), "deleting waits for the typed name"); p.fill("To be sure", "Second Room"); p.press("Delete for good"); ok(p.sees("Second Room was deleted"), "deleted with the typed name")
        ok(not (e := p.quiet(("404", "409", "422"))), f"no console errors in the flow {e or ''}")

def over_focus(p, api, cid, kid):
    """Four skills of the child's own in focus, then the class puts another one in focus."""
    skills = [k["id"] for k in api("GET", f"/teacher/classes/{cid}/settings")["skills"] if k["subject"] == "ela" and k["available"]]
    api("PATCH", f"/teacher/classes/{cid}/students/{kid['id']}/settings", {"skills": {k: "focus" for k in skills[:4]}})
    p.call("POST", "/refresh"); p.sees("Open the private panel"); p.press("Open the private panel"); p.press("ELA skills and standards"); p.wait("document.querySelector('.skill')")
    name = p.ev("[].map.call(document.querySelectorAll('.skill [role=radiogroup]'),e=>e.getAttribute('aria-label')).pop()")
    p.pick(name, "Focus"); p.press("Set all"); ok(p.sees("1 student has focus skills of their own"), "“Set all” says who could not take all focus skills"); p.press("Close")
    p.press("Students"); p.press("Maple A."); p.press("ELA skills and standards"); p.wait("document.querySelector('.skill')"); ok(p.sees("so it counts as Auto"), "the skill is marked in the student's drawer")
    p.ev("document.querySelector('.over').scrollIntoView({block:'center'})"); p.shot("drawer-over-limit-1366.png")
    p.pick("Sort by", "By standard"); p.shot("drawer-standards-1366.png"); p.press("Close")

def klevel():
    print("\n== the question level K, the first-time tour and spoken questions ==")
    person("kay", "Robin K.", "teacher", "approved"); api = Person("seed-p12-kay"); c = api("POST", "/teacher/classes", {"name": "Snowball Room", "grade": 2}); cid = c["id"]
    for i, n in enumerate(("Poppy L.", "Rowan M.")): person(f"kay{i}", n); join(f"kay{i}", c["code"])
    kid = next(s["id"] for s in api("GET", f"/teacher/classes/{cid}/students")["students"] if s["display_name"] == "Poppy L.")
    child = lambda: api("GET", f"/teacher/classes/{cid}/students/{kid}/settings"); game = lambda i: Person(f"seed-p12-kay{i}")("GET", "/me/config")
    options = "[].map.call(document.querySelectorAll('[role=radiogroup][aria-label=\"%s\"] label'),e=>e.textContent.trim())"
    still = lambda p: p.wait("!document.getAnimations().some(a=>a.playState==='running')")
    snap = lambda p, name: (time.sleep(.3), p.shot(f"../K-settings/{name}.png"))
    os.makedirs(os.path.join(ROOT, "shots/review/K-settings"), exist_ok=True)
    with Page() as p:
        p.sign_in("seed-p12-kay"); p.press("Snowball Room"); p.sees("Poppy L."); p.press("Poppy L."); p.sees("Private: close"); p.wait("document.querySelector('.three')"); still(p)
        got = [p.ev(options % g) for g in ("Grade Level", "Math question level", "ELA question level")]
        ok(got == [["1", "2", "3", "4", "5"], ["K", "1", "2", "3", "4", "5"], ["K", "1", "2", "3", "4", "5"]], f"K comes before 1 in both question levels, and not in Grade Level: {got}")
        p.press("ELA skills and standards"); p.wait("document.querySelector('.skill')"); ok("Letter names" not in p.text(), "at level 2 the K skills are closed away")
        p.press("Kindergarten skills (level K)"); ok(p.sees("These count only when this student's ELA question level is K") and p.sees("K.RF.3"), "opened, they say when they count, with their codes"); p.ev("document.querySelector('.kinder').scrollIntoView()"); snap(p, "student-ela-not-at-k")
        p.press("ELA skills and standards"); p.pick("Math question level", "K"); ok(p.sees("Class: 2."), "the panel says the class has 2"); p.press("Math skills and standards"); p.sees("Level K: every question is spoken")
        names = p.ev("[].map.call(document.querySelectorAll('.skill .set-name'),e=>e.textContent.trim())"); ok(len(names) == 7 and "Counting to 20" in names, f"at K the list is the seven math skills: {names}")
        ok(not p.ev("[].some.call(document.querySelectorAll('.extra option'),e=>/Grade 0/.test(e.textContent))"), "no “Grade 0” among the skills of other grades")
        p.pick("Shapes", "Off"); p.sees("Saved for"); time.sleep(.8); d = child(); rule = {k["id"]: k["rule"] for k in d["skills"]}
        ok((d["settings"]["q_grade_math"]["own"], d["settings"]["q_grade_ela"]["value"], d["settings"]["appearance_grade"]["value"], rule["m0_shapes"]) == (0, 2, 2, "off"), "the server holds math K, ELA 2, looks 2, shapes off")
        ok(p.chosen("Math question level") == "K", "and the picker shows K"); p.ev("document.querySelector('.subject').scrollIntoView()"); snap(p, "student-math-at-k")
        a, b = game(0), game(1); ok(len(a["skills"]["math"]) == 6 and a["qs"]["math"] != b["qs"]["math"] and a["qs"]["ela"] == b["qs"]["ela"], "the game gets six math skills and another code for math")
        p.press("Close"); p.press("Settings"); p.sees("First-time tour"); p.press("First-time tour"); p.pick("Spoken questions", "Wait for a tap"); ok("2 changes for all 2 students" in p.text(), "the tour and the voice are class settings"); p.ev("[].find.call(document.querySelectorAll('.set-name'),e=>e.textContent.startsWith('First-time')).scrollIntoView({block:'center'})"); snap(p, "class-tour"); p.ev("[].find.call(document.querySelectorAll('.set-name'),e=>e.textContent.startsWith('Spoken questions')).scrollIntoView({block:'center'})"); snap(p, "class-voice")
        p.press("Set all"); p.sees("The game changes for 2 students"); s = game(1)["settings"]; ok((s["firstRunTutorial"], s["questionVoice"]) == (False, "tap"), "and both reach the game")
        names, ids = level_words(p, api, cid); p.press("Students"); p.sees("Poppy L."); scan(p, "the list with a child at K", names, ids); p.press("Settings"); p.sees("First-time tour"); scan(p, "the class settings", names, ids)
        p.press("Open the private panel"); p.sees("Question level"); still(p); p.pick("ELA question level", "K"); ok(p.sees("Not saved"), "K for the whole class waits for “Set all”"); p.press("Set all"); p.sees("Saved."); p.press("ELA skills and standards"); p.sees("First sounds in words"); snap(p, "class-panel-ela-k")
        ok(api("GET", f"/teacher/classes/{cid}/settings")["settings"]["q_grade_ela"]["value"] == 0, "and is saved"); p.press("Close")
        ok(not (e := p.quiet()), f"no console errors {e or ''}")

def keys():
    print("\n== the same with the keyboard only ==")
    person("keys", "Kit K.", "teacher"); code = new_code(); person("keykid", "Hazel K.")
    with Page() as p:
        def at(): return p.ev("(function(){var e=document.activeElement,l=e.labels&&e.labels[0];return (e.getAttribute('aria-label')||(l&&l.textContent)||e.textContent||'').replace(/\\s+/g,' ').trim()})()")
        def to(words, most=60, key="Tab"):
            for _ in range(most):
                if at().startswith(words):
                    ring = p.ev("(function(){var e=document.activeElement,o=function(x){return x&&getComputedStyle(x).outlineStyle!=='none'};return o(e)||o(e.nextElementSibling)})()")
                    if not ring: ok(False, f"no visible focus on “{words}”")
                    return
                p.key(key)
            ok(False, f"“{words}” cannot be reached with {key}; stopped at “{at()}”"); raise RuntimeError("keyboard")
        p.wait("document.querySelector('.test-in')"); to("Test account"); p.ev("document.activeElement.select()"); p.type("seed-p12-keys"); p.key("Enter")
        p.sees("Enter teacher code"); to("Teacher code"); p.type(code); p.key("Enter"); p.sees("three steps away")
        to("Make a class"); p.key("Enter"); p.sees("Class name"); to("Class name"); p.type("Icicle Room"); p.key("Tab"); p.key("ArrowRight"); p.key("ArrowRight")
        to("Make the class"); p.key("Enter"); p.sees("Icicle Room is ready"); to("Show big"); p.key("Enter"); p.wait("document.querySelector('.show-big[open]')")
        join("keykid", p.ev("document.querySelector('.big-code').textContent")); time.sleep(.5); p.key("Escape"); ok(p.wait("!document.querySelector('dialog[open]')"), "Escape closes “Show big”")
        time.sleep(.3); ok(at() == "Show big", f"the focus is back on the button ({at()})")
        p.sees("Hazel K."); to("Go to the class"); p.key("Enter"); p.wait("document.querySelector('.roster')")
        to("More for Hazel K."); p.key("Enter"); time.sleep(.2); p.key("ArrowDown"); p.key("Enter"); p.sees("Name other students see"); ok(at().startswith("Name other"), "the box has the focus")
        p.ev("document.activeElement.select()"); p.type("Hazel B."); p.key("Enter"); p.sees("Hazel B."); time.sleep(.3)
        to("Undo"); p.key("Enter"); ok(p.sees("Hazel K."), "renamed and undone")
        to("More for Hazel K."); p.key("Enter"); time.sleep(.2); p.key("ArrowUp"); p.key("Enter"); p.sees("Take Hazel K. out"); to("Take out"); p.key("Enter"); p.sees("Hazel K. is out"); time.sleep(.3)
        to("Undo"); p.key("Enter"); p.wait("document.querySelector('.roster tbody tr')")
        to("HHazel K."); p.key("Enter"); p.sees("Private: close before projecting"); p.wait("document.querySelector('.three')")
        to("3"); p.key("ArrowRight"); time.sleep(.8); ok(p.chosen("Grade Level") == "4", "a grade changed with the arrow keys")
        for _ in range(12):
            if at() == "About Grade Level": break
            p.call("POST", "/actions", {"actions": [{"type": "key", "id": "kb", "actions": [{"type": "keyDown", "value": "\ue008"}, {"type": "keyDown", "value": "\ue004"}, {"type": "keyUp", "value": "\ue004"}, {"type": "keyUp", "value": "\ue008"}]}]})
        ok((p.ev(TIP) or [0])[:2] == ["Affects player appearance", True], "the note opens with the keyboard focus"); p.key("Escape"); ok(p.ev(TIP) is None and p.ev("!!document.querySelector('dialog[open]')"), "Escape closes the note first")
        d = p.ev("(document.querySelector('[role=radiogroup][aria-label=\"Grade Level\"]').getAttribute('aria-describedby')||'').split(' ').map(i=>(document.getElementById(i)||{}).textContent)"); ok("Affects player appearance" in d, "and a screen reader hears it with the choice")
        p.key("Escape"); ok(p.wait("!document.querySelector('dialog[open]')"), "Escape closes the drawer"); ok(p.wait("document.querySelector('.roster .own')"), "the mark is there")
        to("Settings"); p.key("Enter"); p.sees("Questions in a break"); to("Second try"); p.key("Space"); to("Set all"); p.key("Enter"); ok(p.sees("Saved."), "“Set all” with the keyboard")
        ok(not (e := p.quiet()), f"no console errors {e or ''}")

def errors():
    print("\n== when things go wrong ==")
    person("err", "Ellis E.", "teacher", "approved"); person("errkid", "Rowan E."); person("wrong", "Lee W.", "teacher"); person("kidlost", "Juniper L.")
    api = Person("seed-p12-err"); c = api("POST", "/teacher/classes", {"name": "Trouble Room", "grade": 3}); join("errkid", c["code"])
    with Page() as p:
        p.expect(r"\[request\] net::ERR_CONNECTION_REFUSED", "the test stops the web server")
        p.refused("404", r"auth/test", "an account that does not exist")
        p.refused("404", r"teacher/redeem-code", "codes that do not exist")
        p.refused("429", r"teacher/redeem-code", "too many tries")
        p.refused("404", r"teacher/classes/nosuchclass1(/\w+)?", "the address of no class")
        p.refused("401", r"teacher/classes/\w+/students/\w+", "the sign-in was taken away")
        p.refused("409", r"teacher/classes/\w+/students/\w+", "somebody else was first")
        p.sign_in("seed-p12-nobody"); ok(p.sees("That is not here"), "an account that does not exist"); p.shot("signin-error-1366.png")
        p.restart("seed-p12-err", f"/teach/#/c/{c['id']}"); p.sees("Rowan E.")
        web_stop()
        p.press("More for Rowan E."); p.press("Change the name"); p.fill("Name other students see", "Rowan X."); p.press("Save")
        ok(p.sees("Snow Day cannot be reached"), "server gone: the change is refused in plain words"); p.sees("No connection."); p.press("Cancel")
        ok("Rowan E." in p.text(), "the old name is back on screen"); p.shot("offline-1366.png")
        p.press("My classes"); p.press("Trouble Room"); ok(p.sees("No connection"), "a page that cannot load says so"); p.shot("offline-page-1366.png")
        web_start(); p.press("Try again"); ok(p.sees("Rowan E."), "“Try again” brings it back"); ok(p.wait("!document.querySelector('.strip.bad')"), "the line about the connection goes away")

        sql("DELETE FROM sessions WHERE user_id = (SELECT id FROM users WHERE google_sub = 'seed-p12-err');")
        p.press("More for Rowan E."); p.press("Change the name"); p.fill("Name other students see", "Rowan Y."); p.press("Save")
        ok(p.sees("Please sign in again"), "the sign-in ran out"); time.sleep(.3); p.shot("sign-in-again-1366.png")
        ok("Rowan" not in p.text(), "the page behind is covered"); p.fill("Test account", "seed-p12-err"); p.press("Sign in")
        ok(p.sees("Rowan Y."), "after signing in the kept change went through")
        p.wait("!document.querySelector('dialog[open]')")

        api = Person("seed-p12-err")
        api("POST", f"/teacher/classes/{c['id']}/students/{api('GET', '/teacher/classes/' + c['id'] + '/students')['students'][0]['id']}/remove")
        p.press("More for Rowan Y."); p.press("Change the name"); p.fill("Name other students see", "Rowan Z."); p.press("Save")
        ok(p.sees("not in your class now"), "409: somebody else was first"); p.press("Cancel"); p.wait("document.body.innerText.includes('Taken out 1')")

        p.ev("""window.__f=window.fetch,window.fetch=function(u,o){return String(u).includes('/regenerate-code')?Promise.resolve(new Response('{"error":{"code":"forbidden","message":"You cannot do that here."}}',{status:403})):__f(u,o)},1""")
        p.press("Code and class"); p.press("New code"); p.press("Make a new code"); ok(p.sees("You cannot do that here"), "403 is said in the window"); p.press("Cancel"); p.ev("window.fetch=window.__f,1")
        p.restart("seed-p12-err", "/teach/#/c/nosuchclass1"); ok(p.sees("We could not find that"), "a class that is not mine"); p.shot("notfound-1366.png")

        p.restart("seed-p12-wrong"); p.sees("Enter teacher code")
        for i in range(6): p.fill("Teacher code", f"T-AAAA-AAA{i + 2}"); p.press("Unlock"); time.sleep(.5)
        ok(p.sees("That was a lot of tries. Try again in"), "429 with the wait"); ok(p.ev(f"{FIND}('Unlock').disabled"), "and the button waits too"); p.shot("too-many-1366.png")

        p.restart("seed-p12-kidlost"); ok(p.sees("This page is for teachers"), "a child is sent on kindly"); p.shot("child-1366.png"); ok(p.wait("location.pathname==='/'", 12), "and lands in the game")
        p.restart(); p.wait("document.querySelector('.test-in')"); p.cdp("Emulation.setEmulatedMedia", {"features": [{"name": "prefers-reduced-motion", "value": "reduce"}]})
        ok(p.ev("parseFloat(getComputedStyle(document.querySelector('.btn')).transitionDuration)<.001"), "reduced motion is respected")
        p.restart("seed-owner"); ok(p.sees("My classes"), "the owner gets the class pages"); p.press("Owner"); ok(p.sees("Private page"), "and the link to the owner's page")

STORES = """(async()=>({local:{...localStorage},session:{...sessionStorage},caches:await caches.keys(),idb:(await indexedDB.databases()).map(d=>d.name),sw:(await navigator.serviceWorker.getRegistrations()).length}))()"""
def storage():
    print("\n== names on a projector, and what the browser keeps ==")
    with Page() as p:
        p.sign_in("seed-teacher-1"); p.sees("Pinecone Room"); p.press("Your account"); time.sleep(.3)
        link = p.ev("[].filter.call(document.querySelectorAll('a,button,[role=menuitem]'),e=>/owner/i.test((e.getAttribute('href')||'')+' '+e.textContent+' '+(e.getAttribute('aria-label')||''))).map(e=>e.textContent.trim())"); ok(not link and p.ev("!!document.querySelector('[role=menu]')"), f"a teacher sees no link to the owner's page, in the menus neither {link or ''}"); p.key("Escape")
        p.press("Pinecone Room"); p.sees("Acorn A."); p.press("Hide names"); p.wait("!document.body.innerText.includes('Acorn')")
        ok("Acorn" not in p.ev("document.documentElement.outerHTML") and "Student 1" in p.text(), "“Hide names” takes them out of the page itself"); p.shot("hidden-1366.png")
        during = p.ev(STORES); ok(not re.search("Acorn|Badger|Pinecone|grade", json.dumps(during)), f"kept while signed in: {json.dumps(during)}")
        p.press("Show names"); p.sees("Acorn A."); p.press("Acorn A."); p.sees("Private: close")
        p.ev("(function(){var n=Date.now;Date.now=function(){return n()+21*60000}})()"); ok(p.wait("document.body.innerText.includes('Names were covered')", 12), "after 20 idle minutes the names are covered")
        ok("Acorn" not in p.ev("document.documentElement.outerHTML") and not p.ev("!!document.querySelector('dialog[open]')"), "and the private panel is closed"); p.shot("idle-1366.png")
        p.press("Show names"); ok(p.sees("Acorn A."), "“Show names” asks the server first, then shows them")
        p.press("Your account"); p.press("Sign out"); p.sees("Welcome"); after = p.ev(STORES)
        ok(after == {"local": {}, "session": {}, "caches": [], "idb": [], "sw": 0}, f"kept after signing out: {json.dumps(after)}")
        ok(not re.search("Acorn|Pinecone", p.ev("document.documentElement.outerHTML + location.href")), "the page itself is empty too")
        p.ev("history.back()"); time.sleep(1); ok("Acorn" not in p.text(), "“Back” shows nothing")

# ---------- names, levels and hostile text ----------
# Everything a person, a screen reader or a hover could read: text, attributes, what is typed in boxes, the title.
ALL = """(function(skip){var out=[document.title],w=document.createTreeWalker(document.documentElement,5),n;while(n=w.nextNode()){var e=n.nodeType===1?n:n.parentElement;if(!e||e.closest('script,style')||skip&&e.closest(skip))continue;
 if(n.nodeType===3)out.push(n.data);else{for(var a of n.attributes)if(!/^(d|class|style|href|src)$/.test(a.name))out.push(a.value);if('value' in n&&typeof n.value==='string')out.push(n.value)}}return out.map(s=>s.trim()).filter(Boolean)})"""
def level_words(p, api, cid):
    """What a class-level screen may never hold: question grades, skill names and codes, names of supports."""
    got = api("GET", f"/teacher/classes/{cid}/settings"); usual = {i["label"] for i in got["list"] if not i["support"]}
    words = p.ev("import('/teach/js/words.js').then(m=>m.labelOf&&%s.map(i=>[i.key,i.support,m.labelOf(i)]))" % json.dumps([{"key": i["key"], "label": i["label"], "support": i["support"]} for i in got["list"]]))
    shown = {w for k, support, w in words if not support}
    supports = {w for k, support, w in words if support and w not in shown} | {i["label"] for i in got["list"] if i["support"] and i["label"] not in usual | shown}
    return sorted(supports | {k["name"] for k in got["skills"]}), sorted({k["id"] for k in got["skills"]})
RULES = [r"(?i)\b(math|reading|ela|english|questions?)\b\W{0,4}(gr(ade)?\.?|level|lvl)?\W{0,3}([1-5]|K)\b(?!\d)(?! min)", r"(?i)kindergarten", r"(?i)(?<!grade )\b(levels?|lvl|below grade|above grade|remedial|behind)\b", r"\b[K1-5]\.[A-Z]{1,4}\.\d+", r"\b[me][0-5]_\w+", r"q_grade"]
def scan(p, where, names, ids, skip="dialog"):
    said = p.ev(f"{ALL}({json.dumps(skip)})"); found = []
    for s in said:
        found += [s[:50] for r in RULES if re.search(r, s)] + [n for n in names if re.search(r"(?<!\w)" + re.escape(n) + r"(?!\w)", s)] + [i for i in ids if i in s]
        if re.search(r"(?i)\bgr(ade)?\.? ?[15]\b", s): found.append(s[:50])           # nobody looks like 1 or 5 here, only questions are
    ok(not found, f"{where}: no question grade, level word, support, skill or code {sorted(set(found)) or ''}")

BAD = ["<img src=x onerror=__pwn=1>", "</td><script>__pwn=2</script>", '" onmouseover="__pwn=3', "<svg/onload=__pwn=4>"]
HOSTILE = """(function(){var B=%s,f=window.fetch;window.fetch=function(u,o){return f(u,o).then(function(r){if(!/\\/teacher\\/|\\/me$/.test(u)||!r.ok||r.status===204)return r;return r.json().then(function(b){
 var i=0;(Array.isArray(b.students)?b.students:[]).forEach(function(s){s.display_name=B[i++%%B.length]});[b].concat(b.classes||[]).forEach(function(c){if(c.join_mode){c.name=B[0];c.room_number=B[3];c.school=B[1]}});if(b.user)b.user.display_name=B[0];
 return new Response(JSON.stringify(b),{status:r.status,headers:{'Content-Type':'application/json'}})})})}})()""" % json.dumps(BAD).replace("</", "<\\/")
HURT = """(function(){var a=[];document.querySelectorAll('*').forEach(function(e){if(e.localName==='script'&&!/\\/teach\\/js\\/main\\.js$/.test(e.src))a.push('script');if(e.localName==='img'&&!/\\/teach\\/img\\//.test(e.src))a.push('img '+e.src);
 for(var x of e.attributes)if(/^on/i.test(x.name))a.push(e.localName+' '+x.name)});if(window.__pwn)a.push('ran '+__pwn);return a})()"""

def private():
    print("\n== what a projector may show: names, levels, hostile text ==")
    person("priv", "Avery P.", "teacher", "approved"); api = Person("seed-p12-priv"); c = api("POST", "/teacher/classes", {"name": "Quiet Room", "grade": 3, "room_number": "204"}); cid = c["id"]
    names = ["Birch E.", "Clover F.", "Dahlia G.", "Bartholomewina-Rosalind V"]
    for i, n in enumerate(names): person(f"priv{i}", n[:24]); join(f"priv{i}", c["code"])
    api("PATCH", f"/teacher/classes/{cid}", {"join_mode": "approve"}); person("priv9", "Fennel H."); join("priv9", c["code"])
    kids = {s["display_name"]: s["id"] for s in api("GET", f"/teacher/classes/{cid}/students")["students"]}
    api("PATCH", f"/teacher/classes/{cid}/settings", {"set": {"q_grade_math": 5, "q_grade_ela": 1, "untimed": True}, "skills": {"m5_volume": "focus"}})
    api("PATCH", f"/teacher/classes/{cid}/students/{kids['Birch E.']}/settings", {"set": {"q_grade_math": 1, "q_grade_ela": 5, "largePrint": "large", "blind": True}, "skills": {"m1_time": "off"}})
    at = f"location.hash='#/c/{cid}"; real = re.compile("Birch|Clover|Dahlia|Bartholo|Fennel")
    with Page() as p:
        p.refused("403", r"teacher/classes/\w+/students/\w+", "somebody else signed in in another tab")
        p.sign_in("seed-p12-priv"); p.sees("Quiet Room"); words, ids = level_words(p, api, cid); ok(len(words) > 80, f"looking for {len(words)} names of skills and supports")
        scan(p, "My classes", words, ids)
        old = re.compile(r"(?i)looks like|(math|reading) questions|\breading only\b")
        for tab, sign in (("", "Birch E."), ("/start", "Birch E."), ("/settings", "Questions in a break"), ("/setup", "Who can join")): p.ev(at + tab + "'"); p.sees(sign); scan(p, f"class page {tab or '/students'}", words, ids)
        p.press("Show big"); p.wait("document.querySelector('.show-big[open]')"); scan(p, "Show big", words, ids, None); p.press("Close")
        p.ev(at + "'"); p.sees("Birch E."); p.press("More for Birch E."); scan(p, "the menu of a student", words, ids); p.key("Escape")
        p.press("Birch E."); p.sees("Private: close"); p.wait("document.querySelector('.three')"); scan(p, "behind the open drawer", words, ids); left = [s for s in p.ev(f"{ALL}(null)") if old.search(s)]; ok(not left, f"no “Looks like” or “Reading questions” is left {left or ''}"); p.press("Supports"); p.press("Sound cues in writing"); p.sees("Saved for"); p.press("Close"); scan(p, "after a change, with its message", words, ids)

        def clean_page(what):
            left = [s for s in p.ev(f"{ALL}(null)") if real.search(s)]
            tree = [n["name"]["value"] for n in p.cdp("Accessibility.getFullAXTree")["nodes"] if real.search(str(n.get("name", {}).get("value", "")) + str(n.get("description", {}).get("value", "")) + str(n.get("value", {}).get("value", "")))]
            ok(not left and not tree, f"{what}: no real name in text, attributes, boxes, title or accessibility tree {(left + tree)[:3] or ''}")
        p.press("More for Clover F."); p.press("Take out of the class"); p.press("Take out"); p.sees("is out of the class"); p.fill("Find a student", "Dahl"); p.wait("document.querySelectorAll('.roster tbody tr').length===1")
        p.press("Hide names"); p.wait("document.body.innerText.includes('Show names')"); clean_page("hidden after taking somebody out, with a search")
        n = p.ev("document.querySelector('.undo-last').title"); ok(n == "Undo the last change", f"the Undo button says “{n}”"); p.press("Undo"); ok(p.wait("document.querySelectorAll('.roster tbody tr').length===4"), "and still works")
        for item in ("Change the name", "Move to another class", "Take out of the class"): p.press("More for Student"); clean_page("hidden, menu"); p.press(item); time.sleep(.3); clean_page(f"hidden, “{item}”"); p.key("Escape"); time.sleep(.2)
        p.press("More for Student"); p.press("Change the name"); ok(p.ev("document.querySelector('dialog input').value") == "", "the box for a new name starts empty"); p.key("Escape"); time.sleep(.2)
        p.press("Say no"); time.sleep(.2); clean_page("hidden, saying no to a request"); p.key("Escape"); time.sleep(.2)
        p.ev("document.querySelector('.who').click()"); p.sees("Private: close"); p.wait("document.querySelector('.three')"); clean_page("hidden, private panel"); p.press("Close")
        for tab in ("/start", "/settings", "/setup"): p.ev(at + tab + "'"); time.sleep(.6); clean_page("hidden, " + tab)

        # 20 idle minutes: whatever is open closes
        p.ev("window.__now=Date.now,window.__late=0,Date.now=function(){return __now()+__late},1")
        def nap(what):
            p.ev("__late+=21*60000"); ok(p.wait("document.body.innerText.includes('Names were covered')&&!document.querySelector('dialog[open],[role=menu]')", 12), f"idle: {what} is closed and the names are covered"); clean_page(f"idle, after {what}")
            p.press("Show names"); p.wait("!document.body.innerText.includes('Names were covered')")
        def opened(*steps):
            for s in steps: p.press(s)
            time.sleep(.4)
        p.press("Show names"); p.ev(at + "/settings'"); p.sees("Questions in a break")
        opened("Open the private panel"); p.sees("Question level"); nap("the class's private panel")
        p.press("Students"); p.sees("Birch E."); opened("Birch E."); nap("a student's private panel")
        opened("More for Birch E."); nap("a menu"); opened("More for Birch E.", "Change the name"); nap("the rename window"); opened("More for Birch E.", "Move to another class"); nap("the move window"); opened("More for Birch E.", "Take out of the class"); nap("a question")
        opened("Your account"); nap("the account menu")
        for tab in ("", "/start"):
            p.ev(at + tab + "'"); p.sees("Birch E."); opened("Show big"); p.wait("document.querySelector('.show-big[open]')"); p.ev("__late+=21*60000")
            ok(p.wait("document.querySelector('#main').parentNode.innerText.includes('Names were covered')", 12) and p.ev("!!document.querySelector('.show-big[open] .big-code')"), f"idle{tab and ' in the three steps'}: “Show big” stays up"); clean_page("and the page behind it is covered")
            time.sleep(5.5); ok(p.ev("!!document.querySelector('.show-big[open]')"), "it is still up a while later")
            p.press("Close"); ok(p.wait("!document.querySelector('dialog[open]')") and "Names were covered" in p.text(), "closing it lands on the covered page"); clean_page("after closing it")
            p.press("Show names"); p.wait("!document.body.innerText.includes('Names were covered')")
        p.ev(at + "'"); p.sees("Birch E.")

        p.press("Hide names"); time.sleep(.3); sql("DELETE FROM sessions WHERE user_id = (SELECT id FROM users WHERE google_sub = 'seed-p12-priv');")
        p.press("Show names"); ok(p.sees("Please sign in again"), "showing names with a dead sign-in: the server is asked first"); clean_page("while it asks")
        p.fill("Test account", "seed-p12-priv"); p.press("Sign in"); ok(p.sees("Birch E."), "then the names are back")

        # another tab signs in as somebody else
        other = "fetch('/api/v1/auth/test',{method:'POST',headers:{'Content-Type':'application/json'},body:'{\"google_id\":\"seed-teacher-2\"}'}).then(r=>r.status)"
        p.ev("window.__w=[];(function(f){window.fetch=function(u,o){if(o&&o.method!=='GET')__w.push([o.method,u]);return f(u,o)}})(window.fetch),1")
        p.press("More for Birch E."); p.press("Change the name"); p.fill("Name other students see", "Birch Z."); p.ev(other); p.ev("__w=[],1"); p.press("Save")
        ok(p.sees("Glacier Room"), "another account in this browser: the page goes to its start"); clean_page("and the old class is gone")
        w = p.ev("__w"); ok(len(w) == 1, f"the refused change was sent once and never again: {w}"); ok(p.ev("location.hash") == "", "no address of the old class is left")
        ok("Birch E." in [s["display_name"] for s in Person("seed-p12-priv")("GET", f"/teacher/classes/{cid}/students")["students"]], "nothing changed in the old class")
        p.restart("seed-p12-priv", f"/teach/#/c/{cid}"); p.sees("Birch E."); p.ev(other); p.ev("new BroadcastChannel('snowday.teach').postMessage('somebody'),1"); ok(p.sees("Glacier Room"), "told by the other tab, it changes without a click"); clean_page("then too")

    with Page(path="/teach/?blank") as p:
        p.cdp("Page.addScriptToEvaluateOnNewDocument", {"source": HOSTILE}); p.restart("seed-p12-priv"); p.wait("document.querySelector('.class-card')")
        def tame(what, *must):
            time.sleep(.4); hurt = p.ev(HURT); text = p.ev(f"{ALL}(null)"); gone = [m for m in must if not any(m in t for t in text)]
            ok(not hurt and not gone, f"hostile text stays text: {what} {hurt or ''}{' not shown whole: ' + str(gone) if gone else ''}")
        tame("My classes", BAD[0])
        for tab, must in (("", BAD), ("/start", BAD), ("/settings", BAD[:1]), ("/setup", [BAD[0], BAD[1], BAD[3]])): p.ev(at + tab + "'"); p.wait("document.querySelector('main .card')"); tame(f"class page {tab or '/students'}", *must)
        p.ev(at + "'"); p.wait("document.querySelector('.roster')")
        for item in ("Change the name", "Move to another class", "Take out of the class", "Open the private panel"): p.press(f"More for {BAD[0]}"); p.press(item); tame(item, BAD[0]); p.key("Escape"); time.sleep(.2)
        p.press(f"More for {BAD[0]}"); p.press("Take out of the class"); p.press("Take out"); p.wait("document.querySelector('.toast')"); tame("a message with a name", BAD[0]); p.press("Show big"); tame("Show big"); p.press("Close")

EMPTY = """(function(){var bad=[];document.querySelectorAll('.empty,.trouble').forEach(function(b){var k=[].slice.call(b.querySelectorAll('img,h2,p,li,.btn')).map(e=>[e.textContent.trim().slice(0,20)||e.localName,e.getBoundingClientRect()]);
 k.forEach(function(a,i){k.slice(i+1).forEach(function(c){var x=Math.min(a[1].right,c[1].right)-Math.max(a[1].left,c[1].left),y=Math.min(a[1].bottom,c[1].bottom)-Math.max(a[1].top,c[1].top);if(x>1&&y>1)bad.push(a[0]+' / '+c[0])})})});return bad})()"""
def empty():
    print("\n== empty screens, the start again, and how much fits ==")
    person("bare", "Emery B.", "teacher", "approved")
    for w, h in SIZES:
        with Page(w, h) as p:
            p.refused("404", r"teacher/classes/nosuchclass1(/\w+)?", "the address of no class")
            def tidy(name): time.sleep(.4); p.shot(f"{name}-{w}.png"); b = p.ev(EMPTY); ok(not b and p.ev("!!document.querySelector('.empty,.trouble')"), f"{w}x{h} {name}: nothing lies on top of anything {b or ''}")
            p.sign_in("seed-p12-bare"); p.sees("three steps away"); tidy("empty-classes")
            p.ev("location.hash='#/c/nosuchclass1'"); p.sees("We could not find that"); tidy("empty-notfound")
            api = Person("seed-p12-bare"); c = api("POST", "/teacher/classes", {"name": "Bare Room", "grade": 2}); p.call("POST", "/url", {"url": f"{SITE}/teach/?x={w}#/c/{c['id']}"}); p.sees("No students yet"); tidy("empty-roster")
            api("POST", f"/teacher/classes/{c['id']}/archive"); p.call("POST", "/refresh"); p.sees("This class is archived"); tidy("empty-archived"); api("DELETE", f"/teacher/classes/{c['id']}", {"confirm": "Bare Room"})
    with Page() as p:
        p.sign_in("seed-p12-bare"); p.press("Make a class"); p.fill("Class name", "Again Room"); p.pick("Grade", "2"); p.press("Make the class"); p.sees("Again Room is ready")
        p.call("POST", "/refresh"); ok(p.sees("Again Room is ready"), "a reload stays at “Show the code”"); p.ev("history.back()"); ok(p.wait("document.querySelector('.class-card')"), "“Back” goes to My classes, not to an empty form")
        ok(len(Person("seed-p12-bare")("GET", "/teacher/classes")["classes"]) == 1, "and there is one class, not two")
    with Page(1024, 600) as p:
        p.sign_in("seed-teacher-1"); p.wait("document.querySelector('.class-card')"); p.ev("[].find.call(document.querySelectorAll('.class-card'),e=>e.textContent.includes('Pinecone')).click()"); p.sees("Acorn A."); time.sleep(.4); p.shot("roster-25-1024.png")
        n = p.ev("[].filter.call(document.querySelectorAll('.roster tbody tr'),e=>e.getBoundingClientRect().bottom<=innerHeight).length"); ok(n >= 7, f"1024x600: {n} whole rows without scrolling, each {p.ev('document.querySelector(`.roster tbody tr`).offsetHeight')} px")
        stops = p.ev("[].filter.call(document.querySelectorAll('a[href],button,input,select,summary,[tabindex]'),e=>e.tabIndex>=0&&!e.disabled&&e.getClientRects().length).length"); ok(stops < 75, f"{stops} tab stops with 25 students")
        ok("Coming soon" not in p.text() and p.ev("document.querySelectorAll('.roster thead th').length") == 4, "no column for what is not there yet")
    person("long", "Emery L.", "teacher", "approved"); api = Person("seed-p12-long"); c = api("POST", "/teacher/classes", {"name": "Long Name Room", "grade": 2}); person("longkid", "Bartholomewina-Rosali V."); join("longkid", c["code"])
    for w, h in SIZES:
        with Page(w, h, f"/teach/#/c/{c['id']}") as p: p.sign_in("seed-p12-long"); p.sees("Barthol"); ok(p.ev("(function(){var r=document.querySelector('.roster .more button').getBoundingClientRect(),t=document.querySelector('.table-card').getBoundingClientRect();return r.right<=t.right&&r.width>=39.5&&document.elementFromPoint(r.left+r.width/2,r.top+r.height/2).closest('.more')!==null})()"), f"{w}x{h}: a name of 24 letters leaves the menu button whole")
    with Page(path="/teach/?backend=sample") as p: p.sees("Sample Room"); ok("Nothing here is saved" in p.text(), "the made-up data is marked as a sample"); p.shot("sample-1366.png")

def budget():
    print("\n== size and requests ==")
    with Page() as p:
        def size(what):
            files = sorted(set(re.sub(r"[?#].*", "", u) for u in p.ev("performance.getEntriesByType('resource').map(e=>e.name)") if u.split("?")[0].endswith(".js")))
            raw = [open(os.path.join(ROOT, f.replace(SITE + "/", "")), "rb").read() for f in files]
            a, z = sum(map(len, raw)), sum(len(gzip.compress(r)) for r in raw)
            print(f"      {what}: {len(files)} files, {a:,} bytes raw, {z:,} gzip"); return a, z
        p.wait("document.querySelector('.test-in')"); a, z = size("sign-in screen"); ok(a < 60000, "script on first load is under 60 KB, not even compressed")
        p.sign_in("seed-teacher-1"); p.sees("Pinecone Room"); p.note_urls(); p.call("POST", "/refresh"); p.sees("Pinecone Room"); a, z = size("My classes, already signed in"); ok(a < 60000, "the same for “My classes”")
        p.press("Pinecone Room"); p.sees("Acorn A."); a, z = size("with a class open"); ok(z < 60000, "with the class page: under 60 KB compressed")
        css = [open(os.path.join(ROOT, f), "rb").read() for f in ("css/tokens.css", "teach/css/teach.css")]; n = sum(map(len, css)); ok(n < 25000, f"CSS on first load: {n:,} bytes raw, {sum(len(gzip.compress(c)) for c in css):,} gzip (panels.css, {os.path.getsize(os.path.join(ROOT, 'teach/css/panels.css')):,} raw, comes with the panels)")

def looks():
    """Every screen at three sizes. For a person to look at; here only: nothing sticks out sideways, targets are big, contrast holds."""
    print("\n== every screen at three sizes ==")
    person("look", "Morgan L.", "teacher", "approved"); person("wait", "Sky W.", "teacher")
    api = Person("seed-p12-look"); c = api("POST", "/teacher/classes", {"name": "Snowflake Room", "grade": 3, "room_number": "204"})
    for i, n in enumerate(["Maple A.", "Willow B.", "Cedar C.", "Aspen D.", "Birch E.", "Hazel F.", "Rowan G.", "Juniper H.", "Alder I."]): person(f"look{i}", n); join(f"look{i}", c["code"])
    api("PATCH", f"/teacher/classes/{c['id']}", {"join_mode": "approve"}); person("look9", "Linden J."); join("look9", c["code"])
    kids = api("GET", f"/teacher/classes/{c['id']}/students")["students"]
    api("PATCH", f"/teacher/classes/{c['id']}/students/{kids[1]['id']}/settings", {"set": {"q_grade_ela": 1, "readAloud": False, "untimed": True}, "skills": {"m3_area": "focus"}, "extra": {"m2_coins": 2}})
    sql("UPDATE users SET last_active_day = CURDATE() WHERE google_sub LIKE 'seed-p12-look_';")
    for w, h in SIZES:
        with Page(w, h) as p:
            def snap(name):
                time.sleep(.35); p.shot(f"{name}-{w}.png")
                wide = p.ev("document.documentElement.scrollWidth-innerWidth"); small = p.ev(SMALL); pale = p.ev(PALE)
                ok(wide <= 0 and not small and not pale, f"{w}x{h} {name}" + (f": {wide} px too wide" if wide > 0 else "") + (f": small targets {small}" if small else "") + (f": low contrast {pale}" if pale else ""))
            p.wait("document.querySelector('.test-in')"); snap("signin")
            p.sign_in("seed-p12-wait"); p.sees("Enter teacher code"); snap("waiting")
            p.restart("seed-p12-look"); p.sees("Snowflake Room"); snap("classes")
            p.press("New class"); p.sees("Make a class"); snap("new"); p.press("Make the class"); p.sees("Give the class a name"); snap("new-errors")
            at = f"location.hash='#/c/{c['id']}"
            p.ev(at + "'"); p.sees("Maple A."); snap("roster")
            if w > 700:
                p.press("About Grade Level", 1); time.sleep(.2); ok(p.ev(TIP) == ["Affects player appearance", True, "gradecol"], f"{w}x{h}: the note on the Grade Level column shows on a click, whole and on top"); p.shot(f"tip-{w}.png"); p.ev("document.activeElement.blur()")
                x, y = p.ev("(function(){var r=document.querySelector('.roster .has-tip button').getBoundingClientRect();return [r.left+20,r.top+r.height/2]})()"); p.pointer([shot.MV(5, 5), shot.MV(x, y)]); time.sleep(.2)
                ok(p.ev("getComputedStyle(document.querySelector('.roster [role=tooltip]')).visibility") == "visible", f"{w}x{h}: and when the pointer rests on the title")
            p.press("More for Willow B."); snap("menu"); p.press("Move to another class"); snap("move"); p.press("Close")
            p.press(kids[1]["display_name"]); p.sees("Private: close"); p.wait("document.querySelector('.three')"); snap("drawer")
            p.press("Supports"); snap("drawer-supports"); p.press("Math skills and standards"); p.wait("document.querySelector('.skill')"); snap("drawer-skills"); p.press("Close")
            p.ev(at + "/settings'"); p.sees("Questions in a break"); snap("settings"); p.press("Santa visits"); snap("settings-draft"); p.press("Open the private panel"); p.pick("Math question level", "2"); snap("class-private"); p.press("Close"); p.press("Cancel")
            p.ev(at + "/setup'"); p.sees("Who can join"); snap("setup"); p.press("New code"); snap("confirm"); p.press("Cancel")
            p.press("Show big"); p.wait("document.querySelector('.show-big[open]')"); snap("showbig")
            ok(p.ev("(function(){var r=document.querySelector('.big-code').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth})()"), f"{w}x{h}: the whole code fits on the screen"); p.press("Close")
            ok(not (e := p.quiet()), f"{w}x{h}: no console errors {e or ''}")

TIP = """(function(){var e=document.querySelector('[role=tooltip].on');if(!e)return null;var r=e.getBoundingClientRect(),up=e.style.pointerEvents;var top=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return [e.textContent,r.left>=0&&r.right<=innerWidth&&e.contains(top),document.activeElement.getAttribute('aria-describedby')]})()"""
SMALL = """[].slice.call(([].slice.call(document.querySelectorAll('dialog[open]')).pop()||document).querySelectorAll('button,a.btn,select,input:not([type=radio]):not([type=checkbox]),.pick label')).filter(e=>{var r=e.getBoundingClientRect();return r.width>0&&!e.classList.contains('link')&&!e.closest('thead')&&(r.height<39.5||r.width<39.5)}).map(e=>(e.getAttribute('aria-label')||e.textContent).trim().slice(0,24)+' '+Math.round(e.getBoundingClientRect().width)+'x'+Math.round(e.getBoundingClientRect().height)).slice(0,5)"""
# Text colour against the nearest solid background. Text over the picture stands on a white card.
PALE = """(function(){var L=c=>{var v=c.map(x=>{x/=255;return x<=.03928?x/12.92:Math.pow((x+.055)/1.055,2.4)});return .2126*v[0]+.7152*v[1]+.0722*v[2]},P=s=>(s.match(/[\\d.]+/g)||[]).map(Number),out=[];
 var d=[].slice.call(document.querySelectorAll('dialog[open]')).pop()||document.body,w=document.createTreeWalker(d,4),n;
 while(n=w.nextNode()){var e=n.parentElement;if(!n.data.trim()||!e.getClientRects().length||e.closest('.sr,:disabled,[aria-disabled=true],.show-big')||e.closest('label')&&e.closest('label').querySelector(':disabled'))continue;
  var s=getComputedStyle(e),f=P(s.color),b=null,p=e;while(p&&!b){var c=P(getComputedStyle(p).backgroundColor);if(c.length&&(c.length<4||c[3]>.85))b=c;p=p.parentElement}b=b||[255,255,255];
  var x=L(f.slice(0,3)),y=L(b.slice(0,3)),r=(Math.max(x,y)+.05)/(Math.min(x,y)+.05),z=parseFloat(s.fontSize),big=z>=24||z>=18.66&&s.fontWeight>=700;
  if(r<(big?3:4.5))out.push(n.data.trim().slice(0,20)+' '+r.toFixed(2))}return [...new Set(out)].slice(0,5)})()"""

# Google itself cannot be used in a test: a stand-in button, and made-up answers for the calls behind it. The real server's side of
# these calls is tested in server/tests/auth/.
PRETEND = """(function(){window.google={accounts:{id:{initialize:function(o){window.__g=o},renderButton:function(e){var b=document.createElement('button');b.textContent='Sign in with Google';b.onclick=function(){__g.callback({credential:'pretend'})};e.append(b)},disableAutoSelect:function(){}}}};
 var f=window.fetch,say=function(s,b){return Promise.resolve(new Response(JSON.stringify(b),{status:s}))};window.__sent=[];
 window.fetch=function(u,o){u=String(u);if(o&&o.body&&u.includes('/auth/'))__sent.push([u,JSON.parse(o.body),(o.headers||{})['X-SD-CSRF']||'']);
  if(u.endsWith('/bootstrap'))return say(200,{accounts_mode:'optional',google_client_id:'pretend.apps.example'});
  if(u.endsWith('/auth/nonce'))return say(200,{nonce:'n1'});
  if(u.endsWith('/auth/google'))return say(200,{state:'needs_role',display_name:'Dana P.',answers:['teacher','parent','no'],csrf:'pre',expires_at:0});
  if(u.endsWith('/auth/role'))return say(200,{state:'signed_in',me:{user:{id:'x',role:'teacher',approval:'pending',display_name:'Dana P.'},csrf:'full',session:{}}});
  if(u.endsWith('/teacher/approval'))return say(200,{role:'teacher',approval:'pending',may_create_classes:false,class_limit:0,message:'Enter teacher code or await approval to unlock class code generation.',note:null,can_enter_code:true,asked_at:1798000000000,removed_after:null});
  if(/\\/classes\\/[^/]+\\/settings$/.test(u)&&!(o&&o.body))return f(u,o).then(function(r){return r.json()}).then(function(b){b.list.push({key:'brandNew',label:'A setting from next year',group:'laterStuff',type:'yes_no',allowed:[true,false],default:false,scope:['class'],who:'teacher',support:false});b.settings.brandNew={value:false,from:'site'};return say(200,b)});
  return f(u,o)}})()"""
def role():
    print("\n== the question to a new adult, a new setting, and somebody else signing in ==")
    with Page(path="/teach/?blank") as p:
        p.cdp("Page.addScriptToEvaluateOnNewDocument", {"source": PRETEND}); p.restart()
        p.press("Sign in with Google"); ok(p.sees("Are you a teacher or a parent?"), "a new adult is asked"); p.shot("role-1366.png")
        p.press("I'm a teacher"); ok(p.ev(f"{FIND}('Make my account').disabled"), "the account waits for the tick"); p.press("I am an adult"); p.shot("role-terms-1366.png"); p.press("Make my account")
        ok(p.sees("Enter teacher code or await approval"), "then the waiting page")
        sent = p.ev("__sent.filter(x=>x[0].endsWith('/auth/role'))[0]"); ok(sent[1:] == [{"answer": "teacher", "adult": True, "consent_version": 1}, "pre"], f"what was sent: {sent[1:]}")
        ok(p.ev("__g.nonce") == "n1" and p.ev("__g.auto_select") is False, "Google's button gets the server's number, and never signs in by itself")
        p.ev("__sent.length=0"); p.restart(); p.wait("window.__g")
        Teacher = "fetch('/api/v1/auth/test',{method:'POST',headers:{'Content-Type':'application/json'},body:'{\"google_id\":\"seed-teacher-1\"}'}).then(r=>r.status)"
        p.ev(Teacher); p.call("POST", "/refresh"); p.press("Pinecone Room"); p.sees("Acorn A."); p.press("Settings"); ok(p.sees("A setting from next year"), "a setting this page has never heard of gets its own row")
    with Page() as p:
        p.refused("403", r"teacher/classes/\w+/students/\w+", "the proof of this tab is old")
        p.refused("401", r"teacher/classes/\w+/students/\w+", "the sign-in was taken away")
        p.sign_in("seed-teacher-1"); p.press("Pinecone Room"); p.sees("Acorn A.")
        # Another tab signs in again: the cookie is new, this page's proof is old.
        p.ev("fetch('/api/v1/auth/test',{method:'POST',headers:{'Content-Type':'application/json'},body:'{\"google_id\":\"seed-teacher-1\"}'}).then(r=>r.status)")
        p.press("More for Acorn A."); p.press("Change the name"); p.fill("Name other students see", "Acorn Q."); p.press("Save"); ok(p.sees("Acorn Q."), "signed in again in another tab: the change still goes through"); p.press("Undo"); p.sees("Acorn A.")
        sql("DELETE FROM sessions WHERE user_id = (SELECT id FROM users WHERE google_sub = 'seed-teacher-1');")
        p.press("More for Acorn A."); p.press("Change the name"); p.fill("Name other students see", "Acorn Z."); p.press("Save"); p.sees("Please sign in again")
        p.fill("Test account", "seed-teacher-2"); p.press("Sign in"); ok(p.sees("Glacier Room"), "somebody else signs in: they get their own classes"); ok("Acorn" not in p.ev("document.documentElement.outerHTML"), "and nothing of the other teacher's")
        t = Person("seed-teacher-1"); cid = next(c["id"] for c in t("GET", "/teacher/classes")["classes"] if c["name"] == "Pinecone Room")
        names = [x["display_name"] for x in t("GET", f"/teacher/classes/{cid}/students")["students"]]
        ok("Acorn A." in names, "and the change that was waiting is not sent in their name")

PARTS = {"role": role, "private": private, "empty": empty, "flow": flow, "klevel": klevel, "keys": keys, "errors": errors, "storage": storage, "budget": budget, "looks": looks}
def main():
    want = sys.argv[1:] or list(PARTS)
    if any(w not in PARTS for w in want): sys.exit(__doc__)
    os.makedirs(OUT, exist_ok=True)
    subprocess.run(["php", os.path.join(ROOT, "server/bin/flags.php"), "accounts_mode", "optional"], env=dict(os.environ, SNOWDAY_CONFIG=os.path.join(HOME, "config.php")), check=True, stdout=subprocess.DEVNULL)
    clean(); atexit.register(clean); no_tour()
    for w in want:
        try: PARTS[w]()
        except Exception as e: ok(False, f"{w} stopped: {type(e).__name__}: {e}")
        finally:
            if not requests.get(SITE + "/teach/", timeout=5).ok: web_start()
    print("\n== every address the browser asked for ==")
    for u in sorted(set(re.sub(r"/(classes|students)/(?!\w+-)[\w-]{6,}", r"/\1/…", u) for u in urls)): print("      " + u)
    others = [u for u in urls if not u.startswith((SITE + "/", "about:", "data:", "blob:"))]
    ok(not others, f"nothing was asked of another host {others or ''}")
    print(f"\n{len(bad)} failed" if bad else "\nall good"); sys.exit(1 if bad else 0)

if __name__ == "__main__": driver.main(main)
