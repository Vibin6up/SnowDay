#!/usr/bin/env python3
"""The grown-ups' side of the pilot, in a real browser against the local server: schools with two endings and the fence that follows them, the owner's
waiting list and Health card, a parent who looks and tries, the first class that leads to picture cards, help, "Tap your name" for a child who cannot
read, and one child who was two students.

Usage:  export SNOWDAY_DEV_NAME=pilot
        python3 server/dev.py up && python3 server/dev.py seed
        python3 tools/test_pilot.py               everything; pictures for the owner in shots/review/pilot-fixes-for-owner/
        python3 tools/test_pilot.py owner names   only these parts (see PARTS at the end)
        python3 server/dev.py down

It makes its own accounts (seed-p16-..., seed-p12-...), and at the end removes them and puts the switches back. Exit 1 when a check fails."""
import atexit, json, os, re, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import shot, test_owner as O, test_teach as T
from qa import driver
from test_teach import FIND, SITE, Person, ok, sql

OUT = os.path.join(shot.ROOT, "shots/review/pilot-fixes"); FOR_OWNER = os.path.join(shot.ROOT, "shots/review/pilot-fixes-for-owner")
T.OUT = OUT
KIDS = ["Acorn Adler", "Aspen Birk", "Badger Cole", "Birch Dunn", "Bramble Elm", "Comet Fern", "Cricket Gale", "Dapple Hart", "Ember Isle", "Fable Jory", "Fern Knoll", "Frostle Lake", "Glimmer Moss", "Hazel North", "Icicle Orr",
        "Juniper Pine", "Kestrel Quill", "Linden Reed", "Maple Stone", "Nutmeg Thorn", "Otter Umber", "Pebble Vale", "Quartz Wren", "Robin Xylo", "Snowy Yarrow"]
row, flag, uid = O.row, O.flag, O.uid

def pic(p, name, w=None):
    """One of the owner's pictures."""
    p.ev("document.querySelectorAll('.toast-x').forEach(b=>b.click())"); time.sleep(.6); os.makedirs(FOR_OWNER, exist_ok=True); p.shot(name); os.replace(os.path.join(T.OUT, name), os.path.join(FOR_OWNER, name))
def clean():
    sql("DELETE FROM users WHERE auth_type = 'roster' AND id IN (SELECT x.u FROM (SELECT e.user_id u FROM enrollments e JOIN classes c ON c.id = e.class_id JOIN users o ON o.id = c.owner_user_id WHERE o.google_sub LIKE 'seed-p16-%') x);")
    O.clean(); flag("picture_login", "off"); flag("answers_upload", "off")
def fits(p, what):
    wide, small, pale = p.ev("document.documentElement.scrollWidth-innerWidth"), p.ev(T.SMALL), p.ev(T.PALE)
    ok(wide <= 0 and not small and not pale, f"{what}: fits, big targets, good contrast {[x for x in (wide if wide > 0 else 0, small, pale) if x] or ''}")

