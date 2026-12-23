#!/usr/bin/env python3
"""The owner's page (/teach/owner/), driven in a real browser against the local server.

Usage:  export SNOWDAY_DEV_NAME=p-16ui
        python3 server/dev.py up && python3 server/dev.py seed
        python3 tools/test_owner.py             all checks, screenshots in shots/review/P-16/
        python3 tools/test_owner.py flow keys   only these parts (door flow people school again text cover keys errors budget looks)
        python3 server/dev.py down

It makes its own accounts (seed-p16-...), and at the end removes them and puts the school rules and switches back. New people arrive through
a pretend Google (server/tests/auth/helpers.php), because an address counts only then. Exit 1 when a check fails."""
import atexit, gzip, json, os, re, subprocess, sys, time
import requests
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import shot, test_teach as T
from test_teach import FIND, SIZES, SITE, Page, Person, ok, sql

ROOT, bad = shot.ROOT, T.bad
T.OUT = os.path.join(ROOT, "shots/review/P-16")
HERE = "/teach/owner/index.html"               # the local web server has no page at "/teach/owner/" (asked of server/dev-router.php)
SAME = "That code did not work. Check it, or wait for approval."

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
def clean():
    mine = "(SELECT id FROM users WHERE google_sub LIKE 'seed-p16-%')"
    sql(f"DELETE FROM classes WHERE owner_user_id IN {mine}; DELETE FROM users WHERE google_sub LIKE 'seed-p16-%'; DELETE FROM teacher_codes; DELETE FROM role_preassignments; DELETE FROM domain_rules; DELETE FROM rate_limits;")
    flag("student_signup", "pilot"); flag("parent_approval", "off")

def owner_page(w=1366, h=768, to="", **more):
    p = Page(w, h, HERE + ("#/" + to if to else ""), **more); p.sign_in("seed-owner"); p.sees("Private page"); return p
def goto(p, to, sign): p.ev(f"location.hash='#/{to}'"); p.sees(sign)
def dialog(p): return p.ev("!!document.querySelector('dialog[open]')")
def gone(p, words, secs=12): return p.wait(f"!document.getElementById('main').innerText.includes({json.dumps(words)})", secs, f"“{words}” to go away")

