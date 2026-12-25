#!/usr/bin/env python3
"""A parent on the teacher's page (PLAT-80, D115), driven in a real browser against the local server.

Usage:  export SNOWDAY_DEV_NAME=p80
        python3 server/dev.py up && python3 server/dev.py seed
        python3 tools/test_consent.py            all checks, pictures in shots/review/consent/ and four for the owner in shots/review/consent-for-owner/
        python3 tools/test_consent.py start      only these parts (see PARTS at the end)
        python3 server/dev.py down

It makes its own accounts (seed-p80-...) and puts the flags back. The page helpers are those of tools/test_teach.py. Exit 1 when a check fails."""
import atexit, json, os, re, shutil, subprocess, sys, tempfile, time
import requests
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import test_teach as T
from test_teach import FIND, ROOT, SITE, Person, ok, sql

OUT = T.OUT = os.path.join(ROOT, "shots/review/consent")
WHO = "seed-p80-"
MINE = f"(SELECT id FROM users WHERE google_sub LIKE '{WHO}%')"
HOME_WORDS = re.search(r'<h2 id="home-class">.*?</ul>', open(os.path.join(ROOT, "docs/legal-home-class.html"), encoding="utf-8").read(), re.S)[0]
CONFIG = dict(os.environ, SNOWDAY_CONFIG=os.path.join(T.HOME, "config.php"))

