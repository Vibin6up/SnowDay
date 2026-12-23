#!/usr/bin/env python3
"""The teacher app (/teach/), driven in a real browser against the local server.

Usage:  export SNOWDAY_DEV_NAME=p-12
        python3 server/dev.py up && python3 server/dev.py seed
        python3 tools/test_teach.py            all checks, screenshots in shots/review/P-12/
        python3 tools/test_teach.py flow keys  only these parts (role flow keys errors storage budget looks)
        python3 server/dev.py down

It makes its own accounts (seed-p12-...), and removes them at the end. It stops and starts the WEB server of this
SNOWDAY_DEV_NAME (never the database) to see what the page does without a connection. Exit 1 when a check fails."""
import atexit, gzip, json, os, re, signal, subprocess, sys, time
import requests
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import shot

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
    if not yes: bad.append(what)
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

def person(who, name, role="student", approval=None):
    adult = role != "student"
    sql(f"""INSERT INTO users (public_id, google_sub, role, role_source, approval, email, email_domain, display_name, created_at) VALUES
        (LEFT(MD5('{who}'), 12), 'seed-p12-{who}', '{role}', '{'question' if adult else 'domain'}', '{approval or ('pending' if adult else 'none')}',
         {f"'{who}@school.example'" if adult else 'NULL'}, 'school.example', '{name}', UTC_TIMESTAMP());""")

def web_stop():
    os.killpg(state()["web_pid"], signal.SIGTERM); time.sleep(1)
def web_start(): dev("up")

# ---------- the browser ----------
FIND = """(function(t,n){var d=[].slice.call(document.querySelectorAll('dialog[open]')).pop()||document,
 q='button,a,summary,label,input,select,[role=menuitem]',v=function(e){var r=e.getBoundingClientRect();return r.width>1&&r.height>1&&getComputedStyle(e).visibility!=='hidden'};
 var all=[].slice.call(d.querySelectorAll(q)).filter(v),x=function(e){return (e.getAttribute('aria-label')||e.textContent||'').replace(/\\s+/g,' ').trim()};
 var h=all.filter(function(e){return x(e)===t});if(!h.length)h=all.filter(function(e){return x(e).indexOf(t)===0});if(!h.length)h=all.filter(function(e){return x(e).indexOf(t)>=0});return h[n||0]||null})"""