# ---------- the parts ----------
def door():
    print("\n== who gets in ==")
    arrive("wait", "Sky Winter")
    secret = re.compile("Needs you|Approve|Teacher codes|Site settings|owner@example|Private page")
    with Page(path=HERE) as p:
        p.wait("document.querySelector('.test-in')"); ok(not secret.search(p.ev("document.body.innerHTML")), "signed out: only the sign-in"); p.shot("signin-1366.png")
        ok("Keep me signed in" not in p.text(), "no “Keep me signed in” for the owner")
        for who, sign, end in (("seed-teacher-1", "your page", "/teach/"), ("seed-p16-wait", "your page", "/teach/"), ("seed-student-001", "the game", "/")):
            p.restart(who, HERE); p.sees("only for the person who runs Snow Day")
            files = p.ev("performance.getEntriesByType('resource').map(e=>e.name).filter(n=>/owner-/.test(n)&&!/owner-main/.test(n))")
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
        ok(p.sees("Nobody is waiting"), "the empty state"); p.wait("document.querySelector('.numbers b')&&!document.querySelector('.numbers[aria-busy]')", 20); p.shot("home-empty-1366.png")
        n = p.ev("[].map.call(document.querySelectorAll('.number'),e=>e.textContent)"); ok(n[0].startswith("3teachers") and n[2].startswith("150students") and n[3].startswith("6classes"), f"the school in numbers: {n}")
        arrive("robin", "Robin Teal"); arrive("kit", "Kit Moss"); arrive("dana", "Dana Pine", "parent", "gmail.com", None); arrive("lee", "Lee Frost")
        p.call("POST", "/refresh"); p.sees("Robin T."); ok("robin@school.example" in p.text() and "SAYS: TEACHER" in p.text().upper(), "name, address and what they said"); p.shot("home-waiting-1366.png")
        ok(p.ev(f"{FIND}('Approve as parent: Dana P.').disabled") and "It is switched on from Site settings" in p.text(), "parents are off: the button says where it is switched on")

        p.press("Approve as teacher: Robin T."); ok(p.sees("Robin T. is approved as a teacher"), "approved with one click"); gone(p, "robin@school.example")
        robin = Person("seed-p16-robin"); c = robin("POST", "/teacher/classes", {"name": "Robin Room", "grade": 3}); ok(re.fullmatch(r"\w{3}-\w{3}", c["code"]) is not None, "BY APPROVAL: waiting, then a class with a working code")

        p.press("Deny: Lee F."); p.sees("Lee F. was denied"); gone(p, "lee@school.example"); ok(Person("seed-p16-lee")("GET", "/teacher/approval")["approval"] == "revoked", "denied")
        p.press("Undo"); ok(p.sees("lee@school.example") and Person("seed-p16-lee")("GET", "/teacher/approval")["approval"] == "pending", "undo: Lee waits again")
        p.press("Deny: Lee F."); p.sees("Lee F. was denied")

        flag("parent_approval", "on"); p.call("POST", "/refresh"); p.sees("Dana P."); p.press("Approve as parent: Dana P."); p.sees("Dana P. is approved as a parent")
        ok(Person("seed-p16-dana")("POST", "/teacher/classes", {"name": "Kitchen Table", "grade": 2})["code"], "parents are on: a parent is approved and has a class")
        flag("parent_approval", "off")

        # by code
        goto(p, "codes", "No codes yet"); p.shot("codes-empty-1366.png"); p.press("Make your first code"); p.fill("A note for yourself", "for Mrs. Lee"); p.shot("codes-make-1366.png"); p.press("Make the code")
        p.sees("Your new code"); code = p.ev("document.querySelector('.fresh-code .code').textContent"); text = p.ev("document.getElementById('mail-text').value"); time.sleep(.3); p.shot("codes-fresh-1366.png")
        ok(re.fullmatch(r"T-\w{4}-\w{4}", code) is not None and code in text and SITE + "/teach/" in text, f"shown once, with an email text that has the code and this site's own address")
        p.key("Escape"); time.sleep(.2); ok(dialog(p), "Escape does not throw the code away"); p.press("I saved it"); p.sees("for Mrs. Lee")
        ok(code not in p.ev("document.documentElement.outerHTML") and code[-4:] in p.text(), "afterwards only its last four signs are left")
        with Page() as t:
            t.sign_in("seed-p16-kit"); t.sees("Enter teacher code"); t.fill("Teacher code", code); t.press("Unlock"); ok(t.sees("Your class is three steps away"), "BY CODE: the teacher types it on their own page")
        kit = Person("seed-p16-kit"); ok(kit("POST", "/teacher/classes", {"name": "Kit Room", "grade": 1})["code"], "and has a working class")

        # every bad code: one message there, the reason here
        arrive("bad", "Bo Birch"); old = Person("seed-owner")("POST", "/owner/teacher-codes", {"label": "the old one"}); stop = Person("seed-owner")("POST", "/owner/teacher-codes", {"label": "the stopped one"})
        sql(f"UPDATE teacher_codes SET expires_at = UTC_TIMESTAMP() - INTERVAL 1 DAY WHERE id = {int(old['teacher_code']['id'])};")
        p.call("POST", "/refresh"); p.sees("the stopped one"); p.press(f"Stop the code ending in {stop['teacher_code']['ends_with']}"); p.sees("Stop this code?"); p.shot("codes-stop-1366.png"); p.press("Stop the code"); p.sees("The code is stopped")
        with Page() as t:
            t.sign_in("seed-p16-bad"); t.sees("Enter teacher code"); heard = {}
            for what, c in (("used up", code), ("too old", old["code"]), ("stopped", stop["code"]), ("wrong", "T-AAAA-AAAA")):
                t.ev("document.querySelector('.code-box .error')&&document.querySelector('.code-box .error').remove()"); t.fill("Teacher code", c); t.press("Unlock"); t.sees(SAME); heard[what] = t.ev("document.querySelector('.code-box').innerText")
            ok(len(set(heard.values())) == 1, f"used up, too old, stopped and wrong: one identical message ({SAME})")
        text = p.ev("document.getElementById('main').innerText"); ok(all(w in text for w in ("Used up", "Too old", "Stopped")) and "Used 1 of 1" in text, "the owner's list says which is which")
        p.press("Who used it"); ok(p.sees("kit@school.example"), "and who used the code"); time.sleep(.3); p.shot("codes-list-1366.png")
        p.press("Kit M."); p.sees("with a teacher code"); p.press("Close")

        # the form's own answers, a code for several people and one for a school
        p.press("Make a code"); p.fill("A note for yourself", "write to a@school.example"); p.press("Make the code"); ok(p.sees("Leave email addresses out of notes"), "an address in a note is refused in plain words")
        p.fill("A note for yourself", "Staff meeting"); p.pick("How many people?", "More than one"); p.fill("At most", "900"); p.press("Make the code"); ok(p.sees("Type a number from 2 to 500"), "too many people")
        p.fill("At most", "20"); p.pick("Who may use it?", "One school"); p.press("Make the code"); p.sees("Type the school's ending"); p.shot("codes-errors-1366.png"); p.fill("The school's ending", "school.example"); p.pick("How long does it work?", "7 days"); p.press("Make the code"); p.sees("Your new code"); p.press("I saved it")
        ok(p.sees("Only for accounts at school.example") and "Used 0 of 20" in p.text(), "a code for 20 people of one school")
        ok(not (e := p.quiet(("404", "409", "422"))), f"no console errors {e or ''}")