def owner():
    print("\n== a school with two endings, and who waits ==")
    clean(); flag("parent_approval", "on")
    with O.owner_page(to="school") as p:
        p.refused("409", r"owner/domain-rules", "a staff ending always asks first")
        ok(p.sees("What is your school or district called?"), "the first thing asked is the school's name"); p.fill("What is your school or district called?", "Pine Valley Schools")
        O.add_students(p, "students-pinevalley.example"); p.sees("Saved. New people at @students-pinevalley.example are students"); p.sees("Pine Valley Schools")
        p.fill("After the @ for teachers", "pvsd.example"); p.press("Add teacher addresses"); p.press("Yes, let them in"); p.sees("Saved. New people at @pvsd.example are teachers")
        s = Person("seed-owner")("GET", "/owner/schools")["schools"]; ok([(x["name"], x["endings"]) for x in s] == [("Pine Valley Schools", 2)], f"one school with both endings {s}")
        O.plain(p, "a school"); pic(p, "1-school-with-two-endings.png"); fits(p, "the school page")
        p.press("Change the name of Pine Valley Schools"); p.fill("Name of the school", "Pine Valley"); p.press("Save the name"); ok(p.sees("The name is saved") and p.wait("document.querySelector('.school-head h2').textContent==='Pine Valley'"), "a better name")
        p.press("Add another school"); p.fill("Name of the other school", "Oak Hill"); p.press("Add the school"); ok(p.sees("Oak Hill is added") and p.wait("document.querySelectorAll('.school').length===2"), "a second school")
        p.press("Remove the school Oak Hill"); ok(p.wait("document.querySelectorAll('.school').length===1"), "which goes again while it is empty")
    a = O.arrive("staff", "Morgan Lake", "teacher", "pvsd.example"); ok(O.role_of(a) == ("teacher", "approved"), "a teacher of that ending is in at once")
    O.arrive("priv", "Robin Teal", "teacher", "home.example", None); O.arrive("dad", "Dana Pine", "parent", "home.example", None); O.arrive("far", "Lee Frost", "teacher", "elsewhere.example")
    with O.owner_page() as p:
        p.sees("Robin T."); p.wait("document.querySelector('.health h2')"); time.sleep(.5)
        order = p.ev("[].map.call(document.querySelectorAll('.ask'),e=>[e.getAttribute('aria-label')].concat([].slice.call(e.querySelectorAll('.ask-do .btn'),0,2).map(b=>b.textContent.trim()+(b.classList.contains('main')?'*':''))))")
        ok(order == [["Robin T.", "Approve as parent*", "Approve as teacher"], ["Dana P.", "Approve as parent*", "Approve as teacher"], ["Lee F.", "Approve as teacher*", "Approve as parent"]], f"a private address: parent first, whatever they said; a school's address: teacher first {order}")
        pic(p, "5-waiting-list.png"); p.press("Approve as teacher: Robin T."); ok(p.sees("A teacher can make classes, add children, and see their names, answers and reports."), "one more look before a stranger is a teacher"); p.shot("approve-teacher.png")
        p.press("Cancel"); ok(row("SELECT approval FROM users WHERE google_sub = 'seed-p16-priv'").endswith("pending"), "Cancel approves nobody"); p.press("Approve as teacher: Robin T."); p.sees("In the pilot"); p.press("Yes, approve as a teacher"); p.sees("is approved as a teacher")
        p.press("Approve as parent: Dana P."); p.sees("Dana P. is approved as a parent"); p.press("Approve as teacher: Lee F."); ok(p.sees("elsewhere.example, which is not on your list of teacher endings"), "a school account of an ending nobody typed: one more look too"); p.press("Yes, approve as a teacher"); p.sees("Lee F. is approved as a teacher")

def fence():
    print("\n== who may add children ==")
    flag("picture_login", "on")
    def add(p, name, room):
        p.press("Make a class"); p.fill("Class name", room); p.pick("Grade", "1"); p.press("Make the class"); ok(p.sees(f"{room} is ready") and p.sees("Add students and print picture cards"), f"{name}: the first class leads to the cards")
        ok(p.ev("[].filter.call(document.querySelectorAll('main .btn'),b=>b.getClientRects().length).length") == 1, "with one next step"); p.shot(f"first-class-{room.split()[0].lower()}.png")
        p.press("Add students and print picture cards"); p.sees("Names, one on each line"); p.ev("document.querySelector('.pic-list textarea').focus()"); p.type("Maya Rivera\nLeo Kim"); p.press("Next")
    with T.Page() as p:
        p.refused("403", r"teacher/classes/\w+/roster/paste", "no school yet"); p.sign_in("seed-p16-priv"); add(p, "a private address nobody marked", "Mitten Room")
        ok(p.sees("Please open my row under People and set In the pilot to our school."), "the sentence to send to the owner"); O.plain(p, "the refusal"); pic(p, "3-refusal-sentence.png")
        with O.owner_page(to="people/teacher") as q:
            q.sees("Robin T."); q.press("Robin T."); q.sees("In the pilot: no school"); q.ev("(function(){var s=document.querySelector('select[aria-labelledby=pilot]');s.value=[].find.call(s.options,o=>o.text==='Pine Valley').value;s.dispatchEvent(new Event('change',{bubbles:true}))})()")
            ok(q.sees("In the pilot: Pine Valley"), "the owner marks the row"); O.plain(q, "a teacher's row"); q.ev("document.querySelector('#pilot').scrollIntoView({block:'center'})"); pic(q, "2-teacher-marked-for-a-school.png")
        p.press("Next"); ok(p.sees("Add 2 students"), "and the same press works now, without signing in again"); p.press("Add 2 students"); p.sees("2 students are in the class"); p.press("Print the cards"); p.press("Show the 2 cards"); p.sees("2 cards on 1 page")
        ok(p.wait("document.querySelectorAll('.login-card .lc-badge svg').length===2"), "each card has its shape"); p.shot("cards-with-badges.png"); p.press("Close")
    with T.Page() as p:
        p.sign_in("seed-p16-staff"); add(p, "a teacher of the staff ending, whose students' ending looks different", "Sled Room"); ok(p.sees("Add 2 students"), "no refusal")
    with T.Page() as p:
        p.refused("403", r"teacher/classes/\w+/roster/paste", "no school yet"); p.sign_in("seed-p16-far"); add(p, "a teacher of an ending nobody entered", "Far Room"); ok(p.sees("Please add elsewhere.example to our school as a teacher ending"), "that teacher hears which ending to ask for")

