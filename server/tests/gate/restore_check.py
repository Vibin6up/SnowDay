#!/usr/bin/env python3
"""Does a backup really come back? Dump the fake school, restore it into a second database, compare every table.

  SNOWDAY_DEV_NAME=<name> python3 server/tests/gate/restore_check.py      needs "dev.py up" and "seed" for <name>

Starts a second local copy called <name>b for the time of the test, so it is not part of tests/run.php. Compares, table by
table: the definition, the number of rows and the database's own checksum of all rows; and the three guard triggers. Then the
same with an encrypted file; and it checks that a broken file, a wrong key and a full database are refused.
"""
import hashlib, os, re, shutil, subprocess, sys, tempfile

SERVER = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ONE = os.environ.get("SNOWDAY_DEV_NAME") or sys.exit("SNOWDAY_DEV_NAME=<name> is needed")
TWO = ONE + "b"
HOME = os.path.expanduser("~/.local/share/snowday-dev")
bad = 0

def ok(good, what, got=""):
    global bad
    bad += not good
    print(("ok    " if good else "FAIL  ") + what + ("" if good else f"   {str(got)[-600:]}"), flush=True)

def dev(name, *args, text=None):
    r = subprocess.run([sys.executable, f"{SERVER}/dev.py", *args], env=dict(os.environ, SNOWDAY_DEV_NAME=name), input=text, capture_output=True, text=True, errors="backslashreplace")
    if r.returncode: raise RuntimeError(f"dev.py {args} for {name}: {r.stdout[-500:]}{r.stderr[-500:]}")
    return r.stdout

def sh(name, script, *args, **env):
    return subprocess.run(["bash", f"{SERVER}/bin/{script}", *args], env=dict(os.environ, SNOWDAY_CONFIG=f"{HOME}/{name}/config.php", **env), capture_output=True, text=True)

def picture(name):
    """table => (definition, rows, checksum), and the triggers"""
    tables = dev(name, "sql", "-N", "-B", text="SHOW TABLES").split()
    out = {}
    sums = dict(l.split("\t") for l in dev(name, "sql", "-N", "-B", text="CHECKSUM TABLE " + ",".join(f"`{t}`" for t in tables) + " EXTENDED").splitlines())
    rows = dict(l.split("\t") for l in dev(name, "sql", "-N", "-B", text=" UNION ALL ".join(f"SELECT '{t}', COUNT(*) FROM `{t}`" for t in tables)).splitlines())
    for t in tables:
        made = dev(name, "sql", "-N", "-B", text=f"SHOW CREATE TABLE `{t}`")
        # All rows as text as well: the database's own checksum of a table with a made-up column (GENERATED) also depends on
        # how a row was put in, so for those two tables only the text counts.
        text = dev(name, "sql", "-N", "-B", text=f"SELECT * FROM `{t}`")
        text = hashlib.sha256("\n".join(sorted(text.split("\n"))).encode()).hexdigest()
        out[t] = (re.sub(r" AUTO_INCREMENT=\d+", "", made), int(rows[t]), text, "" if "GENERATED ALWAYS" in made else sums[f"snowday_local.{t}"])
    out["(triggers)"] = dev(name, "sql", "-N", "-B", text="SELECT trigger_name, action_statement FROM information_schema.triggers WHERE trigger_schema = DATABASE() ORDER BY 1")
    return out

