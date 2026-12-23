#!/usr/bin/env python3
"""A parent on the teacher's page (PLAT-80, D115), driven in a real browser against the local server.

Usage:  export SNOWDAY_DEV_NAME=p80
        python3 server/dev.py up && python3 server/dev.py seed
        python3 tools/test_consent.py            all checks, pictures in shots/review/consent/
        python3 tools/test_consent.py start      only these parts (see PARTS at the end)
        python3 server/dev.py down

It makes its own accounts (seed-p80-...) and puts the flags back. The page helpers are those of tools/test_teach.py. Exit 1 when a check fails."""
import atexit, json, os, re, subprocess, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import test_teach as T
from test_teach import FIND, ROOT, SITE, Person, ok, sql

OUT = T.OUT = os.path.join(ROOT, "shots/review/consent")
WHO = "seed-p80-"
MINE = f"(SELECT id FROM users WHERE google_sub LIKE '{WHO}%')"
CONFIG = dict(os.environ, SNOWDAY_CONFIG=os.path.join(T.HOME, "config.php"))

def flags(): return dict(l.split(None, 1) for l in subprocess.run(["php", os.path.join(ROOT, "server/bin/flags.php")], env=CONFIG, capture_output=True, text=True, check=True).stdout.splitlines() if l.strip())
def flag(name, v): subprocess.run(["php", os.path.join(ROOT, "server/bin/flags.php"), name, v], env=CONFIG, check=True, capture_output=True)
def value(text): return sql(text).strip().split("\n")[-1]
def clean():
    sql(f"""DELETE FROM users WHERE auth_type = 'roster' AND id IN (SELECT x.u FROM (SELECT e.user_id u FROM enrollments e JOIN classes c ON c.id = e.class_id WHERE c.owner_user_id IN {MINE}) x);
        DELETE FROM classes WHERE owner_user_id IN {MINE}; DELETE FROM users WHERE google_sub LIKE '{WHO}%'; DELETE FROM rate_limits;""")
def person(who, name, role="student", approval="approved"):
    adult = role != "student"
    sql(f"""INSERT INTO users (public_id, google_sub, role, role_source, approval, email, email_domain, display_name, created_at) VALUES
        (LEFT(MD5('{WHO}{who}'), 12), '{WHO}{who}', '{role}', '{'question' if adult else 'domain'}', '{approval if adult else 'none'}', {f"'{who}@home.example'" if adult else 'NULL'}, 'home.example', '{name}', UTC_TIMESTAMP());""")
    if adult: T.no_tour()

class Page(T.Page):
    def __init__(self, who, w=1366, h=768):
        super().__init__(w, h); self.sign_in(WHO + who)

def start():
    print("\n== a parent whose child is in a school class ==")
    flag("parent_approval", "off"); person("wait", "Dana P.", "parent", "pending")
    with Page("wait") as p:
        ok(p.sees("Parent accounts are not open yet"), "waiting, and parents are switched off: that is said"); t = p.text()
        ok("teacher code" not in t.lower() and "class code generation" not in t, "and nothing about a code that would not work"); p.shot("waiting-closed-1366.png")
    flag("parent_approval", "on")
    with Page("wait") as p: ok(p.sees("Enter teacher code or await approval") and p.ev(f"!!{FIND}('Unlock')"), "switched on: the box for a code is there"); p.shot("waiting-open-1366.png")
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
        p.press("Den Room"); p.press("Let in"); ok(p.sees("is in a teacher's class at school and stays there"), "an older request cannot be let in, and the parent reads why"); p.shot("let-in-refused-1366.png")
        p.press("Code and class"); ok(p.sees("1 could not join because they are in a teacher's class at school"), "the class page counts who was turned away, and says why")
    ok(value(f"SELECT c.name FROM enrollments e JOIN classes c ON c.id = e.class_id JOIN users u ON u.id = e.live_user WHERE u.google_sub = '{WHO}kid'") == "Pine Room", "the child is still in the school class")

PARTS = {"start": start}
def main():
    want = sys.argv[1:] or list(PARTS)
    if any(w not in PARTS for w in want): sys.exit(__doc__)
    os.makedirs(OUT, exist_ok=True); before = flags()
    def back():
        clean()
        for f in ("accounts_mode", "parent_approval", "picture_login", "student_signup"): flag(f, before[f].strip())
    atexit.register(back); flag("accounts_mode", "optional"); flag("student_signup", "pilot"); flag("picture_login", "on")
    for w in want:
        clean()
        try: PARTS[w]()
        except Exception as e: ok(False, f"{w} stopped: {type(e).__name__}: {e}")
    print(f"\n{len(T.bad)} failed" if T.bad else "\nall good"); sys.exit(1 if T.bad else 0)
if __name__ == "__main__": main()