def people():
    print("\n== people ==")
    clean()
    arrive("ana", "Ana Lake"); arrive("cleo", "Cleo Reed"); me = Person("seed-owner")
    for w in ("ana", "cleo"): me("POST", f"/owner/pending/{uid(w)}/approve")
    with owner_page(to="people") as p:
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
        p.pick("Role", "Student"); p.sees("Their email address is deleted"); p.shot("person-role-1366.png"); p.press("Cancel")
        p.press("Pause"); p.sees("Pause Ana L.?"); p.shot("person-pause-1366.png"); p.press("Pause"); p.sees("Ana L. is paused"); ok(refused(lambda: a1("GET", "/teacher/classes")) == (401, "not_signed_in"), "paused: the teacher's next call is refused")
        ok(refused(lambda: Person("seed-p16-ana")) == (403, "account_suspended"), "and signing in too"); p.press("Restore"); p.sees("can sign in again"); a1, a2 = Person("seed-p16-ana"), Person("seed-p16-ana"); ok(a1("GET", "/teacher/classes")["may_create"], "restored")
        p.press("Sign out"); p.press("Sign out everywhere"); p.sees("is signed out everywhere"); ok({refused(lambda: x("GET", "/me")) for x in (a1, a2)} == {(401, "not_signed_in")}, "signed out on both computers"); Person("seed-p16-ana")
        p.ev("(function(){var s=document.querySelector('dialog[open] select');s.value='3';s.dispatchEvent(new Event('change',{bubbles:true}))})()"); p.sees("can have 3 classes"); ok(Person("seed-p16-ana")("GET", "/teacher/approval")["class_limit"] == 3, "most classes: 3")
        p.press("Take it back"); p.press("Take it back"); p.sees("is not approved any more"); p.press("Undo"); ok(p.sees("May make classes and class codes"), "approval taken back, and undone")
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

