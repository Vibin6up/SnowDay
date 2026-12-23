#!/usr/bin/env python3
"""Does every command of RUNBOOK.md work as it is written? Builds the host's folders in a scratch place (domains/... as
docs/RELEASE.md leaves them, and the links), with a config that says "production", and runs each line of every ``` block in order, from / and
with nothing in the environment but PATH: no HOME, as in the host's cron. (SNOWDAY_HOME tells link_live.sh about the scratch home.)

  SNOWDAY_DEV_NAME=<name> python3 server/tests/gate/runbook_check.py      needs "dev.py up". Fills the database of <name> anew
"""
import os, re, shutil, signal, subprocess, sys, tempfile

SERVER = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
NAME = os.environ.get("SNOWDAY_DEV_NAME") or sys.exit("SNOWDAY_DEV_NAME=<name> is needed")
LINKS = 'for a in ~/domains/*/snowday-app-*; do bash "$a/bin/link_live.sh"; done'      # what "switch.sh live" and "back" do for their site (setup_check.py)
SECOND = "snowday_second"       # the practice site's own database, in the same copy
signal.signal(signal.SIGTERM, lambda *_: sys.exit(143))       # a time limit: clean up all the same
top = tempfile.mkdtemp(prefix="snowday-host-")
home = f"{top}/home/kid"
bad = 0

def dev(*args): subprocess.run([sys.executable, f"{SERVER}/dev.py", *args], check=True, capture_output=True)

def run(line, carry=""):
    """~ is written out, because without HOME a shell would take the real one of whoever runs this test."""
    shell = (carry + "\n" + line).replace("~/", home + "/")
    assert "~" not in re.sub(r'"[^"]*"', "", shell), shell
    return subprocess.run(["env", "-i", "PATH=/usr/local/bin:/usr/bin:/bin", f"SNOWDAY_HOME={home}", "bash", "-c", shell], cwd="/", input=("practice" if "practice-app" in line else "game") + ".example.test\n", capture_output=True, text=True)

def ok(good, what, r=None):
    global bad
    bad += not good
    print(("ok    " if good else "FAIL  ") + what + ("" if good or r is None else f"\n      exit {r.returncode}: {(r.stdout + r.stderr)[-500:]}"), flush=True)

for more in ((), ("--selftest",)):            # what the owner's pages tell him to press or type exists
    r = subprocess.run([sys.executable, f"{SERVER}/tests/gate/words_check.py", *more], capture_output=True, text=True)
    ok(r.returncode == 0, r.stdout.strip().splitlines()[-1][6:] if r.returncode == 0 else "every button and command on the owner's pages exists", r)

