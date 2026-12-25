#!/usr/bin/env python3
"""Picture login on the teacher's page (P-07), driven in a real browser against the local server.

Usage:  export SNOWDAY_DEV_NAME=p-07ui
        python3 server/dev.py up && python3 server/dev.py seed
        python3 tools/test_pictures.py               all checks, screenshots and card sheets in shots/review/P-07-pages/
        python3 tools/test_pictures.py list lock     only these parts (list print lock renew length hide trouble lost stale roles off looks budget)
        python3 server/dev.py down

It makes its own accounts (seed-p07ui-...), one domain rule and the site's picture_login flag, and puts all of it back. The page
helpers are those of tools/test_teach.py. Exit 1 when a check fails."""
import atexit, base64, gzip, json, os, re, shutil, subprocess, sys, time
import requests
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import test_teach as T
from qa import driver
from test_teach import SITE, ROOT, Person, ok, sql

OUT = T.OUT = os.path.join(ROOT, "shots/review/P-07-pages")
SIZES = [(1366, 768), (1024, 600), (390, 844)]
LIST = [(x["id"], x["say"]) for x in json.load(open(os.path.join(ROOT, "teach/img/pictures/names.json"), encoding="utf-8"))]
IDS = [i for i, _ in LIST]; ID_OF = {say: i for i, say in LIST}
WHO = "seed-p07ui-"

def clean():
    mine = f"(SELECT id FROM users WHERE google_sub LIKE '{WHO}%')"
    sql(f"""DELETE FROM users WHERE auth_type = 'roster' AND id IN (SELECT x.user_id FROM (SELECT e.user_id FROM enrollments e JOIN classes c ON c.id = e.class_id WHERE c.owner_user_id IN {mine}) x);
        DELETE FROM classes WHERE owner_user_id IN {mine}; DELETE FROM users WHERE google_sub LIKE '{WHO}%';
        DELETE FROM domain_rules WHERE note = 'p-07ui test'; DELETE FROM rate_limits;""")
def flag(name, value):
    subprocess.run(["php", os.path.join(ROOT, "server/bin/flags.php"), name, value], env=dict(os.environ, SNOWDAY_CONFIG=os.path.join(T.HOME, "config.php")), check=True, stdout=subprocess.DEVNULL)
def school(on):
    sql("DELETE FROM domain_rules WHERE note = 'p-07ui test';" + ("INSERT INTO domain_rules (domain, outcome, priority, note, created_at) VALUES ('student.pines.example', 'student', 0, 'p-07ui test', UTC_TIMESTAMP());" if on else ""))
def teacher(who, name="Robin P."):
    sql(f"""INSERT INTO users (public_id, google_sub, role, role_source, approval, email, email_domain, hd, display_name, created_at) VALUES
        (LEFT(MD5('{WHO}{who}'), 12), '{WHO}{who}', 'teacher', 'question', 'approved', '{who}@pines.example', 'pines.example', 'pines.example', '{name}', UTC_TIMESTAMP());""")
    return Person(WHO + who)

class Room:
    """A class of a teacher, through the API."""
    def __init__(self, api, name, names=(), **more):
        self.api, self.c = api, api("POST", "/teacher/classes", {"name": name, "grade": 1, "login_mode": "roster", **more})
        self.id, self.at = self.c["id"], f"/teacher/classes/{self.c['id']}"
        if names: self.paste("\n".join(names))
    def paste(self, text):
        n = self.api("POST", self.at + "/roster/paste", {"names": text, "dry_run": True})["students"]
        return self.api("POST", self.at + "/roster/paste", {"names": text, "students": n})
    @property
    def code(self): return self.api("GET", self.at)["code"]
    def cards(self): return {c["display_name"]: c["pictures"] for c in self.api("GET", self.at + "/roster/cards")["cards"]}
    def status(self): return self.api("GET", self.at + "/roster")

def child(code, name, pictures):
    """The child's own way in: code, name, pictures. @return the status, and the session when it worked"""
    s = requests.Session(); s.headers["Origin"] = SITE
    r = s.post(SITE + "/api/v1/auth/roster/names", json={"code": code}, timeout=30)
    handle = {n["display_name"]: n["handle"] for n in r.json().get("names", [])}.get(name, "none")
    r = s.post(SITE + "/api/v1/auth/roster/sign-in", json={"code": code, "handle": handle, "pictures": pictures}, timeout=30)
    return r.status_code, (r.json().get("error") or {}).get("code", "")
def wrong(p): return ["owl" if p[0] == "fox" else "fox"] + p[1:]
def lock(room, name, p):
    for _ in range(5): last = child(room.code, name, wrong(p))
    return last

# Every reply the page gets, to look for pictures in them afterwards.
EARS = """(function(){var f=window.fetch;window.__got=[];window.fetch=function(u,o){return f(u,o).then(function(r){var c=r.clone();if(/\\/api\\//.test(u))c.text().then(function(t){__got.push([u,t])});return r})}})()"""
class Page(T.Page):
    def __init__(self, w=1366, h=768, who=None, path="/teach/"):
        super().__init__(w, h, "/teach/?blank")
        self.cdp("Page.addScriptToEvaluateOnNewDocument", {"source": EARS})
        self.call("POST", "/url", {"url": SITE + path})
        if who: self.sign_in(WHO + who)
    def press(self, t, n=0):
        """As in test_teach.py, once the control stands still: a panel slides in, and on a busy computer that takes a while."""
        where, was = f"(function(){{var e={T.FIND}({json.dumps(t)},{n});if(!e)return 0;var r=e.getBoundingClientRect();return [r.left,r.top,document.getAnimations().filter(a=>a.playState==='running'&&a.effect.getComputedTiming().iterations===1).length]}})()", None
        for _ in range(60):
            now = self.ev(where)
            if now and now == was and not now[2]: break
            was = now; time.sleep(.05)
        super().press(t, n)
    def to(self, room, tab="", sign=None):
        self.ev(f"location.hash='#/c/{room.id}{tab}',1"); self.sees(sign or ("Who can join" if tab else "Students")); time.sleep(.2)
        if tab == "/setup": self.sees("How students sign in")
    def box(self, text):
        self.wait("document.querySelector('.pic-list textarea')"); self.ev("(function(){var e=document.querySelector('.pic-list textarea');e.focus();e.select()})()"); self.key("Backspace"); self.type(text)
    def closed(self): return self.wait("!document.querySelector('dialog[open]')", what="the window closes")
    def no_pictures(self, where, replies=True):
        """Nothing on this screen, or sent for it, says which pictures anybody has."""
        html = self.ev("document.documentElement.outerHTML"); said = self.ev(T.ALL + "(null)")
        found = [w for w in ("pic-art", "img/pictures", "pic-word", "login-card", "cards-paper", "data:image/svg") if w in html] + [s[:40] for s in said if len(w := re.findall(r"(?i)(?<![\w-])(cup of cocoa|shovel|" + "|".join(IDS) + r")(?![\w-])", s)) > 1 or w and re.fullmatch(r"\W*\d?\W*" + w[0] + r"\W*", s)]
        ok(not found, f"{where}: no picture and no name of one in the page {found or ''}")
        if replies:                                    # "pictures": true in /google-links only says that a child has some
            bad = [u for u, t in self.ev("__got") if re.search(r'"pictures"\s*:(?!\s*(?:true|false))|"(' + "|".join(IDS) + ')"', t)]
            ok(not bad and len(self.ev("__got")) > 2, f"{where}: none in the server's replies either {bad or ''}")

KIDS28 = ["Rivera, Maya", "Maya Rivera", "Maya Ross", "Okafor, Sam", "Lee W.", "12. Aspen Dale", "José Núñez", "Zoë O'Brien", "Anne-Marie Smith", "\"Kit Kane\"", "Juniper Hall", "Rowan Ellis", "Birch Evans", "Hazel Frost",
          "Cedar Cole", "Willow Bell", "Alder Ives", "Linden Jay", "Fern Gray", "Clover Finch", "Dahlia Good", "Sage Hart", "Reed Knox", "Ivy Lane", "Basil Moss", "Laurel Nash", "Heath Park", "Bartholomewina-Rosalind Vanderquist"]