class Page(shot.Browser):
    clicks = 0
    def __init__(self, w=1366, h=768, path="/teach/", **more):
        super().__init__({"w": w, "h": h, "url": SITE + path, "outDir": OUT, "args": ["--lang=en-US"], **more})
    def note_urls(self):
        if "/teach/" not in self.ev("location.pathname"): return        # the game itself is not this test's business
        for u in self.ev("performance.getEntriesByType('resource').map(e=>e.name).concat(location.href)"): urls.add(u.split("#")[0])
    def close(self):
        try:
            if self.sid: self.note_urls()
        except Exception: pass
        super().close()
    def wait(self, js, secs=12, what=None):
        good = self.wait_for(js, secs)
        if not good: ok(False, "waited in vain for " + (what or js)); self.shot("trouble.png")
        return good
    def text(self): return self.ev("(function(){var d=[].slice.call(document.querySelectorAll('dialog[open]')).pop();return (d||document.body).innerText})()")
    def sees(self, t, secs=12): return self.wait("document.body.innerText.toLowerCase().includes(%s)" % json.dumps(t.lower()), secs, f"“{t}”")
    def press(self, t, n=0):
        """A real mouse click on the control with these words."""
        js = f"{FIND}({json.dumps(t)},{n})"
        if not self.wait(js, 12, f"a control “{t}”"): raise RuntimeError(f"no control “{t}”")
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
        x, y = self.ev(f"(function(){{var r={js}.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]}})()")
        self.click(x, y); self.clicks += 1; time.sleep(.15)
    def chosen(self, group): return self.ev(f"(function(){{var e=document.querySelector('[role=radiogroup][aria-label={json.dumps(group)}] .on');return e&&e.textContent.trim()}})()")
    def sign_in(self, who):
        self.wait("document.querySelector('.test-in')"); self.fill("Test account", who); self.press("Sign in")
    def restart(self, who=None, path="/teach/"):
        self.note_urls(); self.cdp("Network.clearBrowserCookies"); self.ev("localStorage.clear()")
        self.call("POST", "/url", {"url": "about:blank"}); self.call("POST", "/url", {"url": SITE + path})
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
        p.press("Go to the class"); p.sees("Looks like"); p.wait("document.querySelectorAll('.roster tbody tr').length===3")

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
        p.pick("Looks like", "5"); p.pick("Reading questions", "2"); p.pick("Math questions", "3"); p.pick("Math questions", "4")
        p.press("Supports"); p.press("No timers"); time.sleep(1.2)
        got = [p.chosen(g) for g in ("Looks like", "Reading questions", "Math questions")]
        ok(got == ["5", "2", "4"], f"the drawer shows the three grades: {got}")
        p.shot("drawer-support-1366.png"); p.press("Close")
        ok(p.wait("document.querySelector('.roster .own')&&document.querySelector('.roster .own').textContent.trim()==='3'"), "the roster shows only the mark and the number 3")
        html = p.ev("document.getElementById('main').innerHTML").lower()
        leaks = [w for w in ("math questions", "reading questions", "no timers", "question grade", "untimed", "level") if w in html]
        ok(not leaks, f"nothing in the class page's HTML says which settings or grades: {leaks or 'clean'}")
        api = Person("seed-p12-new"); cid = api("GET", "/teacher/classes")["classes"][0]["id"]
        kid = next(s for s in api("GET", f"/teacher/classes/{cid}/students")["students"] if s["display_name"] == "Maple A.")
        v = api("GET", f"/teacher/classes/{cid}/students/{kid['id']}/settings")["settings"]
        ok((v["appearance_grade"]["value"], v["q_grade_ela"]["value"], v["q_grade_math"]["value"]) == (5, 2, 4), "the server holds looks 5, reading 2, math 4")
        p.shot("roster-1366.png")

        p.press("Settings"); p.pick("Subjects", "Both"); p.press("Open the private panel"); p.pick("Reading questions", "3")
        p.pick("Students with their own settings", "Also clear students' own settings"); p.press("Set all"); ok(p.sees("1 student went back to the class setting"), "“Set all” with “also clear” says how many lost their own")
        p.press("Skills"); fake = p.ev("document.querySelectorAll('.skill').length"); ok(fake > 5, f"{fake} math skills with their codes for the class")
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
    p.call("POST", "/refresh"); p.sees("Open the private panel"); p.press("Open the private panel"); p.press("Skills"); p.pick("Subject", "Reading")
    name = p.ev("[].map.call(document.querySelectorAll('.skill [role=radiogroup]'),e=>e.getAttribute('aria-label')).pop()")
    p.pick(name, "Focus"); p.press("Set all"); ok(p.sees("1 student has focus skills of their own"), "“Set all” says who could not take all focus skills"); p.press("Close")
    p.press("Students"); p.press("Maple A."); p.press("Skills"); p.pick("Subject", "Reading"); ok(p.sees("so it counts as Auto"), "the skill is marked in the student's drawer")
    p.ev("document.querySelector('.over').scrollIntoView({block:'center'})"); p.shot("drawer-over-limit-1366.png")
    p.pick("Sort by", "By standard"); p.shot("drawer-standards-1366.png"); p.press("Close")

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
        to("3"); p.key("ArrowRight"); time.sleep(.8); ok(p.chosen("Looks like") == "4", "a grade changed with the arrow keys")
        p.key("Escape"); ok(p.wait("!document.querySelector('dialog[open]')"), "Escape closes the drawer"); ok(p.wait("document.querySelector('.roster .own')"), "the mark is there")
        to("Settings"); p.key("Enter"); p.sees("Questions in a break"); to("Second try"); p.key("Space"); to("Set all"); p.key("Enter"); ok(p.sees("Saved."), "“Set all” with the keyboard")
        ok(not (e := p.quiet()), f"no console errors {e or ''}")

def errors():
    print("\n== when things go wrong ==")
    person("err", "Ellis E.", "teacher", "approved"); person("errkid", "Rowan E."); person("wrong", "Lee W.", "teacher"); person("kidlost", "Juniper L.")
    api = Person("seed-p12-err"); c = api("POST", "/teacher/classes", {"name": "Trouble Room", "grade": 3}); join("errkid", c["code"])
    with Page() as p:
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
        p.restart("seed-owner"); ok(p.sees("My classes"), "the owner gets the class pages"); p.press("Owner"); ok(p.sees("This page is being built"), "and the link to the owner's page")