def school():
    print("\n== school rules ==")
    clean()
    with owner_page() as p:
        ok(p.sees("New students cannot sign in yet"), "the first page says what is missing"); p.press("Set it up"); p.sees("Step 1: Add your school's student rule"); time.sleep(.3); p.shot("school-empty-1366.png")
        ok(arrive("early", "Early Bird", None, "student.school.example", "school.example").get("error", {}).get("code") == "domain_blocked", "before the rule: a student is turned away")
        p.press("Add the student rule"); p.fill("Addresses ending in", "not a school"); p.press("Save the rule"); ok(p.sees("Write it like school.example"), "a wrong ending"); p.fill("Addresses ending in", "12345@student.school.example"); p.shot("school-first-1366.png"); p.press("Save the rule")
        ok(p.sees("New addresses at student.school.example are students") and p.sees("Your rules"), "the student rule, from the empty state; a whole address is cut down to its ending")
        ok("12345" not in p.ev("document.documentElement.outerHTML"), "and the part before the @ is not kept"); a = arrive("kid", "Juni Snow", None, "student.school.example", "school.example"); ok(role_of(a) == ("student", "none"), "a new address there becomes a student")
        ok(row("SELECT IFNULL(email, 'none') FROM users WHERE google_sub = 'seed-p16-kid'").endswith("none"), "without a stored address"); p.shot("school-rules-1366.png")
        arrive("tess", "Tess Vale"); p.press("Add a rule"); p.fill("Addresses ending in", "school.example"); p.press("Are students"); p.press("Save the rule"); ok(p.sees("every new teacher there would become a student") and p.ev(f"{FIND}('Yes, save it').disabled"), "a rule that would catch teachers warns first"); time.sleep(.2); p.shot("school-warn-1366.png"); ok(p.ev("(function(){var r=document.querySelector('dialog[open] .error.box').getBoundingClientRect(),f=document.querySelector('dialog[open] footer').getBoundingClientRect();return r.top>0&&r.bottom<=f.top})()"), "and the warning is in view")
        p.press("May be teachers or parents"); p.press("Save the rule"); p.sees("New addresses at school.example may be teachers"); p.press("Edit the rule for school.example"); p.press("Only some of the addresses"); p.pick("Which addresses", "Only numbers"); p.press("Are students"); p.press("Save the rule"); p.press("I understand"); p.press("Yes, save it")
        ok(p.sees("Addresses that are only numbers at school.example"), "edited: numbers are students"); ok(role_of(arrive("77001", "Num Ber", None)) == ("student", "none"), "a number there is a student"); ok(arrive("ula", "Ula Fern", None).get("state") == "needs_role", "and a name there is asked")
        p.press("Edit the rule for school.example"); p.fill("A note for yourself", "numbers only"); p.press("Save the rule"); p.press("I understand"); p.press("Yes, save it"); ok(p.sees("numbers only") and len(Person("seed-owner")("GET", "/owner/domain-rules")["rules"]) == 2, "a new note: still one rule, not two")
        p.press("Remove the rule for school.example"); p.press("Remove the rule"); p.sees("is gone"); p.press("Undo"); ok(p.sees("numbers only"), "removed, and back with undo"); p.press("Remove the rule for school.example"); p.press("Remove the rule"); p.sees("is gone"); gone(p, "numbers only")
        p.press("Remove the rule for student.school.example"); ok(p.sees("Without it, no new student can sign in"), "removing the last student rule warns"); time.sleep(.2); p.shot("school-remove-1366.png"); p.press("Cancel")
        p.press("Open to every school"); p.sees("Open sign-up to every school?"); time.sleep(.2); p.shot("school-fence-1366.png"); p.press("Open to every school"); ok(p.sees("Who may sign up now: every school") and Person("seed-owner")("GET", "/owner/flags")["flags"]["student_signup"] == "open", "the fence opens"); p.press("Undo"); ok(p.sees("only my school"), "and closes with undo")
        goto(p, "site", "Earning speed"); t = p.text(); ok("flags.php guest_play off" in t and "flags.php parent_approval on" in t and "homeschool class" in t, "site settings: what each means, and the script for it"); time.sleep(.3); p.shot("site-1366.png")
        ok("Not shown here yet" in t, "without a class of the owner's own the numbers are not known"); Person("seed-owner")("POST", "/teacher/classes", {"name": "P16 Room", "grade": 3}); p.call("POST", "/refresh"); p.sees("Earning speed"); ok("100%" in p.text() and "200 coins" in p.text(), "with one, the page shows them"); sql(f"DELETE FROM classes WHERE owner_user_id = {OWNER};")
        ok(not (e := p.quiet(("404", "409", "422"))), f"no console errors {e or ''}")

def again():
    print("\n== a sign-in from the last 10 minutes ==")
    clean(); arrive("rae", "Rae Stone"); arrive("sol", "Sol Marsh")
    with owner_page() as p:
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
HOSTILE = """(function(){var B=%s,K=/^(display_name|email|label|note|hint|name|domain|workspace|bound_domain|local_pattern)$/,f=window.fetch,i=0;function walk(o){if(o&&typeof o==='object')Object.keys(o).forEach(function(k){if(typeof o[k]==='string'&&K.test(k))o[k]=B[i++%%B.length];else walk(o[k])})}
 window.fetch=function(u,o){return f(u,o).then(function(r){if(!/owner|\\/me$/.test(u)||!r.ok||r.status===204)return r;return r.json().then(function(b){walk(b);return new Response(JSON.stringify(b),{status:r.status,headers:{'Content-Type':'application/json'}})})})}})()""" % json.dumps(BAD).replace("</", "<\\/")