def parent():
    print("\n== a parent looks and tries ==")
    flag("parent_approval", "on")
    if "seed-p16-dad" not in sql("SELECT google_sub FROM users WHERE google_sub = 'seed-p16-dad';"): O.arrive("dad", "Dana Pine", "parent", "home.example", None)
    sql("UPDATE users SET approval = 'pending' WHERE google_sub = 'seed-p16-dad';")
    with T.Page() as p:
        p.sign_in("seed-p16-dad"); p.sees("Hello, Dana P."); t = p.text(); ok("for families" in t and "for teachers" not in t and "class code generation" not in t, "waiting: not called a teacher"); p.press("See what your child does"); ok(p.sees("What the teacher sees"), "what the child does, already now"); p.press("Back"); p.press("Help"); ok(p.sees("The owner of Snow Day has your request.") and not p.ev("!!document.querySelector('.help-contact')"), "somebody who waits is not given the contact"); p.press("Back")
        sql("UPDATE users SET approval = 'revoked' WHERE google_sub = 'seed-p16-dad';"); p.call("POST", "/refresh"); p.press("Help"); p.sees("Press what fits"); ok("Still stuck" not in p.text() and "has your request" not in p.text(), "and somebody who was denied gets nothing")
    Person("seed-owner")("PATCH", f"/owner/users/{uid('dad')}", {"approval": "approved"})
    with T.Page(first_visit=True) as p:
        p.sign_in("seed-p16-dad"); ok(p.sees("Have a look around"), "approved: their own page"); time.sleep(1.5); ok(p.ev("location.search===''"), "and no tour of a teacher's page opens")
        t = p.text(); ok("Your child's progress is with their class teacher" in t and "Try the game" in t and "New class" not in t and "for teachers" not in t and "Hide names" not in t, "try the game; the progress is with the teacher; no class to make"); pic(p, "4-parent-page.png"); fits(p, "the parent's page")
        p.ev("location.hash='#/new'"); time.sleep(.5); ok("Have a look around" in p.text() and "Class name" not in p.text(), "the address of “New class” leads nowhere"); p.press("See what your child does"); ok(p.sees("Learning in between"), "six pictures of a child's day"); p.shot("child-day.png"); fits(p, "the child's day")
        Person("seed-owner")("PATCH", f"/owner/users/{uid('dad')}", {"home_classes": True}); p.ev("location.hash='#/'"); p.call("POST", "/refresh"); ok(p.sees("The owner of Snow Day opened this for you") and "New class" in p.text(), "until the owner opens it for this one parent")

