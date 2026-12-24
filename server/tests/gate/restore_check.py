#!/usr/bin/env python3
"""Does a backup really come back? Dump the fake school, restore it into a second database, compare every table.

  SNOWDAY_DEV_NAME=<name> python3 server/tests/gate/restore_check.py      needs "dev.py up" and "seed" for <name>
  ... restore_check.py promise | broken                                   only the second part, or the third

The second part is the promise to a parent: backup, a teacher deletes a class on the web page, the backup is put back: the class
and its picture child are deleted again, and the site was in maintenance from the first moment to the last.

Starts a second local copy called <name>b for the time of the test, so it is not part of tests/run.php. Compares, table by
table: the definition, the number of rows and the database's own checksum of all rows; and the three guard triggers. Then the
same with an encrypted file; and it checks that a broken file, a wrong key and a full database are refused.
"""
import gzip, hashlib, http.client, json, os, re, shutil, signal, subprocess, sys, tempfile, threading, time

SERVER = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ONE = os.environ.get("SNOWDAY_DEV_NAME") or sys.exit("SNOWDAY_DEV_NAME=<name> is needed")
TWO = ONE + "b"
HOME = os.path.expanduser("~/.local/share/snowday-dev")
bad = 0
signal.signal(signal.SIGTERM, lambda *_: sys.exit(143))       # a time limit: the second copy is stopped all the same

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
    kid, empty, adult = "7730001", "7730002", "7730003"
    sql(TWO, f"""INSERT INTO users (id, public_id, auth_type, role, role_source, display_name, created_at) VALUES ({kid}, 'pictureskid2', 'roster', 'student', 'roster', 'Pebble Q.', '2026-12-01 08:00:00');
        INSERT INTO enrollments (class_id, user_id, status, joined_at) VALUES ({room}, {kid}, 'active', '2026-12-01 08:00:00');
        INSERT INTO users (id, public_id, google_sub, role, role_source, display_name, created_at) VALUES ({empty}, 'emptyplayer2', 'gate-empty-2', 'student', 'domain', 'Frosty Fox', '2026-12-01 08:00:00');
        INSERT INTO users (id, public_id, google_sub, role, role_source, approval, email, email_domain, display_name, created_at) VALUES ({adult}, 'waitadult123', 'gate-adult-3', 'teacher', 'question', 'pending', 'waits@school.example', 'school.example', 'Robin W.', '2026-01-05 08:00:00');
        DELETE FROM app_kv WHERE k = 'flag.maintenance';
        REPLACE INTO app_kv VALUES ('flag.accounts_mode', 'optional', '2026-12-01 08:00:00');""")
    t = Web(TWO, "seed-teacher-1")
    ok(t.call("PATCH", f"/teacher/classes/{public}/students/pictureskid2/settings", {"set": {"q_grade_math": 1}})[0] == 200, "the teacher set a grade for the picture child")
    # A family class (PLAT-80): Ivy, whom the parent's agreement made, and Bo, who had an account before. The parent agreed for both.
    mum, den, ivy, bo = 7730010, 7730011, 7730012, 7730013
    sql(TWO, f"""INSERT INTO users (id, public_id, auth_type, google_sub, role, role_source, approval, display_name, created_at) VALUES ({mum}, 'restoremum01', 'google', 'seed-restore-mum', 'parent', 'question', 'approved', 'Pat H.', '2026-12-01 08:00:00'),
            ({ivy}, 'restoreivy01', 'roster', NULL, 'student', 'roster', 'none', 'Ivy F.', '2026-12-01 08:00:00'), ({bo}, 'restorebo001', 'google', 'seed-restore-bo', 'student', 'domain', 'none', 'Bo C.', '2026-12-01 08:00:00');
        INSERT INTO classes (id, public_id, owner_user_id, name, grade, join_code, tz, school_year, created_at, updated_at) VALUES ({den}, 'restoreden01', {mum}, 'Den Room', 2, 'CCCDDK', 'America/Indiana/Indianapolis', 2026, '2026-12-01 08:00:00', '2026-12-01 08:00:00');
        INSERT INTO family_classes VALUES ({den}, '2026-12-01 08:00:00');
        INSERT INTO class_staff (class_id, user_id, staff_role, added_at) VALUES ({den}, {mum}, 'owner', '2026-12-01 08:00:00');
        INSERT INTO class_settings (class_id, appearance_grade, q_grade_math, q_grade_ela, game_json, updated_at) VALUES ({den}, 2, 2, 2, '{{}}', '2026-12-01 08:00:00');
        INSERT INTO enrollments (class_id, user_id, status, joined_at) VALUES ({den}, {ivy}, 'active', '2026-12-01 08:00:00'), ({den}, {bo}, 'active', '2026-12-01 08:00:00');
        INSERT INTO daily_student_stats (user_id, local_day, class_id, answers) VALUES ({ivy}, '2026-12-02', {den}, 7), ({bo}, '2026-12-02', {den}, 7), ({bo}, '2026-12-01', 0, 3);
        INSERT INTO parent_agreements (parent_no, child_no, policy_version, made_player, agreed_at) VALUES ({mum}, {ivy}, 2, 1, '2026-12-01 08:00:00'), ({mum}, {bo}, 2, 0, '2026-12-01 08:00:00');""")
    family = lambda: sql(TWO, f"""SELECT (SELECT COUNT(*) FROM users WHERE id = {ivy}), (SELECT COUNT(*) FROM users WHERE id = {bo} AND status = 'active'), (SELECT COUNT(*) FROM enrollments WHERE class_id = {den}),
        (SELECT COUNT(*) FROM daily_student_stats WHERE class_id = {den}), (SELECT COUNT(*) FROM daily_student_stats WHERE user_id = {bo} AND class_id = 0), (SELECT COUNT(*) FROM parent_agreements WHERE withdrawn_at IS NULL), (SELECT COUNT(*) FROM parent_agreements WHERE withdrawn_at IS NOT NULL)""").split("\t")
    r = sh(TWO, "backup.sh")
    file = r.stdout.split("written: ")[1].split(" (")[0]
    ok(r.returncode == 0 and "/backups/" in file, "a backup of that day", r.stderr)
    ok(family() == ["1", "1", "2", "2", "1", "2", "0"], "two children in a family class, with their parent's agreement", family())
    p, back = Web(TWO, "seed-restore-mum"), []
    for who, name in (("restoreivy01", "Ivy F."), ("restorebo001", "Bo C.")): back.append(p.call("DELETE", f"/teacher/classes/restoreden01/students/{who}/agreement", {"confirm": name}))
    ok([(s, d.get("deleted"), d.get("finished")) for s, d in back] == [(200, "player", True), (200, "class", True)], "the parent takes both agreements back on the web page", back)
    gone = ["0", "1", "0", "0", "1", "0", "2"]
    ok(family() == gone, "Ivy is gone, Bo is out and keeps what is not of that class, and both agreements have ended", family())
    ended = lambda: sql(TWO, "SELECT GROUP_CONCAT(CONCAT(child_no, withdrawn_at) ORDER BY id) FROM parent_agreements")
    when = ended()
    os.makedirs(f"{home}/exports", exist_ok=True)
    open(f"{home}/exports/student-pictureskid2-1.json", "w").close()
    ok(Web(TWO, "seed-owner").call("POST", "/owner/users/emptyplayer2/remove-empty", {}) == (200, {"removed": True}), "the owner removes an empty Google player (Auth/EmptyPlayer.php)")
    c = subprocess.run(["php", f"{SERVER}/bin/clean_waiting.php"], env={**os.environ, "SNOWDAY_CONFIG": f"{home}/config.php"}, capture_output=True, text=True)
    ok(c.returncode == 0 and "removed 1 waiting accounts" in c.stdout, "the nightly job removes an adult nobody approved, with the address (Owner/WaitingCleanup.php)", c.stdout + c.stderr)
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
    ok(r.returncode == 0 and "5 deleted before and back again" in r.stdout and "2 agreements of parents taken back before" in r.stdout, "the backup is put back, and the script itself deletes all five again", r.stdout + r.stderr)
    ok(sql(TWO, f"SELECT (SELECT COUNT(*) FROM users WHERE id IN ({kid}, {empty}, {adult}) OR email = 'waits@school.example') + (SELECT COUNT(*) FROM classes WHERE id = {room})") == "0", "neither the child, the empty player, the adult with the address nor the class is there")
    ok(family() == gone, "in the family class too everything is as the parent left it", family())
    ok(ended() == when, "and the proof says when each agreement was taken back", (when, ended()))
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
    r = sh(TWO, "restore.sh", file, "snowday_local", "--yes")
    ok(r.returncode == 0 and not os.path.exists(f"{home}/RESTORE-NOT-FINISHED"), "with the list mended the same command goes through", r.stdout + r.stderr)

    print("- the live database", flush=True)
    live = tempfile.mkdtemp(prefix="snowday-live-")
    try:
        subprocess.run(["php", "-r", "$c = require $argv[1]; $c = ['env' => 'production', 'origins' => ['https://game.example.test'], 'cookie' => ['secure' => true]] + $c; file_put_contents($argv[2], '<?php return ' . var_export($c, true) . ';');",
                        "--", f"{home}/config.php", f"{live}/config.php"], check=True)
        os.makedirs(f"{live}/backups"); shutil.copy(file, f"{live}/backups/"); shutil.copy(f"{home}/deletions.log", live)
        # The local copy's own backup is nobody's for the real site; then one that the real site made.
        of = f"{live}/backups/{os.path.basename(file)}"
        r = sh(TWO, "restore.sh", of, "snowday_local", "--yes", typed="game.example.test\n", SNOWDAY_CONFIG=f"{live}/config.php")
        ok(r.returncode == 1 and "not one of game.example.test" in r.stderr and "a local copy" in r.stdout, "a backup of a local copy does not go into the real site", r.stdout + r.stderr)
        for kind, site in (("staging", "practice.example"), ("production", "old.example")):
            other = f"{live}/backups/snowday-daily-20261201-0300{len(kind):02d}.sql.gz"
            text = subprocess.run(["gzip", "-dc", file], capture_output=True).stdout.replace(b"site=local kind=local", f"site={site} kind={kind}".encode())
            with open(other, "wb") as fh: fh.write(gzip.compress(text))
            r = sh(TWO, "restore.sh", other, "snowday_local", "--yes", typed="game.example.test\n", SNOWDAY_CONFIG=f"{live}/config.php")
            ok(r.returncode == 1 and f"made on {site}" in r.stdout and "goes into: game.example.test, the REAL site" in r.stdout and ("--site-moved-from=old.example" in r.stderr) == (kind == "production"), f"nor one of {site} ({kind}): it says whose it is", r.stdout + r.stderr)
        old = f"{live}/backups/snowday-daily-20261201-040000.sql.gz"; text = subprocess.run(["gzip", "-dc", file], capture_output=True).stdout
        with open(old, "wb") as fh: fh.write(gzip.compress(re.sub(rb" site=local kind=local[^\n]*", b"", text)))
        r = sh(TWO, "restore.sh", old, "snowday_local", SNOWDAY_CONFIG=f"{live}/config.php"); q = sh(TWO, "restore.sh", old, "snowday_local", "--it-is-ours", SNOWDAY_CONFIG=f"{live}/config.php")
        ok(r.returncode == 1 and "made by an earlier version" in r.stderr and "--it-is-ours" in r.stderr and q.returncode == 0 and "Nothing was done" in q.stdout, "one from before backups said whose they are: only when the owner says that it is his", r.stdout + r.stderr + q.stderr)
        real = f"{live}/backups/snowday-daily-20261201-050000.sql.gz"
        with open(real, "wb") as fh: fh.write(gzip.compress(text.replace(b"site=local kind=local", b"site=game.example.test kind=production")))
        r = sh(TWO, "restore.sh", real, "snowday_local", "--yes"); ok(r.returncode == 1 and "never anywhere else" in r.stderr, "a backup of the real site does not go onto a developer's computer", r.stdout + r.stderr)
        with open(of, "wb") as fh: fh.write(gzip.compress(subprocess.run(["gzip", "-dc", file], capture_output=True).stdout.replace(b"site=local kind=local", b"site=game.example.test kind=production")))
        was = sql(TWO, "SELECT COUNT(*) FROM audit_log")
        for typed in ("", "yes\n", "snowday_local\n"):
            r = sh(TWO, "restore.sh", of, "snowday_local", "--yes", typed=typed, SNOWDAY_CONFIG=f"{live}/config.php")
            ok(r.returncode == 1 and "THIS IS THE LIVE DATABASE" in r.stdout and "Nothing was changed" in r.stderr and sql(TWO, "SELECT COUNT(*) FROM audit_log") == was, f"typed {typed.strip()!r}: refused", r.stdout + r.stderr)
        r = sh(TWO, "restore.sh", of, "snowday_local", "--yes", typed="game.example.test\n", SNOWDAY_CONFIG=f"{live}/config.php")
        ok(r.returncode == 0 and "5 deleted before" in r.stdout, "the address of the site typed: done", r.stdout + r.stderr)
        r = sh(TWO, "restore.sh", of, "snowday_other", "--yes", SNOWDAY_CONFIG=f"{live}/config.php")
        ok(r.returncode == 1 and "is snowday_local, not snowday_other" in r.stderr, "another database's name is refused", r.stderr)
    finally: shutil.rmtree(live, ignore_errors=True)
    for d in ("backups", "before-restore", "exports"): shutil.rmtree(f"{home}/{d}", ignore_errors=True)