HOSTILE = "<img src=x onerror=__pwn=1>"

# ---------- the parts ----------
def list_():
    print("\n== switching it on, and a pasted list ==")
    school(False); api = teacher("list"); room = Room(api, "Pine Room", login_mode="google")
    with Page(who="list") as p:
        p.refused("403|409", r"teacher/classes/\w+/roster/paste", "first a school that is not open yet, then a list that changed under our hands")
        p.sees("Pine Room"); p.to(room); p.sees("No students yet")
        ok(not any("pictures-" in u for u in p.ev("performance.getEntriesByType('resource').map(e=>e.name)")), "a class with Google: nothing of picture login is fetched for its list")
        p.to(room, "/setup"); ok("Number of pictures" not in p.text(), "off: only the choice is there")
        p.press("Picture cards"); ok(p.sees("Picture cards are on"), "switched on with one press"); ok(p.sees("No email address and no last name"), "what is kept is said"); p.shot("setup-on-1366.png")
        ok(api("GET", room.at)["login_mode"] == "roster", "the server has it too")
        p.press("Undo"); ok(p.wait("!document.body.innerText.includes('Number of pictures')"), "and Undo takes it back"); p.press("Picture cards"); p.sees("Number of pictures")
        p.press("Students"); ok(p.sees("Paste your class list") and p.ev(f"!!{T.FIND}('Show the code')"), "the empty class offers the list, and the code too"); p.shot("empty-1366.png")
        p.press("Add students"); p.press("Next"); ok(p.sees("at least one name"), "an empty box is refused"); p.shot("add-error-1366.png")
        p.box("Maya Rivera"); p.press("Next"); ok(p.sees("to our school as a teacher ending, or open my row under People"), "the pilot fence: whom to ask"); ok(not re.search(r"school_not_open|domain_rule|40[0-9]", p.text()), "and no code or number"); p.shot("add-fence-1366.png")
        school(True)
        p.box("\n".join(KIDS28 + [HOSTILE, "ana@pines.example", "12345"])); p.shot("add-typed-1366.png"); p.press("Next"); ok(p.sees("3 lines cannot be used"), "bad lines are counted")
        ok(all(w in p.text() for w in ("Please leave out email addresses", "This name cannot be used", "There is no name on this line", HOSTILE)), "each says why, with the line as it was typed"); ok(p.ev(f"{T.FIND}('Add students').disabled"), "nothing can be added yet")
        ok(not p.ev(T.HURT) and p.ev("!window.__pwn"), "the hostile line is only text"); p.shot("check-problems-1366.png")
        for _ in range(3): p.ev("document.querySelector('.pic-names .bad button').click()"); time.sleep(.5)
        ok(p.sees("This is how the names will appear"), "left out one by one"); names = p.ev("[].map.call(document.querySelectorAll('.pic-names b'),e=>e.textContent)")
        ok(len(names) == 28 and len(set(names)) == 28, f"28 names, no two alike"); ok({"Maya R.", "Maya R. 2", "Maya Ro.", "Sam O.", "Aspen D.", "José N.", "Kit K."} <= set(names), f"as classmates see them: {names[:12]}")
        ok(p.ev("document.querySelectorAll('.pic-names small').length") >= 2, "names that were made different say so"); p.shot("check-1366.png")
        ok(api("GET", room.at)["students"] == 0, "nothing is made before the last press")
        room.paste("Early Bird"); p.press("Add 28 students"); ok(p.sees("The class changed while you were looking"), "somebody added a child meanwhile: look again"); ok(api("GET", room.at)["students"] == 1, "and nobody was made")
        p.press("Add 28 students"); ok(p.sees("28 students are in the class"), "then all 28"); p.shot("added-1366.png")
        p.press("Later"); p.closed(); ok(p.wait("document.querySelectorAll('.roster tbody tr').length===29"), "they are in the list")
        ok(sorted(names + ["Early B."]) == sorted(room.cards()), "with the names of the preview, on the server"); ok("Vanderquist" not in p.ev("document.documentElement.outerHTML + JSON.stringify(__got)"), "no last name in the page or in a reply")
        p.no_pictures("the class with 29 cards"); p.shot("roster-1366.png")
        p.press("More for picture cards"); p.press("Add one student"); p.fill("Name", "Aspen Dorn"); p.key("Enter"); ok(p.sees("Aspen Do."), "one child, with a name made different"); p.shot("add-one-1366.png"); p.press("Add 1 student"); p.sees("1 student is in the class"); p.press("Later"); p.closed()
        p.press("Add students"); p.box("\n".join(f"Kid{'abcdefghijklmnopqrstuvwxyz'[i]} Snow" for i in range(20))); p.press("Next"); ok(p.sees("There is room for 10 more, and the list has 20"), "over the limit of the class"); ok(p.ev(f"{T.FIND}('Add 20 students').disabled"), "and the button waits"); p.shot("add-too-many-1366.png"); p.press("Close")
        api("PATCH", room.at, {"max_students": 30}); p.press("Add students"); p.box("Late Lark"); p.press("Next"); ok(p.sees("This class is full"), "a full class"); p.press("Close")
        p.press("More for Ivy L."); p.press("Change the name"); ok("still shows the old name" in p.text(), "renaming: the card is old then"); p.press("Cancel"); p.press("More for Ivy L."); p.press("Take out of the class"); ok("Their picture card stops working now" in p.text() and "Nothing is deleted" in p.text(), "taking out says what it does")
        ivy = room.cards()["Ivy L."]; p.press("Take out"); p.sees("Ivy L. is out of the class"); ok(child(room.code, "Ivy L.", ivy)[0] == 409, "the card is refused"); p.press("Undo"); p.sees("Undone"); ok(child(room.code, "Ivy L.", ivy)[0] == 200, "back, with the same card")
        ok(not (e := p.quiet(("409", "403", "422"))), f"no console errors {e or ''}")

SHEET = """(async()=>{var P=document.querySelector('#cards-paper');if(!P)return null;var art={};for(var i of %s)art[i]=new DOMParser().parseFromString(await(await fetch('/teach/img/pictures/'+i+'.svg')).text(),'text/html').querySelector('svg').outerHTML;
 return [].map.call(P.querySelectorAll('.login-card'),c=>({name:c.querySelector('.lc-name').textContent,code:c.querySelector('.lc-code').textContent,how:[].map.call(c.querySelectorAll('.lc-how li'),l=>l.firstChild.textContent),where:c.querySelector('.lc-where').textContent,words:[].map.call(c.querySelectorAll('.pic-word'),w=>w.lastChild.textContent.trim()),
 art:[].map.call(c.querySelectorAll('.pic-art svg'),s=>Object.keys(art).find(k=>art[k]===s.outerHTML)||'?')}))})()""" % json.dumps(IDS)
def pdf(p, name):
    """What the printer would get, made by the browser's own print path. @return pages, their size in points, the text"""
    raw = base64.b64decode(p.cdp("Page.printToPDF", {"preferCSSPageSize": True, "printBackground": False})["data"]); f = os.path.join(OUT, name + ".pdf"); open(f, "wb").write(raw)
    box = re.findall(rb"/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)", raw); text = ""
    if shutil.which("pdftoppm"): subprocess.run(["pdftoppm", "-r", "60", "-png", f, f[:-4]], check=True); text = subprocess.run(["pdftotext", "-layout", f, "-"], capture_output=True, text=True).stdout
    return len(re.findall(rb"/Type\s*/Page\b", raw)), tuple(round(float(x)) for x in box[0]), text
