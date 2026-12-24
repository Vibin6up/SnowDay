#!/usr/bin/env python3
"""Can the owner follow docs/RELEASE.md? Builds a make-believe hosting account with two websites, and types every command of parts 1, 3
and 4 in the order of the page: first as the practice site, then as the real one. Only the blanks are filled in, as the page says. The
expected answers are the ones the page promises. Then what must never work: one site touching the other's folder or database.

  SNOWDAY_DEV_NAME=<name> python3 server/tests/gate/setup_check.py [--table commands.tsv]     needs "dev.py up"; about two minutes

It makes two databases of its own in that copy (setup_practice, setup_real) and removes them. Google is not asked; the commit it builds
is the one of the files as they are now. The web server is played by tools/release/apache_sim.py."""
import atexit, http.client, json, os, re, shutil, signal, subprocess, sys, tempfile, time

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
sys.path.insert(0, f"{ROOT}/tools/release"); sys.path.insert(0, f"{ROOT}/tools")
import apache_sim, test_release
NAME = os.environ.get("SNOWDAY_DEV_NAME") or sys.exit("SNOWDAY_DEV_NAME=<name> is needed")
signal.signal(signal.SIGTERM, lambda *_: sys.exit(143))
STATE = json.load(open(os.path.expanduser(f"~/.local/share/snowday-dev/{NAME}/state.json")))
table = open(sys.argv[sys.argv.index("--table") + 1], "w") if "--table" in sys.argv else None
bad = 0

def ok(good, what, got=""):
    global bad
    bad += not good
    print(("ok    " if good else "FAIL  ") + what + ("" if good else f"\n      {str(got)[-1500:]}"), flush=True)
    return good

def sql(text, db=None):
    r = subprocess.run([sys.executable, f"{ROOT}/server/dev.py", "sql", "-N", "-B"], input=(f"USE {db};\n" if db else "") + text, capture_output=True, text=True)
    if r.returncode: raise RuntimeError(r.stderr)
    return r.stdout.strip()

top = os.path.realpath(tempfile.mkdtemp(prefix="setup-")); home, repo = f"{top}/home/account", f"{top}/pc/project"
def clean():
    shutil.rmtree(top, ignore_errors=True)
    sql("DROP DATABASE IF EXISTS setup_practice; DROP DATABASE IF EXISTS setup_real; DROP USER IF EXISTS setup_practice@'127.0.0.1'; DROP USER IF EXISTS setup_real@'127.0.0.1';")
atexit.register(clean)

class Site:
    def __init__(self, kind):
        self.kind, self.address = kind, {"practice": "practice.example", "real": "game.example"}[kind]
        self.app, self.web, self.link = f"{home}/domains/{self.address}", f"{home}/domains/{self.address}/public_html", {"practice": "practice", "real": "snowday"}[kind]
        self.db, self.name, self.page = f"setup_{kind}", "", None
    def config(self, a, b, count=1):
        p = f"{self.app}/snowday-private/config.php"; s = open(p).read(); assert s.count(a) >= 1, a
        with open(p, "w") as fh: fh.write(s.replace(a, b, count) if count else s.replace(a, b))

def shell(site, line, pc=False, step="", stdin="", cron=False):
    """As typed, with the blanks filled in. The host's environment is as small as cron's, plus HOME and what an SSH window sets."""
    for blank, value in (("PRACTICE-ADDRESS", "practice.example"), ("GAME-ADDRESS", "game.example"), ("OLD-ADDRESS", "old.example"), ("ADDRESS", site.address), ("NAME", site.name)):
        line = re.sub(rf"(?<![A-Z-]){blank}(?![A-Z-])", value, line)
    if pc:
        line = re.sub(r"https://(practice|game)\.example", site.page.url if site.page else "", line).replace(" --login YOUR-PRACTICE-LOGIN", "")
        env, cwd = {**os.environ, "HOME": f"{top}/pc"}, repo
    elif cron: env, cwd = {"PATH": "/usr/bin:/bin"}, "/"; line = line.replace("~", home)
    else: env, cwd = {"PATH": "/usr/local/bin:/usr/bin:/bin", "HOME": home, "SSH_CONNECTION": "192.0.2.1 1 192.0.2.2 22"}, f"{home}/snowday-uploads/{site.name}" if site.name else home
    r = subprocess.run(["bash", "-c", line], cwd=cwd, env=env, input=stdin, capture_output=True, text=True)
    r.all = r.stdout + r.stderr
    if table: table.write(f"{r.returncode}\t{site.kind}\t{step}\t{line.replace(top, '')}\n"); table.flush()
    return r

def blocks(text, *kinds):
    return [(m[1], m[2].strip().splitlines()) for m in re.finditer(r"^```sh ([\w-]+)\n(.*?)^```", text, re.S | re.M) if m[1] in kinds]