HURT = T.HURT.replace("main\\.js", "owner-main\\.js").replace("\\/teach\\/js\\/owner-main", "\\/teach\\/js\\/owner-main")
def text():
    print("\n== hostile names and notes stay text ==")
    clean(); arrive("hx", "Hex Ash"); me = Person("seed-owner"); me("POST", "/owner/teacher-codes", {"label": BAD[0]}); me("POST", "/owner/domain-rules", {"domain": "student.school.example", "outcome": "student", "note": BAD[1]}); me("POST", "/owner/preassignments", {"email": "a@school.example", "role": "teacher"})
    code = me("POST", "/owner/teacher-codes", {"label": "used"}); arrive("hy", "Hey Ash"); Person("seed-p16-hy")("POST", "/teacher/redeem-code", {"code": code["code"]})
    with Page(path="/teach/owner/index.html?blank") as p:
        p.cdp("Page.addScriptToEvaluateOnNewDocument", {"source": HOSTILE}); p.restart("seed-owner", HERE)
        def tame(what, *must):
            time.sleep(.5); hurt = p.ev(HURT); seen = p.ev(f"{T.ALL}(null)"); lost = [m for m in must if not any(m in t for t in seen)]
            ok(not hurt and not lost, f"{what} {hurt or ''}{' not shown whole: ' + str(lost) if lost else ''}")
        p.wait("document.querySelector('.ask')"); tame("the waiting list"); name = p.ev("document.querySelector('.ask h2').textContent"); ok(any(b in name for b in BAD), f"the name is shown as it is: {name}"); p.shot("hostile-1366.png")
        p.press("It's a student"); tame("a question about a person", BAD[0]) if BAD[0] in p.text() else tame("a question about a person"); p.press("Cancel")
        goto(p, "codes", "Codes that work"); tame("codes"); ok(any(b in p.text() for b in BAD), "notes are shown as they are"); p.press("Who used it"); p.wait("document.querySelector('.users li')"); tame("who used a code")
        goto(p, "people", "Find somebody"); p.wait("document.querySelector('.people .who')"); tame("people", *BAD); p.ev("document.querySelector('.people .who').click()"); p.wait("document.querySelector('.facts')"); tame("one person"); p.press("Close")
        goto(p, "people/before", "Waiting for their first"); p.wait("document.querySelector('.list-row')"); tame("roles set beforehand"); goto(p, "school", "Your rules"); tame("rules")
        goto(p, "", "Needs you"); p.wait("document.querySelector('.ask')"); p.press("Deny"); p.wait("document.querySelector('.toast')"); tame("a message with a name")

def cover():
    print("\n== covered, and what the browser keeps ==")
    clean(); arrive("ivy", "Ivy Brook")
    def bare(p, what):
        left = [s for s in p.ev(f"{T.ALL}(null)") if re.search("Ivy|ivy@|for Mrs", s)]; ok(not left, f"{what}: no name, address or note in the page {left or ''}")
    with owner_page() as p:
        p.sees("Ivy B."); p.press("Cover the page"); p.sees("This page is covered"); bare(p, "covered by hand"); p.shot("covered-1366.png"); p.press("Show the page"); ok(p.sees("Ivy B."), "shown again, after asking the server")
        p.ev("window.__now=Date.now,window.__late=0,Date.now=function(){return __now()+__late},1"); p.press("It's a student: Ivy B."); p.sees("Make Ivy B. a student?"); p.ev("__late+=21*60000"); ok(p.wait("document.body.innerText.includes('Nobody used it for 20 minutes')&&!document.querySelector('dialog[open]')", 12), "after 20 idle minutes everything is covered, an open question too"); bare(p, "idle"); p.press("Show the page"); p.sees("Ivy B.")
        goto(p, "codes", "No codes yet"); p.press("Make your first code"); p.fill("A note for yourself", "for Mrs. Lee"); p.press("Make the code"); p.sees("Your new code"); code = p.ev("document.querySelector('.fresh-code .code').textContent"); p.ev("__late+=21*60000"); p.wait("document.body.innerText.includes('This page is covered')&&!document.querySelector('dialog[open]')", 12); ok(code not in p.ev("document.documentElement.outerHTML"), "a new code is covered as well"); bare(p, "with a new code")
        p.press("Show the page"); ok(p.sees(code), "and it is not lost: it comes back after the cover"); p.press("I saved it")
        during = p.ev(T.STORES); ok(not re.search("Ivy|Lee|school|T-", json.dumps(during)), f"kept while signed in: {json.dumps(during)}")
        goto(p, "", "Ivy B."); p.press("Your account"); p.press("Sign out"); p.sees("Owner's page"); after = p.ev(T.STORES); ok(after == {"local": {}, "session": {}, "caches": [], "idb": [], "sw": 0}, f"kept after signing out: {json.dumps(after)}"); bare(p, "signed out")
        p.ev("history.back()"); time.sleep(1); bare(p, "after “Back”")
    with owner_page() as p:
        p.press("My classes"); ok(p.sees("Your class is three steps away") and p.ev("location.pathname") == "/teach/", "“My classes” is the teacher app"); p.press("Owner"); ok(p.sees("Needs you"), "and “Owner” there comes back here")

