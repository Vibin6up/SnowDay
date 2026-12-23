#!/usr/bin/env python3
"""The teacher's screens for "add Google to a picture login" (D89, D94), driven in a real browser against the local server.

Usage:  export SNOWDAY_DEV_NAME=links
        python3 server/dev.py up && python3 server/dev.py seed
        python3 tools/test_links.py               all checks, screenshots in shots/review/links/
        python3 tools/test_links.py yes lost      only these parts (yes no empty used stale lost undo roles hide names leaving size looks)
        python3 server/dev.py down

It makes its own accounts (seed-links-...) and removes them. There is no Google here, so a child's request is written into the
database as the server writes it (the child's own way to ask is tested in server/tests/roster/link_test.php). Everything after that,
the teacher's answers and what they do, is the real server. Exit 1 when a check fails."""
import atexit, gzip, json, os, re, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import test_teach as T
import test_pictures as P
from test_teach import SITE, ROOT, Person, ok, sql
from qa import driver

OUT = P.OUT = T.OUT = os.path.join(ROOT, "shots/review/links")
WHO = P.WHO = "seed-links-"
NAMES = ["Maya Rivera", "Leo Kim", "Zoe Ash", "Ben Fox", "Ada Orr", "Sam Pine"]
ONLY_UNDO = "Printing new picture cards does not sign out a Google account that was approved by mistake. Only Undo does."
SECRET = re.compile(r"@|mail\.example|seed-links|hmac")

class Class(P.Room):
    def __init__(self, api, name, names=NAMES, **more):
        super().__init__(api, name, names, **more)
        self.kids = {s["display_name"]: s["id"] for s in api("GET", self.at + "/students")["students"]}
    def ask(self, kid, who, google="", account="student", started="child"):
        """A waiting request, as GoogleLink::write() leaves it. @return its id"""
        rid = os.urandom(6).hex(); name = "NULL" if google is None else f"'{google or re.sub(r' [0-9]+$', '', kid)}'"
        sql(f"""DELETE FROM google_links WHERE user_id = (SELECT id FROM users WHERE public_id = '{self.kids[kid]}');
            INSERT INTO google_links (user_id, public_id, state, started, google_sub, email_hmac, email_domain, hd, google_name, google_account, asked_at, expires_at)
            SELECT id, '{rid}', 'pending', '{started}', '{WHO}{who}', UNHEX(SHA2('{who}', 256)), 'mail.example', NULL, {name}, '{account}', UTC_TIMESTAMP(), UTC_TIMESTAMP() + INTERVAL 14 DAY FROM users WHERE public_id = '{self.kids[kid]}';""")
        return rid
    def take_back(self, kid): sql(f"DELETE FROM google_links WHERE user_id = (SELECT id FROM users WHERE public_id = '{self.kids[kid]}');")
    def row(self, kid): return next(s for s in self.api("GET", self.at + "/google-links")["students"] if s["id"] == self.kids[kid])
    def link(self, kid, rest=""): return f"{self.at}/students/{self.kids[kid]}/google-link{rest}"
def own_player(who, used=False):
    """The Google account signed in on the front page first, and has a player of its own."""
    sql(f"INSERT INTO users (public_id, google_sub, role, role_source, approval, email_domain, display_name, created_at) VALUES (LEFT(MD5('{WHO}{who}'), 12), '{WHO}{who}', 'student', 'domain', 'none', 'mail.example', 'Frosty Fox', UTC_TIMESTAMP());")
    if used: use(who)
def use(who): sql(f"INSERT INTO wallets (user_id, balance, lifetime_earned, updated_at) SELECT id, 5, 5, UTC_TIMESTAMP() FROM users WHERE google_sub = '{WHO}{who}' ON DUPLICATE KEY UPDATE balance = 5, lifetime_earned = 5;")
def exists(who): return "1" in sql(f"SELECT COUNT(*) AS n FROM users WHERE google_sub = '{WHO}{who}';").split()
def who_is(who): return Person(WHO + who)("GET", "/me")["user"]["id"]

def lose(p, what, done=True, blind=0):
    """The answer to one call gets lost. done: the server did the work. blind: so many calls after it fail too."""
    p.ev("""(function(re,done,blind){var f=window.__real=window.__real||window.fetch,hit=0,sent=window.__sent=[];window.fetch=function(u,o){var go=o&&o.method&&o.method!=='GET'&&/google-link/.test(u);if(go)sent.push(u);
     if(!hit&&go&&re.test(u)){hit=1;return (done?f(u,o):Promise.resolve()).then(function(){throw new TypeError('lost')})}if(hit&&/google-link/.test(u)&&blind-->0)return Promise.reject(new TypeError('lost'));return f(u,o)}})(/%s/,%s,%d),1""" % (what, json.dumps(done), blind))
def panel(p, name):
    """The student's name in the list: the buttons of a request hold the name as well."""
    js = f"[].find.call(document.querySelectorAll('.roster .who'),e=>e.querySelector('.clip').textContent==={json.dumps(name)})"
    p.wait(js); p.ev(js + ".click()"); p.wait("document.querySelector('dialog.drawer[open]')")