def ask(site, path):
    c = http.client.HTTPConnection(site.page.url[7:], timeout=30); c.request("GET", path, headers={"Origin": f"https://{site.address}"})
    r = c.getresponse(); t = r.read(); c.close()
    try: return r.status, json.loads(t)
    except ValueError: return r.status, t

SAYS = {   # what the page promises after a step: (step, a piece of the command) => words
    ("9", "setup"): ["made: ", "This is the "], ("11", "install"): ["is installed"], ("11", "check"): ["READY"],
    ("12", "migrate"): ["The database is ready for ", "The database setup_"], ("13", "live"): [" is live", "-app -> ", "-private -> "],
    ("14", "jobs"): ["written: ", "Both night jobs ran well, by hand"], ("16", "check_site"): ["ALL GOOD"], ("17", "accounts_mode"): ["student_signup", "pilot", "accounts_mode"], ("7", "release.py"): [" is ready in dist/release/"]}

def follow(site, guide):
    """Part 1, from step 5 to step 17."""
    print(f"- part 1 of docs/RELEASE.md for the {site.kind} site", flush=True)
    os.makedirs(site.web, exist_ok=True)                                                         # step 1: the panel
    password = os.urandom(12).hex()                                                              # step 4: the panel. One user, as on a shared host
    site.password = password
    sql(f"CREATE DATABASE {site.db} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; CREATE USER {site.db}@'127.0.0.1' IDENTIFIED BY '{password}'; GRANT ALL PRIVILEGES ON {site.db}.* TO {site.db}@'127.0.0.1';")
    steps = re.split(r"^\*\*Step (\d+)\.", guide[guide.index("## 1. "):guide.index("### Without SSH")], flags=re.M)
    for number, text in zip(steps[1::2], steps[2::2]):
        if number == "9" and site.kind == "real": wrong_address(site, guide)
        if number == "8":                                                                        # scp
            shutil.copytree(f"{repo}/dist/release/{site.name}", f"{home}/snowday-uploads/{site.name}")
            said = re.search(r"lists (\w+) files", text)[1]
            ok({"nine": 9}[said] == len(os.listdir(f"{home}/snowday-uploads/{site.name}")), f"step 8: the upload has {said} files", os.listdir(f"{home}/snowday-uploads/{site.name}"))
        for kind, lines in blocks(text, "host", site.kind, f"pc-{site.kind}"):
            for line in lines:
                if number == "7" and line.startswith("git") and "tag" not in line: continue      # there is no GitHub here
                if line.startswith("git tag"): line = f"git tag {REAL}"
                if number == "16" and site.page is None: site.page = apache_sim.Site(site.web, home, env={"SNOWDAY_CONFIG": ""}).start(); atexit.register(site.page.stop)
                r = shell(site, line, kind.startswith("pc"), f"1.{number}")
                want = next((v for (n, part), v in SAYS.items() if n == number and part in line), [])
                ok(r.returncode == 0 and all(w in r.all for w in want), f"step {number}: {line}", f"exit {r.returncode}, wanted {want}: {r.all}")
                if number == "12": ok(f"The database {site.db} belongs to {site.address}" in r.all, "        with the right address", r.all)
                if number == "14": ok("FAIL" not in r.all, "        and nothing failed", r.all)
        if number == "7":
            site.name = re.search(r"release (\S+) is ready", r.all)[1]
        if number == "9":
            r = shell(site, "cd ~/snowday-uploads/NAME && sh switch.sh install && sh switch.sh check", step="1.11 too early")
            ok(r.returncode == 1 and "TO DO" in r.all and "Traceback" not in r.all and "SQLSTATE" not in r.all, "        check, too early: it says what to do, in words", r.all)
        if number == "10":                                                                       # the File Manager's editor, by the table of the page
            for row in ("`dsn`", "`user` and `password`", "`migrate_user` and `migrate_password`", "`owner_email`", "`google_client_id`", "`default_tz`"): ok(f"| {row} |" in text, f"step 10 explains {row}")
            site.config("host=localhost;dbname=CHANGE_ME", f"host=127.0.0.1;port={STATE['db_port']};dbname={site.db}")
            site.config("CHANGE_ME_app", site.db); site.config("CHANGE_ME_migrate", site.db)
            site.config("'CHANGE_ME'", "'not-it'", 0)
            r = shell(site, "sh switch.sh check", step="1.11 wrong password")
            ok(r.returncode == 1 and "the name or the password is not right" in r.all and "not-it" not in r.all, "        a wrong password: said in words, and not shown", r.all)
            site.config("'not-it'", f"'{password}'", 0)
            site.config("owner@example.test", "owner@owner.example"); site.config("CHANGE_ME.apps", "1234-abc.apps")
            ok("CHANGE_ME" not in "\n".join(l.split("//")[0] for l in open(f"{site.app}/snowday-private/config.php")), "        after that no blank is left")
            c = f"{site.app}/snowday-private/config.php"; whole = open(c).read()
            with open(c, "w") as fh: fh.write(whole.replace("'owner@owner.example',", "'owner@owner.example,"))
            r = shell(site, "sh switch.sh check", step="1.11 a lost quote mark"); ok(r.returncode != 0 and re.search(r"config\.php cannot be read: a quote mark or a comma is missing near line \d+", r.all), "        a lost quote mark: the file and the line", r.all)
            with open(c, "w") as fh: fh.write(whole)
            if site.kind == "real": taken(site)
        if number == "13":
            site.page = apache_sim.Site(site.web, home, env={"SNOWDAY_CONFIG": ""}).start(); atexit.register(site.page.stop)
            ok(ask(site, "/api/v1/health") [0] == 200 and ask(site, "/api/v1/health")[1]["jobs"] == {"nightly": "new", "backup": "new"}, "        health is well at once, and says that the jobs are new", ask(site, "/api/v1/health"))
            r = shell(site, f"python3 tools/release/check_site.py https://{site.address} --release dist/release/NAME", True, "1.16 before 1.14")
            ok(r.returncode == 0 and "FIRST RELEASE" in r.all and "sh switch.sh jobs" in r.all and "ALL GOOD" in r.all, "        check_site before the first jobs: ALL GOOD, and it says to run them", r.all)
    ok(ask(site, "/api/v1/bootstrap")[1].get("accounts_mode") == "optional" and ask(site, "/api/v1/health")[0] == 200 and ask(site, "/api/v1/health")[1]["jobs"] == {"nightly": "by_hand", "backup": "by_hand"}, "the site is open, and health says that both jobs were only typed", ask(site, "/api/v1/health"))
    r = shell(site, f"HOME={home} /bin/sh ~/snowday-uploads/{site.name}/switch.sh jobs", cron=True, step="1.14 without SSH"); ok(r.returncode == 0 and ask(site, "/api/v1/health")[1]["jobs"] == {"nightly": "by_hand", "backup": "by_hand"}, "        step 14 by the panel's form, without SSH: still not taken for the timetable", (r.all[-400:], ask(site, "/api/v1/health")))
    book = open(f"{ROOT}/server/RUNBOOK.md", encoding="utf-8").read()
    for script in re.findall(rf"^\| `({site.link}-app/bin/\w+\.php)` \|", book, re.M): r = shell(site, f"/usr/bin/php ~/{script}", cron=True, step="1.15 the night"); ok(r.returncode == 0, f"        cron: {script}", r.all)
    ok(ask(site, "/api/v1/health")[1]["jobs"] == {"nightly": "ok", "backup": "ok"}, "        after the night: ok", ask(site, "/api/v1/health"))
    r = shell(site, "sh switch.sh status", step="status"); ok(f"night jobs: {site.name}" in r.all, "        status names what is live and what the night jobs run", r.all)
    ok([os.path.realpath(f"{home}/{site.link}-{x}") for x in ("app", "private")] == [f"{site.app}/snowday-app-{site.name}", f"{site.app}/snowday-private"], "both links lead to this site's own folders")

