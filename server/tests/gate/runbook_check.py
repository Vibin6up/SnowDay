#!/usr/bin/env python3
"""Does every command of RUNBOOK.md work as it is written? Builds the host's folders in a scratch place (home/kid/snowday-app,
snowday-private, domains/...), with a config that says "production", and runs each line of every ``` block in order, from / and
with nothing in the environment but PATH: no HOME, as in the host's cron.

  SNOWDAY_DEV_NAME=<name> python3 server/tests/gate/runbook_check.py      needs "dev.py up". Fills the database of <name> anew
"""
import os, re, shutil, subprocess, sys, tempfile

SERVER = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
NAME = os.environ.get("SNOWDAY_DEV_NAME") or sys.exit("SNOWDAY_DEV_NAME=<name> is needed")
top = tempfile.mkdtemp(prefix="snowday-host-")
home = f"{top}/home/kid"
bad = 0

def dev(*args): subprocess.run([sys.executable, f"{SERVER}/dev.py", *args], check=True, capture_output=True)

def run(line, carry=""):
    """~ is written out, because without HOME a shell would take the real one of whoever runs this test."""
    shell = (carry + "\n" + line).replace("~/", home + "/")
    assert "~" not in re.sub(r'"[^"]*"', "", shell), shell
    return subprocess.run(["env", "-i", "PATH=/usr/local/bin:/usr/bin:/bin", "bash", "-c", shell], cwd="/", input="snowday_local\n", capture_output=True, text=True)

def ok(good, what, r=None):
    global bad
    bad += not good
    print(("ok    " if good else "FAIL  ") + what + ("" if good or r is None else f"\n      exit {r.returncode}: {(r.stdout + r.stderr)[-500:]}"), flush=True)

try:
    dev("reset")
    shutil.copytree(SERVER, f"{home}/snowday-app", ignore=shutil.ignore_patterns("tests", "__pycache__"))
    os.makedirs(f"{home}/snowday-private", mode=0o700); os.makedirs(f"{home}/domains/game.example.test/public_html/teach")
    subprocess.run(["php", "-r", "$c = ['env' => 'production', 'origins' => ['https://game.example.test'], 'cookie' => ['secure' => true]] + require $argv[1]; file_put_contents($argv[2], '<?php return ' . var_export($c, true) . ';');",
                    "--", os.path.expanduser(f"~/.local/share/snowday-dev/{NAME}/config.php"), f"{home}/snowday-private/config.php"], check=True)
    # Staging: its own two folders beside its own public_html. For this test it shares the one database there is.
    beside = f"{home}/domains/staging.example.test"
    shutil.copytree(f"{home}/snowday-app", f"{beside}/snowday-app"); os.makedirs(f"{beside}/snowday-private", mode=0o700)
    with open(f"{home}/snowday-private/config.php") as fh: text = fh.read().replace("'env' => 'production'", "'env' => 'staging'")
    with open(f"{beside}/snowday-private/config.php", "w") as fh: fh.write(text)
    book = open(f"{SERVER}/RUNBOOK.md", encoding="utf-8").read()
    site, restored = "", False
    for block in re.findall(r"^```\n(.*?)^```", book, re.S | re.M):
        for line in block.splitlines():
            r = run(line, site)
            ok(r.returncode == 0, line, r)
            if line.startswith("STAGING="): site = line; ok(r.stdout.strip() == f"{beside}/snowday-app", "      it finds staging's folder", r)
            if line.startswith("for d in"):
                site = line; ok(r.stdout.strip().endswith("game.example.test/public_html"), "      it finds the site's folder", r)
            if "restore.sh" in line:
                staging = "STAGING" in line
                command = r.stdout.strip().splitlines()[-1].split("bash ", 1)[1]
                newest = next(l.strip() for l in r.stdout.splitlines() if l.startswith("  /"))
                command = ("BACKUP_KEY=~/snowday-private/backup.key " if staging else "") + "bash " + command.replace("<one of these files>", newest)
                for c in (command, command + " --yes"):
                    r = run(c); ok(r.returncode == 0, f"      the line it prints{' with --yes' if c.endswith('--yes') else ''}", r)
                ok("RESTORED" in r.stdout and ("LIVE DATABASE" in r.stdout) != staging, "      RESTORED" + (" into staging, with the live site's key" if staging else ", after asking for the live database's name"), r)
                if staging: run("php ~/snowday-app/bin/flags.php maintenance off")          # one database for both, here
    ok(all(os.listdir(f"{home}/snowday-private/{d}") for d in ("logs", "backups", "before-restore")) and os.path.getsize(f"{home}/domains/game.example.test/public_html/teach/.htaccess") > 500,
       "logs, backups, the safety copy and teach/.htaccess are there")
    print("- as the cron form runs them: /usr/bin/php and a path")
    for script in re.findall(r"^\| `(snowday-app/bin/\w+\.php)` \|", book, re.M):
        r = subprocess.run(["env", "-i", "/usr/bin/php", f"{home}/{script}"], cwd="/", stdin=subprocess.DEVNULL, capture_output=True, text=True)
        ok(r.returncode == 0, f"/usr/bin/php /home/<account>/{script}, with no environment at all", r)
    for script in sorted(set(re.findall(r"`php ~/(snowday-app/bin/\w+\.php)( --[\w-]+)?`", book))):
        r = run(f"php ~/{script[0]}{script[1]}"); ok(r.returncode == 0, f"in the text: php ~/{script[0]}{script[1]}", r)
finally:
    shutil.rmtree(top, ignore_errors=True)
    dev("reset")
print(f"\n{bad} FAILED" if bad else "\nall good")
sys.exit(1 if bad else 0)
