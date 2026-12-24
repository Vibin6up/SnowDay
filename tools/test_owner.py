#!/usr/bin/env python3
"""The owner's page (/teach/owner/), driven in a real browser against the local server.

Usage:  export SNOWDAY_DEV_NAME=p-16ui
        python3 server/dev.py up && python3 server/dev.py seed
        python3 tools/test_owner.py             all checks, screenshots in shots/review/P-16/
        python3 tools/test_owner.py flow keys   only these parts (door flow people school contract again text cover keys errors kept later budget looks)
        python3 server/dev.py down

It makes its own accounts (seed-p16-...), and at the end removes them and puts the school rules and switches back. New people arrive through
a pretend Google (server/tests/auth/helpers.php), because an address counts only then. Exit 1 when a check fails."""
import atexit, gzip, json, os, re, subprocess, sys, time
import requests
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import shot, test_teach as T
from qa import driver
from test_teach import FIND, SIZES, SITE, Person, ok, sql

ROOT, bad = shot.ROOT, T.bad
T.OUT = os.path.join(ROOT, "shots/review/P-16")
FOR_OWNER = os.path.join(ROOT, "shots/review/P-16-for-owner")
FOR_OWNER_ROOM = os.path.join(ROOT, "shots/review/owner-page-for-owner")
HERE = "/teach/owner/"
SAME = "That code did not work. Check it, or wait for approval."

# ---------- the address bar ----------
# Every address the page ever had, read after each step. A name or an address there would stay in the browser's history.
BAR, FINE = set(), re.compile(re.escape(SITE + HERE) + r"(index\.html)?(\?blank)?(#/(codes|people(/(before|teacher|parent|student))?|school|site)?)?$")
RECORD = "(function(){window.__bar=[];['pushState','replaceState'].forEach(function(k){var f=history[k];history[k]=function(){var r=f.apply(this,arguments);__bar.push(location.href);return r}});addEventListener('hashchange',function(e){__bar.push(e.oldURL,e.newURL)})})()"
class Page(T.Page):
    def look(self):
        try: BAR.update(u for u in self.ev("(window.__bar||[]).splice(0).concat(location.href,document.title)") if "/teach/owner/" in u or "@" in u)
        except Exception: pass
    def call(self, method, path, body=None, **k):
        if self.sid and path in ("/url", "/refresh"): self.look()
        elif self.sid and path == "/timeouts": super().call("POST", "/goog/cdp/execute", {"cmd": "Page.addScriptToEvaluateOnNewDocument", "params": {"source": RECORD}})
        return super().call(method, path, body, **k)
    def press(self, *a): super().press(*a); self.look()
    def key(self, *a): super().key(*a); self.look()
    def close(self):
        if self.sid: self.look()
        super().close()
OWNER_LINK = """[].filter.call(document.querySelectorAll('a,button,[role=menuitem]'),e=>/owner/i.test((e.getAttribute('href')||'')+' '+e.textContent+' '+(e.getAttribute('aria-label')||''))).map(e=>e.textContent.trim())"""

# The answer gets lost on the way back: the server has done it, the page is never told. For the next call that changes something.
LOSE = "window.__f=window.__f||window.fetch,window.__lose=1,window.fetch=function(u,o){var go=__f(u,o);if(!window.__lose||!o||o.method==='GET')return go;__lose=0;return go.then(function(){throw new TypeError('gone')})},1"
SENT = "window.__s=window.__s||window.fetch,window.__sent=[],window.fetch=function(u,o){if(o&&o.method!=='GET')__sent.push([o.method,String(u).replace(/^.*api.v1/,''),JSON.parse(o.body||'{}')]);return __s(u,o)},1"

# ---------- the server side ----------
ARRIVE = r"""require getenv('SD_ROOT') . '/server/tests/auth/helpers.php';
$values = require test_config_path(); $dir = sys_get_temp_dir() . '/snowday-p16-' . bin2hex(random_bytes(6)); mkdir($dir, 0700);
register_shutdown_function(static function () use ($dir): void { exec('rm -rf ' . escapeshellarg($dir)); });
$g = new PretendGoogle('k1');
file_put_contents("$dir/config.php", '<?php return ' . var_export(['google_client_id' => CLIENT_ID, 'google_keys' => $g->keySet()] + $values, true) . ';');
$site = test_server("$dir/config.php"); $out = [];
foreach (json_decode(stream_get_contents(STDIN), true) as $p) {
    $b = new Browser("$site/api/v1"); [$first, $last] = explode(' ', $p['name'], 2);
    $r = $b->google($g, ['sub' => 'seed-p16-' . $p['id'], 'email' => $p['email'], 'hd' => $p['hd'], 'given_name' => $first, 'family_name' => $last]);
    if (($r['json']['state'] ?? '') === 'needs_role' && $p['says']) { $r = $b->call('POST', '/auth/role', ['answer' => $p['says'], 'adult' => true, 'consent_version' => 1]); }
    $out[] = $r['json'];
}
echo json_encode($out);"""
def arrive(who, name, says="teacher", at="school.example", hd=True):
    """The first sign-in of somebody new. Returns the server's last answer."""
    person = {"id": who, "name": name, "email": f"{who}@{at}", "hd": at if hd is True else hd, "says": says}
    r = subprocess.run(["php", "-r", ARRIVE], input=json.dumps([person]), capture_output=True, text=True, env=dict(os.environ, SD_ROOT=ROOT), timeout=60)
    return json.loads(r.stdout)[0]
def role_of(answer): return answer.get("state") == "signed_in" and (answer["me"]["user"]["role"], answer["me"]["user"]["approval"])
def refused(work):
    """The status and code a call was refused with, or None when it went through."""
    try: work(); return None
    except RuntimeError as e: m = re.search(r": (\d{3}) .*?'code': '(\w+)'", str(e)); return (int(m[1]), m[2]) if m else str(e)
row = lambda q: sql(q + ";").strip()
def audits(action): return int(row(f"SELECT COUNT(*) FROM audit_log WHERE action = '{action}'").split()[-1])
def uid(who): return row(f"SELECT public_id FROM users WHERE google_sub = 'seed-p16-{who}'").split()[-1]
def flag(name, v): subprocess.run(["php", os.path.join(ROOT, "server/bin/flags.php"), name, v], env=dict(os.environ, SNOWDAY_CONFIG=os.path.join(T.HOME, "config.php")), check=True, stdout=subprocess.DEVNULL)
OWNER = "(SELECT id FROM users WHERE google_sub = 'seed-owner')"
def stale(): sql(f"UPDATE sessions SET elevated_until = NULL WHERE user_id = {OWNER};")     # as if 10 minutes had passed
class Owner:
    """The owner through the API, signed in once: the server keeps ten sessions of one account, and the page needs its own."""
    who = None
    def __call__(self, *a):
        try: return (self.who or self.new())(*a)
        except RuntimeError as e:
            if "sign_in_again" not in str(e) and "not_signed_in" not in str(e): raise
            return self.new()(*a)
    def new(self): self.who = Person("seed-owner"); return self.who
def clean():
    mine = "(SELECT id FROM users WHERE google_sub LIKE 'seed-p16-%')"
    sql(f"DELETE FROM classes WHERE owner_user_id IN {mine}; DELETE FROM users WHERE google_sub LIKE 'seed-p16-%'; DELETE FROM teacher_codes; DELETE FROM role_preassignments; DELETE FROM domain_rules; DELETE FROM schools; DELETE FROM rate_limits;")
    flag("student_signup", "pilot"); flag("parent_approval", "off")

def known():
    """school.example is a staff ending of the owner's school whose teachers still ask and wait: then one press approves them (test_pilot.py has the others)."""
    Person("seed-owner")("POST", "/owner/domain-rules", {"domain": "school.example", "outcome": "staff", "confirm": True})
def owner_page(w=1366, h=768, to="", **more):
    p = Page(w, h, HERE + ("#/" + to if to else ""), **more); p.sign_in("seed-owner"); p.sees("Private page"); return p
def goto(p, to, sign): p.ev(f"location.hash='#/{to}'"); p.sees(sign)
def dialog(p): return p.ev("!!document.querySelector('dialog[open]')")
def gone(p, words, secs=12): return p.wait(f"!document.getElementById('main').innerText.includes({json.dumps(words)})", secs, f"“{words}” to go away")