def print_():
    print("\n== the cards on paper ==")
    api = teacher("print"); room = Room(api, "Print Room", KIDS28); cards = room.cards(); code = room.code
    with Page(who="print") as p:
        p.sees("Print Room"); p.to(room); p.sees("28 students have cards"); got = p.ev("__got.length")
        p.press("Print cards"); p.sees("A card is a password"); p.shot("print-choose-1366.png")
        ok(not any("/cards" in u for u, _ in p.ev("__got")), "opening the window asks for no card"); p.no_pictures("before “Show the cards”")
        for paper, size in (("US Letter", (612, 792)), ("A4", (595, 842))):
            for per, pages in ((8, 4), (10, 3)):
                if p.ev("!document.querySelector('dialog[open]')"): p.press("Print cards")
                p.pick("Paper", paper); p.pick("Cards on a page", str(per)); p.press("Show the 28 cards"); ok(p.sees(f"28 cards on {pages} pages"), f"{paper}, {per} on a page: the window says {pages} pages")
                if per == 8: p.shot(f"print-look-{paper[:2].strip().lower()}-1366.png")
                n, box, text = pdf(p, f"cards-{'letter' if paper != 'A4' else 'a4'}-{per}")
                ok(n == pages and max(abs(a - b) for a, b in zip(box, size)) <= 1, f"   printed: {n} pages of {box} points")
                if text:
                    per_page = [len(re.findall("Type the class code", t)) for t in text.split("\f")][:n]; ok(per_page == [per] * (pages - 1) + [28 - per * (pages - 1)], f"   whole cards on each page: {per_page}"); ok("Print Room" not in text and "Print cards" not in text, "   nothing of the page around them")
                ok(p.sees("Did the cards print?"), "   then it asks whether it worked"); p.no_pictures("   after printing", False); p.press("Yes, done"); p.closed()
        p.press("Print cards"); p.press("Show the 28 cards"); p.sees("28 cards on")
        ok(p.ev("(function(){var c=[].slice.call(document.querySelectorAll('.sheet-view .login-card'));return c.every(e=>e.scrollHeight<=e.clientHeight+1&&e.scrollWidth<=e.clientWidth+1)})()"), "nothing is cut off on a card, also with the longest name")
        p.ev("window.print=function(){dispatchEvent(new Event('beforeprint'));window.__sheet=%s;__sheet.then(function(){dispatchEvent(new Event('afterprint'))})},1" % SHEET); p.press("Print"); sheet = p.ev("__sheet")
        ok(len(sheet) == 28 and {c["name"]: [ID_OF.get(w) for w in c["words"]] for c in sheet} == cards, "“Print”: 28 cards, each with the pictures the server has, by their words"); ok(all(c["art"] == [ID_OF.get(w) for w in c["words"]] for c in sheet), "and the drawing of each is the one of its word")
        ok(all(c["code"] == code and SITE.split("//")[1] in c["where"] and c["how"] == ["Type the class code", "Tap your name", "Tap your pictures in this order"] for c in sheet), "with the class code, where to go, and three steps"); p.sees("Did the cards print?"); p.no_pictures("after “Print”", False)
        p.press("No, show them again"); p.sees("28 cards on"); p.press("Close"); p.closed(); p.no_pictures("after closing the window without printing", False)
        p.ev("dispatchEvent(new Event('beforeprint')),1"); ok(not p.ev("document.getElementById('cards-paper')"), "Ctrl+P later prints no card"); p.ev("dispatchEvent(new Event('afterprint')),1")
        p.press("Print cards"); p.pick("Whose cards", "Choose students"); ok(p.ev(f"{T.FIND}('Show the cards').disabled"), "nobody chosen: nothing to show"); [p.ev(f"[].find.call(document.querySelectorAll('.pic-who label'),e=>e.textContent==={json.dumps(n)}).click()") for n in ("Hazel F.", "Fern G.", "Reed K.")]; p.shot("print-some-1366.png"); p.press("Show the 3 cards"); ok(p.sees("3 cards on 1 page"), "three chosen cards"); ok(pdf(p, "cards-some")[0] == 1, "on one page"); p.press("Yes, done"); p.closed()
        p.press("More for José N."); p.press("Print the card"); p.press("Show the card"); ok(p.sees("1 card on 1 page") and p.ev("document.querySelector('.sheet-view .lc-name').textContent") == "José N.", "one card from the student's menu"); p.press("Close"); p.closed()
        # The widest a card can be: the longest names there are, four times the longest word
        p.ev("""window.__f=window.fetch,window.fetch=function(u,o){return __f(u,o).then(function(r){return /roster\\/cards$/.test(u)?r.json().then(function(b){b.cards.forEach(function(c,i){c.display_name=['Wilhelmmina-Maxwelliam W.','Mw'.repeat(12)][i%2].slice(0,24);c.pictures=[i%3?'cocoa':'snowman','cocoa','snowman','cocoa'].slice(0,i%4?4:3)});return new Response(JSON.stringify(b))}):r})},1""")
        for per in (8, 10):
            p.press("Print cards"); p.pick("Cards on a page", str(per)); p.press("Show the 28 cards"); p.sees("28 cards on"); time.sleep(.3)
            tight = p.ev("""[].slice.call(document.querySelectorAll('.sheet-view .login-card')).filter(function(c){var over=c.scrollHeight>c.clientHeight+1||c.scrollWidth>c.clientWidth+1,w=[].map.call(c.querySelectorAll('.pic-word'),function(e){var r=document.createRange();r.selectNodeContents(e);return r.getBoundingClientRect()});return over||w.some(function(r,i){return i&&r.left<w[i-1].right})}).length""")
            ok(tight == 0, f"{per} on a page, longest names and words: nothing is cut off or runs into its neighbour {tight or ''}"); p.shot(f"print-widest-{per}-1366.png"); p.press("Close"); p.closed()
        p.ev("window.fetch=__f,1")
        name, pics = "José N.", cards["José N."]; ok(child(code, name, pics)[0] == 200, "and its pictures sign the child in")
        ok(not (e := p.quiet()), f"no console errors {e or ''}")