def helping():
    print("\n== help ==")
    with T.Page() as p:
        p.press("Help"); ok(p.sees("Press what fits") and p.sees("Sign in to see how to reach the owner"), "before signing in"); p.press("Back"); p.sign_in("seed-teacher-1"); p.press("Pinecone Room"); p.sees("Acorn A."); p.press("Help")
        ok(p.sees("The owner has not put a phone number or address here yet."), "beside a class; without a contact in the private settings it says so"); p.press("A child cannot sign in"); p.sees("in the order on the card"); pic(p, "6-help-page.png"); fits(p, "help")
        p.press("The reports are empty"); ok(p.sees("Reports are switched off for all of Snow Day right now"), "and it knows that reports are off"); p.press("Your account"); ok(p.wait(f"{FIND}('Help')"), "it is in the account menu too")
        for q in ("A child lost the card", "A child joined the wrong class", "A child sees a game that is not theirs", "The page or the game is slow"): ok(q in p.ev("document.body.innerText"), q)

def names():
    print("\n== tap your name ==")
    import test_account as A
    flag("picture_login", "on"); O.arrive("tap", "Tessa Snow", "teacher", "school.example"); sql("UPDATE users SET approval = 'approved' WHERE google_sub = 'seed-p16-tap'; INSERT INTO schools (name, created_at) VALUES ('Tap School', UTC_TIMESTAMP()); INSERT INTO school_people (user_id, school_id, set_at) SELECT u.id, s.id, UTC_TIMESTAMP() FROM users u, schools s WHERE u.google_sub = 'seed-p16-tap' AND s.name = 'Tap School';")
    t = Person("seed-p16-tap"); c = t("POST", "/teacher/classes", {"name": "Tap Room", "grade": 1, "login_mode": "roster"}); at = f"/teacher/classes/{c['id']}"
    t("POST", at + "/roster/paste", {"names": "\n".join(KIDS), "students": 0}); cards = {x["display_name"]: x for x in t("GET", at + "/roster/cards")["cards"]}
    art = json.load(open(os.path.join(shot.ROOT, "teach/img/badges.json"), encoding="utf-8")); word = lambda n: f"{art['colours'][n % 6]['say']} {art['shapes'][n // 6]['say']}"
    A.OUT = OUT
    with A.Page(w=1024, h=768) as p:
        p.press("I have a class code"); p.tap_code(c["code"]); p.press("Go"); p.card("names"); T.OUT = OUT
        n = lambda: p.ev("document.querySelectorAll('.acct-name').length"); ok(n() == 12 and p.ev("document.querySelectorAll('.acct-name .acct-badge').length") == 12, "twelve names, each with its shape")
        small = p.ev("[].map.call(document.querySelectorAll('.acct-name,.acct-turn'),b=>b.getBoundingClientRect()).filter(r=>r.width<64||r.height<64).length"); ok(small == 0, "every target at least 64 px each way")
        ok(p.ev("(function(){var c=document.querySelector('.acct-card').getBoundingClientRect(),b=document.querySelector('.acct-body');return c.bottom<=innerHeight&&b.scrollHeight<=b.clientHeight+1})()"), "all on the screen, nothing to scroll")
        ok("Find the shape from your card" in " ".join(p.ev("__said")) and "Tap the big arrow" in " ".join(p.ev("__said")), "said aloud: find the shape, and what the arrow does"); time.sleep(.5); os.makedirs(FOR_OWNER, exist_ok=True); p.shot("7-tap-your-name-25-children-tablet.png"); os.replace(os.path.join(OUT, "7-tap-your-name-25-children-tablet.png"), os.path.join(FOR_OWNER, "7-tap-your-name-25-children-tablet.png"))
        p.press("More names"); p.press("More names"); ok(n() == 1 and p.ev("document.querySelector('.acct-dots').getAttribute('aria-label')") == "Page 3 of 3" and p.ev("document.querySelectorAll('.acct-turn')[1].disabled"), "the last page has the last child"); p.press("Names before these"); ok(n() == 12, "and back")
        who = p.ev("document.querySelectorAll('.acct-name')[3].querySelector('span').textContent"); p.press(who); p.card("pictures"); ok(p.ev("__said.join('|')").find(word(cards[who]["badge"])) >= 0, f"a tap says the name and the shape: {who} {word(cards[who]['badge'])}")
        ok(p.ev("!!document.querySelector('#acctHead .acct-badge')"), "which stands on the next screen too, so a wrong tap shows"); p.press("Not me"); p.card("names"); ok(p.ev("document.querySelector('.acct-dots').getAttribute('aria-label')") == "Page 2 of 3", "“Not me” goes back to the same page")
        html = p.ev("document.documentElement.outerHTML"); ok("img/pictures" not in html, "no login picture is on the page with the names")
        for w, h in ((1366, 600), (390, 844)): p.fit(w, h); time.sleep(.5); p.shot(f"names-{w}.png"); ok(p.ev("[].every.call(document.querySelectorAll('.acct-name,.acct-turn:not(:disabled)'),b=>{var r=b.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.height>=60&&r.width>=100||b.classList.contains('acct-turn')&&r.width>=60&&r.height>=60})&&[].every.call(document.querySelectorAll('.acct-name'),b=>b.scrollWidth<=b.clientWidth+1)"), f"{w}x{h}: big targets, nothing sticks out")