def back(p): p.ev("window.fetch=window.__real,1")
def bar(p): return p.ev("(document.querySelector('.links-asks')||{}).innerText||''")
def no_bar(p, secs=25): return p.wait("!document.querySelector('.links-asks')", secs, "the list of requests goes")
def not_red(p): return not p.ev("!!document.querySelector('.toast.bad,dialog[open] .error')")
def public(p, what, *names):
    """Nothing of a Google account on a screen that may be on a projector."""
    html = p.ev("document.documentElement.outerHTML"); found = [n for n in names + ("personal account", "school account", "student's account", "mail.example") if n in html]
    ok(not found, f"{what}: nothing of the Google account {found or ''}")
def end(p, allowed=()): ok(not (e := p.quiet(allowed)), f"no console errors {e or ''}")

# ---------- the parts ----------
def yes():
    print("\n== a child asks, the teacher approves ==")
    api = P.teacher("yes"); room = Class(api, "Pine Room"); cards = room.cards()
    with P.Page(who="yes") as p:
        p.sees("Pine Room"); p.to(room); p.sees("6 students have cards"); ok(not bar(p), "nobody asks: the page says nothing")
        room.ask("Maya R.", "g1", "Milo Q.", "personal"); room.ask("Leo K.", "g2", "Leo K."); room.ask("Zoe A.", "g3", None, "school", "teacher")
        ok(p.sees("3 students ask to add Google", 25), "three ask: it shows by itself, with the number"); said = bar(p); ok(all(n in said for n in ("Maya R.", "Leo K.", "Zoe A.")) and said.count("Not this child") == 3, "each with the roster name and the two buttons"); public(p, "the class page", "Milo Q."); p.shot("list-1366.png")
        p.press("Approve Google for Maya R."); p.sees("Add Google for Maya R.?"); t = p.text(); ok("Milo Q." in t and "a personal account, not from a school" in t, "a click shows the Google name and what kind of account"); ok("The names are not the same" in t and "Did you do this?" in t and "Private: not on the board" in t, "with the warning about another name, and the question to ask"); ok(not SECRET.search(t), "no address, domain or id"); p.shot("approve-1366.png")
        ok(room.row("Maya R.")["request"] is not None, "nothing has happened yet"); p.press("Approve"); ok(p.sees("Maya R. can sign in with Google now"), "approved"); t = p.text(); ok("Milo Q." in t and ONLY_UNDO in t, "it shows what is linked now, and that only Undo signs a wrong account out"); p.shot("linked-1366.png")
        ok(who_is("g1") == room.kids["Maya R."], "the Google account now opens the same child"); ok(P.child(room.code, "Maya R.", cards["Maya R."])[0] == 200, "and the pictures go on working")
        p.press("Done"); p.closed(); ok("2 students ask" in bar(p) and "Maya R." not in bar(p), "the list is shorter"); public(p, "afterwards", "Milo Q.")
        p.press("Approve Google for Leo K."); p.sees("Add Google for Leo K."); ok("The names are not the same" not in p.text(), "the same name: no warning"); p.press("Close"); p.closed()
        p.press("Approve Google for Zoe A."); ok(p.sees("no name we can show") and "Asked on a teacher's screen" in p.text() and "school or company" in p.text(), "no usable name, a company's account, asked on the teacher's screen: said so"); p.press("Close"); p.closed()
        panel(p, "Leo K."); p.sees("Waiting for you"); ok("Leo K. asks to add a Google account" in p.text(), "the private panel: waiting"); p.shot("panel-waiting-1366.png"); p.press("Approve"); p.press("Approve"); p.sees("Leo K. can sign in with Google now"); p.press("Done"); ok(p.sees("Leo K. can also sign in with Google") and ONLY_UNDO in p.text(), "approved from the panel: it shows the link and the sentence"); p.shot("panel-linked-1366.png"); p.press("Close"); p.closed()
        panel(p, "Ben F."); ok(p.sees("Not added. Ben F. signs in with pictures"), "a child without Google: not added"); p.press("Close"); p.closed()
        p.press("More for Leo K."); p.press("New pictures"); ok(p.sees("Only Undo does"), "beside “New pictures” too, for a child with a link"); p.shot("renew-warning-1366.png"); p.press("Make new pictures"); ok(p.sees("only Undo in the private panel ends that"), "and again when the new card is printed"); p.press("Cancel"); p.closed()
        p.press("More for Ben F."); p.press("New pictures"); time.sleep(.6); ok("Only Undo" not in p.text(), "not for a child without one"); p.press("Cancel"); p.closed()
        p.press("More for picture cards"); p.press("New pictures for everyone"); ok(p.sees("2 students can also sign in with a Google account"), "and for everyone, with the number"); p.press("Cancel"); p.closed()
        end(p)