try:
    dev("reset")
    # As docs/RELEASE.md leaves it: per site a web folder whose .htaccess names the live release, and beside public_html the config and
    # one server folder for each release, and a database of its own for each site.
    def site(name, env, *releases):
        web, app = f"{home}/domains/{name}/public_html/play", f"{home}/domains/{name}"
        os.makedirs(web); os.makedirs(f"{app}/snowday-private", mode=0o700)
        for r in releases: shutil.copytree(SERVER, f"{app}/snowday-app-{r}", ignore=shutil.ignore_patterns("tests", "__pycache__"))
        with open(f"{SERVER}/../tools/release/pointer.txt", encoding="utf-8") as fh: text = fh.read()
        with open(f"{web}/.htaccess", "w", encoding="utf-8") as fh: fh.write(text.replace("__LIVE__", releases[-1]).replace("__PREVIOUS__", releases[0]))
        subprocess.run(["php", "-r", "$c = ['env' => $argv[3], 'origins' => ['https://' . $argv[4]], 'cookie' => ['secure' => true]] + require $argv[1]; if ($argv[3] === 'staging') { $c['db']['dsn'] = str_replace('snowday_local', $argv[5], $c['db']['dsn']); } file_put_contents($argv[2], '<?php return ' . var_export($c, true) . ';');",
                        "--", os.path.expanduser(f"~/.local/share/snowday-dev/{NAME}/config.php"), f"{app}/snowday-private/config.php", env, name, SECOND], check=True)
        for step in ("migrate", "guards"): subprocess.run(["php", f"{app}/snowday-app-{releases[-1]}/bin/{step}.php"], env={"PATH": os.environ["PATH"]}, check=True, capture_output=True)
    os.makedirs(home)
    subprocess.run([sys.executable, f"{SERVER}/dev.py", "sql"], input=f"DROP DATABASE IF EXISTS {SECOND}; CREATE DATABASE {SECOND} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; GRANT ALL PRIVILEGES ON {SECOND}.* TO 'snowday_migrate'@'127.0.0.1'; GRANT SELECT, INSERT, UPDATE, DELETE ON {SECOND}.* TO 'snowday_app'@'127.0.0.1';", check=True, capture_output=True, text=True)
    site("game.example.test", "production", "v2027.01.1", "v2027.01.2")
    site("practice.example.test", "staging", "p1")

    # The page's own order is for reading; the links come first, as they do in step 3 of the first time.
    link = lambda: subprocess.run(["env", "-i", "PATH=/usr/local/bin:/usr/bin:/bin", f"SNOWDAY_HOME={home}", "bash", "-c", LINKS.replace("~/", home + "/")], cwd="/", capture_output=True, text=True)
    r = link()
    to = lambda n: os.path.realpath(f"{home}/{n}").removeprefix(os.path.realpath(home) + "/domains/")
    ok([to(n) for n in ("snowday-app", "snowday-private", "practice-app", "practice-private")] == ["game.example.test/snowday-app-v2027.01.2", "game.example.test/snowday-private", "practice.example.test/snowday-app-p1", "practice.example.test/snowday-private"],
       "link_live.sh points at the live release of each site", r)
    point = f"{home}/domains/game.example.test/public_html/play/.htaccess"
    text = open(point, encoding="utf-8").read()
    with open(point, "w", encoding="utf-8") as fh: fh.write(text.replace("releases/v2027.01.2/$1", "releases/v2027.01.1/$1"))
    link(); ok(to("snowday-app").endswith("v2027.01.1"), "after going back it points at the release before")
    with open(point, "w", encoding="utf-8") as fh: fh.write(text)
    link(); ok(to("snowday-app").endswith("v2027.01.2"), "and forward again")
    book = open(f"{SERVER}/RUNBOOK.md", encoding="utf-8").read()
    for block in re.findall(r"^```\n(.*?)^```", book, re.S | re.M):
        for line in block.splitlines():
            r = run(line)
            ok(r.returncode == 0, line, r)
            if "restore.sh" in line:
                staging = "practice-app" in line
                command = r.stdout.strip().splitlines()[-1].split("bash ", 1)[1]
                newest = next(l.strip() for l in r.stdout.splitlines() if l.startswith("  /"))
                command = ("BACKUP_KEY=~/snowday-private/backup.key " if staging else "") + "bash " + command.replace("<one of these files>", newest)
                for c in (command, command + " --yes"):
                    r = run(c); ok(r.returncode == 0, f"      the line it prints{' with --yes' if c.endswith('--yes') else ''}", r)
                ok("RESTORED" in r.stdout and ("LIVE DATABASE" in r.stdout) != staging, "      RESTORED" + (" into staging, with the live site's key" if staging else ", after asking for the address of the live site"), r)
    ok(all(os.listdir(f"{home}/snowday-private/{d}") for d in ("logs", "backups", "before-restore")),
       "logs, backups and the safety copy are there")
    print("- as the cron form runs them: /usr/bin/php and a path")
    for script in re.findall(r"^\| `((?:snowday|practice)-app/bin/\w+\.php)` \|", book, re.M):
        r = subprocess.run(["env", "-i", "/usr/bin/php", f"{home}/{script}"], cwd="/", stdin=subprocess.DEVNULL, capture_output=True, text=True)
        ok(r.returncode == 0, f"/usr/bin/php /home/<account>/{script}, with no environment at all", r)
    for script in sorted(set(re.findall(r"`php ~/(snowday-app/bin/\w+\.php)( --[\w-]+)?`", book))):
        r = run(f"php ~/{script[0]}{script[1]}"); ok(r.returncode == 0, f"in the text: php ~/{script[0]}{script[1]}", r)
finally:
    shutil.rmtree(top, ignore_errors=True)
    subprocess.run([sys.executable, f"{SERVER}/dev.py", "sql"], input=f"DROP DATABASE IF EXISTS {SECOND}; REVOKE ALL PRIVILEGES ON {SECOND}.* FROM 'snowday_migrate'@'127.0.0.1'; REVOKE ALL PRIVILEGES ON {SECOND}.* FROM 'snowday_app'@'127.0.0.1';", capture_output=True, text=True)
    dev("reset")
print(f"\n{bad} FAILED" if bad else "\nall good")
sys.exit(1 if bad else 0)