def lock_():
    print("\n== locked out, and unlocked ==")
    api = teacher("lock"); room = Room(api, "Lock Room", KIDS28[5:20]); cards = room.cards(); names = sorted(cards)
    with Page(who="lock") as p:
        p.sees("Lock Room"); p.to(room); p.sees("15 students have cards"); ok("locked" not in p.text().lower(), "a quiet class has no marks")
        one = names[2]; last = lock(room, one, cards[one]); ok(last[0] == 423, f"five wrong tries lock {one}"); ok(child(room.code, one, cards[one])[0] == 423, "the right pictures are refused then")
        ok(p.sees("1 student is locked out", 25), "the bar says it by itself"); ok("Locked" in p.ev("document.querySelector('.roster .pill.stop').textContent"), "and the row"); p.no_pictures("the class page with a locked child"); p.shot("locked-1366.png")
        p.press(one); p.sees("Picture card"); ok("5 wrong tries since the card was made, the last one today at" in p.text(), "the private panel: how many, and when"); p.no_pictures("the private panel before “Show pictures”"); p.shot("panel-locked-1366.png")
        p.press("Show pictures"); p.wait("document.querySelector('.pic-shown .pic-row')"); shown = p.ev("[].map.call(document.querySelectorAll('.pic-shown .pic-word'),w=>w.lastChild.textContent.trim())"); ok([ID_OF[w] for w in shown] == cards[one], f"“Show pictures”: {shown}"); p.shot("panel-pictures-1366.png")
        p.press("Hide pictures"); time.sleep(.2); p.no_pictures("after “Hide pictures”", False); p.press("Show pictures"); p.wait("document.querySelector('.pic-shown')"); p.press("Close"); p.closed(); p.no_pictures("after closing the panel", False)
        p.press(f"Unlock {one}"); ok(p.sees("can try again with the same card"), "Unlock in the row, one press"); ok(p.wait("!document.querySelector('.roster .pill.stop')"), "the mark goes"); ok(room.cards()[one] == cards[one], "the pictures are the same"); ok(child(room.code, one, cards[one])[0] == 200, "and the same card works")
        for n in names[:10]: lock(room, n, cards[n])
        ok(p.sees("10 students are locked out", 25), "ten at once"); ok("Someone may be guessing" in p.text(), "and the line about guessing"); p.shot("locked-10-1366.png")
        p.press("Unlock all"); ok(p.sees("10 students can try again with the same cards"), "Unlock all"); ok(p.wait("!document.querySelector('.roster .pill.stop')"), "all marks go"); ok(room.cards() == cards and all(child(room.code, n, cards[n])[0] == 200 for n in names[:10]), "all ten cards work again")
        ok(p.sees("Someone may be guessing"), "the line stays: the class had 50 wrong tries"); ok(p.ev(f"[].some.call(document.querySelectorAll('.roster tbody tr'),r=>r.textContent.includes({json.dumps(one)})&&r.querySelector('.pic-look'))"), "a quiet mark for the child with ten wrong tries"); p.press(one); p.sees("Somebody may be guessing. New pictures stop that"); p.shot("panel-attention-1366.png"); p.press("Close"); p.closed()
        old = room.code; p.press("make a new class code"); p.sees("Who can join"); p.press("New code"); ok("print the cards again" in p.text(), "a new class code: the cards must be printed again"); p.shot("new-code-1366.png"); p.press("Make a new code"); p.sees("The class has a new code"); ok(child(old, one, cards[one])[0] != 200 and child(room.code, one, cards[one])[0] == 200, "the old code is refused, the new one works with the same pictures")
        ok(not (e := p.quiet()), f"no console errors {e or ''}")

def renew():
    print("\n== new pictures ==")
    api = teacher("renew"); room = Room(api, "Fresh Room", KIDS28[10:18]); cards = room.cards(); one, two = sorted(cards)[:2]; lock(room, one, cards[one])
    with Page(who="renew") as p:
        p.sees("Fresh Room"); p.to(room); p.sees("1 student is locked out"); p.press(one); p.sees("Picture card"); p.press("New pictures"); ok("The old card stops working now" in p.text(), "it says what happens to the old card"); p.shot("renew-1366.png")
        p.press("Cancel"); time.sleep(.3); ok(room.cards() == cards, "Cancel changes nothing"); p.press("New pictures"); p.press("Make new pictures"); ok(p.sees("Print the new card now"), "then it offers the new card"); p.shot("renew-print-1366.png")
        new = room.cards(); ok(new[one] != cards[one] and new[two] == cards[two], "only this child has new pictures"); ok(child(room.code, one, cards[one])[1] == "wrong_pictures", "the old card is refused"); ok(child(room.code, one, new[one])[0] == 200, "the new one works, and the lock is gone")
        p.press("Show the card"); p.sees("1 card on 1 page"); p.press("Close"); time.sleep(.3); p.press("Close"); p.closed()
        p.press("More for picture cards"); p.press("New pictures for everyone"); ok("All 8 cards" in p.text(), "for everyone: how many cards stop"); p.shot("renew-all-1366.png"); p.press("Make 8 new cards"); ok(p.sees("8 students have new pictures"), "and the new sheet is next"); newer = room.cards(); ok(all(newer[n] != new[n] for n in newer), "everybody's are new"); ok(child(room.code, two, cards[two])[0] == 401 and child(room.code, two, newer[two])[0] == 200, "old refused, new works")
        ok(not (e := p.quiet()), f"no console errors {e or ''}")

def length():
    print("\n== three pictures or four ==")
    api = teacher("length"); room = Room(api, "Four Room", KIDS28[10:22]); cards = room.cards(); one = sorted(cards)[0]
    with Page(who="length") as p:
        p.sees("Four Room"); p.to(room, "/setup"); p.sees("Number of pictures"); p.wait("!document.querySelector('.pic-do .btn:disabled')"); p.pick("Number of pictures", "4"); ok(p.sees("12 students keep their cards with 3 pictures"), "the question says how many keep their card"); p.shot("length-confirm-1366.png")
        ok(api("GET", room.at)["pin_length"] == 3, "nothing changes before the yes"); p.press("Use 4 pictures"); ok(p.sees("12 students still have cards with 3 pictures"), "and the page keeps saying it"); p.shot("length-mixed-1366.png")
        ok(room.cards() == cards and child(room.code, one, cards[one])[0] == 200, "old cards still work"); room.paste("Newt Pond"); ok(len(room.cards()["Newt P."]) == 4, "a new child gets four")
        p.press("New pictures for everyone"); p.press("Make 13 new cards"); ok(p.sees("13 students have new pictures"), "new cards for everyone"); new = room.cards(); ok(all(len(v) == 4 for v in new.values()), "all have four pictures"); ok(child(room.code, one, new[one])[0] == 200, "and work")
        p.press("Show the 13 cards"); p.sees("13 cards on 2 pages"); p.shot("print-four-1366.png"); ok(p.ev("[].every.call(document.querySelectorAll('.sheet-view .login-card'),c=>c.querySelectorAll('.pic-art svg').length===4&&c.scrollHeight<=c.clientHeight+1&&c.scrollWidth<=c.clientWidth+1)"), "four fit on a card"); pdf(p, "cards-four"); p.press("Yes, done"); p.closed(); ok(p.wait("!document.body.innerText.includes('still have cards')"), "the note about old cards is gone")
        p.press("Google"); ok(p.sees("Switch picture cards off?") and "All 13 cards stop working" in p.text(), "switching off asks first"); p.shot("off-confirm-1366.png"); p.press("Cancel"); time.sleep(.3); ok(p.ev("document.querySelector('[name=login]:checked').closest('label').textContent.startsWith('Picture cards')") and api("GET", room.at)["login_mode"] == "roster", "Cancel leaves it on")
        p.press("Google"); p.press("Switch off"); p.sees("Students sign in with Google"); ok(child(room.code, one, new[one])[0] == 404, "off: the card is refused"); p.press("Undo"); p.sees("Number of pictures"); time.sleep(.4); ok(child(room.code, one, new[one])[0] == 200, "on again: the same card works")
        ok(not (e := p.quiet()), f"no console errors {e or ''}")