def no():
    print("\n== not this child ==")
    api = P.teacher("no"); room = Class(api, "Elm Room"); room.ask("Maya R.", "n1", "Milo Q."); room.ask("Leo K.", "n2")
    with P.Page(who="no") as p:
        p.sees("Elm Room"); p.to(room); p.sees("2 students ask"); p.press("Not this child: Maya R."); p.sees("Not Maya R.?"); p.press("Cancel"); p.closed(); ok(room.row("Maya R.")["request"] is not None, "Cancel changes nothing")
        p.press("Not this child: Maya R."); p.shot("refuse-1366.png"); p.press("Do not add it"); ok(p.sees("The request of Maya R. is deleted, and Google was not added"), "refused"); ok(room.row("Maya R.")["request"] is None and not room.row("Maya R.")["google"], "the request is deleted, and nothing is linked"); ok(p.wait("document.querySelector('.links-asks').innerText.includes('1 student asks')"), "one left")
        p.press("New pictures"); ok(p.sees("New pictures for Maya R.?"), "and new pictures are one press away"); p.press("Cancel"); p.closed()
        panel(p, "Leo K."); p.sees("Waiting for you"); p.press("Not this child"); p.press("Do not add it"); ok(p.sees("Not added. Leo K. signs in with pictures"), "the same in the private panel"); p.press("Close"); p.closed(); ok(no_bar(p), "nobody asks any more"); end(p)

def empty():
    print("\n== the Google account has an empty player ==")
    api = P.teacher("empty"); room = Class(api, "Fir Room"); own_player("e1"); room.ask("Maya R.", "e1")
    with P.Page(who="empty") as p:
        p.refused("409", r"teacher/classes/\w+/students/\w+/google-link/\w+/approve", "the server asks first: that account has a player")
        p.sees("Fir Room"); p.to(room); p.sees("1 student asks"); p.press("Approve Google for Maya R."); p.press("Approve"); ok(p.sees("This Google account already has an empty player. Remove it and add Google?"), "409 google_has_empty_player: a step of its own asks"); p.shot("empty-1366.png")
        ok(exists("e1") and who_is("e1") != room.kids["Maya R."], "nothing is removed before the yes"); p.press("Cancel"); p.closed(); ok("1 student asks" in bar(p) and exists("e1"), "Cancel: the request waits on, the player is there")
        p.press("Approve Google for Maya R."); p.press("Approve"); p.press("Remove it and add Google"); ok(p.sees("Maya R. can sign in with Google now") and "The empty player is removed" in p.text(), "with the yes: removed and linked in one step"); ok(who_is("e1") == room.kids["Maya R."], "the Google account opens the child"); p.press("Done"); p.closed()
        # Something is saved in it between the question and the yes
        own_player("e2"); room.ask("Leo K.", "e2"); p.sees("1 student asks", 25); p.press("Approve Google for Leo K."); p.press("Approve"); p.sees("Remove it and add Google?"); use("e2"); p.press("Remove it and add Google"); ok(p.sees("already has a player of its own with something saved in it") and exists("e2"), "used meanwhile: it is not removed, and the page says why"); p.press("OK"); p.closed(); ok(no_bar(p) and not room.row("Leo K.")["google"], "the request is closed"); end(p, ("409",))

def used():
    print("\n== the Google account has a player in use, or is somebody's ==")
    api = P.teacher("used"); room = Class(api, "Oak Room"); own_player("u1", True); own_player("u2"); room.ask("Maya R.", "u1"); room.ask("Leo K.", "u2")
    with P.Page(who="used") as p:
        p.refused("409", r"teacher/classes/\w+/students/\w+/google-link/\w+/approve", "that account plays already, or belongs to somebody else")
        p.sees("Oak Room"); p.to(room); p.sees("2 students ask"); p.press("Approve Google for Maya R."); ok(p.sees("It cannot be added") and not p.ev(f"[].some.call(document.querySelectorAll('dialog[open] button'),e=>e.textContent==='Approve')"), "known beforehand: it says so, and has no Approve"); p.shot("used-1366.png"); p.press("Not this child"); p.press("Do not add it"); p.sees("The request of Maya R. is deleted, and Google was not added")
        p.press("Approve Google for Leo K."); p.sees("Add Google for Leo K."); use("u2"); p.press("Approve"); ok(p.sees("This Google account cannot be added") and "Two games are never mixed" in p.text(), "409 google_has_player: said in words for the teacher"); p.shot("used-409-1366.png"); ok("ask your teacher" not in p.text(), "not in those for the child"); p.press("OK"); p.closed(); ok(no_bar(p), "the request is gone")
        own_player("u3"); room.ask("Zoe A.", "u3"); p.sees("1 student asks", 25); p.press("Approve Google for Zoe A."); p.sees("Add Google for Zoe A."); sql(f"UPDATE users SET role = 'teacher', approval = 'pending' WHERE google_sub = '{WHO}u3';"); p.press("Approve"); ok(p.sees("belongs to somebody else in Snow Day already"), "a grown-up's account: refused, with the reason"); p.press("OK"); p.closed(); ok(not room.row("Zoe A.")["google"], "and nothing is linked"); end(p, ("409",))