CONFIG_FILE = os.path.join(T.HOME, "config.php"); CONFIG_WAS = open(CONFIG_FILE, encoding="utf-8").read()
def opened(yes):
    """The server as it will be when the privacy page has its part (Agreement::isOpen); only a developer's copy knows this setting."""
    text = CONFIG_WAS.replace("return [", "return ['home_classes' => true,", 1).replace("return array (", "return array ('home_classes' => true,", 1) if yes else CONFIG_WAS
    if yes and text == CONFIG_WAS: raise RuntimeError("config.php does not look as expected")
    fd = os.open(CONFIG_FILE, os.O_WRONLY | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as fh: fh.write(text)
    time.sleep(2.2)                                      # PHP looks at a changed file every two seconds
def flags(): return dict(l.split(None, 1) for l in subprocess.run(["php", os.path.join(ROOT, "server/bin/flags.php")], env=CONFIG, capture_output=True, text=True, check=True).stdout.splitlines() if l.strip())
def flag(name, v): subprocess.run(["php", os.path.join(ROOT, "server/bin/flags.php"), name, v], env=CONFIG, check=True, capture_output=True)
def value(text): return sql(text).strip().split("\n")[-1]
def clean():
    sql(f"""DELETE FROM users WHERE auth_type = 'roster' AND id IN (SELECT x.u FROM (SELECT e.user_id u FROM enrollments e JOIN classes c ON c.id = e.class_id WHERE c.owner_user_id IN {MINE}) x);
        DELETE FROM parent_agreements WHERE parent_no IN {MINE}; DELETE FROM classes WHERE owner_user_id IN {MINE}; DELETE FROM domain_rules WHERE note = 'p80 test'; DELETE FROM users WHERE google_sub LIKE '{WHO}%'; DELETE FROM rate_limits;""")
def person(who, name, role="student", approval="approved", at="home.example", home=True):
    adult = role != "student"
    sql(f"""INSERT INTO users (public_id, google_sub, role, role_source, approval, email, email_domain, display_name, created_at) VALUES
        (LEFT(MD5('{WHO}{who}'), 12), '{WHO}{who}', '{role}', '{'question' if adult else 'domain'}', '{approval if adult else 'none'}', {f"'{who}@{at}'" if adult else 'NULL'}, '{at}', '{name}', UTC_TIMESTAMP());
        UPDATE users SET hd = email_domain WHERE google_sub = '{WHO}{who}' AND email_domain <> 'home.example';""")
    if role == "parent" and home: sql(f"INSERT INTO home_openings (user_id, opened_at) SELECT id, UTC_TIMESTAMP() FROM users WHERE google_sub = '{WHO}{who}';")      # the owner opened classes at home for this one (D108)
    if adult: T.no_tour()

class Page(T.Page):
    def __init__(self, who, w=1366, h=768, words=False):
        """words: the privacy page as it will be when classes at home are open, with the part from docs/legal-home-class.html."""
        super().__init__(w, h, "/teach/?blank")
        if words: self.cdp("Page.addScriptToEvaluateOnNewDocument", {"source": "(function(){var f=window.fetch,w=%s;window.fetch=function(u,o){return /privacy\\.html/.test(u)?f(u,o).then(r=>r.text()).then(t=>new Response(t.replace('<h2 id=\"collect\">',function(m){return w+m}).replace('Version 1','Version 2'))):f(u,o)}})()" % json.dumps(HOME_WORDS)})
        self.call("POST", "/url", {"url": SITE + "/teach/"}); self.sign_in(WHO + who)

def start():
    print("\n== a parent whose child is in a school class ==")
    flag("parent_approval", "off"); person("wait", "Dana P.", "parent", "pending")
    with Page("wait") as p:
        ok(p.sees("Parent accounts are not open yet"), "waiting, and parents are switched off: that is said"); t = p.text()
        ok("teacher code" not in t.lower() and "class code generation" not in t, "and nothing about a code that would not work"); p.shot("waiting-closed-1366.png")
    flag("parent_approval", "on")
    with Page("wait") as p: ok(p.sees("You can try the game while you wait") and p.ev(f"!!{FIND}('Unlock')"), "switched on: the box for a code is there"); p.shot("waiting-open-1366.png")
    person("pat", "Pat H.", "parent"); person("tess", "Robin T.", "teacher"); person("kid", "Maple A.")
    pine = Person(WHO + "tess")("POST", "/teacher/classes", {"name": "Pine Room", "grade": 2}); Person(WHO + "kid")("POST", "/me/class/join", {"code": pine["code"]})
    for w, h in T.SIZES:
        with Page("pat", w, h) as p:
            ok(p.sees("Have a look around"), f"{w}: an approved parent without a class is shown around"); t = p.text()
            ok("you have nothing to set up" in t and "Try the game" in t and "Take the tour" in t and not re.search("on the board|three steps|Make a class", t), f"{w}: nothing pushes them to make a class or a code")
            ok(p.ev("[].filter.call(document.querySelectorAll('.btn.main'),e=>e.getClientRects().length).map(e=>e.textContent.trim())") == ["Try the game"], f"{w}: the one main button is the game")
            ok(p.ev("document.documentElement.scrollWidth<=innerWidth"), f"{w}: nothing sticks out"); p.shot(f"start-{w}.png")
            if w != 1366: continue
            p.press("Take the tour"); ok(p.sees("Take one chapter"), "the tour is there"); p.press("My classes"); p.sees("Have a look around")
            ok("do not add a child to a class of your own" in t, "and the pilot's own rule for parents is said"); p.press("New class"); ok(p.sees("only for looking around"), "whoever makes one all the same reads it once more"); p.shot("new-1366.png")
            ok(not p.quiet(), f"no errors in the console {p.quiet()}")
    api = Person(WHO + "pat"); den = api("POST", "/teacher/classes", {"name": "Den Room", "grade": 2})
    try: Person(WHO + "kid")("POST", "/me/class/join", {"code": den["code"]}); ok(False, "the child joined the family class")
    except RuntimeError as e: ok("family_code" in str(e), "the child's try is refused")
    sql(f"INSERT INTO enrollments (class_id, user_id, status, joined_at) SELECT c.id, u.id, 'pending', UTC_TIMESTAMP() FROM classes c, users u WHERE c.public_id = '{den['id']}' AND u.google_sub = '{WHO}kid'")
    with Page("pat") as p:
        p.press("Den Room"); ok(p.sees("Classes at home are not open") and p.ev(f"!{FIND}('Add a child')&&!{FIND}('Read and agree')&&!{FIND}('Let in')"), "closed by the server: nobody can be added, let in or agreed for"); ok(p.ev(f"!!{FIND}('Say no')"), "saying no is possible"); p.shot("home-closed-1366.png")
    opened(True)
    with Page("pat", words=True) as p:
        p.press("Den Room"); p.press("Read and agree"); p.press("I have read this"); p.press("I am the parent or legal guardian"); p.press("I agree, let them in"); ok(p.sees("is in a teacher's class at school and stays there"), "an older request cannot be let in, and the parent reads why"); p.shot("let-in-refused-1366.png"); p.key("Escape")
        p.press("Code and class"); ok(p.sees("1 could not join because they are in a teacher's class at school"), "the class page counts who was turned away, and says why")
    opened(False)
    ok(value(f"SELECT c.name FROM enrollments e JOIN classes c ON c.id = e.class_id JOIN users u ON u.id = e.live_user WHERE u.google_sub = '{WHO}kid'") == "Pine Room", "the child is still in the school class")

def owner_shot(p, name):
    """The page as it is, once more in the folder for the owner."""
    os.makedirs(os.path.join(ROOT, "shots/review/consent-for-owner"), exist_ok=True); p.shot(name); shutil.copy(os.path.join(OUT, name), os.path.join(ROOT, "shots/review/consent-for-owner", name))
def row(who): return value(f"SELECT CONCAT(COUNT(*), ' ', COALESCE(SUM(withdrawn_at IS NOT NULL), 0)) FROM parent_agreements WHERE parent_no IN (SELECT id FROM users WHERE google_sub = '{WHO}{who}')")
def tick(p): p.press("I am the parent or legal guardian")

def agree():
    print("\n== a parent agrees for each child, and takes it back ==")
    opened(True); flag("parent_approval", "on"); sql("INSERT INTO domain_rules (domain, outcome, priority, note, created_at) VALUES ('student.pines.example', 'student', 0, 'p80 test', UTC_TIMESTAMP());")
    person("pat", "Pat H.", "parent", at="pines.example"); person("sam", "Sam O."); api = Person(WHO + "pat")
    with Page("pat", words=True) as p:
        p.sees("Have a look around"); p.press("New class"); p.fill("Class name", "Den Room"); p.pick("Grade", "2"); p.press("Make the class"); ok(p.sees("You agree for each child"), "after making the class: the page of the agreements, no code for the board")
        ok("Show the code" not in p.text() and "class list" not in p.text(), "and no words for a school class"); ok(p.sees("switch picture cards on"), "picture cards are off in a new class: it says where to switch them on")
        p.press("Code and class", 1); p.sees("How students sign in"); p.press("Google and picture cards"); p.sees("both on"); den = api("GET", "/teacher/classes")["classes"][0]; p.press("Students")
        # The notice.
        p.press("Add a child"); ok(p.sees("What Snow Day keeps about your child"), "first the notice"); p.wait("document.querySelector('.policy li')")
        page = HOME_WORDS + requests.get(SITE + "/legal/privacy.html", timeout=30).text; shown = p.ev("document.querySelector('.policy').textContent.replace(/\\s+/g,' ')")
        ok(all(w in shown and w in re.sub(r"<[^>]+>|\s+", lambda m: " " if m[0].isspace() else "", page) for w in ("must read what we collect and agree to it", "Google sign-in details", "Individual answers", "Classmates")), "its words are those of the privacy page")
        ok("OWNER TO" not in shown and "version 2" in p.text(), "without the notes to the owner, and with the version"); ok(p.ev("[].every.call(document.querySelectorAll('.policy a'),a=>/\\/legal\\//.test(a.href)&&a.target==='_blank')"), "its links open the legal pages"); owner_shot(p, "1-the-notice.png")
        p.press("I have read this"); p.press("Next"); ok(p.sees("Type a name"), "a name is needed"); p.fill("Your child's name", "Ivy Fox"); p.press("Next"); p.sees("Your agreement for Ivy F.")
        ok(p.ev(f"{FIND}('I agree, add my child').disabled") and row("pat") == "0 0" and value("SELECT COUNT(*) FROM users WHERE display_name = 'Ivy F.'") == "0", "nothing is stored, and the button waits for the tick"); owner_shot(p, "2-the-agreement-for-one-child.png")
        tick(p); p.press("I agree, add my child"); ok(p.sees("Ivy F. is in the class"), "agreed: the child is in"); ok(row("pat") == "1 0", "one agreement is written down"); p.shot("added-1366.png")
        p.press("Add another child"); p.fill("Your child's name", "Max Fox"); p.press("Next"); p.sees("Your agreement for Max F."); ok(p.ev("!document.querySelector('.tick.agree input').checked"), "the next child needs a tick of its own"); tick(p); p.press("I agree, add my child"); p.sees("Max F. is in the class"); p.press("Print the card"); ok(p.sees("Show the card"), "and the card can be printed"); p.key("Escape")
        # A child with the class code.
        Person(WHO + "sam")("POST", "/me/class/join", {"code": den["code"]}); p.press("Settings"); p.press("Students"); ok(p.sees("Waits for your agreement"), "a child who typed the code waits"); ok("Let everyone in" not in p.text() and p.ev(f"!{FIND}('Let in')"), "and cannot simply be let in"); owner_shot(p, "4-a-child-who-waits.png")
        p.press("Read and agree"); p.sees("typed your class code and waits"); p.press("Read it again"); p.press("I have read this"); tick(p); p.press("I agree, let them in"); ok(p.sees("You agreed for Sam O."), "agreed and let in")
        ok(value(f"SELECT e.status FROM enrollments e JOIN users u ON u.id = e.user_id WHERE u.google_sub = '{WHO}sam'") == "active", "the server says so too"); p.wait("document.querySelectorAll('.home-card .list-row').length===3"); time.sleep(6.5); owner_shot(p, "3-the-list-with-take-back.png")
        # Taking back.
        p.press("Take back the agreement for Ivy F."); p.sees("Nobody can bring it back"); ok(p.ev(f"{FIND}('Take it back and delete').disabled"), "taking back waits for the name"); p.shot("take-back-1366.png"); p.fill("Type Ivy F. to go on", "Ivy F."); p.press("Take it back and delete")
        ok(p.sees("everything in it are deleted"), "taken back, and it says what happened"); ok(value("SELECT COUNT(*) FROM users WHERE display_name = 'Ivy F.'") == "0" and row("pat") == "3 1", "the player is gone, the record stays"); ok(p.sees("1 agreement ended"), "and is on the page, without a name")
        p.press("Take back the agreement for Sam O."); ok(p.sees("The player stays") and "The player you made" not in p.text(), "for a child who came with an account of their own the window says what stays"); p.shot("take-back-class-1366.png"); p.press("Keep it")
        # Names hidden.
        p.press("Hide names"); ok(p.wait("!/Sam O|Max F/.test(document.getElementById('main').innerText)"), "hidden names are hidden here too"); p.press("Take back the agreement"); ok(p.sees("Names are hidden now"), "and no window with a name opens"); p.press("Show names"); p.press("Keep it"); p.sees("Sam O.")
        flag("parent_approval", "off"); p.press("Settings"); p.press("Students"); ok(p.sees("Classes at home are not open") and p.ev(f"!{FIND}('Add a child')"), "parents switched off: no button to add, and the reason"); p.shot("closed-1366.png"); flag("parent_approval", "on")
        ok(not p.quiet(), f"no errors in the console {p.quiet()}")
    for w, h in T.SIZES[1:]:
        with Page("pat", w, h, words=True) as p:
            p.wait("document.querySelector('.class-card')"); p.ev("document.querySelector('.class-card').click()"); p.sees("You agreed on"); ok(p.ev("document.documentElement.scrollWidth<=innerWidth"), f"{w}: nothing sticks out"); p.shot(f"list-{w}.png")
            p.press("Add a child"); p.wait("document.querySelector('.policy li')"); time.sleep(.4); ok(p.ev("(function(){var d=document.querySelector('dialog[open]');return d.scrollWidth<=d.clientWidth+1})()"), f"{w}: the notice fits"); p.shot(f"notice-{w}.png")
    print("\n== an outside account, a policy that does not load, a teacher ==")
    person("out", "Lou H.", "parent"); Person(WHO + "out")("POST", "/teacher/classes", {"name": "Out Room", "grade": 2, "login_mode": "both"})
    with Page("out", words=True) as p:
        p.press("Out Room"); ok(p.sees("only a parent whose own account is from a school") and p.ev(f"!{FIND}('Add a child')"), "a parent with an outside account reads why nobody can be added")
    with Page("pat", words=True) as p:
        p.sees("Den Room"); p.ev("(function(){var f=window.fetch;window.__f=f;window.fetch=function(u,o){return /privacy/.test(u)?Promise.reject(new Error('x')):f(u,o)}})()"); p.press("Den Room"); p.sees("You agreed on"); p.press("Add a child")
        ok(p.sees("The privacy policy did not load") and p.ev(f"{FIND}('I have read this').disabled"), "no policy on the screen: no way on"); p.ev("(function(){window.fetch=window.__f})()"); p.press("Try again"); p.wait("document.querySelector('.policy li')"); ok(not p.ev(f"{FIND}('I have read this').disabled"), "it loads: on")
    person("tess", "Robin T.", "teacher", at="pines.example"); Person(WHO + "tess")("POST", "/teacher/classes", {"name": "Pine Room", "grade": 2, "login_mode": "both"})
    with Page("tess") as p:
        p.press("Pine Room"); ok(p.sees("Paste your class list") and "agree" not in p.text(), "a teacher sees nothing of it"); ok(not any("consent" in u or "agreements" in u for u in p.ev("performance.getEntriesByType('resource').map(e=>e.name)")), "and nothing of it is fetched")

def legal():
    print("\n== the page and the server say the same about classes at home ==")
    with tempfile.TemporaryDirectory() as d:
        shutil.copytree(os.path.join(ROOT, "legal"), d + "/legal"); os.makedirs(d + "/server/src/Classes"); code, page, keep = d + "/server/src/Classes/Agreement.php", d + "/legal/privacy.html", d + "/legal/retention.html"
        shutil.copy(os.path.join(ROOT, "server/src/Classes/Agreement.php"), code)
        def change(f, a, b):
            t = open(f, encoding="utf-8").read(); assert a in t, a; open(f, "w", encoding="utf-8").write(t.replace(a, b, 1))
        def check():
            r = subprocess.run([sys.executable, d + "/legal/check_legal.py"], capture_output=True, text=True); return r.returncode, r.stdout
        ok(check()[0] == 0, "as it is: closed in both")
        change(page, '<h2 id="collect">', HOME_WORDS + '\n<h2 id="collect">'); c, t = check(); ok(c == 1 and "IN_POLICY is false" in t and "is version 1 and Agreement::VERSION is 2" in t and "retention.html has no line" in t, "the part alone in the page: refused, for three reasons")
        change(page, "Version 1", "Version 2"); change(code, "IN_POLICY = false", "IN_POLICY = true"); c, t = check(); ok(c == 1 and "agreement-record" in t and "IN_POLICY" not in t, "without the line in the retention page: still refused")
        change(keep, "</table>", re.search(r'<tr id="agreement-record">.*?</tr>', open(os.path.join(ROOT, "docs/legal-home-class.html"), encoding="utf-8").read(), re.S)[0] + "</table>"); ok(check()[0] == 0, "all of it: accepted")
        shutil.copy(os.path.join(ROOT, "legal/privacy.html"), page); ok(check()[0] == 1, "the server open without the part: refused")

PARTS = {"start": start, "agree": agree, "legal": legal}
def main():
    want = sys.argv[1:] or list(PARTS)
    if any(w not in PARTS for w in want): sys.exit(__doc__)
    os.makedirs(OUT, exist_ok=True); before = flags()
    def back():
        clean(); opened(False)
        for f in ("accounts_mode", "parent_approval", "picture_login", "student_signup"): flag(f, before[f].strip())
    atexit.register(back); flag("accounts_mode", "optional"); flag("student_signup", "pilot"); flag("picture_login", "on")
    for w in want:
        clean()
        try: PARTS[w]()
        except Exception as e: ok(False, f"{w} stopped: {type(e).__name__}: {e}")
    print(f"\n{len(T.bad)} failed" if T.bad else "\nall good"); sys.exit(1 if T.bad else 0)
if __name__ == "__main__": main()