def hide():
    print("\n== hidden names, idle time, and what the browser keeps ==")
    api = teacher("hide"); room = Room(api, "Cover Room", KIDS28[10:18]); one = sorted(room.cards())[0]
    with Page(who="hide") as p:
        p.sees("Cover Room"); p.to(room); p.sees(one); p.ev("window.__now=Date.now,window.__late=0,Date.now=function(){return __now()+__late},1")
        def sheet(): p.press("Print cards"); p.press("Show the 8 cards"); p.sees("8 cards on 1 page")
        def panel(): p.press(one); p.press("Show pictures"); p.wait("document.querySelector('.pic-shown .pic-row')")
        def typed(): p.press("Add students"); p.box("Secret Lastname"); p.press("Next"); p.sees("Secret L.")
        for what, opened in (("the sheet of cards", sheet), ("a child's pictures", panel), ("a typed list", typed)):
            opened(); p.ev("__late+=21*60000"); ok(p.wait("document.body.innerText.includes('Names were covered')&&!document.querySelector('dialog[open]')", 12), f"idle: {what} closes"); p.no_pictures(f"idle, after {what}", False); ok("Lastname" not in p.ev("document.documentElement.outerHTML"), "   and nothing typed is left"); p.press("Show names"); p.wait("!document.body.innerText.includes('Names were covered')"); p.sees(one)
            opened(); p.ev("document.querySelector('[data-tour=hide-names]').click()"); ok(p.wait("document.body.innerText.includes('Show names')&&!document.querySelector('dialog[open]')"), f"“Hide names”: {what} closes"); p.no_pictures(f"hidden, after {what}", False); ok(one not in p.ev("document.documentElement.outerHTML") and p.ev("dispatchEvent(new Event('beforeprint')),!document.getElementById('cards-paper')"), "   no name either, and Ctrl+P has no cards"); p.ev("dispatchEvent(new Event('afterprint')),1"); p.press("Show names"); p.sees(one)
        p.press("Hide names"); p.sees("Student 1"); p.press("Print cards"); ok(p.sees("this window needs them") and one not in p.text(), "while names are hidden the cards do not open"); p.shot("hidden-1366.png"); p.press("Close"); p.closed()
        p.ev("document.querySelector('.who').click()"); p.sees("Show names first to see or print the card"); time.sleep(.4); p.press("Close"); p.closed(); p.press("Show names"); p.sees(one)
        sheet(); kept = p.ev(T.STORES); ok(not re.search("|".join(IDS) + "|" + re.escape(one), json.dumps(kept)), f"kept while the cards are open: {json.dumps(kept)}")
        asked = [u.split("/")[-1] for u in p.ev("performance.getEntriesByType('resource').map(e=>e.name)") if u.endswith(".svg") and "/pictures/" in u]; ok(sorted(asked) == sorted(i + ".svg" for i in IDS), "all twelve drawings are fetched, once: which ones a card has cannot be told from the browser's cache")
        p.press("Close"); p.closed(); p.press("Your account"); p.press("Sign out"); p.sees("Welcome"); after = p.ev(T.STORES); ok(after == {"local": {}, "session": {}, "caches": [], "idb": [], "sw": 0}, f"kept after signing out: {json.dumps(after)}"); p.no_pictures("after signing out", False)
        ok(not (e := p.quiet()), f"no console errors {e or ''}")

def trouble():
    print("\n== when things go wrong ==")
    api = teacher("bad"); room = Room(api, "Storm Room", KIDS28[10:16]); cards = room.cards(); one = sorted(cards)[0]
    say = lambda s, code, words, more="": f"""window.__f=window.__f||window.fetch,window.fetch=function(u,o){{return /\\/roster\\/(paste|cards|unlock|reset)|unlock$/.test(u)?Promise.resolve(new Response('{{"error":{{"code":"{code}","message":"{words}"{more}}}}}',{{status:{s}}})):__f(u,o)}},1"""
    with Page(who="bad") as p:
        p.expect(r"\[request\] net::ERR_CONNECTION_REFUSED", "the test stops the web server")
        p.refused("401", r"teacher/classes/\w+/roster/cards", "the sign-in was taken away")
        p.sees("Storm Room"); p.to(room); p.sees(one); lock(room, one, cards[one]); p.sees("1 student is locked out", 25)
        T.web_stop(); p.press(f"Unlock {one}"); ok(p.sees("Snow Day cannot be reached"), "no connection: Unlock says so"); ok(p.ev("!!document.querySelector('.roster .pill.stop')"), "and the mark stays"); p.shot("offline-1366.png")
        p.press("Print cards"); p.press("Show the 6 cards"); ok(p.sees("Check the internet"), "the cards say so too"); p.shot("offline-print-1366.png"); T.web_start(); p.press("Show the 6 cards"); ok(p.sees("6 cards on 1 page"), "and come when it is back"); p.press("Close"); p.closed()
        sql(f"DELETE FROM sessions WHERE user_id = (SELECT id FROM users WHERE google_sub = '{WHO}bad');"); p.press("Print cards"); p.press("Show the 6 cards"); ok(p.sees("Please sign in again"), "the sign-in ran out"); p.fill("Test account", WHO + "bad"); p.press("Sign in"); ok(p.sees("6 cards on 1 page"), "after signing in the cards are there"); p.press("Close"); p.closed()
        room.api = api = Person(WHO + "bad")
        for s, code, words, more in ((429, "slow_down", "Too many tries.", ',"retry_after":120'), (403, "forbidden", "You cannot do that here.", ""), (409, "class_archived", "This class is archived.", ""), (500, "server_error", "Something went wrong. Try again in a moment.", "")):
            p.ev(say(s, code, words, more)); p.press("Print cards"); p.press("Show the 6 cards"); ok(p.sees("Try again in 2 minutes" if s == 429 else words), f"{s} is said in plain words, in the window"); p.press("Cancel"); p.closed(); p.press("Add students"); p.box("Kim Lark"); p.press("Next"); ok(p.sees("Try again in 2 minutes" if s == 429 else words) and p.ev("document.querySelector('.pic-list textarea').value") == "Kim Lark", "   and the typed list is still there"); p.press("Cancel"); p.closed(); p.ev("window.fetch=__f,1")
        ok(p.quiet(("503", "500", "429", "403", "409", "401", "Failed to load")) == [], "no console errors but those")
        # The keyboard alone: list, sheet, unlock
        at = "(function(){var e=document.activeElement,l=e.labels&&e.labels[0];return (e.getAttribute('aria-label')||(l&&l.textContent)||e.textContent||'').replace(/\\s+/g,' ').trim()})()"
        def to(words):
            for _ in range(90):
                if p.ev(at).startswith(words):
                    ring = p.ev("(function(){var e=document.activeElement,o=function(x){return x&&getComputedStyle(x).outlineStyle!=='none'};return o(e)||o(e.nextElementSibling)})()"); return ring or ok(False, f"no visible focus on “{words}”")
                p.key("Tab")
            ok(False, f"“{words}” cannot be reached; stopped at “{p.ev(at)}”"); raise RuntimeError("keyboard")
        p.ev("document.getElementById('main').focus()"); to("Add students"); p.key("Enter"); p.wait("document.querySelector('.pic-list textarea')"); ok(p.ev("document.activeElement.localName") == "textarea", "the box has the focus"); p.type("Kim Lark\nKim Lark"); to("Next"); p.key("Enter"); p.sees("Kim L. 2"); ok(p.ev("document.activeElement.localName") == "h2", "the next step begins at its title"); to("Add 2 students"); p.key("Enter"); p.sees("2 students are in the class"); to("Print the cards"); p.key("Enter"); p.sees("A card is a password"); to("Show the 2 cards"); p.key("Enter"); p.sees("2 cards on 1 page"); to("The cards as they will print"); p.key("Escape"); p.closed()
        p.ev("document.getElementById('main').focus()"); to(f"Unlock {one}"); p.key("Enter"); ok(p.sees("can try again with the same card"), "list, sheet and Unlock with the keyboard only"); ok(child(room.code, one, cards[one])[0] == 200, "and the card works")

# The answer gets lost: the server does the work (or never hears of it), the page is told "no connection". blind: so many asks after it fail too.
def lose(p, what, done=True, blind=0):
    p.ev("""(function(re,done,blind){var f=window.__real=window.__real||window.fetch,hit=0,sent=window.__posts=[];window.fetch=function(u,o){var post=o&&o.method==='POST'&&!/dry_run/.test(o.body||'')&&/\\/roster\\//.test(u);if(post)sent.push(u);
     if(!hit&&post&&re.test(u)){hit=1;return (done?f(u,o):Promise.resolve()).then(function(){throw new TypeError('lost')})}if(hit&&blind-->0)return Promise.reject(new TypeError('lost'));return f(u,o)}})(/%s/,%s,%d),1""" % (what, json.dumps(done), blind))
