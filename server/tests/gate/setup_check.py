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

def shell(site, line, pc=False, step="", stdin=""):
    """As typed, with the blanks filled in. The host has no more in its environment than cron gives, plus HOME as an SSH window has it."""
    for blank, value in (("PRACTICE-ADDRESS", "practice.example"), ("GAME-ADDRESS", "game.example"), ("OLD-ADDRESS", "old.example"), ("ADDRESS", site.address), ("NAME", site.name)):
        line = re.sub(rf"(?<![A-Z-]){blank}(?![A-Z-])", value, line)
    if pc:
        line = re.sub(r"https://(practice|game)\.example", site.page.url if site.page else "", line).replace(" --login YOUR-PRACTICE-LOGIN", "")
        env, cwd = {**os.environ, "HOME": f"{top}/pc"}, repo
    else: env, cwd = {"PATH": "/usr/local/bin:/usr/bin:/bin", "HOME": home}, f"{home}/snowday-uploads/{site.name}" if site.name else home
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
    ("12", "migrate"): ["The database is ready for ", "This database belongs to "], ("13", "live"): [" is live", "-app -> ", "-private -> "],
    ("14", "backup.php"): ["written: "], ("16", "check_site"): ["ALL GOOD"], ("17", "accounts_mode"): ["student_signup", "pilot", "accounts_mode"], ("7", "release.py"): [" is ready in dist/release/"]}