def keys():
    print("\n== with the keyboard only ==")
    clean(); arrive("jo", "Jo Wren")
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
    clean(); arrive("uma", "Uma Field"); arrive("val", "Val Creek")
    fake = lambda path, status, body: f"""window.__f=window.__f||window.fetch,window.fetch=function(u,o){{return String(u).includes({json.dumps(path)})?Promise.resolve(new Response({json.dumps(json.dumps(body))},{{status:{status}}})):__f(u,o)}},1"""
    with owner_page() as p:
        p.sees("Uma F."); T.web_stop(); p.press("Approve as teacher: Uma F."); ok(p.sees("Snow Day cannot be reached") and p.sees("No connection."), "no connection: the change is refused in plain words"); ok("uma@" in p.text(), "Uma is still on the list"); p.shot("offline-1366.png")
        p.press("School rules"); ok(p.wait("document.querySelector('.trouble')"), "a part that cannot load says so"); p.shot("offline-page-1366.png"); T.web_start(); p.press("Try again"); ok(p.wait("document.querySelector('.fence')"), "“Try again” works"); goto(p, "", "Uma F.")
        Person("seed-owner")("POST", f"/owner/pending/{uid('uma')}/approve"); p.press("Approve as teacher: Uma F."); ok(p.sees("not waiting for approval any more"), "409: another tab was first"); gone(p, "uma@school.example")
        p.ev(fake("/deny", 429, {"error": {"code": "slow_down", "message": "x", "retry_after": 60}})); p.press("Deny: Val C."); ok(p.sees("Try again in 60 seconds"), "429 with the wait")
        p.ev(fake("/deny", 500, {"error": {"code": "server_error", "message": "Something went wrong. Try again in a moment."}})); p.press("Deny: Val C."); ok(p.sees("Something went wrong"), "500")
        p.ev(fake("/deny", 403, {"error": {"code": "forbidden", "message": "You cannot do that here."}})); p.press("Deny: Val C."); ok(p.sees("You cannot do that here"), "403"); p.ev("window.fetch=__f,1")
        p.ev("window.__slow=1,window.fetch=function(u,o){return String(u).includes('teacher-codes')?new Promise(r=>setTimeout(()=>r(__f(u,o)),1500)):__f(u,o)},1"); p.ev("location.hash='#/codes'"); ok(p.sees("Getting your codes"), "loading is said"); p.sees("No codes yet"); p.ev("window.fetch=__f,1")
        # A rule's edit is "remove, then add": when the second half fails the old rule comes back.
        Person("seed-owner")("POST", "/owner/domain-rules", {"domain": "student.school.example", "outcome": "student", "note": "keep me"}); goto(p, "school", "keep me"); p.press("Edit the rule for student.school.example"); p.fill("A note for yourself", "second")
        p.ev("window.__n=0,window.fetch=function(u,o){return String(u).endsWith('/domain-rules')&&o.method==='POST'&&!__n++?Promise.resolve(new Response('{\"error\":{\"code\":\"server_error\",\"message\":\"Something went wrong. Try again in a moment.\"}}',{status:500})):__f(u,o)},1"); p.press("Save the rule"); p.sees("Something went wrong")
        r = Person("seed-owner")("GET", "/owner/domain-rules")["rules"]; ok([x["note"] for x in r] == ["keep me"], "an edit that fails half way leaves the old rule in place"); p.ev("window.fetch=__f,1"); p.press("Cancel")
    flag("accounts_mode", "off")
    with Page(path=HERE) as p: ok(p.sees("Not open yet"), "accounts switched off"); p.shot("off-1366.png")
    flag("accounts_mode", "optional")