# ---------- the parts ----------
def door():
    print("\n== who gets in ==")
    page = os.path.join(ROOT, "teach/owner/index.html"); links = re.findall(r'(?:href|src)="([^"#]+)"', open(page, encoding="utf-8").read()); lost = [x for x in links if not os.path.isfile(os.path.join(os.path.dirname(page), x))]
    ok(len(links) > 8 and not lost and "<base" not in open(page, encoding="utf-8").read(), f"every link of the page counts from its own folder, as tools/make_web.py reads them {lost or ''}")
    arrive("wait", "Sky Winter")
    secret = re.compile("Needs you|Approve|Teacher codes|Site settings|owner@example|Private page")
    with Page() as p:
        p.sign_in("seed-teacher-1"); p.sees("Pinecone Room"); p.press("Your account"); time.sleep(.3); link = p.ev(OWNER_LINK); ok(not link and p.ev("!!document.querySelector('[role=menu]')"), f"a teacher sees no link to the owner's page, also not in the account menu {link or ''}")
    with Page(path=HERE) as p:
        p.wait("document.querySelector('.test-in')"); ok(not secret.search(p.ev("document.body.innerHTML")), "signed out: only the sign-in"); p.shot("signin-1366.png")
        ok(p.ev("[document.querySelector('[rel=icon]').href,document.baseURI]") == [SITE + "/teach/img/icon.svg", SITE + "/teach/"], "the tab's icon and the base are where they should be")
        ok("Keep me signed in" not in p.text(), "no “Keep me signed in” for the owner")
        for who, sign, end in (("seed-teacher-1", "your page", "/teach/"), ("seed-p16-wait", "your page", "/teach/"), ("seed-student-001", "the game", "/")):
            p.restart(who, HERE); p.sees("only for the person who runs Snow Day")
            files = p.ev("performance.getEntriesByType('resource').map(e=>e.name).filter(n=>/owner-/.test(n)&&!/owner-(main|door)/.test(n))")
            asked = p.ev("performance.getEntriesByType('resource').map(e=>e.name).filter(n=>/api.v1.owner/.test(n))")
            ok(not secret.search(p.ev("document.body.innerHTML")) and not files and not asked, f"{who}: nothing of the owner's page, its files or its calls {files + asked or ''}")
            if who == "seed-teacher-1": p.shot("not-you-1366.png")
            ok(p.wait(f"location.pathname==={json.dumps(end)}", 12), f"{who} is taken to {sign}")
    for who in ("seed-teacher-1", "seed-p16-wait", "seed-student-001"):
        a = Person(who); got = {refused(lambda: a(m, path, b)) for m, path, b in (("GET", "/owner/pending", None), ("POST", "/owner/users/find", {}), ("GET", "/owner/teacher-codes", None), ("POST", "/owner/teacher-codes", {}), ("GET", "/owner/domain-rules", None), ("PUT", "/owner/flags", {"student_signup": "open"}), ("PATCH", f"/owner/users/{uid('wait')}", {"approval": "approved"}))}
        ok(got == {(403, "forbidden")}, f"{who}: the server refuses every owner call {got}")
    r = requests.get(SITE + "/api/v1/owner/pending", timeout=20); ok(r.status_code == 401, "signed out: 401")

def flow():
    print("\n== waiting, approved, denied, and codes ==")
    clean()
    with owner_page() as p:
        p.refused("422", r"owner/teacher-codes", "a note with an address, 900 people, a school without its ending")
        ok(p.sees("Nobody is waiting"), "the empty state"); time.sleep(.5); p.shot("home-empty-1366.png")
        seen = p.ev("performance.getEntriesByType('resource').map(e=>e.name).filter(n=>/users.find/.test(n))"); ok(not seen, "the first page fetches nobody's record to count them")
        known(); arrive("robin", "Robin Teal"); arrive("kit", "Kit Moss"); arrive("dana", "Dana Pine", "parent", "home.example", None); arrive("lee", "Lee Frost")
        p.call("POST", "/refresh"); p.sees("Robin T."); ok("robin@school.example" in p.text() and "SAYS: TEACHER" in p.text().upper(), "name, address and what they said"); p.shot("home-waiting-1366.png")
        ok(p.ev(f"{FIND}('Approve as parent: Dana P.').disabled") and "Approving parents is switched off" in p.text(), "parents are off: the button says so, and has the switch beside it"); p.press("Switch it on"); p.sees("Approving parents"); time.sleep(.6); p.shot("parents-switch-1366.png"); p.key("Escape"); time.sleep(.3)
        if dialog(p): p.press("OK")

        p.press("Approve as teacher: Robin T."); ok(p.sees("Robin T. is approved as a teacher"), "approved with one click"); gone(p, "robin@school.example")
        robin = Person("seed-p16-robin"); c = robin("POST", "/teacher/classes", {"name": "Robin Room", "grade": 3}); ok(re.fullmatch(r"\w{3}-\w{3}", c["code"]) is not None, "BY APPROVAL: waiting, then a class with a working code")

        p.press("Deny: Lee F."); p.sees("Lee F. was denied"); gone(p, "lee@school.example"); ok(Person("seed-p16-lee")("GET", "/teacher/approval")["approval"] == "revoked", "denied")
        p.press("Undo"); ok(p.sees("lee@school.example") and Person("seed-p16-lee")("GET", "/teacher/approval")["approval"] == "pending", "undo: Lee waits again")
        p.press("Deny: Lee F."); p.sees("Lee F. was denied")

        flag("parent_approval", "on"); p.call("POST", "/refresh"); p.sees("Dana P."); p.press("Approve as parent: Dana P."); p.sees("Dana P. is approved as a parent")
        dana = Person("seed-p16-dana"); ok(refused(lambda: dana("POST", "/teacher/classes", {"name": "Kitchen Table", "grade": 2})) == (403, "home_not_open"), "parents are on: a parent is approved, looks and tries, and has no class (D115)")
        Person("seed-owner")("PATCH", f"/owner/users/{uid('dana')}", {"home_classes": True}); ok(dana("POST", "/teacher/classes", {"name": "Kitchen Table", "grade": 2})["code"], "until the owner opens classes at home for this one (D108)")
        flag("parent_approval", "off")

        # by code
        goto(p, "codes", "No codes yet"); p.shot("codes-empty-1366.png"); p.press("Make your first code"); p.fill("A note for yourself", "for Mrs. Lee"); p.shot("codes-make-1366.png"); p.press("Make the code")
        p.sees("Your new code"); code = p.ev("document.querySelector('.fresh-code .code').textContent"); text = p.ev("document.getElementById('mail-text').value"); time.sleep(.3); p.shot("codes-fresh-1366.png")
        ok(re.fullmatch(r"T-\w{4}-\w{4}", code) is not None and code in text and SITE + "/teach/" in text, f"shown once, with an email text that has the code and this site's own address")
        p.key("Escape"); time.sleep(.2); ok(dialog(p), "Escape does not throw the code away"); p.press("I saved it"); p.sees("for Mrs. Lee")
        ok(code not in p.ev("document.documentElement.outerHTML") and code[-4:] in p.text(), "afterwards only its last four signs are left")
        ok(p.ev("import('/teach/js/state.js').then(m=>JSON.stringify(m.S,(k,v)=>typeof v==='function'?null:v))").count(code) == 0, "and the page's memory has forgotten it")
        goto(p, "", "Needs you"); goto(p, "codes", "for Mrs. Lee"); time.sleep(.4); ok(not dialog(p) and code not in p.text(), "coming back does not show it again")
        with Page() as t:
            t.sign_in("seed-p16-kit"); t.sees("Enter teacher code"); t.fill("Teacher code", code); t.press("Unlock"); ok(t.sees("Your class is three steps away"), "BY CODE: the teacher types it on their own page")
        kit = Person("seed-p16-kit"); ok(kit("POST", "/teacher/classes", {"name": "Kit Room", "grade": 1})["code"], "and has a working class")

        # every bad code: one message there, the reason here
        arrive("bad", "Bo Birch"); old = Person("seed-owner")("POST", "/owner/teacher-codes", {"label": "the old one"}); stop = Person("seed-owner")("POST", "/owner/teacher-codes", {"label": "the stopped one"})
        sql(f"UPDATE teacher_codes SET expires_at = UTC_TIMESTAMP() - INTERVAL 1 DAY WHERE id = {int(old['teacher_code']['id'])};")
        p.call("POST", "/refresh"); p.sees("the stopped one"); p.press(f"Stop the code ending in {stop['teacher_code']['ends_with']}"); p.sees("Stop this code?"); p.shot("codes-stop-1366.png"); p.press("Stop the code"); p.sees("The code is stopped")
        with Page() as t:
            t.refused("404", "teacher/redeem-code", "codes that do not work any more")
            t.sign_in("seed-p16-bad"); t.sees("Enter teacher code"); heard = {}
            for what, c in (("used up", code), ("too old", old["code"]), ("stopped", stop["code"]), ("wrong", "T-AAAA-AAAA")):
                t.ev("document.querySelector('.code-box .error')&&document.querySelector('.code-box .error').remove()"); t.fill("Teacher code", c); t.press("Unlock"); t.sees(SAME); heard[what] = t.ev("document.querySelector('.code-box').innerText")
            ok(len(set(heard.values())) == 1, f"used up, too old, stopped and wrong: one identical message ({SAME})")
        text = p.ev("document.getElementById('main').innerText"); ok(all(w in text for w in ("Used up", "Too old", "Stopped")) and "Used 1 of 1" in text, "the owner's list says which is which")
        p.press("Who used it"); ok(p.sees("kit@school.example"), "and who used the code"); time.sleep(.3); p.shot("codes-list-1366.png")
        p.press("Kit M."); p.sees("with a teacher code"); p.press("Close")

        # the form's own answers, a code for several people and one for a school
        p.press("Make a code"); p.fill("A note for yourself", "write to a@school.example"); p.press("Make the code"); ok(p.sees("Leave email addresses out of notes"), "an address in a note is refused in plain words")
        p.fill("A note for yourself", "Staff meeting"); p.pick("How many people?", "More than one"); p.fill("At most", "900"); ok(p.sees("strangers get in too") and p.ev(f"{FIND}('Make the code').disabled"), "a code for many that anyone may use: a clear warning, and a tick first"); time.sleep(.2); p.shot("codes-risky-1366.png"); p.press("I understand"); p.press("Make the code"); ok(p.sees("Type a number from 2 to 500"), "too many people")
        p.fill("At most", "20"); p.pick("Who may use it?", "One school"); p.press("Make the code"); p.sees("Type the school's ending"); p.shot("codes-errors-1366.png"); p.fill("The school's ending", "school.example"); p.pick("How long does it work?", "7 days"); p.press("Make the code"); p.sees("Your new code"); p.press("I saved it")
        ok(p.sees("Only for accounts at school.example") and "Used 0 of 20" in p.text(), "a code for 20 people of one school")
        ok(not (e := p.quiet(("404", "409", "422"))), f"no console errors {e or ''}")