def follow(site, guide):
    """Part 1, from step 5 to step 17."""
    print(f"- part 1 of docs/RELEASE.md for the {site.kind} site", flush=True)
    os.makedirs(site.web)                                                                        # step 1: the panel
    password = os.urandom(12).hex()                                                              # step 4: the panel. One user, as on a shared host
    sql(f"CREATE DATABASE {site.db} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; CREATE USER {site.db}@'127.0.0.1' IDENTIFIED BY '{password}'; GRANT ALL PRIVILEGES ON {site.db}.* TO {site.db}@'127.0.0.1';")
    steps = re.split(r"^\*\*Step (\d+)\.", guide[guide.index("## 1. "):guide.index("### Without SSH")], flags=re.M)
    for number, text in zip(steps[1::2], steps[2::2]):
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
                if number == "12": ok(f"This database belongs to {site.address}" in r.all, "        with the right address", r.all)
                if number == "14": ok("FAIL" not in r.all, "        and nothing failed", r.all)
        if number == "7":
            site.name = re.search(r"release (\S+) is ready", r.all)[1]
        if number == "9":
            r = shell(site, "cd ~/snowday-uploads/NAME && sh switch.sh install && sh switch.sh check", step="1.11 too early")
            ok(r.returncode == 1 and "TO DO" in r.all and "Traceback" not in r.all and "SQLSTATE" not in r.all, "        check, too early: it says what to do, in words", r.all)
        if number == "10":                                                                       # the File Manager's editor, by the table of the page
            for row in ("`dsn`", "`user` and `password`", "`migrate_user` and `migrate_password`", "`owner_email`", "`google_client_id`"): ok(f"| {row} |" in text, f"step 10 explains {row}")
            site.config("host=localhost;dbname=CHANGE_ME", f"host=127.0.0.1;port={STATE['db_port']};dbname={site.db}")
            site.config("CHANGE_ME_app", site.db); site.config("CHANGE_ME_migrate", site.db)
            site.config("'CHANGE_ME'", "'not-it'", 0)
            r = shell(site, "sh switch.sh check", step="1.11 wrong password")
            ok(r.returncode == 1 and "the name or the password is not right" in r.all and "not-it" not in r.all, "        a wrong password: said in words, and not shown", r.all)
            site.config("'not-it'", f"'{password}'", 0)
            site.config("owner@example.test", "owner@owner.example"); site.config("CHANGE_ME.apps", "1234-abc.apps")
            ok("CHANGE_ME" not in "\n".join(l.split("//")[0] for l in open(f"{site.app}/snowday-private/config.php")), "        after that no blank is left")
        if number == "13":
            site.page = apache_sim.Site(site.web, home, env={"SNOWDAY_CONFIG": ""}).start(); atexit.register(site.page.stop)
            ok(ask(site, "/api/v1/health") [0] == 200 and ask(site, "/api/v1/health")[1]["jobs"] == {"nightly": "new", "backup": "new"}, "        health is well at once, and says that the jobs are new", ask(site, "/api/v1/health"))
            r = shell(site, f"python3 tools/release/check_site.py https://{site.address} --release dist/release/NAME", True, "1.16 before 1.14")
            ok(r.returncode == 0 and "FIRST RELEASE" in r.all and f"php ~/{site.link}-app/bin/nightly.php" in r.all and "ALL GOOD" in r.all, "        check_site before the first jobs: ALL GOOD, and it says to run them", r.all)
    ok(ask(site, "/api/v1/bootstrap")[1].get("accounts_mode") == "optional" and ask(site, "/api/v1/health")[1]["jobs"] == {"nightly": "ok", "backup": "ok"}, "the site is open, and both jobs are ok", ask(site, "/api/v1/health"))
    ok([os.path.realpath(f"{home}/{site.link}-{x}") for x in ("app", "private")] == [f"{site.app}/snowday-app-{site.name}", f"{site.app}/snowday-private"], "both links lead to this site's own folders")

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
    theirs = re.search(r"'password' => '(\w+)'", open(f"{P.app}/snowday-private/config.php").read())[1]
    with open(f"{R.app}/snowday-private/config.php") as fh: mixed = re.sub(r"(password' => ')\w+", rf"\g<1>{theirs}", fh.read())
    with open(f"{R.app}/snowday-private/config.php", "w") as fh: fh.write(mixed)
    for line in ("sh switch.sh check", "sh switch.sh migrate", f"php ~/domains/game.example/snowday-run.php {REAL} migrate", f"php ~/domains/game.example/snowday-run.php {REAL} class_kinds", f"php ~/domains/game.example/snowday-run.php {REAL} guards",
                 "php ~/snowday-app/bin/nightly.php", "php ~/snowday-app/bin/backup.php", "php ~/snowday-app/bin/load_skills.php", "php ~/snowday-app/bin/flags.php accounts_mode off", "bash ~/snowday-app/bin/restore.sh"):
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
    ok(counts() == was, "nothing in either database was changed by all that", (was, counts()))
    r = shell(P, f"env -i PATH=/usr/bin:/bin /bin/sh {home}/snowday-uploads/{P.name}/switch.sh status", step="without SSH"); ok(r.returncode == 0 or "setup" in r.all, "switch.sh runs from the panel's cron form, without HOME", r.all)

    print("- part 3: the next version, and part 4", flush=True)
    def version(tag, change):
        change(); git("add", "-A", "-f"); git("commit", "-qm", tag); git("tag", tag)
        r = shell(R, "python3 tools/release/release.py", True, "3 build"); assert r.returncode == 0, r.all
        shutil.copytree(f"{repo}/dist/release/{tag}", f"{home}/snowday-uploads/{tag}")
    def migration(name, text): return lambda: open(f"{repo}/server/migrations/{name}", "w").write(text)
    part3 = blocks(guide[guide.index("## 3. "):guide.index("## 4. ")], "host")[0][1]
    version("v2027.01.2", migration("0901_good.sql", "ALTER TABLE app_kv ADD KEY gate_extra (updated_at);\n"))
    R.name = "v2027.01.2"
    r = shell(R, "sh switch.sh install && sh switch.sh live", step="3 migrate forgotten"); ok(r.returncode != 0 and "the database is not ready" in r.all and "sh switch.sh migrate" in r.all, "live refuses while a change of the database waits", r.all)
    files = lambda: len(os.listdir(f"{R.app}/snowday-private/backups")); had = files()
    for line in part3:
        r = shell(R, line, step="3"); ok(r.returncode == 0, f"part 3: {line}", r.all)
        if "migrate" in line: ok("A backup first" in r.all and files() == had + 1, "        with a backup before it", r.all)
    ok(ask(R, "/release.json")[1]["release"] == "v2027.01.2" and os.path.realpath(f"{home}/snowday-app").endswith("v2027.01.2"), "the new version is live, for the night jobs too")
    r = shell(R, "sh switch.sh back", step="4 back"); ok(r.returncode == 0 and f"Leaving v2027.01.2, going back to {REAL}" in r.all and os.path.realpath(f"{home}/snowday-app").endswith(REAL), "back: the site and the night jobs", r.all)
    r = shell(R, "php ~/snowday-app/bin/backup.php", step="4 backup after back"); ok(r.returncode == 0 and "newer release" in r.all and "written: " in r.all, "the older release still makes backups of the newer database", r.all)
    r = shell(R, "php ~/snowday-app/bin/nightly.php", step="4 nightly after back"); ok(r.returncode == 0, "and the nightly run goes on", r.all)
    r = shell(R, "sh switch.sh back", step="4 back again"); ok(r.returncode != 0 and ask(R, "/release.json")[1]["release"] == REAL, "back again does not return to the version that was left", r.all)

    print("- part 4: a database step that fails half way", flush=True)
    version("v2027.01.3", migration("0902_bad.sql", "CREATE TABLE gate_half (id INT NOT NULL PRIMARY KEY) ENGINE=InnoDB;\nALTER TABLE no_such_table ADD x INT;\n"))
    R.name = "v2027.01.3"; shell(R, "sh switch.sh install", step="4 install")
    r = shell(R, "sh switch.sh migrate", step="4 migrate fails"); ok(r.returncode != 0 and "Do NOT type live" in r.all and "The database step failed" in r.all, "it says to stop, and where to read on", r.all)
    r = shell(R, "sh switch.sh live", step="4 live refuses"); ok(r.returncode != 0 and ask(R, "/release.json")[1]["release"] == REAL and ask(R, "/api/v1/health")[0] == 200, "live refuses, and the site runs on", r.all)
    r = shell(R, "bash ~/snowday-app/bin/restore.sh", step="4 restore list"); newest = next(l.strip() for l in r.stdout.splitlines() if l.startswith("  /"))
    r = shell(R, f"bash ~/snowday-app/bin/restore.sh {newest} setup_real --yes", step="4 restore", stdin="setup_real\n"); ok(r.returncode == 0 and "RESTORED" in r.all, "the backup that migrate made comes back", r.all)
    for line in re.findall(r"^  (php \S+ .*?)(?:\s{2,}\(|$)", r.stdout, re.M):
        q = shell(R, line, step="4 after restore"); ok(q.returncode == 0, "        " + line.split("/bin/")[-1], q.all)
    ok("gate_half" not in sql("SHOW TABLES", R.db) and ask(R, "/api/v1/health")[0] == 200 and ask(R, "/api/v1/bootstrap")[1].get("accounts_mode") == "optional", "the half is gone and the site is open", ask(R, "/api/v1/health"))

    print("- a backup of the real site into the practice site (server/RUNBOOK.md)", flush=True)
    book = open(f"{ROOT}/server/RUNBOOK.md", encoding="utf-8").read(); line = re.search(r"^BACKUP_KEY=.*$", book, re.M)[0]
    r = shell(P, line, step="runbook"); newest = next(l.strip() for l in r.stdout.splitlines() if l.startswith("  /"))
    r = shell(P, f"BACKUP_KEY=~/snowday-private/backup.key bash ~/practice-app/bin/restore.sh {newest} setup_practice --yes", step="runbook"); ok(r.returncode == 0 and "RESTORED" in r.all, "it is put in", r.all)
    ok(sql("SELECT v FROM app_kv WHERE k = 'site.name'", P.db) == "practice.example", "and the database is still the practice site's")
    r = shell(P, "php ~/practice-app/bin/nightly.php --accept-clock-jump && php ~/practice-app/bin/flags.php maintenance off", step="runbook"); ok(r.returncode == 0, "the practice site's own commands work on it", r.all)
    R.config("https://game.example", "https://new.example"); r = shell(R, f"php ~/domains/game.example/snowday-run.php {REAL} migrate", step="4 address"); s = shell(R, f"php ~/domains/game.example/snowday-run.php {REAL} migrate --site-moved-from=game.example", step="4 address")
    ok(r.returncode != 0 and s.returncode == 0 and "belongs to new.example now" in s.all, "a new address: refused until the owner says so", r.all + s.all)
finally:
    for s in ("P", "R"):
        if s in globals() and globals()[s].page: globals()[s].page.stop()
print(f"\n{bad} FAILED" if bad else "\nall good")
sys.exit(1 if bad else 0)