def broken_off():
    """The window closes, or the computer stops, in the middle of a restore: half a database must never pass for a whole one."""
    print("- a restore that is broken off", flush=True)
    home = f"{HOME}/{TWO}"; marker = f"{home}/RESTORE-NOT-FINISHED"
    for d in ("backups", "before-restore"): shutil.rmtree(f"{home}/{d}", ignore_errors=True)
    if os.path.exists(f"{home}/deletions.log"): os.remove(f"{home}/deletions.log")
    dev(TWO, "reset")
    r = sh(TWO, "backup.sh"); file = r.stdout.split("written: ")[1].split(" (")[0]
    whole = re.search(r"tables=(\d+) rows=(\d+)", r.stdout)
    count = lambda: int(sql(TWO, "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = 'snowday_local'"))
    ok(whole and int(whole[1]) == count(), "the backup says how many tables and rows it has, and it is all of them", r.stdout)
    files = lambda: sorted(os.listdir(f"{home}/backups"))

    # The database's program, but it stops for a long time at the 26th table: so the restore is surely in the middle when it is cut.
    slow = tempfile.mkdtemp(prefix="snowday-slow-")
    with open(f"{slow}/mariadb", "w") as fh: fh.write(f"""#!/bin/bash
for a in "$@"; do [ "$a" != -e ] || exec {shutil.which("mariadb")} "$@"; done
awk '{{ print }} /^CREATE TABLE/ && ++n == 26 {{ fflush(); system("sleep 1; touch {slow}/there; sleep 120") }}' | {shutil.which("mariadb")} "$@"
""")
    os.chmod(f"{slow}/mariadb", 0o700)

    def cut(how):
        if os.path.exists(f"{slow}/there"): os.remove(f"{slow}/there")
        p = subprocess.Popen(["bash", f"{SERVER}/bin/restore.sh", file, "snowday_local", "--yes"], env={**os.environ, "SNOWDAY_CONFIG": f"{home}/config.php", "PATH": f"{slow}:{os.environ['PATH']}"}, start_new_session=True,
                             preexec_fn=lambda: signal.signal(signal.SIGHUP, signal.SIG_DFL),      # under nohup it would be deaf to it
                             stdout=subprocess.PIPE, stderr=subprocess.PIPE, stdin=subprocess.DEVNULL, text=True)
        until = time.time() + 100
        while time.time() < until and p.poll() is None and not os.path.exists(f"{slow}/there"): time.sleep(0.05)
        os.killpg(p.pid, how)
        out = p.communicate()
        for _ in range(100):            # the database may still be busy with the last statement
            if "INSERT" not in sql(TWO, "SELECT COALESCE(GROUP_CONCAT(info), '') FROM information_schema.processlist WHERE id <> CONNECTION_ID() AND db = 'snowday_local'"): break
            time.sleep(0.1)
        return out, count()
    for how, said in ((signal.SIGHUP, "the window closes"), (signal.SIGKILL, "the computer stops")):
        out, n = cut(how)
        ok(n < int(whole[1]) and os.path.exists(marker), f"{said}: {n} of {whole[1]} tables are there, and RESTORE-NOT-FINISHED lies beside the config", out)
        if how == signal.SIGHUP: ok("NOT FINISHED" in out[1] and "Run the same command again" in out[1], "it says NOT FINISHED and what to do", out)
        had = files()
        r = sh(TWO, "backup.sh")
        ok(r.returncode == 1 and "RESTORED" in r.stderr and files() == had, "no backup is made of it", r.stdout + r.stderr)
        r = subprocess.run(["php", f"{SERVER}/bin/nightly.php"], env={**os.environ, "SNOWDAY_CONFIG": f"{home}/config.php"}, capture_output=True, text=True)
        ok(r.returncode == 1, "the nightly job stands still", r.stdout + r.stderr)
    shutil.rmtree(slow)
    os.rename(marker, marker + ".away")
    r = sh(TWO, "backup.sh")
    ok(r.returncode == 1 and "not a complete database" in r.stderr and files() == had, "also when somebody removed the note: tables are missing, so it is no backup", r.stdout + r.stderr)
    r = sh(TWO, "restore.sh", file, "snowday_local", "--yes")
    ok(r.returncode == 0 and "RESTORED" in r.stdout, "the restore goes through in the end, over half a database without a note", r.stdout + r.stderr)
    r = sh(TWO, "restore.sh")
    lines = [l.strip() for l in r.stdout.splitlines()]
    first = next(i for i, l in enumerate(lines) if l.startswith("/"))
    ok(lines[first + 1].startswith("nightly backup of") and any(l.startswith("safety copy") for l in lines) and not any("incomplete-" in l for l in lines) and "not whole databases and are not shown" in r.stdout,
       "the list: nightly backups first, then safety copies; the ones that are not whole are only counted", r.stdout)
    half = next(f"{home}/before-restore/{f}" for f in os.listdir(f"{home}/before-restore") if "-incomplete-" in f)
    r = sh(TWO, "restore.sh", half, "snowday_local", "--yes")
    ok(r.returncode == 1 and "not a complete backup" in r.stderr, "an incomplete one is refused", r.stdout + r.stderr)
    os.rename(marker + ".away", marker)
    r = sh(TWO, "restore.sh")
    ok(r.stdout.startswith("AN EARLIER RESTORE WAS NOT FINISHED") and os.path.basename(file) in r.stdout.splitlines()[0], "the list begins with what is still open, and names the file", r.stdout)
    copies = len(os.listdir(f"{home}/before-restore"))
    r = sh(TWO, "restore.sh", file, "snowday_local", "--yes")
    ok(r.returncode == 0 and not os.path.exists(marker) and len(os.listdir(f"{home}/before-restore")) == copies, "run again: RESTORED, the note is gone, and the copy of the old data was not replaced by half a database", r.stdout + r.stderr)
    r = sh(TWO, "backup.sh"); ok(r.returncode == 0, "and backups are made again", r.stderr)

    print("- rows that are missing, and a clock that jumped", flush=True)
    t = tempfile.mkdtemp(prefix="snowday-rows-")
    def compare(dump):
        for name, text in (("a", "users 154\nanswers 26000\n"), ("b", "users 154\nanswers 26004\n"), ("d", dump)):
            with open(f"{t}/{name}", "w") as fh: fh.write(text)
        return subprocess.run(["php", f"{SERVER}/bin/data/db_login.php", "--compare", f"{t}/a", f"{t}/b", f"{t}/d"], env={**os.environ, "SNOWDAY_CONFIG": f"{home}/config.php"}, capture_output=True, text=True).returncode
    ok([compare("users 154\nanswers 26002\n"), compare("users 154\nanswers 9000\n"), compare("users 154\n"), compare("users 0\nanswers 26000\n")] == [0, 1, 1, 1], "a dump without some rows, a table or all rows of one is no backup")
    shutil.rmtree(t)
    for i in range(20): open(f"{home}/backups/snowday-daily-202501{i + 1:02d}-030000.sql.gz", "w").close()
    open(f"{home}/backups/snowday-daily-20370101-030000.sql.gz", "w").close()
    r = sh(TWO, "backup.sh")
    ok(r.returncode == 0 and "NOTE" in r.stdout and len(files()) >= 22, "with a backup from 2037 among them no old one is removed, and it says so", r.stdout + r.stderr)
    for d in ("backups", "before-restore"): shutil.rmtree(f"{home}/{d}", ignore_errors=True)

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
    # The fake school has the same ids every time, so a list from an earlier run would rightly delete its class again;
    # and a restore that a killed run left open would rightly stop every backup.
    forget = lambda: [os.remove(f) for f in [f"{HOME}/{TWO}/deletions.log", f"{HOME}/{TWO}/RESTORE-NOT-FINISHED"] if os.path.exists(f)]
    forget()
    try:
        if "promise" in sys.argv: return promise()
        if "broken" in sys.argv: return broken_off()
        r = sh(ONE, "backup.sh", folder)
        ok(r.returncode == 0 and "written: " in r.stdout, "backup.sh writes a file", r.stderr)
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
        ok(r.returncode == 1 and "does not open this backup" in r.stderr and "bad decrypt" not in r.stderr and "BACKUP_KEY=" in r.stderr, "the wrong key is refused, in plain words", r.stdout + r.stderr)
        r = sh(TWO, "restore.sh", locked[0], "snowday_local", "--yes")
        ok(r.returncode == 1 and "its key is not here" in r.stderr and "BACKUP_KEY=" in r.stderr and len(r.stderr.splitlines()) == 3, "and without a key it says how to give it", r.stdout + r.stderr)
        dev(TWO, "sql", text="DELETE FROM answer_events LIMIT 100")
        r = sh(TWO, "restore.sh", locked[0], "snowday_local", "--yes", BACKUP_KEY=key)
        ok(r.returncode == 0, "the right key opens it", r.stderr)
        compare("restored from the encrypted file")

        for i in range(20): open(os.path.join(folder, f"snowday-daily-202001{i + 1:02d}-030000.sql.gz"), "w").close()
        for i in range(12): open(os.path.join(folder, f"snowday-weekly-202001{i + 1:02d}-030000.sql.gz"), "w").close()
        sh(ONE, "backup.sh", folder)
        n = lambda kind: len({f.split("-")[2] for f in os.listdir(folder) if f.startswith(f"snowday-{kind}-")})
        today = lambda: [f for f in os.listdir(folder) if f.startswith("snowday-") and "-2020" not in f]
        ok(n("daily") == 14 and n("weekly") == 8 and len(today()) >= 3, "the files of 14 days and of 8 Sundays are kept, and all of today's", (n("daily"), n("weekly"), today()))
        r = sh(ONE, "backup.sh", os.path.join(SERVER, "backups"))
        shutil.rmtree(os.path.join(SERVER, "backups"), ignore_errors=True)
        ok(r.returncode == 1, "a folder inside the repository is refused", r.stdout)
        promise()
        broken_off()
    finally:
        if os.path.exists(key): os.remove(key)
        for d in ("backups", "before-restore"): shutil.rmtree(f"{HOME}/{TWO}/{d}", ignore_errors=True)
        shutil.rmtree(folder, ignore_errors=True)
        forget(); dev(TWO, "reset"); dev(TWO, "down")

main()
print(f"\n{bad} FAILED" if bad else "\nall good")
sys.exit(1 if bad else 0)