def people():
    print("\n== people ==")
    clean()
    arrive("ana", "Ana Lake"); arrive("cleo", "Cleo Reed"); me = Person("seed-owner")
    for w in ("ana", "cleo"): me("POST", f"/owner/pending/{uid(w)}/approve")
    with owner_page(to="people") as p:
        p.refused("409", r"owner/preassignments", "an address that is there already")
        p.sees("Show more"); p.shot("people-1366.png"); n = p.ev("document.querySelectorAll('.people tbody tr').length"); p.press("Show more"); ok(p.wait(f"document.querySelectorAll('.people tbody tr').length>{n}"), "more on request")
        ok("@" not in " ".join(p.ev("[].filter.call(document.querySelectorAll('.people tbody tr'),r=>/Student/.test(r.innerText)).map(r=>r.innerText)")), "no student has an address on this page")
        p.fill("Name or email", "ana@school.example"); p.key("Enter"); p.wait("document.querySelectorAll('.people tbody tr').length===1"); ok("Ana L." in p.text(), "an adult by address")
        p.fill("Name or email", ""); p.fill("Class name", "Pinecone"); p.press("Find"); ok(p.wait("document.querySelectorAll('.people tbody tr').length===26"), "a class: 25 students and their teacher")
        p.fill("Name or email", "Acorn"); p.key("Enter"); p.wait("document.querySelectorAll('.people tbody tr').length===1"); p.press("Acorn A."); p.sees("Pinecone Room"); time.sleep(.3)
        ok(not re.search(r"@|(?i:grade|level|math|ela\b)", p.text()), "a student: no address, no grade, no level"); p.shot("person-student-1366.png")
        p.press("Change the role"); p.pick("Role", "Teacher"); ok(p.sees("The teacher must take them out first") and p.ev(f"{FIND}('Change the role').disabled"), "a student in a class: said before trying"); p.press("Cancel"); p.press("Close")
        p.fill("Class name", ""); p.fill("Name or email", "Owner S."); p.key("Enter"); p.wait("document.querySelectorAll('.people tbody tr').length===1"); p.press("Owner S."); p.sees("This is the owner's account")
        ok(p.ev("document.querySelectorAll('dialog[open] .dialog-body button').length") == 0, "the owner's account has no controls"); p.shot("person-owner-1366.png"); p.press("Close")

        p.fill("Name or email", "ana@"); p.key("Enter"); p.wait("document.querySelectorAll('.people tbody tr').length===1"); p.press("Ana L."); p.sees("Change the role"); time.sleep(.3); p.shot("person-1366.png")
        opts = p.ev("[].map.call(document.querySelectorAll('dialog[open] option'),o=>o.textContent)"); p.press("Change the role"); picks = p.ev("[].map.call(document.querySelectorAll('[role=radiogroup] label'),o=>o.textContent.trim())"); ok("Owner" not in picks + opts, f"nobody can be made an owner: {picks}")
        a1, a2 = Person("seed-p16-ana"), Person("seed-p16-ana")
        p.pick("Role", "Student"); p.sees("Their email address is deleted"); ok("ana@school.example" in p.text(), "so does “Change the role”"); p.shot("person-role-1366.png"); p.press("Cancel")
        p.press("Pause"); p.sees("Pause this account?"); ok("ana@school.example" in p.text() and "TEACHER" in p.text().upper(), "the question names the address and the role"); p.shot("person-pause-1366.png"); p.press("Pause"); p.sees("Ana L. is paused"); ok(refused(lambda: a1("GET", "/teacher/classes")) == (401, "not_signed_in"), "paused: the teacher's next call is refused")
        ok(refused(lambda: Person("seed-p16-ana")) == (403, "account_suspended"), "and signing in too"); p.press("Restore"); p.sees("can sign in again"); a1, a2 = Person("seed-p16-ana"), Person("seed-p16-ana"); ok(a1("GET", "/teacher/classes")["may_create"], "restored")
        p.press("Sign out"); ok("ana@school.example" in p.text(), "so does “Sign out everywhere”"); p.press("Sign out everywhere"); p.sees("is signed out everywhere"); ok({refused(lambda: x("GET", "/me")) for x in (a1, a2)} == {(401, "not_signed_in")}, "signed out on both computers"); Person("seed-p16-ana")
        p.ev("(function(){var s=document.querySelector('dialog[open] select');s.value='3';s.dispatchEvent(new Event('change',{bubbles:true}))})()"); p.sees("can have 3 classes"); ok(Person("seed-p16-ana")("GET", "/teacher/approval")["class_limit"] == 3, "most classes: 3")
        p.press("Take it back"); ok("ana@school.example" in p.text(), "so does “Take it back”"); p.press("Take it back"); p.sees("is not approved any more"); p.press("Undo"); ok(p.sees("May make classes and class codes"), "approval taken back, and undone")
        p.press("Change the role"); p.pick("Role", "Parent"); p.sees("They wait on your list"); p.press("Change the role"); p.sees("is a parent now"); ok(role_of({"state": "signed_in", "me": Person("seed-p16-ana")("GET", "/me")}) == ("parent", "pending"), "teacher to parent while parents are off: waits"); p.press("Undo"); time.sleep(.6)
        p.press("Change the role"); p.pick("Role", "Student"); p.press("Change the role"); p.sees("is a student now"); ok(row("SELECT CONCAT(role, IFNULL(email, '-none')) FROM users WHERE google_sub = 'seed-p16-ana'").endswith("student-none"), "teacher to student: the address is gone")
        ok(p.wait("!document.querySelector('dialog[open]').innerText.includes('@')"), "from the page too"); p.press("Change the role"); p.pick("Role", "Teacher"); p.press("Change the role"); p.sees("is a teacher now"); ok(role_of({"state": "signed_in", "me": Person("seed-p16-ana")("GET", "/me")}) == ("teacher", "approved"), "and back, approved right away"); p.press("Close")
        Person("seed-p16-cleo")("POST", "/teacher/classes", {"name": "Cleo Room", "grade": 2}); p.fill("Name or email", "cleo@"); p.key("Enter"); p.wait("document.querySelector('.people tbody').innerText.includes('Cleo')"); p.press("Cleo R."); p.sees("Cleo Room"); p.press("Change the role"); p.pick("Role", "Student"); ok(p.sees("They must delete them first"), "a teacher with a class cannot become a student"); p.press("Cancel"); p.press("Close")

        # before the first sign-in
        goto(p, "people/before", "Waiting for their first sign-in"); p.fill("Their email address", "nope"); p.press("Save"); p.sees("Write one whole email address"); p.fill("Their email address", "morgan@school.example"); p.shot("before-1366.png"); p.press("Save"); ok(p.sees("mo…@school.example"), "a hint, not the address")
        ok("morgan@" not in p.ev("document.documentElement.outerHTML+[].map.call(document.querySelectorAll('input'),i=>i.value).join()"), "the typed address is gone from the page"); ok(not re.search("morgan|6D6F7267616E", row("SELECT CONCAT_WS(' ', email_hint, role, HEX(email_hmac)) FROM role_preassignments")), "and is not in the database")
        ok(role_of(arrive("morgan", "Morgan Hill", None)) == ("teacher", "approved"), "signing in as that address: an approved teacher, no question")
        p.fill("Their email address", "cleo@school.example"); p.press("Save"); p.sees("Somebody already signed in with this address"); p.press("Open that account"); ok(p.sees("Cleo Room"), "an address that has an account leads to it"); p.press("Close")
        p.fill("Their email address", "pip@school.example"); p.pick("They are a", "Student"); p.press("Save"); p.sees("Student · Kept until"); time.sleep(.3); p.shot("before-list-1366.png"); p.press("Remove @school.example"); p.press("Remove"); ok(p.sees("The addresses you add show up here"), "removed")
        ok(not (e := p.quiet(("404", "409", "422"))), f"no console errors {e or ''}")

FORBIDDEN = re.compile(r"(?i)\b(domain|rules?|regular expression|fingerprint|fence|pattern|flags\.php|whitelist)\b")
def plain(p, what): said = p.ev("document.body.innerText"); found = sorted(set(m[0] for m in FORBIDDEN.finditer(said))); ok(not found, f"{what}: plain words {found or ''}")
def add_students(p, ending, shared="No, only students"):
    p.wait("document.querySelector('.ending-card.student')")
    if not p.ev("[].some.call(document.querySelectorAll('.ending-card.student input'),e=>e.type==='text')"): p.press("Add another ending")
    p.fill("After the @ for students", ending)
    if shared: p.pick("Do teachers use this ending too?", shared)
    p.press("Add student addresses")