def budget():
    print("\n== size and requests ==")
    with Page(path=HERE) as p:
        def size(what):
            files = sorted(set(re.sub(r"[?#].*", "", u) for u in p.ev("performance.getEntriesByType('resource').map(e=>e.name)") if u.split("?")[0].endswith(".js"))); raw = [open(os.path.join(ROOT, f.replace(SITE + "/", "")), "rb").read() for f in files]
            a, z = sum(map(len, raw)), sum(len(gzip.compress(r)) for r in raw); print(f"      {what}: {len(files)} files, {a:,} bytes raw, {z:,} gzip"); return a, z
        p.wait("document.querySelector('.test-in')"); a, z = size("sign-in screen"); ok(a < 60000, "script on first load is under 60 KB, not even compressed")
        p.sign_in("seed-owner"); p.wait("document.querySelector('.numbers')"); a, z = size("“Needs you”"); ok(z < 60000, "with “Needs you”: under 60 KB compressed")
        for to, sign in (("codes", "Teacher codes"), ("people", "Find somebody"), ("school", "Who may sign up"), ("site", "Earning speed")): goto(p, to, sign)
        a, z = size("every screen"); ok(z < 60000, "all five screens: under 60 KB compressed")
        n = os.path.getsize(os.path.join(ROOT, "teach/css/owner.css")); ok(n < 9000, f"owner.css: {n:,} bytes raw, {len(gzip.compress(open(os.path.join(ROOT, 'teach/css/owner.css'), 'rb').read())):,} gzip")
    with Page() as p: p.sign_in("seed-owner"); p.sees("My classes"); ok(not p.ev("performance.getEntriesByType('resource').some(e=>/owner-/.test(e.name))"), "the teacher app loads none of it")