def lost():
    print("\n== an answer that never comes ==")
    api = teacher("lost"); room = Room(api, "Fog Room", KIDS28[10:14]); names = lambda: sorted(room.cards())
    with Page(who="lost") as p:
        p.refused("409", r"teacher/classes/\w+/roster/paste", "a colleague has added one of the names")
        p.sees("Fog Room"); p.to(room); p.sees("4 students have cards"); first = names()
        def add(text, n): p.press("Add students"); p.box(text); p.press("Next"); p.sees("This is how"); return p.ev(f"!!{T.FIND}('Add {n} student')")
        add("Tove Lind\nMilo Reef", 2); lose(p, "paste$"); p.press("Add 2 students"); ok(p.sees("2 students are in the class"), "Add, answer lost: the page looks and finds both"); ok(names() == sorted(first + ["Tove L.", "Milo R."]), "they are there once"); p.press("Later"); p.closed()
        now = names(); add("Nora Pike", 1); lose(p, "paste$", blind=9); p.press("Add 1 student"); ok(p.sees("we do not know yet whether the students were added"), "still no connection: it says so"); ok(p.ev(f"!{T.FIND}('Add 1')&&!{T.FIND}('Change the list')"), "and there is no Add to press"); p.shot("lost-unsure-1366.png")
        p.press("Look again"); time.sleep(.3); p.ev("window.fetch=__real,1"); p.press("Look again"); ok(p.sees("1 student is in the class"), "“Look again” finds the child"); ok(names() == sorted(now + ["Nora P."]), "once, under the right name"); p.press("Later"); p.closed()
        now = names(); add("Otis Quill\nPia Rook", 2); lose(p, "paste$", done=False); p.press("Add 2 students"); ok(p.sees("nobody was added"), "never arrived: it says nobody was added"); ok(names() == now, "and that is true"); p.press("Add 2 students"); ok(p.sees("2 students are in the class") and names() == sorted(now + ["Otis Q.", "Pia R."]), "Add again adds them once"); p.press("Later"); p.closed()
        # It arrives late: after the page has looked, before the second press
        now = names(); add("Remy Shaw", 1); lose(p, "paste$", done=False); p.press("Add 1 student"); p.sees("nobody was added"); room.paste("Remy Shaw"); p.press("Add 1 student"); ok(p.sees("1 student is in the class") and names() == sorted(now + ["Remy S."]), "the first Add arrives late: the second press adds nobody twice"); p.press("Later"); p.closed()
        # A colleague adds one of the two
        now = names(); add("Tess Vale\nUma West", 2); room.paste("Tess Vale"); p.press("Add 2 students"); ok(p.sees("Already in the class now: Tess V."), "somebody else added one of them: named"); ok(names() == sorted(now + ["Tess V."]), "and nothing was added"); p.shot("lost-partly-1366.png"); p.press("Close"); p.closed()

        one = first[0]; old = room.cards(); p.press(f"More for {one}"); p.press("New pictures"); lose(p, "reset$"); p.press("Make new pictures"); ok(p.sees("the new pictures were made") and p.sees("Print the new card now"), "new pictures, answer lost: it finds out, and offers the new card"); new = room.cards(); ok([n for n in new if new[n] != old[n]] == [one] and len(p.ev("__posts")) == 1, "asked for once"); p.shot("lost-renew-1366.png"); p.press("Cancel"); p.closed()
        p.press(f"More for {one}"); p.press("New pictures"); lose(p, "reset$", done=False); p.press("Make new pictures"); ok(p.sees("nothing has changed: the old card still works") and room.cards() == new, "never arrived: the old card still works, and it says so"); p.press("Cancel"); p.closed()
        p.press("More for picture cards"); p.press("New pictures for everyone"); lose(p, "reset-all$", blind=9); p.press(f"Make {len(new)} new cards"); ok(p.sees("may have been made, and then the old cards do not work any more"), "for everyone, and no connection: the old cards may be dead"); p.shot("lost-renew-all-1366.png"); p.ev("window.fetch=__real,1"); p.press("Look again"); ok(p.sees("the new pictures were made"), "“Look again” finds out"); newer = room.cards(); ok(all(newer[n] != new[n] for n in new), "all are new, once"); p.press("Cancel"); p.closed()
        p.press("More for picture cards"); p.press("New pictures for everyone"); lose(p, "reset-all$", blind=9); p.press(f"Make {len(new)} new cards"); p.sees("may have been made"); p.press("Cancel"); ok(p.sees("Print the cards again before you use them"), "closed without looking: the message stays"); p.ev("window.fetch=__real,1")

def stale():
    print("\n== changed in another tab, put away and brought back, and children who came with Google ==")
    api = teacher("stale"); room = Room(api, "Tab Room", KIDS28[10:14]); one = sorted(room.cards())[0]; ids = {s["display_name"]: s["id"] for s in api("GET", room.at + "/students")["students"]}
    renew1 = lambda n: api("POST", f"{room.at}/students/{ids[n]}/roster/reset"); shown = "[].map.call(document.querySelectorAll('.pic-shown .pic-word'),w=>w.lastChild.textContent.trim())"
    with Page(who="stale") as p:
        p.refused("409", r"teacher/classes/\w+/roster/\w+/unlock", "a child without a card")
        p.sees("Tab Room"); p.to(room); p.press("Print cards"); p.press("Show the 4 cards"); p.sees("4 cards on 1 page"); p.ev("dispatchEvent(new Event('focus')),1"); time.sleep(.5); ok("4 cards on 1 page" in p.text(), "back in the window, nothing changed: the sheet stays")
        renew1(one); p.ev("dispatchEvent(new Event('focus')),1"); ok(p.sees("These cards changed. Show them again."), "changed in another tab: the sheet goes when somebody comes back"); p.no_pictures("then", False); p.shot("stale-sheet-1366.png")
        p.press("Show the 4 cards"); p.sees("4 cards on 1 page"); renew1(one); p.ev("window.__printed=0,window.print=function(){__printed++},1"); p.press("Print"); ok(p.sees("These cards changed. Show them again.") and p.ev("__printed") == 0, "“Print” checks first: no old card is printed")
        p.press("Show the 4 cards"); p.sees("4 cards on 1 page"); p.press("Print"); ok(p.wait("__printed===1"), "and prints the new ones")
        p.ev("window.__real=window.fetch,window.fetch=function(){return Promise.reject(new TypeError('x'))},1"); p.press("Print"); ok(p.sees("we cannot tell whether these cards are still good") and p.ev("__printed") == 1, "no connection: it does not print what it cannot check"); p.ev("window.fetch=__real,1"); p.press("Close"); p.closed()
        p.press(one); p.press("Show pictures"); p.wait("document.querySelector('.pic-shown .pic-row')"); renew1(one); p.ev("dispatchEvent(new Event('focus')),1"); ok(p.sees("These pictures changed. Show them again."), "the private panel too"); p.press("Show pictures"); p.wait("document.querySelector('.pic-shown .pic-row')"); ok([ID_OF[w] for w in p.ev(shown)] == room.cards()[one], "and shows the new ones then"); p.press("Close"); p.closed()

        sql(f"INSERT INTO users (public_id, google_sub, role, role_source, approval, email_domain, hd, display_name, created_at) VALUES (LEFT(MD5('{WHO}kid'), 12), '{WHO}kid', 'student', 'domain', 'none', 'pines.example', 'pines.example', 'Gale G.', UTC_TIMESTAMP());")
        gale = Person(WHO + "kid"); gale("POST", "/me/class/join", {"code": room.code}); p.sees("Gale G.", 25)
        ok(p.sees("1 student has no picture card yet", 25), "a child who joined with Google has no card yet, and the bar says so"); p.press("Print cards"); ok(p.sees("1 student has no picture card yet"), "the print window counts them too"); p.press("Cancel"); p.closed()
        p.press("Gale G."); p.sees("Picture card"); ok("No picture card yet" in p.text() and "Show pictures" not in p.text(), "the private panel: none yet, and nothing to show"); p.shot("google-child-1366.png")
        lose(p, "reset$", done=False); p.press("Make a picture card"); ok(p.sees("Snow Day cannot be reached") and "Gale G." not in room.cards(), "the call never arrived: it says so, and there is no card"); p.ev("window.fetch=__real,1")
        lose(p, "reset$"); p.press("Make a picture card"); ok(p.sees("The card is made") and len(p.ev("__posts")) == 1, "the answer got lost: the page finds the card, and asked once"); p.ev("window.fetch=__real,1")
        p.press("Show the card"); ok(p.sees("1 card on 1 page"), "and the card can be printed"); p.press("Close"); time.sleep(.3); pics = room.cards()["Gale G."]
        ok(p.sees("Show pictures"), "from now on a card like any other"); ok(child(room.code, "Gale G.", pics)[0] == 200 and gale("GET", "/me")["user"]["id"] == Person(WHO + "kid")("GET", "/me")["user"]["id"], "the pictures let the child in, and Google does too"); p.press("Close"); p.closed(); ok(p.wait("!document.querySelector('.pic-none')"), "the bar says nothing more")
        for i, n in enumerate(("Haze H.", "Iris I.")):
            sql(f"INSERT INTO users (public_id, google_sub, role, role_source, approval, email_domain, hd, display_name, created_at) VALUES (LEFT(MD5('{WHO}kid{i}'), 12), '{WHO}kid{i}', 'student', 'domain', 'none', 'pines.example', 'pines.example', '{n}', UTC_TIMESTAMP());"); Person(f"{WHO}kid{i}")("POST", "/me/class/join", {"code": room.code})
        before = room.cards(); p.sees("2 students have no picture card yet", 25); p.shot("google-children-1366.png"); p.press("Make their cards"); ok(p.sees("2 new cards are made"), "two more: one press for both"); now = room.cards(); ok({"Haze H.", "Iris I."} <= set(now) and all(now[n] == before[n] for n in before), "nobody else's card changed"); p.press("Cancel"); p.closed()

        old = room.code; p.to(room, "/setup"); p.press("Archive this class"); ok("print the cards again" in p.text(), "archiving says what happens to the cards"); p.shot("archive-1366.png"); p.press("Archive"); p.sees("Archived classes"); p.press("Bring back"); ok(p.sees("Print the picture cards again"), "bringing it back says to print again"); p.shot("restored-1366.png")
        p.to(room, "/setup"); p.press("Archive this class"); p.press("Archive"); p.sees("Archived classes"); p.press("Undo"); ok(p.sees("Print the picture cards again"), "with Undo too"); ok(room.code != old, "the code is another one")
        ok(not (e := p.quiet()), f"no console errors {e or ''}")