def school():
    print("\n== school emails ==")
    clean()
    with owner_page() as p:
        ok(p.sees("Students can't sign in yet"), "the first page says what is missing, in plain words"); plain(p, "home"); p.press("Add student addresses"); p.sees("What comes after the @ in your students' school email?"); time.sleep(.3); p.shot("school-empty-1366.png"); plain(p, "school emails, empty")
        ok("What comes after the @ for your teachers and staff?" in p.text() and "They become teachers without waiting for you" in p.text() and "when the word “student” is in the ending" in p.text(), "two questions, and the sentence that many schools need nothing")
        ok(arrive("early", "Early Bird", None, "student.myschool.example", "myschool.example").get("error", {}).get("code") == "domain_blocked", "before: a student is turned away")
        add_students(p, "not a school"); ok(p.sees("Write it like myschool.example"), "a wrong ending"); add_students(p, "student.myschool.example", None)
        ok(p.sees("Saved. New people at @student.myschool.example are students"), "the students' ending, from the empty screen"); a = arrive("kid", "Juni Snow", None, "student.myschool.example", "myschool.example"); ok(role_of(a) == ("student", "none"), "a new address there becomes a student")
        ok(row("SELECT IFNULL(email, 'none') FROM users WHERE google_sub = 'seed-p16-kid'").endswith("none"), "without a stored address"); time.sleep(.3); p.shot("school-one-1366.png"); plain(p, "school emails, one ending")
        p.press("Add another ending"); p.ev("document.querySelector('.ending-card.student input').focus()"); p.type("myschool.example"); p.press("Add student addresses"); ok(p.sees("Answer the question about teachers first"), "it always asks whether teachers use the ending too")
        p.pick("Do teachers use this ending too?", "Yes"); p.press("Add student addresses"); ok(p.sees("every new teacher with this ending would become a student"), "yes: a warning first"); time.sleep(.2); p.shot("school-shared-1366.png"); n = len(Person("seed-owner")("GET", "/owner/domain-rules")["rules"]); ok(n == 1, "and nothing is saved yet")
        p.pick("Do teachers use this ending too?", "Yes, but students have numbers"); ok(p.sees("Everybody else there is asked who they are") and "would become" not in p.text(), "“numbers”: no wrong warning"); p.press("Add student addresses"); ok(p.sees("Only numbers @myschool.example"), "saved: only numbers")
        ok(role_of(arrive("77001", "Num Ber", None, "myschool.example")) == ("student", "none"), "a number there is a student"); ok(arrive("ula", "Ula Fern", None, "myschool.example").get("state") == "needs_role", "and a name there is asked")
        p.press("Remove numbers@myschool.example"); p.press("Remove it"); p.sees("is removed"); p.press("Undo"); ok(p.sees("Only numbers @myschool.example"), "removed, and back with undo"); p.press("Remove numbers@myschool.example"); p.press("Remove it"); gone(p, "Only numbers")
        p.press("Remove @student.myschool.example"); ok(p.sees("Without it, no new student can sign in"), "removing the last student ending warns"); time.sleep(.2); p.shot("school-remove-1366.png"); p.press("Cancel")
        p.press("Open to every school"); p.sees("Open sign-up to every school?"); time.sleep(.2); p.shot("school-fence-1366.png"); p.press("Open to every school"); ok(p.sees("Who may sign up now: every school") and Person("seed-owner")("GET", "/owner/flags")["flags"]["student_signup"] == "open", "sign-up opens"); p.press("Undo"); ok(p.sees("only my school"), "and closes with undo")
        goto(p, "site", "Earning speed"); t = p.text(); ok("They cannot make a class, unless you open that" in t and "Ask the person" not in t, "site settings: what each means, and nobody else is asked"); plain(p, "site settings"); p.ev("document.querySelector('.by-hand summary').click()"); ok(p.sees("php ~/snowday-app/bin/flags.php accounts_mode off"), "a switch this page cannot change: the exact line to copy"); p.ev("document.querySelector('.by-hand summary').click()"); time.sleep(.3); p.shot("site-1366.png")
        ok(not (e := p.quiet(("404", "409", "422"))), f"no console errors {e or ''}")

def contract():
    print("\n== endings that meet people and each other, teachers who waited, switches ==")
    clean(); me = Owner()
    for who, name, says in (("ada", "Ada Reed", "teacher"), ("ben", "Ben Ross", "teacher"), ("wes", "Wes Hart", "teacher"), ("mia", "Mia Dunn", "teacher"), ("ron", "Ron Pike", "teacher"), ("pia", "Pia Lund", "parent"), ("dee", "Dee Nash", "teacher")): arrive(who, name, says, "myschool.example")
    for who in ("ada", "ben"): me("POST", f"/owner/pending/{uid(who)}/approve")
    me("POST", f"/owner/pending/{uid('dee')}/deny"); rules = lambda: me("GET", "/owner/domain-rules")["rules"]
    with owner_page() as p:
        p.refused("409", r"owner/domain-rules", "the server asks before two rules meet")
        p.refused("403", r"owner/domain-rules/\d+/waiting-teachers/approve", "the sign-in is older than 10 minutes")
        n = me("GET", "/owner/summary"); p.wait("document.querySelector('.numbers')"); shown = p.ev("[].map.call(document.querySelectorAll('.number b'),e=>+e.textContent)")
        ok(shown == [n["people"]["teachers"], n["people"]["parents"], n["people"]["students"], n["classes"]["active"], n["signed_in_today"]["students"]], f"the numbers are the server's: {shown}")
        ok(not p.ev("performance.getEntriesByType('resource').some(e=>/users.find/.test(e.name))"), "and nobody's record is fetched for them")
        goto(p, "school", "What comes after"); p.ev(SENT); add_students(p, "myschool.example"); ok(p.sees("Already here with this ending: 2 teachers, 4 adults who wait for you, 1 adult you denied"), "“only students”, but adults are there: it says how many"); time.sleep(.3); p.shot("contract-overlap-1366.png"); plain(p, "a question")
        ok(not rules(), "nothing is saved before the yes"); arrive("zed", "Zed Vane", "teacher", "myschool.example"); p.press("Save it anyway"); ok(p.sees("5 adults who wait for you") and not rules(), "somebody came meanwhile: the yes was for something else, so it asks again")
        p.press("Save it anyway"); ok(p.sees("Saved. New people at @myschool.example") and len(rules()) == 1, "then it is saved")
        p.press("Change @myschool.example"); p.fill("After the @ for students", "student.myschool.example"); p.ev("__sent.length=0,1"); p.press("Save"); p.sees("Saved. New people at @student.myschool.example"); ok([x[0] for x in p.ev("__sent")] == ["PATCH"] and len(rules()) == 1, "a change is one call: nothing is removed first")
        # The answer gets lost: never a list that may be wrong
        p.press("Change @student.myschool.example"); p.fill("After the @ for students", "pupils.myschool.example"); p.ev(LOSE); p.press("Save"); ok(p.sees("we do not know if it was saved"), "the answer got lost: it says so"); p.press("Cancel"); ok(p.sees("@pupils.myschool.example"), "the list is asked for by itself, and is the server's")
        p.press("Remove @pupils.myschool.example"); p.ev(LOSE); p.press("Remove it"); p.sees("cannot be reached"); p.press("Cancel"); gone(p, "@pupils.myschool.example"); ok(not rules(), "removed although the answer was lost: the ending is not shown any more")

        add_students(p, "student.myschool.example"); p.sees("Saved. New people at @student.myschool.example"); p.fill("After the @ for teachers", "student.myschool.example"); p.press("Add teacher addresses"); ok(p.sees("One ending cannot be for both") and p.ev(f"!{FIND}('Save it anyway')&&!{FIND}('Yes, let')"), "one ending for both: never, and no button to do it all the same"); time.sleep(.2); p.shot("contract-never-1366.png")
        me("POST", "/owner/domain-rules", {"domain": "oaks.example", "outcome": "student", "local_pattern": "\\d+"}); p.fill("After the @ for teachers", "oaks.example"); p.press("Add teacher addresses"); ok(p.sees("numbers@oaks.example is on your students' list") and p.ev(f"!{FIND}('Save it anyway')&&!{FIND}('Yes, let')"), "also when only the numbers there are students"); time.sleep(.2); p.shot("contract-never-numbers-1366.png")
        p.press("Add another ending"); p.fill("After the @ for students", "student.myschool.example"); p.pick("Do teachers use this ending too?", "No, only students"); p.press("Add student addresses"); ok(p.sees("is on your list already: new people there are students"), "the same twice: it says what is there"); p.press("Cancel")
        p.fill("After the @ for teachers", "k12students.example"); p.press("Add teacher addresses"); ok(p.sees("This looks like a student ending") and p.ev(f"!!{FIND}('Save it anyway')"), "“student” in a teachers' ending: a clear warning"); time.sleep(.2); p.shot("contract-says-student-1366.png")
        me("POST", "/owner/domain-rules", {"domain": "pines.example", "outcome": "student"}); p.fill("After the @ for teachers", "staff.pines.example"); p.press("Add teacher addresses"); ok(p.sees("This ending meets others on your list") and "@staff.pines.example counts" in p.text() and "@pines.example: new people there are students" in p.text(), "two endings that meet: which one counts"); time.sleep(.2); p.shot("contract-meets-1366.png"); plain(p, "every reason")

        p.fill("After the @ for teachers", "myschool.example"); p.press("Add teacher addresses"); ok(p.sees("Everybody who signs in with @myschool.example and says “teacher” gets in at once"), "a teachers' ending always asks first"); p.press("Yes, let them in"); p.sees("Teachers who are waiting already"); time.sleep(.4)
        t = p.text(); ok(all(w in t for w in ("wes@myschool.example", "mia@myschool.example", "ron@myschool.example", "zed@myschool.example")) and not re.search("Pia|Dee|Ada", t), "who waited already: the teachers, no parent, nobody denied, nobody approved"); ok(p.ev("[].every.call(document.querySelectorAll('.waited input'),i=>i.checked)") and p.ev(f"!!{FIND}('Approve these 4')"), "all ticked, with their number on the button"); p.shot("contract-waited-1366.png")
        ok(Person("seed-p16-wes")("GET", "/teacher/approval")["approval"] == "pending", "adding the ending alone lets none of them in"); p.press("Everybody"); ok(p.ev(f"{FIND}('Approve').disabled"), "nobody ticked: nothing to press"); p.press("Everybody"); p.press("Ron P."); me("POST", f"/owner/pending/{uid('mia')}/deny")
        stale(); p.press("Approve these 3"); p.sees("confirm it's you"); p.fill("Test account", "seed-owner"); p.press("Sign in"); ok(p.sees("2 teachers are approved. 1 person was left out"), "approved after one more sign-in; who was denied meanwhile is left out, and it says so"); ok(p.sees("1 teacher still waits"), "and who still waits")
        ok([Person("seed-p16-" + w)("GET", "/teacher/approval")["approval"] for w in ("wes", "zed", "ron", "mia")] == ["approved", "approved", "pending", "revoked"], "exactly the ticked ones"); ok(p.sees("wes@myschool.example"), "they are under “Joined automatically”")
        p.press("Teachers who wait"); ok(p.sees("ron@myschool.example"), "the list can be opened again later"); p.press("Not now"); a = arrive("nell", "Nell Birk", "teacher", "myschool.example"); ok(role_of(a) == ("teacher", "approved"), "a new teacher there: in at once"); ok(role_of(arrive("otto", "Otto Lane", "parent", "myschool.example")) == ("parent", "pending"), "a new parent there waits")
        p.call("POST", "/refresh"); p.sees("nell@myschool.example"); p.press("Pause Nell B."); p.sees("Pause this account?"); ok("nell@myschool.example" in p.text(), "pausing names the address"); p.press("Pause"); p.sees("Nell B. is paused"); ok(refused(lambda: Person("seed-p16-nell")) == (403, "account_suspended"), "paused"); p.press("Undo"); p.sees("Undone"); ok(Person("seed-p16-nell") is not None, "and back with undo")

        goto(p, "site", "Earning speed"); p.press("Change: Parents can be approved"); p.sees("Switch on approving parents?"); p.press("Switch it on"); ok(p.sees("You can approve parents now") and me("GET", "/owner/flags")["flags"]["parent_approval"] == "on", "parents: a real switch"); p.press("Undo"); p.sees("Undone")
        # the pilot sheets name this button: reports need it
        p.press("Change: Answers go to the server"); p.sees("While this is off, every report stays empty"); p.press("Switch it on"); ok(p.sees("Answers go to the server: On") and me("GET", "/owner/flags")["flags"]["answers_upload"] == "on" and me("GET", "/bootstrap")["flags"]["answers_upload"] is True, "answers go to the server: a real switch"); p.press("Undo"); p.sees("Undone"); ok(me("GET", "/owner/flags")["flags"]["answers_upload"] == "off", "and back with undo")
        for name, label, to, words in (("student_coin_gift", "Coins a child can share with each classmate each week", "3", "3 coins"), ("student_item_gifts_week", "Small items a child can give each week", "0 (off)", "Off")):
            was = me("GET", "/owner/flags")["flags"][name]; p.press(f"Change: {label}"); p.ev(f"(function(){{var s=document.querySelector('dialog[open] select');s.value=[].find.call(s.options,o=>o.text==={json.dumps(to)}).value;s.dispatchEvent(new Event('change',{{bubbles:true}}))}})()"); p.press("Save"); p.sees(f"{label}: {words}"); ok(me("GET", "/owner/flags")["flags"][name] == int(to.split()[0]), f"{label}: {was} to {to}"); p.press("Undo"); p.sees("Undone"); ok(me("GET", "/owner/flags")["flags"][name] == was, "and back")
        a = me("GET", "/owner/flags")["allowed"]["teacher_gift_week"]; box = f"From {a['min']} to {a['max']}"; p.press("Change: Gifts from teachers"); ok(p.sees(box), "the limits are the server's"); p.fill(box, "900"); p.press("Save"); p.sees("Type a number from"); p.fill(box, "120"); p.key("Enter"); ok(p.sees("Gifts from teachers: 120 coins") and me("GET", "/owner/flags")["flags"]["teacher_gift_week"] == 120, "a number inside them is saved"); p.press("Undo"); p.sees("Undone"); time.sleep(.2); p.ev("[].find.call(document.querySelectorAll('.site h2'),e=>/coins/.test(e.textContent)).scrollIntoView()"); p.shot("contract-gifts-1366.png")

        arrive("vera", "Vera Moss", "teacher", "elsewhere.example"); old = me("POST", "/owner/teacher-codes", {"label": "old"}); sql("UPDATE teacher_codes SET expires_at = UTC_TIMESTAMP() - INTERVAL 1 DAY;"); vera = Person("seed-p16-vera")
        for c in (old["code"], "T-AAAA-AAAA"): refused(lambda: vera("POST", "/teacher/redeem-code", {"code": c}))
        goto(p, "codes", "Newest tries that did not work"); ok("Vera M." in p.text() and "The code was too old." in p.text() and "There is no such code." in p.text(), "codes that were refused: who, and why"); time.sleep(.2); p.shot("contract-refused-1366.png")
        ok(not (e := p.quiet(("403", "409"))), f"no console errors {e or ''}")