def wrong_address(R, guide):
    """The practice release was set up with the real address on the first day (above), and today the real one is tried with the practice address."""
    note = f"{home}/snowday-practice.conf"; os.rename(note, note + ".wrong"); os.rename(note + ".away", note)
    r = shell(R, "sh switch.sh setup practice.example", step="4 wrong address"); ok(r.returncode != 0 and "practice.example is the practice site already" in r.all and "Nothing has changed" in r.all and not os.path.exists(f"{home}/snowday-real.conf"), "        the real release with the practice address: refused, and nothing is left behind", r.all)
    r = shell(R, "sh switch.sh setup GAME-ADDRESS", step="4 wrong address"); ok(r.returncode != 0 and "is not one of the real site" in r.all and "The wrong address after setup" in r.all and not os.path.exists(f"{home}/snowday-real.conf"), "        the right address, but a practice config lies there: it says so and where to read on", r.all)
    page = guide[guide.index("### The wrong address after setup"):guide.index("### Other things")]
    for line in [l for b in re.findall(r"^```\n(.*?)^```", page, re.S | re.M) for l in b.splitlines()]:
        if line.endswith("real.conf"): continue                       # the line for the other release
        if line.endswith("practice.conf"): os.rename(note, note + ".away"); os.rename(note + ".wrong", note)
        r = shell(R, line, step="4 the way back"); ok(r.returncode == 0 and "backups" not in r.stdout, f"        the way back: {line}", r.all)
    os.rename(note + ".away", note)