def roles():
    print("\n== a colleague who may only look, and hostile names ==")
    api = teacher("boss"); looker = teacher("looker", "Lee V."); room = Room(api, "Shared Room", KIDS28[10:16]); cards = room.cards(); one = sorted(cards)[0]; lock(room, one, cards[one])
    sql(f"INSERT INTO class_staff (class_id, user_id, staff_role, added_by, added_at) SELECT c.id, u.id, 'viewer', c.owner_user_id, UTC_TIMESTAMP() FROM classes c, users u WHERE c.public_id = '{room.id}' AND u.google_sub = '{WHO}looker';" if "public_id" in sql("SHOW COLUMNS FROM classes;") else "")
    sid = room.status()["students"][0]["id"]; said = []
    for m, path in (("GET", "/roster/cards"), ("POST", "/roster/unlock-all"), ("POST", f"/roster/{sid}/unlock"), ("POST", f"/students/{sid}/roster/reset"), ("POST", "/roster/reset-all"), ("POST", "/roster/paste")):
        r = looker.s.request(m, SITE + "/api/v1" + room.at + path, json=None if m == "GET" else {"names": "A B", "dry_run": True} if "paste" in path else {}, headers={"Origin": SITE, "X-SD-CSRF": looker.csrf}, timeout=30); said.append(r.status_code)
    ok(set(said) == {403}, f"the server refuses a viewer everything: {said}")
    other = teacher("other", "Kai O."); Room(other, "Next Door", ["Zed Zane"]); said = []         # an approved teacher of the same school, but not of this class
    for m, path in (("GET", "/roster"), ("GET", "/roster/cards"), ("GET", "/students?status=all"), ("POST", "/roster/unlock-all"), ("POST", f"/roster/{sid}/unlock"), ("POST", f"/students/{sid}/roster/reset"), ("POST", "/roster/reset-all"), ("POST", "/roster/paste")):
        r = other.s.request(m, SITE + "/api/v1" + room.at + path, json=None if m == "GET" else {"names": "A B", "dry_run": True} if "paste" in path else {}, headers={"Origin": SITE, "X-SD-CSRF": other.csrf}, timeout=30); said.append(r.status_code); ok(not re.search("pictures|display_name|" + re.escape(one), r.text), f"another teacher, {m} {path.replace(sid, '…')}: {r.status_code}, and nothing about a child")
    ok(set(said) <= {403, 404}, f"another teacher gets no card of this class: {said}"); ok(room.cards() == cards, "and changed none")
    with Page(who="other") as p: p.refused("404", f"teacher/classes/{room.id}(/\\w+)?", "somebody else's class"); p.sees("Next Door"); p.to(room, sign="We could not find that"); p.no_pictures("another teacher at this class's address")
    with Page(who="looker") as p:
        p.sees("Shared Room"); p.to(room); ok(p.sees("1 student is locked out"), "a viewer sees that somebody is locked"); controls = p.ev("[].map.call(document.querySelectorAll('main button,main a'),e=>(e.getAttribute('aria-label')||e.textContent).trim())"); ok(not [c for c in controls if re.search("(?i)unlock|print|new pictures|add students|picture cards", c)], "and gets no button for it"); p.shot("viewer-1366.png")
        p.press(one); p.sees("Picture card"); ok(not re.search("Show pictures|New pictures|Print the card|Unlock", p.text()), "nor in the private panel"); p.press("Close"); p.closed(); p.to(room, "/setup"); p.sees("Number of pictures"); ok(p.ev("[].every.call(document.querySelectorAll('[name=login]'),e=>e.disabled)") and "Print cards" not in p.text(), "the settings are only shown"); p.no_pictures("everything a viewer opened")
    bad = json.dumps([HOSTILE, "</td><script>__pwn=2</script>", '" onmouseover="__pwn=3', "<svg/onload=__pwn=4>"]).replace("</", "<\\/")
    with Page() as p:
        p.cdp("Page.addScriptToEvaluateOnNewDocument", {"source": """(function(){var B=%s,f=window.fetch;window.fetch=function(u,o){return f(u,o).then(function(r){if(!/\\/teacher\\//.test(u)||!r.ok)return r;return r.json().then(function(b){var i=0;(b.names||b.cards||(/\\/students\\?/.test(u)?b.students:[])||[]).forEach(function(s){s.display_name=B[i++%%4]});if(b.code)b.code=B[0];return new Response(JSON.stringify(b),{status:r.status})})})}})()""" % bad})
        p.restart(WHO + "boss"); p.sees("Shared Room"); p.to(room); p.sees("1 student is locked out")
        def tame(what): time.sleep(.3); h = [x for x in p.ev(T.HURT)]; ok(not h and p.ev("!window.__pwn"), f"hostile names stay text: {what} {h or ''}")
        tame("the list"); p.press("Print cards"); p.pick("Whose cards", "Choose students"); tame("choosing"); p.pick("Whose cards", "Everyone (6)"); p.press("Show the 6 cards"); p.wait("document.querySelector('.sheet-view .login-card')"); tame("the cards"); p.ev("dispatchEvent(new Event('beforeprint')),1"); ok(HOSTILE in p.ev("document.getElementById('cards-paper').textContent"), "on paper too, whole"); tame("the paper"); p.ev("dispatchEvent(new Event('afterprint')),1"); p.press("Yes, done"); p.closed()
        p.press("Add students"); p.box("Kim Lark\nSam Lark"); p.press("Next"); p.wait("document.querySelector('.pic-names')"); tame("the preview")