def stale():
    print("\n== the request is not what it was ==")
    api = P.teacher("stale"); room = Class(api, "Ash Room"); room.ask("Maya R.", "s1")
    with P.Page(who="stale") as p:
        p.refused("409", r"teacher/classes/\w+/students/\w+/google-link(/\w+/(approve|refuse))?", "the request has changed meanwhile")
        p.sees("Ash Room"); p.to(room); p.sees("1 student asks"); room.take_back("Maya R."); ok(no_bar(p) and not_red(p), "taken back: the list goes by itself")
        for what, press, window in (("Approve Google for", "Approve", "Add Google for"), ("Not this child:", "Do not add it", "Not Maya R.")):
            room.ask("Maya R.", "s1"); p.sees("1 student asks", 25); p.press(f"{what} Maya R."); p.sees(window); room.take_back("Maya R."); p.press(press); ok(p.sees("is not waiting to add Google any more") and not_red(p), f"taken back while the window was open, “{press}”: a quiet word, no error"); p.closed(); no_bar(p)
        room.ask("Maya R.", "s1"); p.sees("1 student asks", 25); p.press("Approve Google for Maya R."); p.sees("Add Google for"); room.take_back("Maya R."); ok(p.wait("!document.querySelector('dialog[open]')", 25) and not_red(p), "and nothing pressed: the window closes by itself")
        room.ask("Maya R.", "s1"); p.sees("1 student asks", 25); p.press("Approve Google for Maya R."); p.sees("Add Google for"); room.ask("Maya R.", "s-other", "Milo Q."); p.press("Approve"); p.sees("is not waiting to add Google any more"); ok(not room.row("Maya R.")["google"] and room.row("Maya R.")["request"], "another request took its place: the old window does not approve the new one"); p.closed(); ok(p.sees("1 student asks", 25), "the new one is in the list")
        rid = room.row("Maya R.")["request"]["id"]; p.press("Approve Google for Maya R."); p.sees("Add Google for"); api("POST", room.link("Maya R.", f"/{rid}/approve")); p.press("Approve"); ok(p.sees("Maya R. can sign in with Google now") and not_red(p), "a colleague approved it meanwhile: it shows the link"); p.press("Done"); p.closed()
        rid = room.ask("Leo K.", "s2"); p.sees("1 student asks", 25); p.press("Not this child: Leo K."); p.sees("Not Leo K."); api("POST", room.link("Leo K.", f"/{rid}/approve")); p.press("Do not add it"); ok(p.sees("Somebody has approved this Google account for Leo K. already"), "approved meanwhile, and this teacher says no: that is said aloud"); p.closed(); p.press("Close this message")
        panel(p, "Leo K."); p.press("Undo Google"); p.sees("Undo Google for Leo K."); api("DELETE", room.link("Leo K.")); p.press("Undo Google"); ok(p.sees("Google is taken off again") and not_red(p), "undone by a colleague already: the same good end"); p.press("Done"); p.press("Close"); p.closed()
        room.ask("Zoe A.", "s3"); p.sees("1 student asks", 25); p.press("Approve Google for Zoe A."); p.sees("Add Google for"); api("POST", f"{room.at}/students/{room.kids['Zoe A.']}/remove"); p.press("Approve"); ok(p.wait("!document.querySelector('dialog[open]')"), "taken out of the class meanwhile: the window closes"); ok(no_bar(p), "and the list is right"); end(p, ("409", "404"))

def lost():
    print("\n== answers that get lost, and double clicks ==")
    api = P.teacher("lost"); room = Class(api, "Fog Room"); [room.ask(k, "l" + k[0], k) for k in ("Maya R.", "Leo K.", "Zoe A.", "Ben F.")]
    with P.Page(who="lost") as p:
        p.refused("409", r"teacher/classes/\w+/students/\w+/google-link/\w+/approve", "the lost answer had arrived: asked again, it is done already")
        p.sees("Fog Room"); p.to(room); p.sees("4 students ask")
        lose(p, "approve$"); p.press("Approve Google for Maya R."); p.press("Approve"); ok(p.sees("Maya R. can sign in with Google now"), "approved, answer lost: the page looks and shows the link"); p.press("Done"); p.closed(); back(p)
        lose(p, "approve$", done=False); p.press("Approve Google for Leo K."); p.press("Approve"); ok(p.sees("nothing has changed. You can try again") and not room.row("Leo K.")["google"], "never arrived: it says so, and that is true"); p.press("Approve"); ok(p.sees("Leo K. can sign in with Google now"), "the second press works"); p.press("Done"); p.closed(); back(p)
        lose(p, "approve$", blind=9); p.press("Approve Google for Zoe A."); p.press("Approve"); ok(p.sees("we do not know yet whether it worked"), "still no connection: it says it does not know"); p.shot("lost-1366.png"); back(p); p.press("Approve"); ok(p.sees("Zoe A. can sign in with Google now"), "the same button finds out"); p.press("Done"); p.closed()
        lose(p, "nothing"); p.press("Approve Google for Ben F."); p.sees("Add Google for"); p.ev("(function(){var b=[].find.call(document.querySelectorAll('dialog[open] button'),e=>e.textContent==='Approve');b.click();b.click();b.click()})(),1"); ok(p.sees("Ben F. can sign in with Google now") and len(p.ev("__sent")) == 1, "three clicks at once: sent once"); p.press("Done"); p.closed(); back(p)
        room.ask("Ada O.", "lA"); p.sees("1 student asks", 25); lose(p, "refuse$"); p.press("Not this child: Ada O."); p.press("Do not add it"); ok(p.sees("Ada O. is not waiting to add Google any more") and not room.row("Ada O.")["request"], "refused, answer lost: it is gone, and it says so"); p.closed(); back(p)
        panel(p, "Maya R."); p.press("Undo Google"); lose(p, "google-link$"); p.press("Undo Google"); ok(p.sees("Google is taken off again") and not room.row("Maya R.")["google"], "Undo, answer lost: the page finds out"); back(p); p.press("Done"); p.press("Close"); p.closed()
        panel(p, "Leo K."); p.press("Undo Google"); lose(p, "google-link$", done=False); p.press("Undo Google"); ok(p.sees("nothing has changed") and room.row("Leo K.")["google"], "Undo never arrived: still linked, and it says so"); back(p); p.press("Cancel"); p.press("Close"); p.closed(); end(p)