def main():
    folder = tempfile.mkdtemp(prefix="snowday-restore-")
    key = f"{HOME}/{ONE}/backup.key"
    if os.path.exists(key): sys.exit(f"{key} exists; this test makes and removes its own")
    dev(TWO, "up")
    try:
        r = sh(ONE, "backup.sh", folder)
        ok(r.returncode == 0, "backup.sh writes a file", r.stderr)
        plain = [f for f in os.listdir(folder)]
        ok(len(plain) == 1 and plain[0].endswith(".sql.gz"), "one file, not encrypted without a key", plain)
        plain = os.path.join(folder, plain[0])
        ok(os.stat(plain).st_mode & 0o777 == 0o600 and os.stat(folder).st_mode & 0o777 == 0o700, "only this account can read it")
        dump = subprocess.run(["gzip", "-dc", plain], capture_output=True).stdout
        ok(b"DEFINER=" not in dump and dump.count(b"TRIGGER ") >= 3, "the guards are in it, without the name of their maker")

        r = sh(TWO, "restore.sh", plain, "snowday_local", "--yes")
        ok(r.returncode == 1 and "not empty" in r.stderr, "a database with tables in it is refused", r.stdout + r.stderr)
        r = sh(TWO, "restore.sh", plain, "snowday_local", "--replace")
        ok(r.returncode == 0 and "Nothing was done" in r.stdout, "without --yes nothing happens", r.stdout + r.stderr)
        before = picture(TWO)
        broken = os.path.join(folder, "broken.sql.gz")
        with open(broken, "wb") as fh: fh.write(open(plain, "rb").read()[:20000])
        r = sh(TWO, "restore.sh", broken, "snowday_local", "--yes", "--replace")
        ok(r.returncode == 1 and picture(TWO) == before, "a broken file is refused and changes nothing", r.stdout + r.stderr)

        def compare(what):
            a, b = picture(ONE), picture(TWO)
            # backup.sh notes that it ran after the dump was made, so that one row is newer in the first database
            for p in (a, b): p.pop("app_kv")
            wrong = [t for t in sorted(set(a) | set(b)) if a.get(t) != b.get(t)]
            ok(not wrong, f"{what}: {len(a) - 1} tables, {sum(v[1] for k, v in a.items() if k != '(triggers)')} rows: definitions, counts, checksums and triggers are equal", wrong)
        r = sh(TWO, "restore.sh", plain, "snowday_local", "--yes", "--replace")
        ok(r.returncode == 0, "restore.sh into the second database", r.stderr)
        compare("restored")
        kv = lambda name: dev(name, "sql", "-N", "-B", text="SELECT k, v FROM app_kv WHERE k NOT LIKE 'cron.%' ORDER BY k")
        ok(kv(ONE) == kv(TWO) != "", "and the small state (app_kv)")
        r = subprocess.run([sys.executable, f"{SERVER}/dev.py", "check"], env=dict(os.environ, SNOWDAY_DEV_NAME=TWO), capture_output=True, text=True)
        ok(r.returncode == 0, "the site works on the restored database (dev.py check)", r.stdout)

        with open(os.open(key, os.O_WRONLY | os.O_CREAT, 0o600), "w") as fh: fh.write(os.urandom(32).hex())
        r = sh(ONE, "backup.sh", folder)
        locked = [os.path.join(folder, f) for f in os.listdir(folder) if f.endswith(".enc")]
        ok(r.returncode == 0 and len(locked) == 1 and open(locked[0], "rb").read(8) == b"Salted__", "with backup.key the file is encrypted", r.stderr)
        other = os.path.join(folder, "other.key")
        with open(other, "w") as fh: fh.write("wrong")
        r = sh(TWO, "restore.sh", locked[0], "snowday_local", "--yes", "--replace", BACKUP_KEY=other)
        ok(r.returncode == 1, "the wrong key is refused", r.stdout)
        dev(TWO, "sql", text="DELETE FROM answer_events LIMIT 100")
        r = sh(TWO, "restore.sh", locked[0], "snowday_local", "--yes", "--replace", BACKUP_KEY=key)
        ok(r.returncode == 0, "the right key opens it", r.stderr)
        compare("restored from the encrypted file")

        for i in range(20): open(os.path.join(folder, f"snowday-daily-202001{i + 1:02d}-030000.sql.gz"), "w").close()
        for i in range(12): open(os.path.join(folder, f"snowday-weekly-202001{i + 1:02d}-030000.sql.gz"), "w").close()
        sh(ONE, "backup.sh", folder)
        n = lambda kind: len([f for f in os.listdir(folder) if f.startswith(f"snowday-{kind}-")])
        ok(n("daily") == 14 and n("weekly") == 8, "14 daily and 8 weekly files are kept", (n("daily"), n("weekly")))
        r = sh(ONE, "backup.sh", os.path.join(SERVER, "backups"))
        shutil.rmtree(os.path.join(SERVER, "backups"), ignore_errors=True)
        ok(r.returncode == 1, "a folder inside the repository is refused", r.stdout)
    finally:
        if os.path.exists(key): os.remove(key)
        dev(ONE, "sql", text="DELETE FROM app_kv WHERE k = 'cron.backup'")
        shutil.rmtree(folder, ignore_errors=True)
        dev(TWO, "down")
    print(f"\n{bad} FAILED" if bad else "\nall good")
    sys.exit(1 if bad else 0)

main()