def off():
    print("\n== switched off by the owner ==")
    api = teacher("off"); room = Room(api, "Quiet Room", KIDS28[10:14]); cards = room.cards(); one = sorted(cards)[0]
    try:
        flag("picture_login", "off")
        with Page(who="off") as p:
            p.sees("Quiet Room"); p.to(room); ok(p.sees("Picture cards are switched off for all of Snow Day"), "the class page explains it"); ok(not p.ev(f"{T.FIND}('Print cards')||{T.FIND}('Add students')"), "and has no button for cards"); p.shot("site-off-1366.png"); p.press(f"More for {one}"); ok("Print the card" not in p.text() and "New pictures" not in p.text(), "nor the menu of a child"); p.key("Escape"); p.press(one); p.sees("Private: close"); ok(p.sees("has no way to sign in now"), "the private panel says that this child has no way in"); ok(not re.search("Show pictures|New pictures|Print the card", p.ev("document.querySelector('dialog[open]').innerText")), "and has no button for cards either"); p.press("Close"); p.closed()
            p.to(room, "/setup"); ok(p.sees("The owner of the site can switch them on"), "the settings explain it too"); ok("Number of pictures" not in p.text() and not p.ev("document.querySelector('[name=login]')"), "with nothing to press"); p.shot("site-off-setup-1366.png")
            flag("picture_login", "on"); p.to(room); ok(p.sees("4 students have cards", 25), "switched on again, it comes back by itself"); ok(child(room.code, one, cards[one])[0] == 200, "and the old card works")
    finally: flag("picture_login", "on")

def looks():
    """Every screen at three sizes, for a person to look at. Checked here: nothing sticks out, targets are big, contrast holds."""
    print("\n== every screen at three sizes ==")
    api = teacher("look"); empty = Room(api, "Bare Room", login_mode="both"); room = Room(api, "Snowflake Room", KIDS28, room_number="204"); cards = room.cards(); names = sorted(cards); lock(room, names[1], cards[names[1]]); lock(room, "Bartholomewina-Rosali V.", cards.get("Bartholomewina-Rosali V.") or cards[names[0]])
    for n in names[4:5]:
        for _ in range(3): lock(room, n, cards[n]); api("POST", room.at + "/roster/unlock-all")
    lock(room, names[1], cards[names[1]]); longest = max(names, key=len); lock(room, longest, cards[longest])
    for w, h in SIZES:
        with Page(w, h, "look") as p:
            def snap(name, art=False):
                time.sleep(.35); p.shot(f"look-{name}-{w}.png"); wide = p.ev("document.documentElement.scrollWidth-innerWidth"); small = p.ev(T.SMALL); pale = [] if art else p.ev(T.PALE); out = p.ev("(function(){var d=document.querySelector('dialog[open] .dialog-body');return d?d.scrollWidth-d.clientWidth:0})()")
                ok(wide <= 0 and out <= 0 and not small and not pale, f"{w}x{h} {name}" + (f": {wide}/{out} px too wide" if wide > 0 or out > 0 else "") + (f": small targets {small}" if small else "") + (f": low contrast {pale}" if pale else ""))
            p.sees("Snowflake Room"); p.to(empty, sign="Paste your class list"); snap("empty"); p.to(room); p.sees("2 students are locked out"); snap("roster"); p.press(f"More for {names[0]}"); snap("menu"); p.key("Escape"); p.press("More for picture cards"); snap("bar-menu"); p.key("Escape")
            p.press("Add students"); snap("add"); p.box("\n".join(["Maya Rivera", "Ross, Maya", "Tove Lind", "sam@pines.example"])); p.press("Next"); p.sees("cannot be used"); snap("check"); p.press("Close"); p.closed()
            p.press("Print cards"); snap("print"); p.pick("Whose cards", "Choose students"); snap("print-choose"); p.pick("Whose cards", "Everyone (28)"); p.press("Show the 28 cards"); p.sees("28 cards on"); snap("sheet", True); p.ev("dispatchEvent(new Event('beforeprint')),dispatchEvent(new Event('afterprint')),1"); p.sees("Did the cards print?"); snap("after"); p.press("Yes, done"); p.closed()
            p.press(longest); p.sees("Picture card"); p.press("Show pictures"); p.wait("document.querySelector('.pic-shown .pic-row')"); snap("panel"); p.press("New pictures"); snap("renew"); p.press("Cancel"); time.sleep(.2); p.press("Close"); p.closed()
            p.press("More for " + names[2]); p.press("Move to another class"); snap("move"); p.press("Close"); p.closed()
            p.to(room, "/setup"); p.sees("Number of pictures"); snap("setup"); p.ev("document.querySelector('.pic-do').scrollIntoView({block:'center'})"); snap("setup-2"); p.pick("Number of pictures", "4"); snap("length"); p.press("Cancel"); p.closed()
            ok(not (e := p.quiet()), f"{w}x{h}: no console errors {e or ''}")

def budget():
    print("\n== size ==")
    size = lambda fs: (sum(len(f) for f in fs), sum(len(gzip.compress(f)) for f in fs)); read = lambda *fs: [open(os.path.join(ROOT, "teach", f), "rb").read() for f in fs]
    js = [f"js/{f}" for f in sorted(os.listdir(os.path.join(ROOT, "teach/js"))) if f.startswith("pictures-")]
    for f in js + ["css/pictures.css"]: a, z = size(read(f)); print(f"      {f}: {a:,} bytes raw, {z:,} gzip")
    a, z = size(read(*js, "css/pictures.css")); ok(z < 20500, f"all code for these screens: {a:,} raw, {z:,} gzip"); a, z = size(read(*[f"img/pictures/{i}.svg" for i in IDS], "img/pictures/names.json")); ok(a < 12000, f"the twelve drawings and their words: {a:,} raw, {z:,} gzip")
    server = re.search(r"LIST = \[(.*?)\];", open(os.path.join(ROOT, "server/src/Auth/Pictures.php"), encoding="utf-8").read(), re.S)[1]; words = re.findall(r"'(\w+)' => '([^']+)'", server)
    ok([i for i, _ in words] == IDS and words == LIST, "names.json has the server's ids, order and words")
    with Page() as p:
        p.wait("document.querySelector('.test-in')"); p.sign_in("seed-teacher-1"); p.sees("Pinecone Room"); p.press("Pinecone Room"); p.sees("Acorn A."); ok(not [u for u in p.ev("performance.getEntriesByType('resource').map(e=>e.name)") if "pictures" in u], "a class without picture cards fetches none of it")

PARTS = {"list": list_, "print": print_, "lock": lock_, "renew": renew, "length": length, "hide": hide, "trouble": trouble, "lost": lost, "stale": stale, "roles": roles, "off": off, "looks": looks, "budget": budget}
def main():
    want = sys.argv[1:] or list(PARTS)
    if any(w not in PARTS for w in want): sys.exit(__doc__)
    os.makedirs(OUT, exist_ok=True)
    clean(); atexit.register(lambda: (clean(), flag("picture_login", "off"))); flag("accounts_mode", "optional"); flag("picture_login", "on")
    for w in want:
        try: school(True); sql("DELETE FROM rate_limits;"); PARTS[w]()
        except Exception as e: ok(False, f"{w} stopped: {type(e).__name__}: {e}")
        finally:
            try: up = requests.get(SITE + "/teach/", timeout=5).ok
            except requests.RequestException: up = False
            if not up: T.web_start()
    others = [u for u in T.urls if not u.startswith((SITE + "/", "about:", "data:", "blob:"))]
    ok(not others, f"nothing was asked of another host {others or ''}")
    print(f"\n{len(T.bad)} failed: " + "; ".join(T.bad) if T.bad else "\nall good"); sys.exit(1 if T.bad else 0)

if __name__ == "__main__": driver.main(main)