def taken(R):
    """The practice site's config named the real site's empty database for a moment, and migrate gave it away."""
    keep = open(f"{P.app}/snowday-private/config.php").read()
    with open(f"{P.app}/snowday-private/config.php", "w") as fh: fh.write(re.sub(r"(password' => ')\w+", rf"\g<1>{R.password}", keep.replace("setup_practice", "setup_real")))
    r = shell(P, "sh switch.sh migrate", step="4 wrong database"); ok(r.returncode == 0 and "The database setup_real belongs to practice.example" in r.all and "Is setup_real the one you made for practice.example?" in r.all, "        an empty database can be taken by the wrong site, but both names are said", r.all)
    with open(f"{P.app}/snowday-private/config.php", "w") as fh: fh.write(keep)
    r = shell(R, "sh switch.sh install && sh switch.sh check", step="4 wrong database"); ok(r.returncode != 0 and "practice.example took it while it was empty" in r.all, "        the real site is told what happened, and not that its config is wrong", r.all)
    sql("DELETE FROM app_kv WHERE k = 'site.name'", R.db)
    r = shell(R, "sh switch.sh check", step="4 no site"); q = shell(R, "sh switch.sh live", step="4 no site"); ok("It HAS DATA, but no site is written in it" in r.all and q.returncode != 0 and "the name of this site" in q.all, "        a database with data and no site: check says so, and live refuses", r.all + q.all)
    r = shell(R, "sh switch.sh migrate", step="4 no site"); ok(r.returncode == 0 and "The database setup_real belongs to game.example" in r.all, "        and migrate writes the name in it, also when no other step waits", r.all)
    sql("DROP DATABASE setup_real; CREATE DATABASE setup_real CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;")          # as the page says: in the panel

def on_the_web(R):
    """The older release is live on a newer database, and a teacher presses "Delete for good" there: straight through the code of that release."""
    sql("""INSERT INTO users (id, public_id, auth_type, google_sub, role, role_source, approval, display_name, created_at) VALUES (9001, 'gateteach001', 'google', 'gate-teach', 'teacher', 'question', 'approved', 'Robin T.', UTC_TIMESTAMP()), (9002, 'gatekid00002', 'roster', NULL, 'student', 'roster', 'none', 'Birch B.', UTC_TIMESTAMP());
        INSERT INTO classes (id, public_id, owner_user_id, name, grade, tz, school_year, status, archived_at, purge_after, created_at, updated_at) VALUES (9001, 'gateclass001', 9001, 'Oak Room', 3, 'America/Indiana/Indianapolis', 2026, 'archived', UTC_TIMESTAMP(), '2027-02-01', UTC_TIMESTAMP(), UTC_TIMESTAMP());
        INSERT INTO class_staff (class_id, user_id, staff_role, added_at) VALUES (9001, 9001, 'owner', UTC_TIMESTAMP());
        INSERT INTO enrollments (class_id, user_id, status, joined_at, ended_at, end_reason) VALUES (9001, 9002, 'left', UTC_TIMESTAMP(), UTC_TIMESTAMP(), 'class_archived');
        INSERT INTO gate_loose (user_id, note) VALUES (9002, 'about Birch')""", R.db)
    code = """require "$argv[1]/src/autoload.php"; use SnowDay\\Core\\{App, Router, NoSessions, PrivateConfig, Request, Call, Caller};
        $app = new App(PrivateConfig::load($argv[1], ""), new Router([]), new NoSessions());
        $caller = (new ReflectionClass(Caller::class))->newInstanceWithoutConstructor();
        foreach (["userId" => 9001, "role" => "teacher"] as $k => $v) { (new ReflectionProperty(Caller::class, $k))->setValue($caller, $v); }
        $class = $app->db->one("SELECT * FROM classes WHERE id = 9001");
        $r = SnowDay\\Classes\\ClassCalls::delete(new Call($app, new Request("DELETE", "/x"), [], ["confirm" => "Oak Room"], $caller, $class, null)); echo $r->body;"""
    r = subprocess.run(["php", "-r", code, "--", f"{R.app}/snowday-app-{REAL}"], capture_output=True, text=True); count = lambda: sql("SELECT CONCAT((SELECT COUNT(*) FROM users WHERE id = 9002), (SELECT COUNT(*) FROM gate_loose), (SELECT status FROM classes WHERE id = 9001))", R.db)
    ok('"finished":false' in r.stdout and count() == "11deleted", "\"Delete for good\" on the older release: the class is closed, nothing is half deleted, and it does not say that all is gone", (r.stdout, r.stderr[-600:], count()))
    r = shell(R, "/usr/bin/php ~/snowday-app/bin/nightly.php", cron=True, step="4 the night after"); ok(r.returncode == 0 and sql("SELECT (SELECT COUNT(*) FROM users WHERE id = 9002) + (SELECT COUNT(*) FROM gate_loose) + (SELECT COUNT(*) FROM classes WHERE id = 9001)", R.db) == "0", "the night job of the newer release deletes all of it, also from the table that the older one does not know", r.all)