def again():
    print("\n== a sign-in from the last 10 minutes ==")
    clean(); known(); arrive("rae", "Rae Stone"); arrive("sol", "Sol Marsh")
    with owner_page() as p:
        p.refused("401", r"owner/pending/\w+/deny", "the sign-in was taken away")
        p.refused("403", r"owner/(pending|pending/\w+/approve|teacher-codes)", "the sign-in is older than 10 minutes, and then somebody else signs in")
        p.sees("Rae S."); stale(); before = audits("owner.approved"); p.press("Approve as teacher: Rae S."); ok(p.sees("Please sign in again to confirm it's you") and "Approve Rae S. as a teacher" in p.text(), "the step says what it will finish"); time.sleep(.3); p.shot("again-1366.png")
        ok(audits("owner.approved") == before, "nothing is done yet"); p.fill("Test account", "seed-owner"); p.press("Sign in"); ok(p.sees("Rae S. is approved as a teacher"), "after the sign-in it is finished without another click"); ok(audits("owner.approved") == before + 1 and not dialog(p), "exactly once")
        goto(p, "codes", "No codes yet"); stale(); p.press("Make your first code"); p.press("Make the code"); p.sees("confirm it's you"); p.fill("Test account", "seed-owner"); p.press("Sign in"); p.sees("Your new code"); time.sleep(1); n = int(row("SELECT COUNT(*) FROM teacher_codes").split()[-1]); ok(n == 1, f"one press and one more sign-in make one code: {n}"); p.press("I saved it")
        stale(); p.press("Make a code"); p.press("Make the code"); p.sees("confirm it's you"); p.press("Cancel, change nothing"); ok(p.sees("so no code was made"), "cancel: nothing happens, and it says so"); p.press("Cancel")
        ok(int(row("SELECT COUNT(*) FROM teacher_codes").split()[-1]) == 1 and "Private page" in p.text(), "still one code, still signed in")
        goto(p, "", "Sol M."); stale(); p.press("Approve as teacher: Sol M."); p.sees("confirm it's you"); p.ev("window.__w=[];(function(f){window.fetch=function(u,o){if(o&&o.method!=='GET')__w.push(u);return f(u,o)}})(window.fetch),1")
        p.fill("Test account", "seed-teacher-1"); p.press("Sign in"); p.sees("only for the person who runs Snow Day"); w = p.ev("__w"); ok(not [u for u in w if "/owner/" in u], f"somebody else signs in: the waiting change is never sent {w}")
        ok("Sol" not in p.ev("document.documentElement.outerHTML") and Person("seed-p16-sol")("GET", "/teacher/approval")["approval"] == "pending", "nothing of the page is left, and Sol still waits")
        p.restart("seed-owner", HERE); p.sees("Sol M."); sql(f"DELETE FROM sessions WHERE user_id = {OWNER};"); p.press("Deny: Sol M."); p.sees("You were signed out"); p.fill("Test account", "seed-owner"); p.press("Sign in"); ok(p.sees("Sol M. was denied"), "a sign-in that ran out altogether: the same way back")

BAD = ["<img src=x onerror=__pwn=1>", "</td><script>__pwn=2</script>", '" onmouseover="__pwn=3', "<svg/onload=__pwn=4>"]
# Each field always gets the same string, one that would do harm as markup: which reply comes first must not matter.
HOSTILE = """(function(){var B=%s,K={display_name:0,label:0,name:0,note:0,hint:0,email:1,domain:3,workspace:3,bound_domain:3,local_pattern:2},f=window.fetch;function walk(o){if(o&&typeof o==='object')Object.keys(o).forEach(function(k){if(typeof o[k]==='string'&&k in K)o[k]=B[K[k]];else walk(o[k])})}
 window.fetch=function(u,o){return f(u,o).then(function(r){if(!/owner|\\/me$/.test(u)||!r.ok||r.status===204)return r;return r.json().then(function(b){walk(b);return new Response(JSON.stringify(b),{status:r.status,headers:{'Content-Type':'application/json'}})})})}})()""" % json.dumps(BAD).replace("</", "<\\/")
