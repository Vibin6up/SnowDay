#!/usr/bin/env python3
"""Does a backup really come back? Dump the fake school, restore it into a second database, compare every table.

  SNOWDAY_DEV_NAME=<name> python3 server/tests/gate/restore_check.py      needs "dev.py up" and "seed" for <name>
  ... restore_check.py promise                                            only the second part

The second part is the promise to a parent: backup, a teacher deletes a class on the web page, the backup is put back: the class
and its picture child are deleted again, and the site was in maintenance from the first moment to the last.

Starts a second local copy called <name>b for the time of the test, so it is not part of tests/run.php. Compares, table by
table: the definition, the number of rows and the database's own checksum of all rows; and the three guard triggers. Then the
same with an encrypted file; and it checks that a broken file, a wrong key and a full database are refused.
"""
import hashlib, http.client, json, os, re, shutil, subprocess, sys, tempfile, threading, time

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

def sh(name, script, *args, typed="", **env):
    return subprocess.run(["bash", f"{SERVER}/bin/{script}", *args], env={**os.environ, "SNOWDAY_CONFIG": f"{HOME}/{name}/config.php", **env}, input=typed, capture_output=True, text=True)

def sql(name, text): return dev(name, "sql", "-N", "-B", text=text).strip()

class Web:
    """A signed-in person on a copy's web page."""
    def __init__(self, name, who=""):
        self.port, self.cookie, self.csrf = json.load(open(f"{HOME}/{name}/state.json"))["web_port"], "", ""
        if who: self.csrf = self.call("POST", "/auth/test", {"google_id": who})[1]["me"]["csrf"]

    def call(self, method, path, body=None):
        c = http.client.HTTPConnection("127.0.0.1", self.port, timeout=30)
        c.request(method, "/api/v1" + path, None if body is None else json.dumps(body), {"Content-Type": "application/json", "Origin": f"http://127.0.0.1:{self.port}", "Cookie": self.cookie, "X-SD-CSRF": self.csrf})
        r = c.getresponse(); text = r.read()
        for line in r.headers.get_all("Set-Cookie") or []:
            if line.startswith("sd="): self.cookie = line.split(";")[0]
        return r.status, json.loads(text) if text else {}

class Watch(threading.Thread):
    """Asks the site all the time whether accounts are open, from another side, while a restore runs."""
    def __init__(self, name): super().__init__(daemon=True); self.web, self.stop, self.shut, self.open = Web(name), False, 0, []
    def run(self):
        while not self.stop:
            try: status, said = self.web.call("GET", "/bootstrap")
            except (OSError, ValueError, http.client.HTTPException): continue
            # Open until the restore begins (it reads the file and makes a copy first). Once shut, never open again.
            if status != 200 or said.get("accounts_mode") == "off": self.shut += 1
            elif self.shut: self.open.append(said["accounts_mode"])
            time.sleep(0.003)