def undo():
    print("\n== undo ==")
    api = P.teacher("undo"); room = Class(api, "Bay Room"); cards = room.cards(); rid = room.ask("Maya R.", "d1", "Milo Q.", "personal"); api("POST", room.link("Maya R.", f"/{rid}/approve"))
    rid = room.ask("Leo K.", "d2"); api("POST", room.link("Leo K.", f"/{rid}/approve")); wrong = Person(WHO + "d1")
    with P.Page(who="undo") as p:
        p.sees("Bay Room"); p.to(room); panel(p, "Maya R."); p.sees("Undo Google"); ok(ONLY_UNDO in p.text(), "the sentence stands beside Undo"); p.press("Undo Google"); p.sees("Undo Google for Maya R.?"); ok("Milo Q." in p.text() and ONLY_UNDO in p.text(), "the question names the account"); p.shot("undo-1366.png"); p.press("Cancel"); time.sleep(.3); ok(room.row("Maya R.")["google"], "Cancel changes nothing")
        p.press("Undo Google"); p.press("Undo Google"); ok(p.sees("Google is taken off again") and "can sign in with pictures" in p.text(), "undone, and the child can sign in"); p.shot("undone-1366.png")
        ok(wrong.s.get(SITE + "/api/v1/me", timeout=30).status_code == 401, "the wrong account is signed out"); ok(P.child(room.code, "Maya R.", cards["Maya R."])[0] == 200, "the pictures work")
        p.press("New pictures"); ok(p.sees("New pictures for Maya R.?"), "new pictures are offered next"); p.ev("[].find.call(document.querySelectorAll('dialog[open]'),d=>d.innerText.includes('New pictures for Maya R.')).querySelector('footer .btn').click(),1"); ok(p.sees("Not added. Maya R. signs in with pictures"), "the panel is right behind it"); p.press("Close"); p.closed()
        api("PATCH", room.at, {"login_mode": "google"}); p.wait("!document.querySelector('.pic-bar')", 25); panel(p, "Leo K."); p.press("Undo Google"); ok(p.sees("cannot sign in with pictures now, because picture cards are switched off"), "picture cards are off: it warns first"); p.press("Undo Google"); ok(p.sees("Google is taken off again") and "because picture cards are switched off" in p.text(), "can_sign_in false: said plainly"); p.shot("undone-locked-1366.png"); p.press("Done"); ok(p.sees("Leo K. has no way to sign in now"), "the private panel goes on saying that this child has no way in, and what to do"); p.shot("no-way-in-1366.png"); p.press("Close"); p.closed(); end(p)

def roles():
    print("\n== who sees what ==")
    api = P.teacher("boss"); looker = P.teacher("looker", "Lee V."); other = P.teacher("other", "Kai O."); room = Class(api, "Shared Room"); rid = room.ask("Maya R.", "r1", "Milo Q."); two = room.ask("Leo K.", "r2"); api("POST", room.link("Leo K.", f"/{two}/approve"))
    sql(f"INSERT INTO class_staff (class_id, user_id, staff_role, added_by, added_at) SELECT c.id, u.id, 'viewer', c.owner_user_id, UTC_TIMESTAMP() FROM classes c, users u WHERE c.public_id = '{room.id}' AND u.google_sub = '{WHO}looker';")
    sql(f"INSERT INTO users (public_id, google_sub, role, role_source, approval, email, email_domain, display_name, created_at) VALUES (LEFT(MD5('{WHO}parent'), 12), '{WHO}parent', 'parent', 'question', 'approved', 'parent@pines.example', 'pines.example', 'Pat P.', UTC_TIMESTAMP());")
    parent = Person(WHO + "parent"); calls = (("GET", room.at + "/google-links"), ("POST", room.link("Maya R.", f"/{rid}/approve")), ("POST", room.link("Maya R.", f"/{rid}/refuse")), ("DELETE", room.link("Leo K.")))
    for who, name, want in ((looker, "a look-only colleague", [200, 403, 403, 403]), (other, "another teacher", None), (parent, "a parent", None)):
        said = [who.s.request(m, SITE + "/api/v1" + path, json=None if m == "GET" else {}, headers={"Origin": SITE, "X-SD-CSRF": who.csrf}, timeout=30).status_code for m, path in calls]; ok(said == want if want else set(said) <= {403, 404}, f"the server, for {name}: {said}")
    with P.Page(who="looker") as p:
        p.sees("Shared Room"); p.to(room); ok(p.sees("1 student asks to add Google") and "Maya R." in bar(p), "a look-only colleague sees who asks"); ok(not p.ev("document.querySelectorAll('.links-asks button').length"), "and gets no button"); public(p, "their class page", "Milo Q."); p.shot("viewer-1366.png")
        for n in ("Maya R.", "Leo K."): panel(p, n); p.sees("asks to add a Google account" if n[0] == "M" else "can also sign in with Google"); ok(not p.ev("[].some.call(document.querySelectorAll('dialog[open] button'),e=>/Approve|Not this child|Undo/.test(e.textContent))"), f"nor in the private panel of {n}"); p.press("Close"); p.closed()
        end(p)
    with P.Page(who="parent", path=f"/teach/#/c/{room.id}") as p: p.refused("404", rf"teacher/classes/{room.id}(/\w+)?", "somebody else's class"); time.sleep(2); t = p.ev("document.documentElement.outerHTML"); ok("Maya R." not in t and "add Google" not in t, "a parent at this address sees nothing of the class"); p.shot("parent-1366.png")