HURT = T.HURT.replace("\\/teach\\/js\\/main\\.js", "\\/js\\/owner-main\\.js")      # its link is relative, and the page's base has moved
def text():
    print("\n== hostile names and notes stay text ==")
    clean(); arrive("hx", "Hex Ash"); me = Person("seed-owner"); me("POST", "/owner/teacher-codes", {"label": BAD[0]}); me("POST", "/owner/domain-rules", {"domain": "student.school.example", "outcome": "student", "note": BAD[1]}); me("POST", "/owner/preassignments", {"email": "a@school.example", "role": "teacher"})
    code = me("POST", "/owner/teacher-codes", {"label": "used"}); arrive("hy", "Hey Ash"); Person("seed-p16-hy")("POST", "/teacher/redeem-code", {"code": code["code"]})
    me("POST", "/owner/domain-rules", {"domain": "school.example", "outcome": "staff_approved", "confirm": True})
    with Page(path=HERE + "?blank") as p:
        p.cdp("Page.addScriptToEvaluateOnNewDocument", {"source": HOSTILE}); p.restart("seed-owner", HERE)
        def tame(what, *must):
            time.sleep(.5); hurt = p.ev(HURT); seen = p.ev(f"{T.ALL}(null)"); lost = [m for m in must if not any(m in t for t in seen)]
            ok(not hurt and not lost, f"{what} {hurt or ''}{' not shown whole: ' + str(lost) if lost else ''}")
        p.wait("document.querySelector('.ask')"); tame("the waiting list", BAD[0], BAD[1], BAD[3]); p.shot("hostile-1366.png")
        p.press("It's a student"); tame("a question about a person", BAD[0], BAD[1]); p.press("Cancel")
        goto(p, "codes", "Codes that work"); tame("codes", BAD[0]); p.press("Who used it"); p.wait("document.querySelector('.users li')"); tame("who used a code", BAD[1])
        goto(p, "people", "Find somebody"); p.wait("document.querySelector('.people .who')"); tame("people", BAD[0], BAD[1]); p.ev("document.querySelector('.people .who').click()"); p.wait("document.querySelector('.facts')"); tame("one person", BAD[0], BAD[1], BAD[3]); p.press("Close")
        goto(p, "people/before", "Waiting for their first"); p.wait("document.querySelector('.list-row')"); tame("roles set beforehand", BAD[0]); goto(p, "school", "What comes after"); p.wait("document.querySelector('.ending')"); tame("school emails", BAD[0], BAD[3]); p.press("Teachers who wait"); p.wait("document.querySelector('.waited')"); tame("teachers who waited", BAD[0], BAD[1]); p.press("Not now")
        goto(p, "", "Needs you"); p.wait("document.querySelector('.ask')"); p.press("Deny"); p.wait("document.querySelector('.toast')"); tame("a message with a name", f"{BAD[0]} was denied")

def cover():
    print("\n== covered, and what the browser keeps ==")
    clean(); arrive("ivy", "Ivy Brook")
    def bare(p, what):
        left = [s for s in p.ev(f"{T.ALL}(null)") if re.search("Ivy|ivy@|for Mrs", s)]; ok(not left, f"{what}: no name, address or note in the page {left or ''}")
    with owner_page() as p:
        p.sees("Ivy B."); p.press("Cover the page"); p.sees("This page is covered"); bare(p, "covered by hand"); p.shot("covered-1366.png"); p.press("Show the page"); ok(p.sees("Ivy B."), "shown again, after asking the server")
        p.ev("window.__now=Date.now,window.__late=0,Date.now=function(){return __now()+__late},1"); p.press("It's a student: Ivy B."); p.sees("Make this person a student?"); ok("ivy@school.example" in p.text(), "“It's a student” names the address"); p.ev("__late+=21*60000"); ok(p.wait("document.body.innerText.includes('Nobody used it for 20 minutes')&&!document.querySelector('dialog[open]')", 12), "after 20 idle minutes everything is covered, an open question too"); bare(p, "idle"); p.press("Show the page"); p.sees("Ivy B.")
        goto(p, "codes", "No codes yet"); p.press("Make your first code"); p.fill("A note for yourself", "for Mrs. Lee"); p.press("Make the code"); p.sees("Your new code"); code = p.ev("document.querySelector('.fresh-code .code').textContent"); p.ev("__late+=21*60000"); p.wait("document.body.innerText.includes('This page is covered')&&!document.querySelector('dialog[open]')", 12); ok(code not in p.ev("document.documentElement.outerHTML"), "a new code is covered as well"); bare(p, "with a new code")
        p.press("Show the page"); ok(p.sees(code), "and it is not lost: it comes back after the cover"); p.press("I saved it")
        during = p.ev(T.STORES); ok(not re.search("Ivy|Lee|school|T-", json.dumps(during)), f"kept while signed in: {json.dumps(during)}")
        goto(p, "", "Ivy B."); p.press("Your account"); p.press("Sign out"); p.sees("Owner's page"); after = p.ev(T.STORES); ok(after == {"local": {}, "session": {}, "caches": [], "idb": [], "sw": 0}, f"kept after signing out: {json.dumps(after)}"); bare(p, "signed out")
        p.ev("history.back()"); time.sleep(1); bare(p, "after “Back”")
    with owner_page() as p:
        p.press("My classes"); ok(p.sees("Your class is three steps away") and p.ev("location.pathname") == "/teach/", "“My classes” is the teacher app"); p.press("Owner"); ok(p.sees("Needs you"), "and “Owner” there comes back here")

def keys():
    print("\n== with the keyboard only ==")
    clean(); known(); arrive("jo", "Jo Wren")
    with Page(path=HERE) as p:
        def at(): return p.ev("(function(){var e=document.activeElement,l=e.labels&&e.labels[0];return (e.getAttribute('aria-label')||(l&&l.textContent)||e.textContent||'').replace(/\\s+/g,' ').trim()})()")
        def to(words):
            for _ in range(60):
                if at().startswith(words):
                    if not p.ev("(function(){var e=document.activeElement,o=function(x){return x&&getComputedStyle(x).outlineStyle!=='none'};return o(e)||o(e.nextElementSibling)})()"): ok(False, f"no visible focus on “{words}”")
                    return
                p.key("Tab")
            ok(False, f"“{words}” cannot be reached; stopped at “{at()}”"); raise RuntimeError("keyboard")
        p.wait("document.querySelector('.test-in')"); to("Test account"); p.ev("document.activeElement.select()"); p.type("seed-owner"); p.key("Enter"); p.sees("Jo W.")
        to("Approve as teacher: Jo W."); p.key("Enter"); ok(p.sees("Jo W. is approved as a teacher"), "approved"); time.sleep(.3); to("Undo"); p.key("Enter"); p.sees("jo@school.example"); time.sleep(.3); to("Approve as teacher: Jo W."); p.key("Space"); p.sees("Jo W. is approved")
        to("Teacher codes"); p.key("Enter"); p.sees("No codes yet"); to("Make your first code"); p.key("Enter"); p.sees("A note for yourself"); ok(at().startswith("A note"), "the first box has the focus"); p.type("by keyboard"); to("30 days"); p.key("ArrowRight"); time.sleep(.2); ok(p.chosen("How long does it work?") == "90 days", "arrow keys pick")
        to("Make the code"); p.key("Enter"); p.sees("Your new code"); ok(at() == "Copy the code", "“Copy the code” has the focus"); p.key("Enter"); p.sees("copied"); to("I saved it"); p.key("Enter"); ok(p.sees("by keyboard") and not dialog(p), "a code made and saved without a mouse")
        time.sleep(.3); ok(p.ev("document.activeElement!==document.body"), f"the focus is not lost ({at()[:30]})"); ok(not (e := p.quiet()), f"no console errors {e or ''}")

def errors():
    print("\n== when things go wrong ==")
    clean(); known(); arrive("uma", "Uma Field"); arrive("val", "Val Creek")
    fake = lambda path, status, body: f"""window.__f=window.__f||window.fetch,window.fetch=function(u,o){{return String(u).includes({json.dumps(path)})?Promise.resolve(new Response({json.dumps(json.dumps(body))},{{status:{status}}})):__f(u,o)}},1"""
    with owner_page() as p:
        p.expect(r"\[request\] net::ERR_CONNECTION_REFUSED", "the test stops the web server")
        p.refused("409", r"owner/pending/\w+/approve", "somebody else was first")
        p.sees("Uma F."); T.web_stop(); p.press("Approve as teacher: Uma F."); ok(p.sees("Snow Day cannot be reached") and p.sees("No connection."), "no connection: the change is refused in plain words"); ok("uma@" in p.text(), "Uma is still on the list"); p.shot("offline-1366.png")
        p.press("School emails"); ok(p.wait("document.querySelector('.trouble')"), "a part that cannot load says so"); p.shot("offline-page-1366.png"); T.web_start(); p.press("Try again"); ok(p.wait("document.querySelector('.fence')"), "“Try again” works"); goto(p, "", "Uma F.")
        Person("seed-owner")("POST", f"/owner/pending/{uid('uma')}/approve"); p.press("Approve as teacher: Uma F."); ok(p.sees("not waiting for approval any more"), "409: another tab was first"); gone(p, "uma@school.example")
        p.ev(fake("/deny", 429, {"error": {"code": "slow_down", "message": "x", "retry_after": 60}})); p.press("Deny: Val C."); ok(p.sees("Try again in 60 seconds"), "429 with the wait")
        p.ev(fake("/deny", 500, {"error": {"code": "server_error", "message": "Something went wrong. Try again in a moment."}})); p.press("Deny: Val C."); ok(p.sees("Something went wrong"), "500")
        p.ev(fake("/deny", 403, {"error": {"code": "forbidden", "message": "You cannot do that here."}})); p.press("Deny: Val C."); ok(p.sees("You cannot do that here"), "403"); p.ev("window.fetch=__f,1")
        p.ev("window.__slow=1,window.fetch=function(u,o){return String(u).includes('teacher-codes')?new Promise(r=>setTimeout(()=>r(__f(u,o)),1500)):__f(u,o)},1"); p.ev("location.hash='#/codes'"); ok(p.sees("Getting your codes"), "loading is said"); p.sees("No codes yet"); p.ev("window.fetch=__f,1")
    flag("accounts_mode", "off")
    with Page(path=HERE) as p: ok(p.sees("Not open yet"), "accounts switched off"); plain(p, "accounts switched off"); p.shot("off-1366.png")
    flag("accounts_mode", "optional")