def promise():
    """backup, a class deleted on the web page, the backup put back: nobody who was deleted is there."""
    print("- a class deleted on the web page stays deleted after a restore", flush=True)
    home = f"{HOME}/{TWO}"
    room, public = sql(TWO, "SELECT id, public_id FROM classes WHERE name = 'Icicle Room'").split("\t")
    kid = "7730001"
    sql(TWO, f"""INSERT INTO users (id, public_id, auth_type, role, role_source, display_name, created_at) VALUES ({kid}, 'pictureskid2', 'roster', 'student', 'roster', 'Pebble Q.', '2026-12-01 08:00:00');
        INSERT INTO enrollments (class_id, user_id, status, joined_at) VALUES ({room}, {kid}, 'active', '2026-12-01 08:00:00');
        DELETE FROM app_kv WHERE k = 'flag.maintenance';
        REPLACE INTO app_kv VALUES ('flag.accounts_mode', 'optional', '2026-12-01 08:00:00');""")
    t = Web(TWO, "seed-teacher-1")
    ok(t.call("PATCH", f"/teacher/classes/{public}/students/pictureskid2/settings", {"set": {"q_grade_math": 1}})[0] == 200, "the teacher set a grade for the picture child")
    r = sh(TWO, "backup.sh")
    file = r.stdout.split("written: ")[1].split(" (")[0]
    ok(r.returncode == 0 and "/backups/" in file, "a backup of that day", r.stderr)
    os.makedirs(f"{home}/exports", exist_ok=True)
    open(f"{home}/exports/student-pictureskid2-1.json", "w").close()
    a = t.call("POST", f"/teacher/classes/{public}/archive", {})[0]
    b = t.call("DELETE", f"/teacher/classes/{public}", {"confirm": "Icicle Room"})
    ok(a == 200 and b == (202, {"deleted": True, "finished": True}), "the teacher archives and deletes the class on the web page", (a, b))
    ok(sql(TWO, f"SELECT GROUP_CONCAT(action) FROM audit_log WHERE target_id = {kid} AND target_type = 'user' OR details LIKE '%{kid}%'") == "student.deleted", "in the record of changes the child's number stands in the one note of the deletion only")
    ok(sql(TWO, f"SELECT COUNT(*) FROM audit_log WHERE class_id = {room} AND details LIKE '%q_grade%'") == "0", "and no grade of a child of that class")
    ok(f'"id":{kid},' in open(f"{home}/deletions.log").read() and f'"kind":"class","id":{room},' in open(f"{home}/deletions.log").read(), "deletions.log has the child and the class")
    ok(not os.path.exists(f"{home}/exports/student-pictureskid2-1.json"), "the child's export went too")

    kept = lambda: len([f for f in os.listdir(f"{home}/before-restore") if f.endswith(".sql.gz")]) if os.path.isdir(f"{home}/before-restore") else 0
    had = kept()
    w = Watch(TWO); w.start()
    r = sh(TWO, "restore.sh", file, "snowday_local", "--yes")
    w.stop = True; w.join()
    ok(r.returncode == 0 and "2 deleted before and back again" in r.stdout, "the backup is put back, and the script itself deletes both again", r.stdout + r.stderr)
    ok(sql(TWO, f"SELECT (SELECT COUNT(*) FROM users WHERE id = {kid}) + (SELECT COUNT(*) FROM classes WHERE id = {room})") == "0", "neither the child nor the class is there")
    ok(w.shut > 20 and not w.open, f"asked {w.shut} times from the first closed moment on: the site never opened again", w.open[:3])
    ok(w.web.call("GET", "/bootstrap")[1].get("error", {}).get("code") == "maintenance" and "flags.php maintenance off" in r.stdout, "it is still in maintenance afterwards, and the last line says how to end that", r.stdout)
    ok(kept() == had + 1, "what was there before the restore is kept beside it")

    print("- when deleting again is not possible, the site stays shut", flush=True)
    sql(TWO, "UPDATE app_kv SET v = 'off' WHERE k = 'flag.maintenance'")
    with open(f"{home}/deletions.log", "a") as fh: fh.write("half a li\n")
    r = sh(TWO, "restore.sh", file, "snowday_local", "--yes")
    ok(r.returncode == 1 and "NOT FINISHED" in r.stderr and w.web.call("GET", "/bootstrap")[0] == 503, "a damaged list: exit 1, NOT FINISHED, maintenance on", r.stdout + r.stderr)
    text = open(f"{home}/deletions.log").read().replace("half a li\n", "")
    with open(f"{home}/deletions.log", "w") as fh: fh.write(text)

    print("- the live database", flush=True)
    live = tempfile.mkdtemp(prefix="snowday-live-")
    try:
        subprocess.run(["php", "-r", "$c = require $argv[1]; $c = ['env' => 'production', 'origins' => ['https://game.example.test'], 'cookie' => ['secure' => true]] + $c; file_put_contents($argv[2], '<?php return ' . var_export($c, true) . ';');",
                        "--", f"{home}/config.php", f"{live}/config.php"], check=True)
        os.makedirs(f"{live}/backups"); shutil.copy(file, f"{live}/backups/"); shutil.copy(f"{home}/deletions.log", live)
        of = f"{live}/backups/{os.path.basename(file)}"
        was = sql(TWO, "SELECT COUNT(*) FROM audit_log")
        for typed in ("", "yes\n", "snowday\n"):
            r = sh(TWO, "restore.sh", of, "snowday_local", "--yes", typed=typed, SNOWDAY_CONFIG=f"{live}/config.php")
            ok(r.returncode == 1 and "THIS IS THE LIVE DATABASE" in r.stdout and "Nothing was changed" in r.stderr and sql(TWO, "SELECT COUNT(*) FROM audit_log") == was, f"typed {typed.strip()!r}: refused", r.stdout + r.stderr)
        r = sh(TWO, "restore.sh", of, "snowday_local", "--yes", typed="snowday_local\n", SNOWDAY_CONFIG=f"{live}/config.php")
        ok(r.returncode == 0 and "2 deleted before" in r.stdout, "the whole name typed: done", r.stdout + r.stderr)
        r = sh(TWO, "restore.sh", of, "snowday_other", "--yes", SNOWDAY_CONFIG=f"{live}/config.php")
        ok(r.returncode == 1 and "is snowday_local, not snowday_other" in r.stderr, "another database's name is refused", r.stderr)
    finally: shutil.rmtree(live, ignore_errors=True)
    for d in ("backups", "before-restore", "exports"): shutil.rmtree(f"{home}/{d}", ignore_errors=True)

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
    dev(TWO, "up"); dev(TWO, "reset")
    # The fake school has the same ids every time, so a list from an earlier run would rightly delete its class again.
    forget = lambda: [os.remove(f) for f in [f"{HOME}/{TWO}/deletions.log"] if os.path.exists(f)]
    forget()
    try:
        if "promise" in sys.argv: return promise()
        r = sh(ONE, "backup.sh", folder)
        ok(r.returncode == 0, "backup.sh writes a file", r.stderr)
        plain = [f for f in os.listdir(folder)]
        ok(len(plain) == 1 and plain[0].endswith(".sql.gz"), "one file, not encrypted without a key", plain)
        plain = os.path.join(folder, plain[0])
        ok(os.stat(plain).st_mode & 0o777 == 0o600 and os.stat(folder).st_mode & 0o777 == 0o700, "only this account can read it")
        dump = subprocess.run(["gzip", "-dc", plain], capture_output=True).stdout
        ok(b"DEFINER=" not in dump and dump.count(b"TRIGGER ") >= 3, "the guards are in it, without the name of their maker")

        r = sh(TWO, "restore.sh", plain, "snowday_local")
        ok(r.returncode == 0 and "Nothing was done" in r.stdout, "without --yes nothing happens", r.stdout + r.stderr)
        before = picture(TWO)
        broken = os.path.join(folder, "broken.sql.gz")
        with open(broken, "wb") as fh: fh.write(open(plain, "rb").read()[:20000])
        r = sh(TWO, "restore.sh", broken, "snowday_local", "--yes")
        ok(r.returncode == 1 and picture(TWO) == before, "a broken file is refused and changes nothing", r.stdout + r.stderr)

        def compare(what):
            a, b = picture(ONE), picture(TWO)
            # backup.sh notes that it ran after the dump was made, so that one row is newer in the first database
            for p in (a, b): p.pop("app_kv")
            wrong = [t for t in sorted(set(a) | set(b)) if a.get(t) != b.get(t)]
            ok(not wrong, f"{what}: {len(a) - 1} tables, {sum(v[1] for k, v in a.items() if k != '(triggers)')} rows: definitions, counts, checksums and triggers are equal", wrong)
        r = sh(TWO, "restore.sh", plain, "snowday_local", "--yes")
        ok(r.returncode == 0, "restore.sh into the second database", r.stderr)
        compare("restored")
        kv = lambda name: dev(name, "sql", "-N", "-B", text="SELECT k, v FROM app_kv WHERE k NOT LIKE 'cron.%' AND k <> 'flag.maintenance' ORDER BY k")
        ok(kv(ONE) == kv(TWO) != "", "and the small state (app_kv)")
        r = subprocess.run([sys.executable, f"{SERVER}/dev.py", "check"], env=dict(os.environ, SNOWDAY_DEV_NAME=TWO), capture_output=True, text=True)
        ok(r.returncode == 0, "the site works on the restored database (dev.py check)", r.stdout)

        with open(os.open(key, os.O_WRONLY | os.O_CREAT, 0o600), "w") as fh: fh.write(os.urandom(32).hex())
        r = sh(ONE, "backup.sh", folder)
        locked = [os.path.join(folder, f) for f in os.listdir(folder) if f.endswith(".enc")]
        ok(r.returncode == 0 and len(locked) == 1 and open(locked[0], "rb").read(8) == b"Salted__", "with backup.key the file is encrypted", r.stderr)
        other = os.path.join(folder, "other.key")
        with open(other, "w") as fh: fh.write("wrong")
        r = sh(TWO, "restore.sh", locked[0], "snowday_local", "--yes", BACKUP_KEY=other)
        ok(r.returncode == 1, "the wrong key is refused", r.stdout)
        dev(TWO, "sql", text="DELETE FROM answer_events LIMIT 100")
        r = sh(TWO, "restore.sh", locked[0], "snowday_local", "--yes", BACKUP_KEY=key)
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
        promise()
    finally:
        if os.path.exists(key): os.remove(key)
        for d in ("backups", "before-restore"): shutil.rmtree(f"{HOME}/{TWO}/{d}", ignore_errors=True)
        shutil.rmtree(folder, ignore_errors=True)
        forget(); dev(TWO, "reset"); dev(TWO, "down")

main()
print(f"\n{bad} FAILED" if bad else "\nall good")
sys.exit(1 if bad else 0)