REAL = "v2027.01.1"
try:
    # the owner's PC: the project with one commit, and his private file for the privacy pages
    os.makedirs(repo)
    for f in subprocess.run(["git", "-C", ROOT, "ls-files", "-co", "--exclude-standard", "-z"], capture_output=True, check=True).stdout.decode().split("\0"):
        if f and not f.startswith(("RnD/", "shots/", "docs/history/")) and os.path.isfile(f"{ROOT}/{f}"):
            os.makedirs(os.path.dirname(f"{repo}/{f}"), exist_ok=True); shutil.copy2(f"{ROOT}/{f}", f"{repo}/{f}")
    git = lambda *a: subprocess.run(["git", "-C", repo, "-c", "user.name=Test", "-c", "user.email=test@example.test", *a], check=True, capture_output=True, text=True)
    git("init", "-q"); git("add", "-A", "-f"); git("commit", "-qm", "one")
    os.makedirs(f"{top}/pc/snowday-private"); test_release.write(f"{top}/pc/snowday-private/legal-values.json", test_release.owner_values(repo))
    os.makedirs(home)
    guide = open(f"{ROOT}/docs/RELEASE.md", encoding="utf-8").read()
    P, R = Site("practice"), Site("real")

    follow(P, guide)
    print("- the wrong address, and a database taken by the wrong site", flush=True)
    os.makedirs(R.web); note = f"{home}/snowday-practice.conf"; keep = open(note).read()
    left = lambda: sorted(f for f in os.listdir(home) if f.endswith(".conf")) + [os.path.exists(f"{R.app}/snowday-private")]
    r = shell(P, "sh switch.sh setup game.example", step="4 wrong address"); ok(r.returncode != 0 and "Nothing has changed" in r.all and "set up at practice.example already" in r.all and left() == ["snowday-practice.conf", False] and open(note).read() == keep, "setup with another address, when the site has one: refused, and nothing is left behind", (r.all, left()))
    os.rename(note, note + ".away"); r = shell(P, "sh switch.sh setup game.example", step="4 wrong address"); ok(r.returncode == 0 and "https://game.example" in r.all, "the very first setup cannot know better, but it names the address", r.all)
    # B3: somebody typed the real site's commands while only the practice site was there
    r = shell(P, "php ~/snowday-app/bin/backup.php", step="the other site's name")
    ok(r.returncode != 0 and not os.path.exists(f"{home}/snowday-private"), "the real site's commands do nothing while it is not there", r.all)
    os.makedirs(f"{home}/snowday-private"); open(f"{home}/snowday-private/backup.key", "w").write("stray\n")
    # the page is followed; its "live" must shout, name the next step, and be mended by it
    SAYS_LIVE = SAYS.pop(("13", "live"))
    _ok = ok
    def ok(good, what, got=""):
        if what == "step 13: sh switch.sh live":
            _ok(not good and "exit 3" in got and "IS LIVE, BUT THE NIGHT JOBS ARE NOT READY" in got and "backup.key" in got and "mv " in got, "step 13 with a stray ~/snowday-private: loud, and it names the next step", got)
            fix = re.search(r"^  (mv .*)$", got, re.M)[1]
            r1 = shell(R, fix, step="what it says"); r2 = shell(R, "sh switch.sh live", step="1.13 again")
            return _ok(r1.returncode == r2.returncode == 0 and "snowday-private -> " in r2.all, "        what it says, then live again: the links are made", r1.all + r2.all)
        return _ok(good, what, got)
    follow(R, guide)
    ok = _ok; SAYS[("13", "live")] = SAYS_LIVE
    keys = [open(f"{s.app}/snowday-private/backup.key").read() for s in (P, R)]
    ok(keys[0] != keys[1] and "stray" not in "".join(keys), "each site has its own backup key")

    print("- one site never touches the other", flush=True)
    counts = lambda: [sql("SELECT GROUP_CONCAT(k, v ORDER BY k) FROM app_kv WHERE k NOT LIKE 'cron.%' AND k NOT LIKE 'nightly.%'; SELECT COUNT(*) FROM users;", s.db) for s in (P, R)]
    was, own = counts(), open(f"{R.app}/snowday-private/config.php").read()
    R.config("dbname=setup_real", "dbname=setup_practice"); R.config("'setup_real'", "'setup_practice'", 0)
    theirs = re.search(r"'password' => .(\w+)", open(f"{P.app}/snowday-private/config.php").read())[1]
    with open(f"{R.app}/snowday-private/config.php") as fh: mixed = re.sub(r"(password' => ')\w+", rf"\g<1>{theirs}", fh.read())
    with open(f"{R.app}/snowday-private/config.php", "w") as fh: fh.write(mixed)
    for line in ("sh switch.sh check", "sh switch.sh migrate", f"php ~/domains/game.example/snowday-run.php {REAL} migrate", f"php ~/domains/game.example/snowday-run.php {REAL} class_kinds", f"php ~/domains/game.example/snowday-run.php {REAL} guards",
                 "php ~/snowday-app/bin/nightly.php", "php ~/snowday-app/bin/backup.php", "php ~/snowday-app/bin/load_skills.php", "php ~/snowday-app/bin/flags.php accounts_mode off", "bash ~/snowday-app/bin/restore.sh"):
        if line == "sh switch.sh check":
            rows = lambda: sql("SELECT COUNT(*) FROM rate_limits; SELECT COUNT(*) FROM client_errors;", P.db); had = rows()
            time.sleep(3)       # PHP may keep the old config for two seconds
            ok([ask(R, p)[0] for p in ("/api/v1/health", "/api/v1/bootstrap", "/api/v1/me")] == [503] * 3 and ask(R, "/api/v1/health")[1]["error"]["code"] == "wrong_site" and rows() == had, "the website itself refuses the practice database, and writes nothing", ask(R, "/api/v1/health"))
        r = shell(R, line, step="wrong database"); ok(r.returncode != 0 and "belongs to practice.example" in r.all, f"the real config with the practice database: {line.split('/')[-1]} refuses", r.all)
    with open(f"{R.app}/snowday-private/config.php", "w") as fh: fh.write(own)
    shutil.copytree(f"{R.app}/snowday-app-{REAL}", f"{P.app}/snowday-app-{REAL}")
    for job in ("migrate", "class_kinds", "nightly", "backup", "flags"):
        r = shell(P, f"php ~/domains/practice.example/snowday-run.php {REAL} {job}", step="wrong folder"); ok(r.returncode != 0 and "PRACTICE site" in r.all, f"the real release in the practice site's folder: {job} refuses", r.all)
    r = shell(P, f"bash ~/domains/practice.example/snowday-app-{REAL}/bin/restore.sh", step="wrong folder"); ok(r.returncode != 0 and "PRACTICE site" in r.all, "        and restore.sh", r.all)
    point = f"{P.web}/.htaccess"; text = open(point).read()
    with open(point, "w") as fh: fh.write(text.replace(f"releases/{P.name}/$1", f"releases/{REAL}/$1"))
    r = shell(P, f"bash ~/domains/practice.example/snowday-app-{REAL}/bin/link_live.sh", step="wrong folder"); ok(r.returncode != 0 and "NO LINK WAS MADE" in r.all, "        and link_live.sh", r.all)
    ok(ask(P, "/api/v1/health")[0] in (404, 503), "        and its web server part does not answer either")
    with open(point, "w") as fh: fh.write(text)
    shutil.rmtree(f"{P.app}/snowday-app-{REAL}")
    time.sleep(3)
    ok(counts() == was, "nothing in either database was changed by all that", (was, counts()))
    r = shell(P, f"env -i PATH=/usr/bin:/bin /bin/sh {home}/snowday-uploads/{P.name}/switch.sh status", step="without SSH"); ok(r.returncode == 0 or "setup" in r.all, "switch.sh runs from the panel's cron form, without HOME", r.all)

    print("- part 3: the next version, and part 4", flush=True)
    def version(tag, change):
        change(); git("add", "-A", "-f"); git("commit", "-qm", tag); git("tag", tag)
        r = shell(R, "python3 tools/release/release.py", True, "3 build"); assert r.returncode == 0, r.all
        shutil.copytree(f"{repo}/dist/release/{tag}", f"{home}/snowday-uploads/{tag}")
    def migration(name, text): return lambda: open(f"{repo}/server/migrations/{name}", "w").write(text)
    def described(table, how):          # as a builder must, or the gate is red
        p = f"{repo}/server/bin/data/map.php"; text = open(p).read()
        with open(p, "w") as fh: fh.write(text.replace("    // ---- classes and settings\n", f"    '{table}' => {how},\n    // ---- classes and settings\n", 1))
    part3 = blocks(guide[guide.index("## 3. "):guide.index("## 4. ")], "host")[0][1]
    version("v2027.01.2", lambda: (migration("0901_good.sql", "CREATE TABLE gate_loose (id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, user_id INT UNSIGNED NOT NULL, note VARCHAR(20) NOT NULL) ENGINE=InnoDB;\nCREATE TABLE gate_extra (user_id INT UNSIGNED NOT NULL PRIMARY KEY, note VARCHAR(20) NOT NULL, CONSTRAINT gate_extra_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE) ENGINE=InnoDB;\n")(), described("gate_extra", "$mine()"), described("gate_loose", "['goes' => 'swept'] + $mine()")))
    R.name = "v2027.01.2"
    r = shell(R, "sh switch.sh install && sh switch.sh live", step="3 migrate forgotten"); ok(r.returncode != 0 and "the database is not ready" in r.all and "sh switch.sh migrate" in r.all, "live refuses while a change of the database waits", r.all)
    files = lambda: len(os.listdir(f"{R.app}/snowday-private/backups")); had = files()
    for line in part3:
        r = shell(R, line, step="3"); ok(r.returncode == 0, f"part 3: {line}", r.all)
        if "migrate" in line: ok("A backup first" in r.all and files() == had + 1, "        with a backup before it", r.all)
    ok(ask(R, "/release.json")[1]["release"] == "v2027.01.2" and os.path.realpath(f"{home}/snowday-app").endswith("v2027.01.2"), "the new version is live, for the night jobs too")
    sql("INSERT INTO gate_loose (user_id, note) VALUES (999999, 'of nobody')", R.db)
    r = shell(R, "sh switch.sh back", step="4 back"); ok("left behind in gate_loose: 1, deleted now" in r.all and sql("SELECT COUNT(*) FROM gate_loose", R.db) == "0" and sql("SELECT COUNT(*) FROM app_kv WHERE k = 'sweep.due'", R.db) == "0", "back looks at once for rows of nobody", r.all); ok(r.returncode == 0 and f"Leaving v2027.01.2, going back to {REAL}" in r.all and ask(R, "/release.json")[1]["release"] == REAL and os.path.realpath(f"{home}/snowday-app").endswith("v2027.01.2") and "only this release knows all of it" in r.all, "back: the site is the old one, the night jobs stay with the release that knows the database", r.all)
    sql("INSERT INTO users (public_id, auth_type, role, role_source, display_name, created_at) VALUES ('gatekid00001', 'roster', 'student', 'roster', 'Acorn A.', UTC_TIMESTAMP()); INSERT INTO gate_extra SELECT id, 'about Acorn' FROM users WHERE public_id = 'gatekid00001'; INSERT INTO gate_loose (user_id, note) SELECT id, 'about Acorn' FROM users WHERE public_id = 'gatekid00001';", R.db)
    r = shell(R, "php ~/snowday-app/bin/delete_student.php gatekid00001 --yes", step="4 delete after back"); ok(r.returncode == 0 and "nothing is left" in r.all and sql("SELECT (SELECT COUNT(*) FROM gate_extra) + (SELECT COUNT(*) FROM gate_loose)", R.db) == "0", "a child can be deleted while the older release is live, also from both new tables", r.all)
    on_the_web(R)
    r = shell(R, "php ~/snowday-app/bin/backup.php", step="4 backup after back"); ok(r.returncode == 0 and "written: " in r.all, "a backup is made", r.all)
    newest = re.search(r"written: (\S+)", r.all)[1]
    r = shell(R, f"bash ~/snowday-app/bin/restore.sh {newest} setup_real --yes", step="4 restore after back", stdin="game.example\n"); ok(r.returncode == 0 and "RESTORED" in r.all, "and put back", r.all)
    r = shell(R, "php ~/snowday-app/bin/nightly.php --accept-clock-jump && php ~/snowday-app/bin/flags.php maintenance off", step="4 restore after back"); ok(r.returncode == 0 and ask(R, "/api/v1/health")[0] == 200, "and the site is open again", r.all)
    r = shell(R, "sh switch.sh tidy", step="4 tidy after back"); ok(r.returncode == 0 and "would go" not in r.all, "tidy keeps the newer release, whose night jobs are needed", r.all)
    r = shell(R, f"bash ~/domains/game.example/snowday-app-{REAL}/bin/restore.sh {newest} setup_real --yes", step="4 the older script", stdin="game.example\n"); ok(r.returncode != 0 and "made by a newer version" in r.all and "Nothing was changed" in r.all and ask(R, "/api/v1/health")[0] == 200, "the older release's own restore.sh refuses before it touches anything", r.all)
    r = shell(R, "php ~/snowday-app/bin/nightly.php", step="4 nightly after back"); ok(r.returncode == 0, "and the nightly run goes on", r.all)
    r = shell(R, "sh switch.sh back", step="4 back again"); ok(r.returncode != 0 and ask(R, "/release.json")[1]["release"] == REAL, "back again does not return to the version that was left", r.all)

    print("- part 4: a database step that fails half way", flush=True)
    version("v2027.01.3", migration("0902_bad.sql", "CREATE TABLE gate_half (id INT NOT NULL PRIMARY KEY) ENGINE=InnoDB;\nALTER TABLE no_such_table ADD x INT;\n"))
    R.name = "v2027.01.3"; shell(R, "sh switch.sh install", step="4 install")
    r = shell(R, "sh switch.sh migrate", step="4 migrate fails"); ok(r.returncode != 0 and "THE DATABASE STEP FAILED" in r.all and "The database step failed" in r.all, "it says to stop, and where to read on", r.all)
    way = re.search(r"^  (bash \S+/restore\.sh .*--yes)$", r.all, re.M)[1]
    r = shell(R, "php ~/snowday-app/bin/backup.php", step="4 the night after", cron=True); ok(r.returncode != 0 and "failed half way" in r.all, "no night backup is made of a half-changed database, and it says why", r.all)
    for verb in ("live", "migrate"):
        r = shell(R, f"sh switch.sh {verb}", step="4 after the failure"); ok(r.returncode != 0 and "Next: sh switch.sh migrate" not in r.all and way in r.all and ask(R, "/release.json")[1]["release"] == REAL and ask(R, "/api/v1/bootstrap")[0] == 200 and ask(R, "/api/v1/health")[0] == 503 and ask(R, "/api/v1/health")[1]["jobs"]["backup"] == "stopped", f"{verb} refuses and prints the way back again; the site runs on, and health says that no backup is made", r.all)
    r = shell(R, way, step="4 way back", stdin="setup_real\n"); ok(r.returncode != 0 and "Nothing was changed" in r.all, "the name of the database is not enough: it wants the address", r.all)
    r = shell(R, way, step="4 way back", stdin="game.example\n"); ok(r.returncode == 0 and "RESTORED" in r.all and "made on game.example, the REAL site" in r.all, "the printed line, as it stands: the backup from just before comes back", r.all)
    for line in re.findall(r"^  (php \S+ .*?)(?:\s{2,}\(|$)", r.stdout, re.M):
        q = shell(R, line, step="4 after restore"); ok(q.returncode == 0, "        " + line.split("/bin/")[-1], q.all)
    ok("gate_half" not in sql("SHOW TABLES", R.db) and ask(R, "/api/v1/health")[0] == 200 and ask(R, "/api/v1/bootstrap")[1].get("accounts_mode") == "optional", "the half is gone and the site is open", ask(R, "/api/v1/health"))

    print("- backups stay at home (server/RUNBOOK.md)", flush=True)
    r = shell(R, "bash ~/snowday-app/bin/restore.sh", step="runbook"); newest = next(l.strip() for l in r.stdout.splitlines() if l.startswith("  /"))
    for how in ("", " --it-is-ours", " --site-moved-from=game.example"):
        r = shell(P, f"BACKUP_KEY=~/snowday-private/backup.key bash ~/practice-app/bin/restore.sh {newest} setup_practice --yes{how}", step="runbook", stdin="practice.example\n"); ok(r.returncode != 0 and "a backup of the REAL site. It goes back into the real site only" in r.all and ask(P, "/api/v1/health")[0] == 200, f"a backup of the real site never goes into the practice site{how}", r.all)
    r = shell(P, "bash ~/snowday-app/bin/restore.sh ~/practice-private", step="the other way round"); theirs = next(l.strip() for l in r.stdout.splitlines() if l.startswith("  /")); ok("This is not the folder of game.example" in r.all and "To put one back" not in r.all, "the list of another folder offers no command", r.all)
    r = shell(R, f"BACKUP_KEY=~/practice-private/backup.key bash ~/snowday-app/bin/restore.sh {theirs} setup_real --yes", step="the other way round", stdin="game.example\n"); ok(r.returncode != 0 and "made on practice.example, the PRACTICE site" in r.all and "Nothing was changed" in r.all, "nor a practice backup into the real site, whatever is typed", r.all)
    r = shell(R, f"bash ~/snowday-app/bin/restore.sh {newest} setup_real --yes", step="runbook", stdin="https://Game.Example/\n"); ok(r.returncode == 0 and "RESTORED" in r.all, "the real site's own backup comes back into it; the address may be typed as the browser shows it", r.all)
    r = shell(R, "php ~/snowday-app/bin/nightly.php --accept-clock-jump && php ~/snowday-app/bin/flags.php maintenance off", step="runbook"); ok(r.returncode == 0 and ask(R, "/api/v1/health")[0] == 200, "and the site is open", r.all)
    R.config("https://game.example", "https://new.example"); r = shell(R, f"php ~/domains/game.example/snowday-run.php {REAL} migrate", step="4 address"); s = shell(R, f"php ~/domains/game.example/snowday-run.php {REAL} migrate --site-moved-from=game.example", step="4 address")
    ok(r.returncode != 0 and s.returncode == 0 and "belongs to new.example now" in s.all, "a new address: refused until the owner says so", r.all + s.all)
finally:
    for s in ("P", "R"):
        if s in globals() and globals()[s].page: globals()[s].page.stop()
print(f"\n{bad} FAILED" if bad else "\nall good")
sys.exit(1 if bad else 0)