def kept_and_gone():
    """A role that cannot change, and an empty account that can go (pictures for the owner in shots/review/owner-page-for-owner/)."""
    print("\n== a role that stays, and an empty account that goes ==")
    clean(); arrive("rhea", "Rhea Moss"); me = Owner(); me("POST", f"/owner/pending/{uid('rhea')}/approve"); rhea = Person("seed-p16-rhea"); c = rhea("POST", "/teacher/classes", {"name": "Lantern Room", "grade": 3})
    sql("""INSERT INTO users (public_id, google_sub, role, role_source, approval, email_domain, display_name, created_at) VALUES (LEFT(MD5('p16-pine'), 12), 'seed-p16-pine', 'student', 'domain', 'none', 'school.example', 'Piney O.', UTC_TIMESTAMP()),
        (LEFT(MD5('p16-full'), 12), 'seed-p16-full', 'student', 'domain', 'none', 'school.example', 'Fuller P.', UTC_TIMESTAMP());
        INSERT INTO wallets (user_id, balance, updated_at) SELECT id, 5, UTC_TIMESTAMP() FROM users WHERE google_sub = 'seed-p16-full';""")
    def open_one(p, name): p.fill("Name or email", name); p.key("Enter"); p.wait(f"document.querySelectorAll('.people tbody tr').length===1&&document.querySelector('.people tbody').innerText.includes({json.dumps(name)})"); p.press(name); p.sees("Sign out everywhere")
    with owner_page(to="people") as p:
        p.refused("409", r"owner/users/\w+(/remove-empty)?", "a class or coins came meanwhile: the server says no")
        p.refused("403", r"owner/users/\w+/remove-empty", "the sign-in is older than 10 minutes")
        why = "The role cannot change while this account has 1 class"; off = f"{FIND}('Change the role').disabled"
        open_one(p, "Rhea M."); ok("It cannot change while they have a class." in p.text() and "Remove this empty account" not in p.text(), "an account with a class: the panel says that the role stays"); p.press("Change the role"); ok(p.sees(why) and p.ev(off), "the window says why, before anything is picked")
        for r in ("Parent", "Student"): p.pick("Role", r); ok(why in p.text() and "they must delete them first, archived ones too" in p.text() and p.ev(off), f"to {r.lower()}: no, and what to do instead")
        plain(p, "a role that stays"); mine(p, "role-stays-1366.png")
        rhea("POST", f"/teacher/classes/{c['id']}/archive", {}); p.press("Cancel"); p.press("Close"); open_one(p, "Rhea M."); p.press("Change the role"); ok(p.sees(why) and p.ev(off), "an archived class counts too"); p.press("Cancel"); p.press("Close")
        # The server says no although the page did not know: its own words stand in the window.
        rhea("DELETE", f"/teacher/classes/{c['id']}", {"confirm": "Lantern Room"}); open_one(p, "Rhea M."); p.press("Change the role"); p.pick("Role", "Student"); p.sees("What happens"); rhea("POST", "/teacher/classes", {"name": "Late Room", "grade": 3}); p.refused("409", f"owner/users/{uid('rhea')}", "the role of an account that got a class a moment ago"); p.press("Change the role"); ok(p.sees("This account still has"), "a class made meanwhile: the server's answer is shown"); p.press("Cancel"); p.press("Close")

        open_one(p, "Fuller P."); ok("Remove this empty account" not in p.text(), "a player with coins: no button"); p.press("Close")
        open_one(p, "Piney O."); p.press("Remove"); p.sees("This cannot be undone."); ok("Piney O." in p.text() and "link to their Google account" in p.text(), "the question names what goes"); plain(p, "remove an empty account"); mine(p, "remove-empty-1366.png")
        p.press("Cancel"); ok(row("SELECT COUNT(*) FROM users WHERE google_sub = 'seed-p16-pine'").endswith("1"), "Cancel removes nothing")
        sql("INSERT INTO wallets (user_id, balance, updated_at) SELECT id, 5, UTC_TIMESTAMP() FROM users WHERE google_sub = 'seed-p16-pine';"); p.refused("409", f"owner/users/{uid('pine')}/remove-empty", "coins came while the window was open"); p.press("Remove"); p.press("Remove for good"); ok(p.wait("document.querySelector('dialog[open] .error')") and row("SELECT COUNT(*) FROM users WHERE google_sub = 'seed-p16-pine'").endswith("1"), f"coins came meanwhile: the server says no, in the window: {p.ev('document.querySelector(`dialog[open] .error`).textContent')}")
        sql("DELETE FROM wallets WHERE user_id = (SELECT id FROM users WHERE google_sub = 'seed-p16-pine');"); stale(); p.refused("403", f"owner/users/{uid('pine')}/remove-empty", "the sign-in is older than ten minutes"); p.press("Remove for good"); p.sees("Please sign in again"); p.fill("Test account", "seed-owner"); p.press("Sign in")
        ok(p.sees("The empty account of Piney O. is removed.") and not dialog(p), "removed, after signing in again"); ok(row("SELECT COUNT(*) FROM users WHERE google_sub = 'seed-p16-pine'").endswith("0"), "and gone from the database"); ok(p.wait("!document.querySelector('.people tbody')||!document.querySelector('.people tbody').innerText.includes('Piney')"), "and from the list")
        ok(not (e := p.quiet(("401", "403", "409"))), f"no console errors {e or ''}")
    with Page() as p:
        p.sign_in("seed-teacher-1"); p.press("Pinecone Room"); p.sees("Acorn A."); p.press("Settings"); p.sees("Questions in a break"); p.ev("[].forEach.call(document.querySelectorAll('details'),d=>{d.open=true})")
        line = "share 5 coins once with each classmate, and buy up to 2 small shop items for friends"; ok(p.sees(line), "the teacher's settings say what a gift is")
        ok(p.ev("document.querySelector('[role=switch][aria-label=\"Gifts between students\"]').checked"), "and that gifts are on until the teacher says no"); p.ev("document.querySelector('[role=switch][aria-label=\"Gifts between students\"]').scrollIntoView({block:'center'})"); mine(p, "gifts-line-1366.png")

def mine(p, name):
    """A picture for the owner of the site."""
    time.sleep(.4); p.shot(name); os.makedirs(FOR_OWNER_ROOM, exist_ok=True); os.replace(os.path.join(T.OUT, name), os.path.join(FOR_OWNER_ROOM, name))

def later():
    """Files that come after the first drawing, when they do not come: plain words and "Try again", never an empty place."""
    print("\n== a part that does not load ==")
    clean()
    def block(p, *names): p.cdp("Network.enable"); p.cdp("Network.setBlockedURLs", {"urls": ["*/teach/js/" + n for n in names]})
    LOST = "document.querySelector('.trouble')&&document.querySelector('.trouble').innerText.includes('This part of the page did not load')"
    for name, to in (("windows.js", "people"), ("owner-people.js", "people"), ("owner-api.js", "codes")):
        with owner_page() as p:
            p.sees("Nobody is waiting"); block(p, name)
            if name == "owner-api.js": p.call("POST", "/refresh"); ok(p.sees("Part of this page did not load") and p.sees("You are all caught up."), "“Needs you” without its second half: the rest stands, and it says so"); p.shot("half-1366.png"); block(p); p.press("Try again"); ok(p.sees("Nobody is waiting") and p.wait("!document.querySelector('#main .note[role=alert]')"), "“Try again” brings it"); continue
            p.ev(f"location.hash='#/{to}'"); ok(p.wait(LOST), f"the owner's page without {name}: said in plain words"); block(p); p.press("Try again"); ok(p.sees("Find somebody") and p.wait("document.querySelector('.finder')"), "“Try again” brings it")
    for name in ("windows.js", "class-api.js"):
        with Page() as p:
            p.sign_in("seed-teacher-1"); p.sees("Pinecone Room"); block(p, name); p.press("Pinecone Room"); ok(p.wait(LOST), f"a class without {name}: said in plain words"); p.shot("class-lost-1366.png"); block(p); p.press("Try again"); ok(p.sees("Acorn A."), "“Try again” brings it")
    with Page() as p:
        p.sign_in("seed-teacher-1"); p.sees("Pinecone Room"); block(p, "again.js"); sql("DELETE FROM sessions WHERE user_id = (SELECT id FROM users WHERE google_sub = 'seed-teacher-1');"); room = row("SELECT public_id FROM classes WHERE name = 'Pinecone Room'").split()[-1]; p.refused("401", rf"teacher/classes/{room}(/settings|/students)?", "the session was ended: opening the class asks for the class, its settings and its children"); p.press("Pinecone Room"); ok(p.wait(LOST), "“Please sign in again” does not come: said"); block(p); p.press("Try again"); ok(p.sees("Please sign in again"), "“Try again” brings it")

def budget():
    print("\n== size and requests ==")
    with Page(path=HERE) as p:
        def size(what):
            files = sorted(set(re.sub(r"[?#].*", "", u) for u in p.ev("performance.getEntriesByType('resource').map(e=>e.name)") if u.split("?")[0].endswith(".js"))); raw = [open(os.path.join(ROOT, f.replace(SITE + "/", "")), "rb").read() for f in files]
            a, z = sum(map(len, raw)), sum(len(gzip.compress(r)) for r in raw); print(f"      {what}: {len(files)} files, {a:,} bytes raw, {z:,} gzip"); return a, z
        p.wait("document.querySelector('.test-in')"); a, z = size("sign-in screen"); ok(a < 60000, "script on first load is under 60 KB, not even compressed")
        p.sign_in("seed-owner"); p.sees("Needs you"); p.call("POST", "/refresh"); p.wait("document.querySelector('.banner,.ask,.empty')"); time.sleep(1); a, z = size("“Needs you”, with what comes after the first drawing")
        later = [os.path.getsize(os.path.join(ROOT, "teach/js", f)) for f in ("owner-extras.js", "owner-contract.js", "owner-api.js", "owner-health.js")]; ok(a - sum(later) < 60000 and z < 60000, f"“Needs you” draws with {a - sum(later):,} bytes raw, under 60 KB; {sum(later):,} more follow")
        for to, sign in (("codes", "Teacher codes"), ("people", "Find somebody"), ("school", "What comes after"), ("site", "Earning speed")): goto(p, to, sign)
        a, z = size("every screen"); ok(z < 60000, "all five screens: under 60 KB compressed")
        n = os.path.getsize(os.path.join(ROOT, "teach/css/owner.css")); ok(n < 9000, f"owner.css: {n:,} bytes raw, {len(gzip.compress(open(os.path.join(ROOT, 'teach/css/owner.css'), 'rb').read())):,} gzip")
    with Page() as p: p.sign_in("seed-owner"); p.sees("My classes"); ok(not p.ev("performance.getEntriesByType('resource').some(e=>/owner-/.test(e.name))"), "the teacher app loads none of it")