def hide():
    print("\n== hidden names, and a class with Google only ==")
    api = P.teacher("hide"); room = Class(api, "Cover Room"); room.ask("Maya R.", "h1", "Milo Q.")
    with P.Page(who="hide") as p:
        p.sees("Cover Room"); p.to(room); p.sees("1 student asks"); p.press("Approve Google for Maya R."); p.sees("Milo Q."); p.ev("document.querySelector('.top [aria-pressed]').click()"); ok(p.wait("document.body.innerText.includes('Names hidden')&&!document.querySelector('dialog[open]')"), "“Hide names” closes the window"); public(p, "names hidden", "Milo Q.", "Maya R.")
        ok(bool(re.search(r"Student \d", bar(p))), "the list says “Student 5”"); p.press("Approve Google for Student"); ok(p.sees("this window needs them") and "Milo Q." not in p.text(), "Approve waits until names are shown"); p.press("Close"); p.closed()
        n = p.ev("document.querySelector('.links-asks b').textContent"); panel(p, n); p.sees("Show names first to see the Google account"); ok("Milo Q." not in p.text(), "nor does the private panel show the account"); p.press("Close"); p.closed(); p.press("Names hidden"); p.sees("Maya R.")
        api("PATCH", room.at, {"login_mode": "google"}); p.call("POST", "/refresh"); ok(p.sees("1 student asks to add Google"), "a class that went back to Google only: who asked before is still shown"); p.press("Approve Google for Maya R."); p.press("Approve"); p.sees("can sign in with Google now"); time.sleep(16); ok("can sign in with Google now" in p.text(), "the window stays when the list is empty"); p.press("Done"); p.closed(); end(p)