def twins():
    print("\n== the same child twice ==")
    if "Tap Room" not in sql("SELECT name FROM classes WHERE name = 'Tap Room';"): names()
    cid, code = row("SELECT CONCAT(public_id, ' ', join_code) FROM classes WHERE name = 'Tap Room'").split()[-2:]
    sql("INSERT INTO domain_rules (domain, outcome, priority, created_at) VALUES ('student.school.example', 'student', 0, UTC_TIMESTAMP()); INSERT INTO school_endings (rule_id, school_id) SELECT r.id, s.id FROM domain_rules r, schools s WHERE r.domain = 'student.school.example' AND s.name = 'Tap School'; UPDATE classes SET login_mode = 'both' WHERE name = 'Tap Room';")
    O.arrive("kid", "Birch Dunn", None, "student.school.example"); Person("seed-p16-kid")("POST", "/me/class/join", {"code": code})
    with T.Page(path=f"/teach/#/c/{cid}") as p:
        p.sign_in("seed-p16-tap"); ok(p.sees("Is Birch D. here twice?"), "the class page notices"); p.press("This is the same child"); p.sees("Pick the name on the card"); p.shot("same-child-pick.png"); ok(p.ev("!!document.querySelector('.same-who .on')"), "the likely one is picked already")
        p.press("Next"); ok(p.sees("This game stays:") and p.sees("The two games are not added together"), "which game stays, before anything happens"); p.shot("same-child-sure.png"); p.press("Yes, the same child"); ok(p.sees("is one student now"), "done")
        ok(p.wait("!document.body.innerText.includes('here twice')") and int(row("SELECT COUNT(*) FROM enrollments e JOIN classes c ON c.id = e.class_id WHERE c.name = 'Tap Room' AND e.status = 'active'").split()[-1]) == 25, "25 children again")
        p.press("Birch D."); p.sees("It stands beside the name"); p.press("Change"); p.sees("A new shape for"); p.shot("badge-change.png"); p.press("red heart"); ok(p.sees("has the red heart now"), "the teacher can give another shape")
        p.press("Close"); p.press("Birch D."); p.press("Undo Google"); ok(p.sees("Undo Google does not bring the other game back") and p.sees("Take them apart"), "the panel says what Undo Google does, and who takes the two apart"); time.sleep(.4); p.shot("undo-google-merged.png"); fits(p, "Undo Google"); p.press("Undo Google"); ok(p.sees("Google is taken off again"), "and it works on a merged student")
    with O.owner_page(to="people/student") as q:
        q.fill("Name or email", "Birch D"); q.press("Find"); q.wait("document.querySelectorAll('.people tbody tr').length>=1"); q.press("Birch D."); q.sees("Two accounts became this one"); q.press("Take them apart"); q.sees("Take the two apart?"); q.shot("take-apart.png"); q.press("Take them apart"); ok(q.sees("They are two students again"), "and the owner can take them apart")