def looks():
    """Every screen at three sizes. For a person to look at; here only: nothing sticks out sideways, targets are big, contrast holds."""
    print("\n== every screen at three sizes ==")
    clean(); me = Person("seed-owner")
    for i, (n, says, at, hd) in enumerate((("Morgan Lake", "teacher", "school.example", True), ("Sky Winter", "parent", "gmail.com", None), ("Bartholomewina-Rosalind Vandermeer", "teacher", "a-very-long-school-name.k12.example", True))): arrive(f"look{i}", n, says, at, hd)
    c = me("POST", "/owner/teacher-codes", {"label": "for Mrs. Lee", "max_uses": 5}); arrive("used", "Uri Hale"); Person("seed-p16-used")("POST", "/teacher/redeem-code", {"code": c["code"]}); Person("seed-p16-used")("POST", "/teacher/classes", {"name": "Hale Room", "grade": 3})
    d = me("POST", "/owner/teacher-codes", {"label": "Staff meeting", "bound_domain": "school.example", "max_uses": 20, "grants": "any"}); me("POST", f"/owner/teacher-codes/{d['teacher_code']['id']}/revoke")
    me("POST", "/owner/preassignments", {"email": "robin@school.example", "role": "teacher"})
    for w, h in SIZES:
        sql("DELETE FROM domain_rules;")
        with Page(w, h, HERE) as p:
            def snap(name):
                time.sleep(.4); p.shot(f"{name}-{w}.png"); wide = p.ev("document.documentElement.scrollWidth-innerWidth"); small = p.ev(T.SMALL); pale = p.ev(T.PALE)
                ok(wide <= 0 and not small and not pale, f"{w}x{h} {name}" + (f": {wide} px too wide" if wide > 0 else "") + (f": small targets {small}" if small else "") + (f": low contrast {pale}" if pale else ""))
            p.wait("document.querySelector('.test-in')"); snap("look-signin"); p.sign_in("seed-owner"); p.sees("Morgan L."); p.wait("document.querySelector('.numbers')&&!document.querySelector('.numbers[aria-busy]')", 20); snap("look-home")
            ok(p.ev("(function(){var e=document.querySelector('.ask .btn').getBoundingClientRect();return e.bottom<=innerHeight})()"), f"{w}x{h}: the first Approve button is on the screen without scrolling")
            if w < 700: p.ev("document.querySelector('.numbers').scrollIntoView()"); snap("look-home-numbers")
            p.press("It's a student: Morgan L."); snap("look-ask-student"); p.press("Cancel")
            goto(p, "codes", "Mrs. Lee"); p.press("Who used it"); p.wait("document.querySelector('.users li')"); snap("look-codes"); p.press("Make a code"); snap("look-make"); p.pick("Who may use it?", "One school"); p.pick("How many people?", "More than one"); snap("look-make-more"); p.press("Cancel")
            goto(p, "people", "Find somebody"); p.wait("document.querySelector('.people .who')"); snap("look-people"); p.fill("Name or email", "Uri"); p.press("Find"); p.wait("document.querySelectorAll('.people tbody tr').length===1"); p.press("Uri H."); p.sees("Hale Room"); snap("look-person"); p.press("Change the role"); p.pick("Role", "Parent"); snap("look-role"); p.press("Cancel"); p.press("Close")
            p.fill("Name or email", "zzz"); p.press("Find"); p.sees("Nobody found"); snap("look-nobody"); goto(p, "people/before", "Waiting for their first"); p.wait("document.querySelector('.list-row')"); snap("look-before")
            goto(p, "school", "Step 1"); snap("look-school-empty"); p.press("Add the student rule"); snap("look-rule"); p.press("Cancel")
            for r in ({"domain": "student.school.example", "outcome": "student"}, {"domain": "school.example", "outcome": "staff", "note": "teachers"}, {"domain": "a-very-long-school-name.k12.example", "outcome": "blocked"}): Person("seed-owner")("POST", "/owner/domain-rules", r)
            p.call("POST", "/refresh"); p.sees("Your rules"); snap("look-school"); goto(p, "site", "Earning speed"); snap("look-site")
            stale(); goto(p, "codes", "Mrs. Lee"); p.press("Make a code"); p.press("Make the code"); p.sees("confirm it's you"); snap("look-again"); p.fill("Test account", "seed-owner"); p.press("Sign in"); p.sees("Your new code"); snap("look-fresh"); p.press("I saved it")
            p.press("Cover the page"); p.sees("This page is covered"); snap("look-covered"); ok(not (e := p.quiet(("403",))), f"{w}x{h}: no console errors {e or ''}")

PARTS = {"door": door, "flow": flow, "people": people, "school": school, "again": again, "text": text, "cover": cover, "keys": keys, "errors": errors, "budget": budget, "looks": looks}
def main():
    want = sys.argv[1:] or list(PARTS)
    if any(w not in PARTS for w in want): sys.exit(__doc__)
    os.makedirs(T.OUT, exist_ok=True); flag("accounts_mode", "optional")
    rules = Person("seed-owner")("GET", "/owner/domain-rules")["rules"]; flags = Person("seed-owner")("GET", "/owner/flags")["flags"]
    if Person("seed-owner")("GET", "/owner/teacher-codes")["teacher_codes"]: print("      (teacher codes of this local copy are removed)")
    def back():
        clean(); me = Person("seed-owner")
        for r in rules: me("POST", "/owner/domain-rules", {k: r[k] for k in ("domain", "outcome", "local_pattern", "priority", "note") if r[k] is not None})
        flag("student_signup", flags["student_signup"]); flag("parent_approval", "on" if flags["parent_approval"] else "off")
    clean(); atexit.register(back)
    for w in want:
        try: PARTS[w]()
        except Exception as e: ok(False, f"{w} stopped: {type(e).__name__}: {e}")
        finally:
            if not requests.get(SITE + "/teach/", timeout=5).ok: T.web_start()
    others = [u for u in T.urls if not u.startswith((SITE + "/", "about:", "data:", "blob:"))]
    ok(not others, f"nothing was asked of another host, in {len(T.urls)} addresses {others or ''}")
    print(f"\n{len(bad)} failed" if bad else "\nall good"); sys.exit(1 if bad else 0)

if __name__ == "__main__": main()