def names():
    print("\n== two children who could be meant ==")
    api = P.teacher("names"); room = Class(api, "Twin Room", ["Maya Rivera", "Maya Ross", "Maya Reed", "Leo Kim", "Lee Kim", "Zoe Ash", "José Núñez"]); kids = sorted(room.kids); print("      " + ", ".join(kids))
    for old, new in (("Maya Ri.", "Maya R."), ("Maya Ro.", "Maya R. 2"), ("Maya Re.", "Ada O.")): sql(f"UPDATE users SET display_name = '{new}' WHERE public_id = '{room.kids[old]}';")
    room.kids = {s["display_name"]: s["id"] for s in api("GET", room.at + "/students")["students"]}
    off = f"{T.FIND}('Approve').disabled"
    def who(p, name, n=0): p.ev(f"[].filter.call(document.querySelectorAll('.links-who label'),e=>e.textContent.startsWith({json.dumps(name)}))[{n}].click()"); time.sleep(.2)
    with P.Page(who="names") as p:
        p.sees("Twin Room"); p.to(room); room.ask("Maya R. 2", "m1", "Maya R."); p.sees("1 student asks", 25)
        ok("Another student has a similar name" in bar(p), "the list marks a child whose name is like another's"); public(p, "the list", "fits"); p.press("Approve Google for Maya R. 2"); ok(p.sees("This Google name fits Maya R. as well as Maya R. 2"), "“Maya R.” asks for “Maya R. 2”: the window names the other child"); p.shot("same-name-1366.png")
        ok(p.ev(off), "Approve waits"); p.press("Approve"); time.sleep(.4); ok(room.row("Maya R. 2")["request"] is not None and "Maya R. 2?" in p.text(), "pressing it does nothing"); who(p, "Maya R."); ok(p.ev(off) and p.sees("Then do not approve"), "the other child asked: do not approve, and why"); p.shot("same-name-other-1366.png")
        who(p, "Maya R. 2"); ok(not p.ev(off) and "Then do not approve" not in p.text(), "this child asked: now it can be approved"); p.press("Approve"); ok(p.sees("Maya R. 2 can sign in with Google now"), "and is"); p.press("Done"); p.closed()
        for kid, google, words in (("Zoe A.", "Leo K.", "This Google name fits Leo K. better than Zoe A."), ("Maya R.", "Maya R.", "This Google name fits Maya R. 2 as well as Maya R."), ("Leo K.", None, "Another student here has a similar name: Lee K."), ("Leo K.", "Leo K.", "Another student here has a similar name: Lee K."), ("Maya R.", "Maya", "This Google name fits Maya R. 2 as well as Maya R.")):
            room.ask(kid, "m2", google); p.call("POST", "/refresh"); p.sees("1 student asks"); p.press(f"Approve Google for {kid}"); ok(p.sees(words) and p.ev(off), f"{google} asks for {kid}: “{words}”"); ok("The names are not the same" not in p.text(), "   one warning, not two"); p.press("Close"); p.closed(); room.take_back(kid)
        for kid, google, words in (("Zoe A.", "Zoe", "a little differently"), ("Zoe A.", "Zoe Ash", "a little differently"), ("José N.", "Jose N.", None), ("Zoe A.", "Zoe A.", None), ("Zoe A.", "Milo Q.", "The names are not the same")):
            room.ask(kid, "m2", google); p.call("POST", "/refresh"); p.sees("1 student asks"); p.press(f"Approve Google for {kid}"); p.sees("Did you do this?"); t = p.text(); ok((words in t if words else not re.search("differently|not the same|fits", t)) and not p.ev(off), f"{google} asks for {kid}: {words or 'no warning'}"); p.press("Close"); p.closed(); room.take_back(kid)
        # Exactly the same name, as after a move
        sql(f"UPDATE users SET display_name = 'Maya R.' WHERE public_id = '{room.kids['Maya R. 2']}'; UPDATE users SET last_active_day = '2026-12-01' WHERE public_id = '{room.kids['Maya R.']}';"); room.ask("Maya R.", "m3"); p.sees("1 student asks", 25); ok(p.wait("document.querySelector('.links-asks').innerText.includes('Same name as another student')", 25), "exactly the same name: the list says so"); p.press("Approve Google for Maya R."); p.sees("Is this the right child?"); t = p.text(); ok(t.count("Maya R. (last played: ") >= 2 and "Dec 1" in t and "change one of the names first" in t, "the window tells them apart by the day they last played"); ok(p.ev(off), "and Approve waits"); p.shot("exact-name-1366.png"); p.press("Close"); p.closed()
        sql(f"UPDATE users SET last_active_day = NULL WHERE public_id = '{room.kids['Maya R.']}';"); p.call("POST", "/refresh"); p.sees("1 student asks"); p.press("Approve Google for Maya R."); ok(p.sees("Nothing here tells these two students apart") and p.ev(off) and not p.ev("document.querySelector('.links-who')"), "nor the day: then a name has to be changed first"); p.shot("exact-blind-1366.png"); p.press("Close"); p.closed(); end(p)

def leaving():
    print("\n== taken out, archived, a locked card ==")
    api = P.teacher("leave"); room = Class(api, "Exit Room"); cards = room.cards()
    for k in ("Maya R.", "Leo K."): rid = room.ask(k, "x" + k[0]); api("POST", room.link(k, f"/{rid}/approve"))
    with P.Page(who="leave") as p:
        p.sees("Exit Room"); p.to(room); p.sees("6 students have cards"); p.press("More for Ben F."); p.press("Take out of the class"); time.sleep(.6); ok("Google" not in p.text(), "taking out a child without Google: nothing about it"); p.press("Cancel"); p.closed()
        P.lock(room, "Maya R.", cards["Maya R."]); p.press("More for Maya R."); p.press("Take out of the class"); ok(p.sees("can still sign in as Maya R. after this") and "You cannot undo that any more then" in p.text(), "taking out a child with an added account: it says that the account goes on"); p.shot("take-out-1366.png")
        p.press("Undo Google first"); p.press("Undo Google"); ok(p.sees("Google is taken off again") and p.sees("the card is locked after too many wrong tries"), "Undo with a locked card: it does not promise a sign-in"); ok("can sign in with pictures." not in p.text(), "   nor anywhere else in the window"); p.shot("undone-card-locked-1366.png"); ok(P.child(room.code, "Maya R.", cards["Maya R."])[0] == 423, "   and that is true")
        p.press("Unlock the card"); ok(p.sees("Maya R. can sign in with pictures."), "one press unlocks it, and the sentence changes"); ok(P.child(room.code, "Maya R.", cards["Maya R."])[0] == 200, "   which is true as well"); p.press("Done"); time.sleep(.3); ok("can still sign in as" not in p.text(), "back in the first window the warning is gone"); p.press("Take out"); ok(p.sees("Maya R. is out of the class"), "and the child is taken out")
        p.to(room, "/setup"); p.press("Archive this class"); ok(p.sees("1 Google account that you added can still sign in after this") and p.ev(f"!!{T.FIND}('Undo Google for Leo K.')"), "archiving says it too, with Undo for that child"); p.shot("archive-1366.png"); p.press("Undo Google for Leo K."); p.press("Undo Google"); p.sees("Google is taken off again"); ok(not p.ev(f"{T.FIND}('New pictures')") and not room.row("Leo K.")["google"], "undone from there"); p.press("Done"); p.press("Cancel"); p.closed()
        # The wrong account was undone and the right one approved meanwhile
        p.to(room); rid = room.ask("Leo K.", "y1", "Milo Q."); api("POST", room.link("Leo K.", f"/{rid}/approve")); panel(p, "Leo K."); p.press("Undo Google"); p.sees("Undo Google for Leo K.?"); api("DELETE", room.link("Leo K.")); time.sleep(1.1); rid = room.ask("Leo K.", "y2"); api("POST", room.link("Leo K.", f"/{rid}/approve")); p.press("Undo Google"); ok(p.sees("Somebody has changed the Google account of Leo K. meanwhile") and room.row("Leo K.")["google"], "an old Undo window does not take the new account off"); p.press("Close"); p.closed(); end(p, ("423",))