def looks():
    """Every screen at three sizes. For a person to look at; here only: nothing sticks out sideways, targets are big, contrast holds."""
    print("\n== every screen at three sizes ==")
    clean(); me = Person("seed-owner")
    for i, (n, says, at, hd) in enumerate((("Morgan Lake", "teacher", "school.example", True), ("Sky Winter", "parent", "home.example", None), ("Bartholomewina-Rosalind Vandermeer", "teacher", "a-very-long-school-name.k12.example", True))): arrive(f"look{i}", n, says, at, hd)
    c = me("POST", "/owner/teacher-codes", {"label": "for Mrs. Lee", "max_uses": 5}); arrive("used", "Uri Hale"); Person("seed-p16-used")("POST", "/teacher/redeem-code", {"code": c["code"]}); Person("seed-p16-used")("POST", "/teacher/classes", {"name": "Hale Room", "grade": 3})
    d = me("POST", "/owner/teacher-codes", {"label": "Staff meeting", "bound_domain": "school.example", "max_uses": 20, "grants": "any"}); me("POST", f"/owner/teacher-codes/{d['teacher_code']['id']}/revoke")
    me("POST", "/owner/preassignments", {"email": "robin@school.example", "role": "teacher"})
    for w, h in SIZES:
        sql("DELETE FROM domain_rules; DELETE FROM schools;")
        with Page(w, h, HERE) as p:
            p.refused("409", r"owner/domain-rules", "the server asks before two rules meet")
            p.refused("403", r"owner/teacher-codes", "the sign-in is older than 10 minutes")
            def snap(name):
                time.sleep(.4); p.shot(f"{name}-{w}.png"); wide = p.ev("document.documentElement.scrollWidth-innerWidth"); small = p.ev(T.SMALL); pale = p.ev(T.PALE)
                ok(wide <= 0 and not small and not pale, f"{w}x{h} {name}" + (f": {wide} px too wide" if wide > 0 else "") + (f": small targets {small}" if small else "") + (f": low contrast {pale}" if pale else ""))
            p.wait("document.querySelector('.test-in')"); snap("look-signin"); p.sign_in("seed-owner"); p.sees("Morgan L."); p.wait("document.querySelector('.banner')"); snap("look-home")
            ok(p.ev("(function(){var e=document.querySelector('.ask .btn').getBoundingClientRect();return e.bottom<=innerHeight})()"), f"{w}x{h}: the first Approve button is on the screen without scrolling")
            p.press("It's a student: Morgan L."); snap("look-ask-student"); p.press("Cancel")
            goto(p, "codes", "Mrs. Lee"); p.press("Who used it"); p.wait("document.querySelector('.users li')"); snap("look-codes"); p.press("Make a code"); snap("look-make"); p.pick("Who may use it?", "One school"); p.pick("How many people?", "More than one"); snap("look-make-more"); p.press("Cancel")
            goto(p, "people", "Find somebody"); p.wait("document.querySelector('.people .who')"); snap("look-people"); p.fill("Name or email", "Uri"); p.press("Find"); p.wait("document.querySelectorAll('.people tbody tr').length===1"); p.press("Uri H."); p.sees("Hale Room"); snap("look-person"); p.press("Change the role"); p.pick("Role", "Parent"); snap("look-role"); p.press("Cancel"); p.press("Close")
            p.fill("Name or email", "zzz"); p.press("Find"); p.sees("Nobody found"); snap("look-nobody"); goto(p, "people/before", "Waiting for their first"); p.wait("document.querySelector('.list-row')"); snap("look-before")
            goto(p, "school", "What comes after"); snap("look-school-empty"); add_students(p, "student.myschool.example", "Yes"); p.sees("would become a student"); snap("look-school-warning"); p.fill("After the @ for teachers", "school.example"); p.press("Add teacher addresses"); p.sees("gets in at once"); snap("look-let-in"); p.press("Yes, let them in"); p.sees("Teachers who are waiting already"); snap("look-waited"); p.press("Not now"); sql("DELETE FROM domain_rules; DELETE FROM schools;")
            for r in ({"domain": "student.school.example", "outcome": "student"}, {"domain": "school.example", "outcome": "student", "local_pattern": "\\d+"}, {"domain": "a-very-long-school-name.k12.example", "outcome": "blocked"}): Person("seed-owner")("POST", "/owner/domain-rules", {**r, "confirm": True})
            p.call("POST", "/refresh"); p.sees("Only numbers @school.example"); snap("look-school"); goto(p, "site", "Earning speed"); snap("look-site"); p.press("Change: Small items"); snap("look-gift"); p.press("Cancel")
            stale(); goto(p, "codes", "Mrs. Lee"); p.press("Make a code"); p.press("Make the code"); p.sees("confirm it's you"); snap("look-again"); p.fill("Test account", "seed-owner"); p.press("Sign in"); p.sees("Your new code"); snap("look-fresh"); p.press("I saved it")
            p.press("Cover the page"); p.sees("This page is covered"); snap("look-covered"); ok(not (e := p.quiet(("403", "404"))), f"{w}x{h}: no console errors {e or ''}")
    for_owner()

def for_owner():
    """The pictures the owner looks at: a made-up school on the real local server."""
    clean(); T.OUT, keep = FOR_OWNER, T.OUT
    for who, name, says in (("morgan", "Morgan Lake", "teacher"), ("robin", "Robin Teal", "teacher"), ("lee", "Lee Frost", "teacher"), ("sky", "Sky Winter", "parent")): arrive(who, name, says, "myschool.example")
    with owner_page() as p:
        p.refused("409", r"owner/domain-rules", "the server asks before two rules meet")
        def pic(name): p.ev("document.querySelectorAll('.toast-x').forEach(b=>b.click())"); time.sleep(.5); p.shot(name)
        p.sees("Morgan L."); p.wait("document.querySelector('.numbers')"); pic("1-home.png"); p.press("Add student addresses"); p.sees("What comes after"); pic("2-school-emails-empty.png")
        add_students(p, "student.myschool.example"); p.sees("Saved."); pic("3-one-students-ending.png")
        p.press("Add another ending"); add_students(p, "myschool.example"); p.sees("Already here"); pic("4-overlap-question.png"); p.press("Cancel")
        p.fill("After the @ for teachers", "student.myschool.example"); p.press("Add teacher addresses"); p.sees("cannot be for both"); pic("5-never-allowed.png")
        p.fill("After the @ for teachers", "myschool.example"); p.press("Add teacher addresses"); p.press("Yes, let them in"); p.sees("Teachers who are waiting already"); p.press("Lee F."); pic("6-teachers-who-waited.png"); p.press("Approve these 2"); p.sees("morgan@myschool.example"); p.ev("document.querySelector('.joined').scrollIntoView({block:'center'})"); pic("7-joined-automatically.png")
        goto(p, "site", "Earning speed"); p.ev("[].find.call(document.querySelectorAll('.site h2'),e=>/coins/.test(e.textContent)).scrollIntoView();scrollBy(0,-70)"); pic("8-gift-switches.png")
    T.OUT = keep

PARTS = {"door": door, "flow": flow, "people": people, "school": school, "contract": contract, "again": again, "text": text, "cover": cover, "keys": keys, "errors": errors, "kept": kept_and_gone, "later": later, "budget": budget, "looks": looks}
def main():
    want = sys.argv[1:] or list(PARTS)
    if any(w not in PARTS for w in want): sys.exit(__doc__)
    os.makedirs(T.OUT, exist_ok=True); flag("accounts_mode", "optional")
    rules = Person("seed-owner")("GET", "/owner/domain-rules")["rules"]; flags = Person("seed-owner")("GET", "/owner/flags")["flags"]
    if Person("seed-owner")("GET", "/owner/teacher-codes")["teacher_codes"]: print("      (teacher codes of this local copy are removed)")
    def back():
        clean(); me = Person("seed-owner")
        for r in rules: me("POST", "/owner/domain-rules", {k: r[k] for k in ("domain", "outcome", "local_pattern", "priority", "note") if r[k] is not None} | {"confirm": True})
        flag("student_signup", flags["student_signup"]); flag("parent_approval", flags["parent_approval"])
    clean(); atexit.register(back)
    for w in want:
        try: PARTS[w]()
        except Exception as e: ok(False, f"{w} stopped: {type(e).__name__}: {e}")
        finally:
            if not requests.get(SITE + "/teach/", timeout=5).ok: T.web_start()
    others = [u for u in T.urls if not u.startswith((SITE + "/", "about:", "data:", "blob:"))]
    ok(not others, f"nothing was asked of another host, in {len(T.urls)} addresses {others or ''}")
    odd = [u for u in BAR if not FINE.fullmatch(u) and u != "Owner: Snow Day"]; ok(not odd, f"the address bar and the title never held anything but the page's own screens, in {len(BAR)} addresses {odd or ''}")
    said = [u for u in T.urls if re.search(r"@|%40", u)]; ok(not said, f"no address of a person in any request's address {said or ''}")
    print(f"\n{len(bad)} failed" if bad else "\nall good"); sys.exit(1 if bad else 0)

if __name__ == "__main__": driver.main(main)