def health():
    print("\n== is Snow Day well? ==")
    kept = [r.split("\t") for r in sql("SELECT k, v FROM app_kv WHERE k LIKE 'cron.%' OR k LIKE 'nightly.%';").strip().split("\n")[1:]]
    now = int(time.time()); sql(f"REPLACE INTO app_kv VALUES ('cron.nightly', '{now - 6 * 3600}', UTC_TIMESTAMP()), ('cron.backup', '{now - 5 * 3600}', UTC_TIMESTAMP()); DELETE FROM app_kv WHERE k LIKE 'nightly.%'; DELETE FROM client_errors; DELETE FROM sync_flags;")
    try:
        with O.owner_page(390, 844) as p:
            p.wait("document.querySelector('.health h2')"); ok(p.sees("Last good backup"), "the first card says when the last backup was"); first = p.ev("document.querySelector('#main .card').classList.contains('health')"); ok(first, "and it is the first card"); p.shot("health-well.png")
        sql(f"""REPLACE INTO app_kv VALUES ('cron.backup', '{now - 50 * 3600}', UTC_TIMESTAMP()); INSERT INTO client_errors (build, sig, message, ua_family, seen, first_at, last_at) VALUES ('0.9.1', 'pilotpil', 'TypeError: hat is not on a head', 'ChromeOS Chrome 142', 3, UTC_TIMESTAMP(), UTC_TIMESTAMP());
            INSERT INTO sync_flags (user_id, eid, kind, reasons, enforced, amount, occurred_at, received_at) SELECT id, UNHEX(REPEAT('ab', 16)), 'coins', 'over_minute', 0, 400, UTC_TIMESTAMP(), UTC_TIMESTAMP() FROM users WHERE google_sub = 'seed-student-001';""")
        with O.owner_page(390, 844) as p:
            ok(p.sees("Snow Day needs you"), "a backup that is late is said first"); p.press("Show "); ok(p.sees("No good backup since") and p.sees("php ~/snowday-app/bin/backup.php"), "with what to do: the exact line"); ok(p.sees("The game made a mistake on ChromeOS Chrome 142, 3 times") and p.sees("400 coins, too many coins in a minute"), "a fault of the game and an unlikely event, in words"); ok(p.sees("Sent by a browser, not checked"), "with a warning about text from outside")
            ok("A child in " in p.text() and "Acorn A." not in p.text(), "no child's name on the first screen"); p.press("Show who: a child"); ok(p.sees("Acorn A."), "until it is asked for"); p.call("POST", "/refresh"); p.press("Show ")
            fits(p, "the Health card on a phone"); p.ev("scrollTo(0,0)"); pic(p, "8-health-card-phone.png")
            O.goto(p, "site", "Answers go to the server"); p.press("Change: Answers go to the server"); ok(p.sees("every report stays empty"), "the reports switch says what off means, and asks first"); p.shot("answers-switch.png"); p.press("Switch it on"); ok(p.sees("Answers go to the server: On.") and Person("seed-owner")("GET", "/owner/flags")["flags"]["answers_upload"] == "on", "and can be switched here")
    finally:
        sql("DELETE FROM app_kv WHERE k LIKE 'cron.%' OR k LIKE 'nightly.%'; DELETE FROM client_errors WHERE build = '0.9.1'; DELETE FROM sync_flags WHERE eid = UNHEX(REPEAT('ab', 16));" + "".join(f"REPLACE INTO app_kv VALUES ('{k}', '{v}', UTC_TIMESTAMP());" for k, v in kept if "'" not in v))

PARTS = {"owner": owner, "fence": fence, "parent": parent, "help": helping, "names": names, "twins": twins, "health": health}
def main():
    want = sys.argv[1:] or list(PARTS)
    if any(w not in PARTS for w in want): sys.exit(__doc__)
    os.makedirs(OUT, exist_ok=True); flag("accounts_mode", "optional"); me = Person("seed-owner"); rules = me("GET", "/owner/domain-rules")["rules"]
    def back():
        clean()
        for x in rules: me("POST", "/owner/domain-rules", {k: x[k] for k in ("domain", "outcome", "local_pattern", "priority", "note") if x[k] is not None} | {"confirm": True})
    clean(); atexit.register(back)
    if "fence" in want and "owner" not in want: owner()
    for w in want:
        try: PARTS[w]()
        except Exception as e: ok(False, f"{w} stopped: {type(e).__name__}: {e}")
    print(f"\n{len(T.bad)} failed" if T.bad else "\nall good"); sys.exit(1 if T.bad else 0)

if __name__ == "__main__": driver.main(main)