STORES = """(async()=>({local:{...localStorage},session:{...sessionStorage},caches:await caches.keys(),idb:(await indexedDB.databases()).map(d=>d.name),sw:(await navigator.serviceWorker.getRegistrations()).length}))()"""
def storage():
    print("\n== names on a projector, and what the browser keeps ==")
    with Page() as p:
        p.sign_in("seed-teacher-1"); p.press("Pinecone Room"); p.sees("Acorn A."); p.press("Hide names"); p.wait("!document.body.innerText.includes('Acorn')")
        ok("Acorn" not in p.ev("document.documentElement.outerHTML") and "Student 1" in p.text(), "“Hide names” takes them out of the page itself"); p.shot("hidden-1366.png")
        during = p.ev(STORES); ok(not re.search("Acorn|Badger|Pinecone|grade", json.dumps(during)), f"kept while signed in: {json.dumps(during)}")
        p.press("Names hidden"); p.sees("Acorn A."); p.press("Acorn A."); p.sees("Private: close")
        p.ev("(function(){var n=Date.now;Date.now=function(){return n()+21*60000}})()"); ok(p.wait("document.body.innerText.includes('Names were covered')", 12), "after 20 idle minutes the names are covered")
        ok("Acorn" not in p.ev("document.documentElement.outerHTML") and not p.ev("!!document.querySelector('dialog[open]')"), "and the private panel is closed"); p.shot("idle-1366.png")
        p.press("Show names"); ok(p.sees("Acorn A."), "“Show names” asks the server first, then shows them")
        p.press("Your account"); p.press("Sign out"); p.sees("Welcome"); after = p.ev(STORES)
        ok(after == {"local": {}, "session": {}, "caches": [], "idb": [], "sw": 0}, f"kept after signing out: {json.dumps(after)}")
        ok(not re.search("Acorn|Pinecone", p.ev("document.documentElement.outerHTML + location.href")), "the page itself is empty too")
        p.ev("history.back()"); time.sleep(1); ok("Acorn" not in p.text(), "“Back” shows nothing")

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
        css = [open(os.path.join(ROOT, f), "rb").read() for f in ("css/tokens.css", "teach/css/teach.css")]; print(f"      CSS: {sum(map(len, css)):,} bytes raw, {sum(len(gzip.compress(c)) for c in css):,} gzip")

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
            p.press("More for Willow B."); snap("menu"); p.press("Move to another class"); snap("move"); p.press("Close")
            p.press(kids[1]["display_name"]); p.sees("Private: close"); p.wait("document.querySelector('.three')"); snap("drawer")
            p.press("Supports"); snap("drawer-supports"); p.press("Skills"); snap("drawer-skills"); p.press("Close")
            p.ev(at + "/settings'"); p.sees("Questions in a break"); snap("settings"); p.press("Santa visits"); snap("settings-draft"); p.press("Open the private panel"); p.pick("Math questions", "2"); snap("class-private"); p.press("Close"); p.press("Cancel")
            p.ev(at + "/setup'"); p.sees("Who can join"); snap("setup"); p.press("New code"); snap("confirm"); p.press("Cancel")
            p.press("Show big"); p.wait("document.querySelector('.show-big[open]')"); snap("showbig")
            ok(p.ev("(function(){var r=document.querySelector('.big-code').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth})()"), f"{w}x{h}: the whole code fits on the screen"); p.press("Close")
            ok(not (e := p.quiet()), f"{w}x{h}: no console errors {e or ''}")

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

PARTS = {"role": role, "flow": flow, "keys": keys, "errors": errors, "storage": storage, "budget": budget, "looks": looks}
def main():
    want = sys.argv[1:] or list(PARTS)
    if any(w not in PARTS for w in want): sys.exit(__doc__)
    os.makedirs(OUT, exist_ok=True)
    subprocess.run(["php", os.path.join(ROOT, "server/bin/flags.php"), "accounts_mode", "optional"], env=dict(os.environ, SNOWDAY_CONFIG=os.path.join(HOME, "config.php")), check=True, stdout=subprocess.DEVNULL)
    clean(); atexit.register(clean)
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

if __name__ == "__main__": main()