def size():
    print("\n== size and words ==")
    text = open(os.path.join(ROOT, "teach/js/links.js"), encoding="utf-8").read(); z = len(gzip.compress(text.encode())); ok(z < 9000, f"links.js: {len(text.encode()):,} bytes raw, {z:,} gzip")
    code = re.sub(r"^\s*(//|/?\*).*$|\s//.*$", "", text, flags=re.M); said = [w for w in re.findall(r"[>\"`“}] ?[^<>`\"“”{}]*\b[Ll]ink(?:ed|s)?\b[^<>`\"“”{}]*[<\"`”$]", code) if re.search(r"\b(the|it and|Google|a) [Ll]ink", w)]; ok(not said, f"no “link” in what a teacher reads {said or ''}")

def looks():
    print("\n== three sizes ==")
    api = P.teacher("look"); room = Class(api, "Snowflake Room"); [room.ask(k, "k" + k[0], g, a) for k, g, a in (("Maya R.", "Milo Q.", "personal"), ("Leo K.", "Leo K.", "student"), ("Zoe A.", None, "school"), ("Ben F.", "Ben F.", "student"), ("Ada O.", "Ada O.", "student"))]
    rid = room.ask("Sam P.", "kS", "Milo Q.", "personal"); api("POST", room.link("Sam P.", f"/{rid}/approve")); own_player("kB")
    for w, h in P.SIZES:
        with P.Page(w, h, "look") as p:
            p.refused("409", r"teacher/classes/\w+/students/\w+/google-link/\w+/approve", "the server asks first: that account has a player")
            def snap(name):
                time.sleep(.4); p.shot(f"look-{name}-{w}.png"); wide = p.ev("document.documentElement.scrollWidth-innerWidth"); small, pale = p.ev(T.SMALL), p.ev(T.PALE); out = p.ev("(function(){var d=document.querySelector('dialog[open] .dialog-body');return d?d.scrollWidth-d.clientWidth:0})()"); ok(wide <= 0 and out <= 0 and not small and not pale, f"{w}x{h} {name} {[wide, out, small, pale] if wide > 0 or out > 0 or small or pale else ''}")
            p.sees("Snowflake Room"); p.to(room); p.sees("5 students ask"); snap("list"); p.press("Show all 5"); ok(bar(p).count("Not this child") == 5, "all five"); p.press("Approve Google for Maya R."); snap("approve"); p.press("Not this child"); snap("refuse"); p.press("Cancel"); p.closed()
            p.press("Approve Google for Ben F."); p.press("Approve"); p.sees("Remove it and add Google?"); snap("empty"); p.press("Cancel"); p.closed(); panel(p, "Sam P."); p.sees("Undo Google"); snap("panel"); p.press("Undo Google"); snap("undo"); p.press("Cancel"); p.press("Close"); p.closed(); end(p, ("409",))

PARTS = {"yes": yes, "no": no, "empty": empty, "used": used, "stale": stale, "lost": lost, "undo": undo, "roles": roles, "hide": hide, "names": names, "leaving": leaving, "size": size, "looks": looks}
def main():
    want = sys.argv[1:] or list(PARTS)
    if any(w not in PARTS for w in want): sys.exit(__doc__)
    os.makedirs(OUT, exist_ok=True)
    def clean(): sql(f"DELETE FROM users WHERE google_sub LIKE '{WHO}%' AND role = 'student';"); P.clean()
    clean(); atexit.register(lambda: (clean(), P.flag("picture_login", "off"))); P.flag("accounts_mode", "optional"); P.flag("picture_login", "on"); P.school(True)
    for w in want:
        try: sql("DELETE FROM rate_limits;"); PARTS[w]()
        except Exception as e: ok(False, f"{w} stopped: {type(e).__name__}: {e}")
    others = [u for u in T.urls if not u.startswith((SITE + "/", "about:", "data:", "blob:"))]
    ok(not others, f"nothing was asked of another host {others or ''}")
    print(f"\n{len(T.bad)} failed: " + "; ".join(T.bad) if T.bad else "\nall good"); sys.exit(1 if T.bad else 0)

if __name__ == "__main__": driver.main(main)
